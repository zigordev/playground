import { readFile } from 'node:fs/promises';
import type { Flags } from '@zigordev/flags';
import * as z from 'zod';

type FlagsClient = Flags['client'];

export type FlagContext = NonNullable<Parameters<FlagsClient['getBooleanDetails']>[2]>;

export interface LabFlag {
  readonly key: string;
  readonly enabled: boolean;
  readonly variant: string | null;
  readonly value: boolean | number | string;
  readonly removeBy: string | null;
}

interface Answer {
  readonly value: boolean | number | string;
  readonly variant?: string | undefined;
}

const flagsFile = z.object({
  flags: z.record(
    z.string(),
    z.object({
      state: z.enum(['ENABLED', 'DISABLED']),
      variants: z.record(z.string(), z.json()),
      defaultVariant: z.string(),
      metadata: z.object({ removeBy: z.iso.date().optional() }).optional(),
    })
  ),
});

async function answerOf(
  client: FlagsClient,
  key: string,
  sample: unknown,
  context: FlagContext
): Promise<Answer> {
  switch (typeof sample) {
    case 'boolean':
      return client.getBooleanDetails(key, sample, context);
    case 'number':
      return client.getNumberDetails(key, sample, context);
    case 'string':
      return client.getStringDetails(key, sample, context);
    default: {
      const details = await client.getObjectDetails(key, {}, context);
      return { value: JSON.stringify(details.value), variant: details.variant };
    }
  }
}

export async function flagsOf(
  client: FlagsClient,
  file: string,
  context: FlagContext
): Promise<LabFlag[]> {
  const { flags } = flagsFile.parse(JSON.parse(await readFile(file, 'utf8')));
  const entries = Object.entries(flags).sort(([a], [b]) => a.localeCompare(b));
  return Promise.all(
    entries.map(async ([key, flag]) => {
      const answer = await answerOf(client, key, flag.variants[flag.defaultVariant], context);
      return {
        key,
        enabled: flag.state === 'ENABLED',
        variant: answer.variant ?? null,
        value: answer.value,
        removeBy: flag.metadata?.removeBy ?? null,
      };
    })
  );
}
