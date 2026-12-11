import type { Database as AnyDatabase } from '@zigordev/events';
import { and, asc, eq, getTableColumns, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { devices } from '../../db/schema.ts';
import type { RegisterDevice } from './schemas.ts';
import type { PushTarget } from './test-push.ts';

export type DeviceRow = typeof devices.$inferSelect;
export type Database = NodePgDatabase<{ devices: typeof devices }>;

export interface Registered {
  readonly row: DeviceRow;
  readonly created: boolean;
}

export function devicesRepository(db: Database) {
  return {
    async register(device: RegisterDevice, ownerId: string): Promise<Registered> {
      const [registered] = await db
        .insert(devices)
        .values({ ...device, ownerId })
        .onConflictDoUpdate({
          target: devices.token,
          set: { ownerId, platform: device.platform, updatedAt: sql`now()` },
        })
        .returning({ ...getTableColumns(devices), created: sql<boolean>`(xmax = 0)` });
      if (registered === undefined) {
        throw new Error('The database returned no row for the registered device');
      }
      const { created, ...row } = registered;
      return { row, created };
    },
    async remove(deviceId: string, ownerId: string): Promise<boolean> {
      const removed = await db
        .delete(devices)
        .where(and(eq(devices.id, deviceId), eq(devices.ownerId, ownerId)))
        .returning({ id: devices.id });
      return removed.length > 0;
    },
    async targetsOf(ownerId: string): Promise<PushTarget[]> {
      return db
        .select({ id: devices.id, platform: devices.platform, token: devices.token })
        .from(devices)
        .where(eq(devices.ownerId, ownerId))
        .orderBy(asc(devices.createdAt), asc(devices.id));
    },
  };
}

export async function forgetDevice(db: AnyDatabase, deviceId: string): Promise<boolean> {
  const forgotten = await db
    .delete(devices)
    .where(eq(devices.id, deviceId))
    .returning({ id: devices.id });
  return forgotten.length > 0;
}

export type DevicesRepository = ReturnType<typeof devicesRepository>;
