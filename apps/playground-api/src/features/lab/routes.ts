import { trace } from '@opentelemetry/api';
import {
  type ApiPlugin,
  conflict,
  limitEachCaller,
  notFound,
  problemResponses,
} from '@zigordev/api';
import type { AuthMethod, AuthUser } from '@zigordev/auth';
import { addToOutbox } from '@zigordev/events';
import type { Flags } from '@zigordev/flags';
import { emailRequested, pushRequested } from '@zigordev/notifications-events';
import type { FastifyRequest } from 'fastify';
import { recipientOf } from '../../plugins/emails.ts';
import { languageFrom } from '../../plugins/sign-in.ts';
import { type Database, devicesRepository } from '../devices/repository.ts';
import { type LabAccess, type LabSettings, labAccessOf } from './access.ts';
import { labAlerts, selfRequestPath } from './alerts.ts';
import { labEmailOf, labEmailTemplate, traceIdOf } from './email.ts';
import { flagsOf } from './flags.ts';
import { labPushOf, labPushTemplate } from './push.ts';
import { createRuns } from './runs.ts';
import {
  labEmailSchema,
  labFlagsSchema,
  labLimitedSchema,
  labPushSchema,
  labSchema,
} from './schemas.ts';

export interface LabOptions {
  readonly settings: LabSettings;
  readonly signIn: readonly AuthMethod[];
  readonly flags: Flags['client'];
  readonly flagsFile: string;
  readonly db: Database;
  readonly requestsTopic: string;
  readonly product: string;
}

interface Visitor {
  readonly user: AuthUser;
  readonly access: LabAccess;
}

export const limitedPerMinute = 3;
export const emailsPerMinute = 1;
export const pushesPerMinute = 1;

export const lab: ApiPlugin<LabOptions> = async (app, options) => {
  const accessOf = labAccessOf(options.settings);
  const tags = ['lab'];

  function visitorOf(request: FastifyRequest): Visitor {
    const user = request.user;
    const access = accessOf(user);
    if (!user || access === undefined) {
      throw notFound('lab.not_found', 'There is no lab here.');
    }
    return { user, access };
  }

  const selfRequest = `${app.prefix}/alerts${selfRequestPath}`;
  app.addHook('preValidation', async (request) => {
    if (request.routeOptions.url !== selfRequest) {
      visitorOf(request);
    }
  });

  const runs = createRuns({
    onStart: (run) =>
      app.log.info({ event: 'lab.run_started', kind: run.kind, endsAt: run.endsAt.toISOString() }),
    onEnd: (run, end) =>
      app.log.info({ event: 'lab.run_ended', kind: run.kind, end, sent: run.sent }),
    onFailure: (kind, error) => app.log.warn({ event: 'lab.run_failed', kind, error }),
  });
  app.addHook('onClose', async () => runs.close());
  await app.register(labAlerts, {
    prefix: '/alerts',
    runs,
    userOf: (request) => visitorOf(request).user,
    db: options.db,
    requestsTopic: options.requestsTopic,
    product: options.product,
  });

  app.get(
    '',
    {
      schema: {
        summary: 'Open the lab',
        description:
          "Says whether the lab is yours, and why: open to every verified account on the laptop, or kept for the owner's account. Anyone else gets 404, as if there were no lab.",
        tags,
        operationId: 'openLab',
        response: { 200: labSchema, ...problemResponses(401, 404) },
      },
    },
    async (request) => ({ access: visitorOf(request).access, signIn: [...options.signIn] })
  );

  app.get(
    '/flags',
    {
      schema: {
        summary: 'Say what each flag answers you',
        description:
          "Lists every flag in the API's flags file, sorted by name, with what it answers the person who asks and the day by which it must be gone.",
        tags,
        operationId: 'listLabFlags',
        response: { 200: labFlagsSchema, ...problemResponses(401, 404) },
      },
    },
    async (request) => ({
      flags: await flagsOf(options.flags, options.flagsFile, {
        targetingKey: visitorOf(request).user.id,
      }),
    })
  );

  app.get(
    '/limited',
    {
      preHandler: limitEachCaller(app, { max: limitedPerMinute, windowMs: 60_000 }),
      schema: {
        summary: 'Count a request against a small rate limit',
        description: `Answers ${limitedPerMinute} times a minute for each person, and 429 with Retry-After after that, so the lab can show a refusal.`,
        tags,
        operationId: 'tryLabRateLimit',
        response: { 200: labLimitedSchema, ...problemResponses(401, 404, 429) },
      },
    },
    async () => ({ answeredAt: new Date().toISOString() })
  );

  app.post(
    '/email',
    {
      preHandler: limitEachCaller(app, { max: emailsPerMinute, windowMs: 60_000 }),
      schema: {
        summary: 'Send yourself a test email',
        description:
          'Asks the notifications service, over Kafka, to send one email to the address of the person who is signed in, in the language that Accept-Language names, or English. A person may ask once a minute. The answer comes before the email, with the id of its request and the id of the trace that follows it from the API through Kafka to the notifications service.',
        tags,
        operationId: 'sendLabEmail',
        response: { 202: labEmailSchema, ...problemResponses(401, 404, 429) },
      },
    },
    async (request, reply) => {
      const { user } = visitorOf(request);
      const lang = languageFrom(request.headers['accept-language']);
      const email = await addToOutbox(options.db, {
        topic: options.requestsTopic,
        event: emailRequested,
        data: labEmailOf(recipientOf(user.email, user.name), lang, options.product),
      });
      request.log.info({
        event: 'email.requested',
        requestId: email.id,
        template: labEmailTemplate,
      });
      return reply
        .code(202)
        .send({ requestId: email.id, traceId: traceIdOf(trace.getActiveSpan()) });
    }
  );

  app.post(
    '/push',
    {
      preHandler: limitEachCaller(app, { max: pushesPerMinute, windowMs: 60_000 }),
      schema: {
        summary: 'Send a test push to your phones',
        description:
          'Asks the notifications service, over Kafka, to send one push to each phone where the person who is signed in turned on notifications, in the language that Accept-Language names, or English. A person may ask once a minute, and a person with no phone gets 409. The answer comes before the push, with the id of each request and the id of the trace that follows them from the API through Kafka to the notifications service.',
        tags,
        operationId: 'sendLabPush',
        response: { 202: labPushSchema, ...problemResponses(401, 404, 409, 429) },
      },
    },
    async (request, reply) => {
      const { user } = visitorOf(request);
      const lang = languageFrom(request.headers['accept-language']);
      const targets = await devicesRepository(options.db).targetsOf(user.id);
      if (targets.length === 0) {
        throw conflict(
          'device.none',
          'You have no phone that receives push. Turn on notifications on a phone first.'
        );
      }
      const requests = await options.db.transaction(async (tx) => {
        const requested: { requestId: string; deviceId: string }[] = [];
        for (const target of targets) {
          const push = await addToOutbox(tx, {
            topic: options.requestsTopic,
            event: pushRequested,
            data: labPushOf(target, lang, options.product),
          });
          requested.push({ requestId: push.id, deviceId: target.id });
        }
        return requested;
      });
      for (const { requestId, deviceId } of requests) {
        request.log.info({
          event: 'push.requested',
          requestId,
          deviceId,
          template: labPushTemplate,
        });
      }
      return reply.code(202).send({ requests, traceId: traceIdOf(trace.getActiveSpan()) });
    }
  );
};
