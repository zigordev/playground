import { type ConsumerDefinition, type Database, defineConsumer } from '@zigordev/events';
import {
  isDeviceGone,
  outcomeEvents,
  outcomeTopicOf,
  pushOutcomeEvents,
  requestTopicOf,
} from '@zigordev/notifications-events';
import type { Logger } from '@zigordev/otel';

export interface NotificationTopics {
  readonly requests: string;
  readonly outcomes: string;
  readonly outcomesGroup: string;
}

export function notificationTopicsOf(app: string): NotificationTopics {
  return {
    requests: requestTopicOf(app),
    outcomes: outcomeTopicOf(app),
    outcomesGroup: `${app}.notification-outcomes`,
  };
}

export type ForgetDevice = (tx: Database, deviceId: string) => Promise<boolean>;

export interface NotificationOutcomesOptions {
  readonly topics: NotificationTopics;
  readonly logger: Logger;
  readonly forgetDevice: ForgetDevice;
}

export function notificationOutcomes(options: NotificationOutcomesOptions): ConsumerDefinition {
  const { topics, logger, forgetDevice } = options;
  return defineConsumer({
    group: topics.outcomesGroup,
    topics: [topics.outcomes],
    events: [...outcomeEvents, ...pushOutcomeEvents],
    handle: async (event, { tx }) => {
      switch (event.type) {
        case 'email.sent':
          logger.info({
            event: 'email.sent',
            requestId: event.data.requestId,
            attempts: event.data.attempts,
          });
          return;
        case 'email.failed':
          logger.warn({
            event: 'email.failed',
            requestId: event.data.requestId,
            attempts: event.data.attempts,
            reason: event.data.reason,
            smtpCode: event.data.smtpCode,
          });
          return;
        case 'push.sent':
          logger.info({
            event: 'push.sent',
            requestId: event.data.requestId,
            deviceId: event.data.deviceId,
            attempts: event.data.attempts,
          });
          return;
        case 'push.failed': {
          const { requestId, deviceId, attempts, reason } = event.data;
          if (!isDeviceGone(reason)) {
            logger.warn({ event: 'push.failed', requestId, deviceId, attempts, reason });
            return;
          }
          const forgotten = await forgetDevice(tx, deviceId);
          logger.info({ event: 'push.failed', requestId, deviceId, attempts, reason, forgotten });
          return;
        }
      }
    },
  });
}
