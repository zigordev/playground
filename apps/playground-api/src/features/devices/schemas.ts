import { deviceSchema as pushDeviceSchema } from '@zigordev/notifications-events';
import * as z from 'zod';
import { devicePlatforms } from '../../db/schema.ts';

export const deviceSchema = z.object({
  id: z.uuid(),
  platform: z.enum(devicePlatforms),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Device = z.output<typeof deviceSchema>;

export const deviceParams = z.strictObject({ deviceId: z.uuid() });

export const registerDeviceBody = z.strictObject({
  token: pushDeviceSchema.shape.token,
  platform: z.enum(devicePlatforms),
});

export const testPushSchema = z.object({
  devices: z.int().min(1).describe('How many phones the test goes to'),
});

export type RegisterDevice = z.output<typeof registerDeviceBody>;
