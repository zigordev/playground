import { conflict, notFound } from '@zigordev/api';
import type { Language } from '@zigordev/email';
import type { PushRequest } from '@zigordev/notifications-events';
import type { DeviceRow, DevicesRepository } from './repository.ts';
import type { Device, RegisterDevice } from './schemas.ts';
import { testPushOf } from './test-push.ts';

export interface RequestedPush {
  readonly requestId: string;
  readonly deviceId: string;
}

export type RequestPushes = (requests: readonly PushRequest[]) => Promise<readonly RequestedPush[]>;

export interface TestPushes {
  readonly product: string;
  readonly request: RequestPushes;
}

function toDevice(row: DeviceRow): Device {
  return {
    id: row.id,
    platform: row.platform,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function devicesService(repository: DevicesRepository, pushes: TestPushes) {
  return {
    async register(
      device: RegisterDevice,
      ownerId: string
    ): Promise<{ device: Device; created: boolean }> {
      const { row, created } = await repository.register(device, ownerId);
      return { device: toDevice(row), created };
    },
    async remove(deviceId: string, ownerId: string): Promise<void> {
      if (!(await repository.remove(deviceId, ownerId))) {
        throw notFound('device.not_found', 'No device of yours has this id.', { deviceId });
      }
    },
    async sendTestPush(ownerId: string, lang: Language): Promise<readonly RequestedPush[]> {
      const targets = await repository.targetsOf(ownerId);
      if (targets.length === 0) {
        throw conflict(
          'device.none',
          'You have no phone that receives push. Turn on notifications on a phone first.'
        );
      }
      return pushes.request(targets.map((target) => testPushOf(target, lang, pushes.product)));
    },
  };
}
