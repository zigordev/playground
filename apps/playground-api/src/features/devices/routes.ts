import { type ApiPlugin, forbidden, limitEachCaller, problemResponses } from '@zigordev/api';
import { addToOutbox } from '@zigordev/events';
import { pushRequested } from '@zigordev/notifications-events';
import type { FastifyRequest } from 'fastify';
import * as z from 'zod';
import { languageFrom } from '../../plugins/sign-in.ts';
import { type Database, devicesRepository } from './repository.ts';
import { deviceParams, deviceSchema, registerDeviceBody, testPushSchema } from './schemas.ts';
import { devicesService, type RequestedPush, type RequestPushes } from './service.ts';

export interface DevicesOptions {
  readonly db: Database;
  readonly requestsTopic: string;
  readonly product: string;
}

const testPushWindowMs = 60_000;

function requestPushesThrough(db: Database, topic: string): RequestPushes {
  return (requests) =>
    db.transaction(async (tx) => {
      const requested: RequestedPush[] = [];
      for (const data of requests) {
        const request = await addToOutbox(tx, { topic, event: pushRequested, data });
        requested.push({ requestId: request.id, deviceId: data.device.id });
      }
      return requested;
    });
}

function ownerOf(request: FastifyRequest): string {
  if (!request.user) {
    throw forbidden('This route answers a signed-in person, not an API key.');
  }
  return request.user.id;
}

export const devices: ApiPlugin<DevicesOptions> = async (app, options) => {
  const service = devicesService(devicesRepository(options.db), {
    product: options.product,
    request: requestPushesThrough(options.db, options.requestsTopic),
  });
  const tags = ['devices'];

  app.post(
    '',
    {
      schema: {
        summary: 'Register a phone for push',
        description:
          "Keeps the phone's push token for the person who is signed in, so the product can send them push messages. A token already known moves to this person, and answers 200 with the device it has.",
        tags,
        operationId: 'registerDevice',
        body: registerDeviceBody,
        response: { 200: deviceSchema, 201: deviceSchema, ...problemResponses(400, 401, 403) },
      },
    },
    async (request, reply) => {
      const { device, created } = await service.register(request.body, ownerOf(request));
      request.log.info({ event: 'device.registered', deviceId: device.id, created });
      return reply
        .code(created ? 201 : 200)
        .header('location', `/api/v1/devices/${device.id}`)
        .send(device);
    }
  );

  app.post(
    '/test-push',
    {
      preHandler: limitEachCaller(app, { max: 1, windowMs: testPushWindowMs }),
      schema: {
        summary: 'Send a test push to your phones',
        description:
          "Asks the notifications service to send one push to each phone of the person who is signed in, in the language that Accept-Language names, or English. A person may ask once a minute. The answer comes before the push: a phone shows it within seconds, and the outcome reaches only the API's log.",
        tags,
        operationId: 'sendTestPush',
        response: { 202: testPushSchema, ...problemResponses(401, 403, 409, 429) },
      },
    },
    async (request, reply) => {
      const requested = await service.sendTestPush(
        ownerOf(request),
        languageFrom(request.headers['accept-language'])
      );
      for (const { requestId, deviceId } of requested) {
        request.log.info({ event: 'push.requested', requestId, deviceId, template: 'test-push' });
      }
      return reply.code(202).send({ devices: requested.length });
    }
  );

  app.delete(
    '/:deviceId',
    {
      schema: {
        summary: 'Stop push to a phone',
        description:
          'Forgets a phone of the person who is signed in, as when they sign out on it. Any other device answers 404.',
        tags,
        operationId: 'removeDevice',
        params: deviceParams,
        response: {
          204: z.null().describe('The device is forgotten.'),
          ...problemResponses(400, 401, 403, 404),
        },
      },
    },
    async (request, reply) => {
      await service.remove(request.params.deviceId, ownerOf(request));
      request.log.info({ event: 'device.removed', deviceId: request.params.deviceId });
      return reply.code(204).send(null);
    }
  );
};
