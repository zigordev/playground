import { setTimeout as sleep } from 'node:timers/promises';
import { type ApiPlugin, limitEachCaller, notFound, problemResponses } from '@zigordev/api';
import type { AuthUser } from '@zigordev/auth';
import { addToOutbox, type Database } from '@zigordev/events';
import { emailRequested, pushRequested } from '@zigordev/notifications-events';
import type { FastifyRequest } from 'fastify';
import * as z from 'zod';
import { recipientOf } from '../../plugins/emails.ts';
import { languageFrom } from '../../plugins/sign-in.ts';
import { labRefusedEmailOf, labRefusedEmailTemplate } from './email.ts';
import { labUnknownEvent } from './events.ts';
import { labFailingPushOf, labFailingPushTemplate } from './push.ts';
import type { Act, Run, RunKind, Runs } from './runs.ts';
import {
  labRunParams,
  labRunSchema,
  labRunsSchema,
  labSelfRequestParams,
  labSlowAnswerSchema,
} from './schemas.ts';

export const runKeyHeader = 'x-lab-run';
export const selfRequestPath = '/:kind/request';
export const slowAnswerMs = 1500;
export const runStartsPerMinute = 6;

export interface LabAlertsOptions {
  readonly runs: Runs;
  readonly userOf: (request: FastifyRequest) => AuthUser;
  readonly db: Database;
  readonly requestsTopic: string;
  readonly product: string;
}

function answerOf(run: Run) {
  return {
    kind: run.kind,
    startedAt: run.startedAt.toISOString(),
    endsAt: run.endsAt.toISOString(),
    sent: run.sent,
  };
}

function keyOf(request: FastifyRequest): string | undefined {
  const key = request.headers[runKeyHeader];
  return typeof key === 'string' ? key : undefined;
}

export const labAlerts: ApiPlugin<LabAlertsOptions> = async (app, options) => {
  const { runs } = options;
  const tags = ['lab'];

  function selfRequest(kind: 'errors' | 'slow', wanted: number): Act {
    return async (key) => {
      const address = app.server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('The API listens on no port, so it cannot call itself');
      }
      const response = await fetch(
        `http://127.0.0.1:${address.port}${app.prefix}/${kind}/request`,
        { headers: { [runKeyHeader]: key }, signal: AbortSignal.timeout(slowAnswerMs + 5000) }
      );
      await response.body?.cancel();
      return response.status === wanted;
    };
  }

  function workOf(kind: RunKind, request: FastifyRequest): Act {
    switch (kind) {
      case 'errors':
        return selfRequest('errors', 500);
      case 'slow':
        return selfRequest('slow', 200);
      case 'email': {
        const user = options.userOf(request);
        const to = recipientOf(user.email, user.name);
        const lang = languageFrom(request.headers['accept-language']);
        return async () => {
          const email = await addToOutbox(options.db, {
            topic: options.requestsTopic,
            event: emailRequested,
            data: labRefusedEmailOf(to, lang, options.product),
          });
          app.log.info({
            event: 'email.requested',
            requestId: email.id,
            template: labRefusedEmailTemplate,
          });
          return true;
        };
      }
      case 'dead-letter':
        return async () => {
          const unknown = await addToOutbox(options.db, {
            topic: options.requestsTopic,
            event: labUnknownEvent,
            data: { askedAt: new Date().toISOString() },
          });
          app.log.info({ event: 'lab.unknown_event_sent', eventId: unknown.id });
          return true;
        };
      case 'push': {
        const lang = languageFrom(request.headers['accept-language']);
        return async () => {
          const data = labFailingPushOf(lang, options.product);
          const push = await addToOutbox(options.db, {
            topic: options.requestsTopic,
            event: pushRequested,
            data,
          });
          app.log.info({
            event: 'push.requested',
            requestId: push.id,
            deviceId: data.device.id,
            template: labFailingPushTemplate,
          });
          return true;
        };
      }
    }
  }

  app.get(
    '',
    {
      schema: {
        summary: 'List the alert runs going on',
        description:
          'Lists the runs that the alert cards started and that have not ended yet, with when each sends its last request.',
        tags,
        operationId: 'listLabRuns',
        response: { 200: labRunsSchema, ...problemResponses(401, 404) },
      },
    },
    async () => ({ runs: runs.list().map(answerOf) })
  );

  app.post(
    '/:kind',
    {
      preHandler: limitEachCaller(app, { max: runStartsPerMinute, windowMs: 60_000 }),
      schema: {
        summary: 'Start an alert run',
        description:
          'Starts a run that fires a real alert through its real rule, and answers before the run ends. errors: the API sends itself a request every 10 seconds for about 8 minutes, and each fails with a server error. slow: the same for about 15 minutes, and each takes 1.5 seconds. email: one email from a sender the notifications service refuses, so it fails for good without being sent. dead-letter: one event of a type the notifications service does not know, which it sets aside in its dead-letter topic. push: one push to an iPhone that does not exist, which the notifications service fails for good as not_configured without sending it, because it cannot reach an iPhone yet. A run of a kind that is going on already is answered as it is, not started again.',
        tags,
        operationId: 'startLabRun',
        params: labRunParams,
        response: { 202: labRunSchema, ...problemResponses(400, 401, 404, 429) },
      },
    },
    async (request, reply) => {
      const { kind } = request.params;
      return reply.code(202).send(answerOf(runs.start(kind, workOf(kind, request))));
    }
  );

  app.delete(
    '/:kind',
    {
      schema: {
        summary: 'Stop an alert run',
        description:
          'Stops the run of that kind, if one is going on. Its alert still clears only when its rule no longer sees the requests.',
        tags,
        operationId: 'stopLabRun',
        params: labRunParams,
        response: {
          204: z.null().describe('No run of that kind is going on any more.'),
          ...problemResponses(400, 401, 404),
        },
      },
    },
    async (request, reply) => {
      runs.stop(request.params.kind);
      return reply.code(204).send(null);
    }
  );

  app.get(
    selfRequestPath,
    {
      config: { public: true },
      schema: {
        summary: 'Answer a request of an alert run',
        description: `Answers only the API's own requests during a run, which name the run's one-time key in ${runKeyHeader}. errors: fails with a server error. slow: answers after 1.5 seconds. Anyone else gets 404.`,
        tags,
        operationId: 'answerLabRun',
        params: labSelfRequestParams,
        response: { 200: labSlowAnswerSchema, ...problemResponses(400, 404, 500) },
      },
    },
    async (request) => {
      const { kind } = request.params;
      if (!runs.holds(kind, keyOf(request))) {
        throw notFound('lab.not_found', 'There is no lab here.');
      }
      if (kind === 'errors') {
        throw new Error('A server error that the lab asked for');
      }
      await sleep(slowAnswerMs);
      return { answeredAt: new Date().toISOString() };
    }
  );
};
