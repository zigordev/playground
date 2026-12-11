import { createEnvelope, type Database, type HandleContext } from '@zigordev/events';
import {
  emailFailed,
  emailSent,
  type PushFailureReason,
  pushFailed,
  pushSent,
} from '@zigordev/notifications-events';
import { createLogger } from '@zigordev/otel';
import { captureLogs } from '@zigordev/test/app';
import { describe, expect, it } from 'vitest';
import { notificationOutcomes, notificationTopicsOf } from './notifications.ts';

const topics = notificationTopicsOf('playground-api');
const tx = {} as Database;
const context: HandleContext = {
  tx,
  topic: topics.outcomes,
  partition: 0,
  offset: 0n,
  attempt: 1,
};
const requestId = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const deviceId = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c';
const at = '2026-12-10T10:00:00.000Z';

function consumerWith(forgotten = true) {
  const logs = captureLogs();
  const forgets: [Database, string][] = [];
  const consumer = notificationOutcomes({
    topics,
    logger: createLogger({ service: 'test', destination: logs }),
    forgetDevice: async (given, id) => {
      forgets.push([given, id]);
      return forgotten;
    },
  });
  return { consumer, logs, forgets };
}

function failedPush(reason: PushFailureReason) {
  return createEnvelope(pushFailed, { requestId, deviceId, failedAt: at, attempts: 1, reason });
}

describe('notificationTopicsOf', () => {
  it('names the topics of the app and the one group that reads every outcome', () => {
    expect(notificationTopicsOf('playground-api')).toEqual({
      requests: 'notifications.requests.playground-api',
      outcomes: 'notifications.outcomes.playground-api',
      outcomesGroup: 'playground-api.notification-outcomes',
    });
  });
});

describe('notificationOutcomes', () => {
  it('reads the outcome topic of the app, in a group of its own, for email and push alike', () => {
    const { consumer } = consumerWith();

    expect(consumer.group).toBe('playground-api.notification-outcomes');
    expect(consumer.topics).toEqual(['notifications.outcomes.playground-api']);
    expect(consumer.events.map((event) => event.type)).toEqual([
      'email.sent',
      'email.failed',
      'push.sent',
      'push.failed',
    ]);
  });

  it('logs a sent email as information, and a failed one as a warning with its reason', async () => {
    const { consumer, logs } = consumerWith();

    await consumer.handle(
      createEnvelope(emailSent, { requestId, sentAt: at, attempts: 1 }),
      context
    );
    await consumer.handle(
      createEnvelope(emailFailed, {
        requestId,
        failedAt: at,
        attempts: 1,
        reason: 'rejected',
        smtpCode: 550,
      }),
      context
    );

    expect(logs.find('email.sent')).toEqual([
      expect.objectContaining({ level: 'info', requestId, attempts: 1 }),
    ]);
    expect(logs.find('email.failed')).toEqual([
      expect.objectContaining({
        level: 'warn',
        requestId,
        attempts: 1,
        reason: 'rejected',
        smtpCode: 550,
      }),
    ]);
  });

  it('logs a sent push as information, with its device, and forgets nothing', async () => {
    const { consumer, logs, forgets } = consumerWith();

    await consumer.handle(
      createEnvelope(pushSent, { requestId, deviceId, sentAt: at, attempts: 2 }),
      context
    );

    expect(logs.find('push.sent')).toEqual([
      expect.objectContaining({ level: 'info', requestId, deviceId, attempts: 2 }),
    ]);
    expect(forgets).toEqual([]);
  });

  it.each(['unregistered', 'invalid_token'] as const)(
    'forgets the phone in the same transaction when Firebase calls its token %s',
    async (reason) => {
      const { consumer, logs, forgets } = consumerWith();

      await consumer.handle(failedPush(reason), context);

      expect(forgets).toEqual([[tx, deviceId]]);
      expect(logs.find('push.failed')).toEqual([
        expect.objectContaining({
          level: 'info',
          requestId,
          deviceId,
          attempts: 1,
          reason,
          forgotten: true,
        }),
      ]);
    }
  );

  it('says so when the phone was gone already', async () => {
    const { consumer, logs } = consumerWith(false);

    await consumer.handle(failedPush('unregistered'), context);

    expect(logs.find('push.failed')).toEqual([expect.objectContaining({ forgotten: false })]);
  });

  it.each(['rejected', 'not_configured', 'attempts_exhausted', 'retry_limit_reached'] as const)(
    'keeps the phone and warns when a push fails as %s',
    async (reason) => {
      const { consumer, logs, forgets } = consumerWith();

      await consumer.handle(failedPush(reason), context);

      expect(forgets).toEqual([]);
      expect(logs.find('push.failed')).toEqual([
        expect.objectContaining({ level: 'warn', requestId, deviceId, attempts: 1, reason }),
      ]);
    }
  );
});
