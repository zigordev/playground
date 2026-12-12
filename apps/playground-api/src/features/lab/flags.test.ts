import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Flags, startFlags } from '@zigordev/flags';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { flagsOf } from './flags.ts';

const folder = mkdtempSync(join(tmpdir(), 'playground-lab-flags-'));
const file = join(folder, 'flags.json');
let flags: Flags;

beforeAll(async () => {
  writeFileSync(
    file,
    JSON.stringify({
      flags: {
        'new-greeting': {
          state: 'ENABLED',
          variants: { on: true, off: false },
          defaultVariant: 'on',
          metadata: { removeBy: '2027-01-31' },
        },
        'greeting-tone': {
          state: 'ENABLED',
          variants: { warm: 'warm', plain: 'plain' },
          defaultVariant: 'warm',
          targeting: { if: [{ '==': [{ var: 'targetingKey' }, 'ada'] }, 'plain', 'warm'] },
          metadata: { removeBy: '2027-02-28' },
        },
        'page-size': {
          state: 'ENABLED',
          variants: { small: 10, large: 50 },
          defaultVariant: 'small',
        },
        'note-limits': {
          state: 'ENABLED',
          variants: { usual: { max: 100 } },
          defaultVariant: 'usual',
        },
        'old-banner': {
          state: 'DISABLED',
          variants: { on: true, off: false },
          defaultVariant: 'off',
          metadata: { removeBy: '2027-03-31' },
        },
      },
    })
  );
  flags = await startFlags({ app: 'playground-api', file });
});

afterAll(async () => {
  await flags.stop();
  rmSync(folder, { recursive: true, force: true });
});

describe('the flags of the lab', () => {
  it('lists every flag by name, with what it answers the person and its removal date', async () => {
    const listed = await flagsOf(flags.client, file, { targetingKey: 'grace' });

    expect(listed).toEqual([
      {
        key: 'greeting-tone',
        enabled: true,
        variant: 'warm',
        value: 'warm',
        removeBy: '2027-02-28',
      },
      { key: 'new-greeting', enabled: true, variant: 'on', value: true, removeBy: '2027-01-31' },
      {
        key: 'note-limits',
        enabled: true,
        variant: 'usual',
        value: '{"max":100}',
        removeBy: null,
      },
      { key: 'old-banner', enabled: false, variant: null, value: false, removeBy: '2027-03-31' },
      { key: 'page-size', enabled: true, variant: 'small', value: 10, removeBy: null },
    ]);
  });

  it('answers each person through the targeting of the file', async () => {
    const listed = await flagsOf(flags.client, file, { targetingKey: 'ada' });

    expect(listed.find((flag) => flag.key === 'greeting-tone')).toMatchObject({
      variant: 'plain',
      value: 'plain',
    });
  });
});
