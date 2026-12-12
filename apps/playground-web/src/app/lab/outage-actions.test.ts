import { afterEach, describe, expect, it, vi } from 'vitest';
import { beginOutage, currentOutage, endOutage } from './outage.ts';
import { startOutage, stopOutage } from './outage-actions.ts';

const lab = vi.hoisted(() => ({ visit: undefined as unknown }));
const log = vi.hoisted(() => ({ info: vi.fn() }));

vi.mock('../../lib/lab.ts', () => ({ labOf: async () => lab.visit }));
vi.mock('../../lib/logger.ts', () => ({ getLogger: () => log }));

afterEach(() => {
  endOutage();
  lab.visit = undefined;
  log.info.mockClear();
});

describe("the switch of the lab's outage", () => {
  it('starts the outage for a person the lab lets in, says until when it runs, and logs it', async () => {
    lab.visit = { access: 'owner', signIn: ['email'] };

    const endsAt = await startOutage();

    expect(endsAt).toBe(currentOutage()?.endsAt.toISOString());
    expect(log.info).toHaveBeenCalledWith({ event: 'lab.outage_started', endsAt });
  });

  it('stops it again, and logs that', async () => {
    lab.visit = { access: 'owner', signIn: ['email'] };
    await startOutage();

    expect(await stopOutage()).toBe(true);
    expect(currentOutage()).toBeUndefined();
    expect(log.info).toHaveBeenLastCalledWith({ event: 'lab.outage_stopped' });
  });

  it('neither starts nor stops it for a person the lab keeps out', async () => {
    expect(await startOutage()).toBeUndefined();
    expect(currentOutage()).toBeUndefined();

    beginOutage();

    expect(await stopOutage()).toBe(false);
    expect(currentOutage()).toBeDefined();
    expect(log.info).not.toHaveBeenCalled();
  });
});
