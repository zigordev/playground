'use server';

import { labOf } from '../../lib/lab.ts';
import { getLogger } from '../../lib/logger.ts';
import { beginOutage, endOutage } from './outage.ts';

export async function startOutage(): Promise<string | undefined> {
  if ((await labOf()) === undefined) {
    return undefined;
  }
  const outage = beginOutage();
  getLogger().info({ event: 'lab.outage_started', endsAt: outage.endsAt.toISOString() });
  return outage.endsAt.toISOString();
}

export async function stopOutage(): Promise<boolean> {
  if ((await labOf()) === undefined) {
    return false;
  }
  endOutage();
  getLogger().info({ event: 'lab.outage_stopped' });
  return true;
}
