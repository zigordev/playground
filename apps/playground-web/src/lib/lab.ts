import { cache } from 'react';
import * as z from 'zod';
import { getConfig } from './config.ts';
import { getLogger } from './logger.ts';
import { notesApi } from './notes-api.ts';

const patience = 2000;

const healthSchema = z.object({
  status: z.enum(['ok', 'degraded', 'error']),
  version: z.string(),
  components: z.record(z.string(), z.object({ status: z.enum(['up', 'down', 'unknown']) })),
});

export type Health = z.output<typeof healthSchema>;

export const labOf = cache(async () => {
  try {
    const { data } = await (await notesApi()).GET('/api/v1/lab');
    return data;
  } catch (error) {
    getLogger().warn({ event: 'api.unreachable', error });
    return undefined;
  }
});

export async function labFlags() {
  try {
    const { data } = await (await notesApi()).GET('/api/v1/lab/flags');
    return data?.flags;
  } catch (error) {
    getLogger().warn({ event: 'api.unreachable', error });
    return undefined;
  }
}

export async function labRuns() {
  try {
    const { data } = await (await notesApi()).GET('/api/v1/lab/alerts');
    return data?.runs;
  } catch (error) {
    getLogger().warn({ event: 'api.unreachable', error });
    return undefined;
  }
}

export async function apiHealth(): Promise<Health | undefined> {
  try {
    const response = await fetch(new URL('/health', getConfig().API_URL), {
      signal: AbortSignal.timeout(patience),
    });
    return healthSchema.parse(await response.json());
  } catch (error) {
    getLogger().warn({ event: 'api.unreachable', error });
    return undefined;
  }
}
