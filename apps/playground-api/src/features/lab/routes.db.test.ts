import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type GoogleStandIn, startGoogleStandIn } from '@zigordev/auth/testing';
import { deadLetterTopicOf, defineConsumer, startEvents } from '@zigordev/events';
import { createTopics } from '@zigordev/events/testing';
import {
  type EmailRequestedEvent,
  emailRequested,
  type PushRequestedEvent,
  pushRequested,
} from '@zigordev/notifications-events';
import { createLogger } from '@zigordev/otel';
import { captureLogs, expectProblem, useApp } from '@zigordev/test/app';
import { uniqueTopic, useKafka } from '@zigordev/test/kafka';
import { useTestDatabase } from '@zigordev/test/postgres';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type App, buildApp } from '../../app.ts';
import { readConfig } from '../../config.ts';
import { hashKey } from '../../plugins/api-keys.ts';
import type { NotificationTopics } from '../../plugins/notifications.ts';
import { runKeyHeader, runStartsPerMinute } from './alerts.ts';
import { labEmailTexts, labRefusedSender } from './email.ts';
import { labUnknownEvent } from './events.ts';
import { labMadeUpToken, labPushTexts } from './push.ts';
import { emailsPerMinute, limitedPerMinute, pushesPerMinute } from './routes.ts';

const appUrl = 'http://playground.localhost';
const owner = 'Grace.Hopper@example.com';
const reader = randomUUID();
const database = useTestDatabase();
const kafka = useKafka();
const logger = createLogger({ service: 'playground-api', destination: captureLogs() });
const topics: NotificationTopics = {
  requests: uniqueTopic('notifications.requests.playground-api'),
  outcomes: uniqueTopic('notifications.outcomes.playground-api'),
  outcomesGroup: uniqueTopic('playground-api.notification-outcomes'),
};
const requested: EmailRequestedEvent[] = [];
const pushes: PushRequestedEvent[] = [];
const setAside: { readonly id: string; readonly type: string }[] = [];
let google: GoogleStandIn;
let pool: pg.Pool;
let stopReading: () => Promise<void>;

beforeAll(async () => {
  google = await startGoogleStandIn();
  await createTopics({ clientId: 'playground-api-lab-test', ...kafka }, [
    topics.requests,
    topics.outcomes,
    deadLetterTopicOf(topics.requests),
    deadLetterTopicOf(topics.outcomes),
  ]);
  pool = new pg.Pool({ connectionString: database.url, max: 2 });
  const reader = startEvents({
    connection: { clientId: 'notifications-api', ...kafka },
    db: drizzle({ client: pool, casing: 'snake_case' }),
    logger: createLogger({ service: 'notifications-api', destination: captureLogs() }),
    relay: false,
    consumers: [
      defineConsumer({
        group: uniqueTopic('notifications-api.requests'),
        topics: [topics.requests],
        events: [emailRequested, pushRequested],
        handle: async (request) => {
          if (request.type === pushRequested.type) {
            pushes.push(request);
          } else {
            requested.push(request);
          }
        },
      }),
      defineConsumer({
        group: uniqueTopic('notifications-api.dead-letters'),
        topics: [deadLetterTopicOf(topics.requests)],
        events: [labUnknownEvent],
        handle: async (event) => {
          setAside.push({ id: event.id, type: event.type });
        },
      }),
    ],
  });
  stopReading = () => reader.stop();
});

afterAll(async () => {
  await stopReading();
  await pool.end();
  await google.close();
});

async function eventually<T>(
  what: string,
  find: () => T | undefined | Promise<T | undefined>
): Promise<T> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const found = await find();
    if (found !== undefined) {
      return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`${what} did not come within 20 seconds`);
}

function build(lab: Readonly<Record<string, string>>): Promise<App> {
  return buildApp({
    config: readConfig({
      OTEL_SERVICE_NAME: 'playground-api',
      DATABASE_URL: database.url,
      API_KEYS: JSON.stringify([
        { name: 'reader', sha256: hashKey(reader), scopes: ['notes:read'] },
      ]),
      AUTH_SECRET: 'a-test-secret-that-is-long-enough-for-better-auth',
      AUTH_URL: appUrl,
      AUTH_GOOGLE_CLIENT_ID: google.clientId,
      AUTH_GOOGLE_CLIENT_SECRET: google.clientSecret,
      AUTH_GOOGLE_STAND_IN_URL: google.url,
      KAFKA_BROKERS: kafka.brokers.join(','),
      KAFKA_USERNAME: kafka.username,
      KAFKA_PASSWORD: kafka.password,
      ...lab,
    }),
    logger,
    notifications: {
      topics: { ...topics, outcomesGroup: uniqueTopic('playground-api.notification-outcomes') },
      relayInterval: 100,
    },
  });
}

const kept = useApp(() => build({ LAB_OWNER_EMAIL: owner }));
const open = useApp(() => build({ LAB_OPEN: 'true' }));

function cookiesOf(response: LightMyRequestResponse): string[] {
  const header = response.headers['set-cookie'];
  return header === undefined ? [] : Array.isArray(header) ? header : [header];
}

async function signInAs(email: string, emailVerified = true): Promise<Record<string, string>> {
  const jar = new Map<string, string>();
  const headers = (): Record<string, string> => ({
    origin: appUrl,
    'x-forwarded-for': `10.2.${randomInt(256)}.${randomInt(1, 255)}`,
    cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
  });
  const keep = (response: LightMyRequestResponse): void => {
    for (const cookie of cookiesOf(response)) {
      const [pair = ''] = cookie.split(';');
      jar.set(pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1));
    }
  };
  google.signInAs({ sub: `google-${randomUUID()}`, email, emailVerified, name: 'Lab Visitor' });
  const start = await kept.app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/social',
    headers: { ...headers(), 'content-type': 'application/json' },
    payload: JSON.stringify({ provider: 'google', callbackURL: '/' }),
  });
  keep(start);
  const atGoogle = await fetch((start.json() as { url: string }).url, { redirect: 'manual' });
  const back = new URL(atGoogle.headers.get('location') ?? '', appUrl);
  keep(
    await kept.app.inject({
      method: 'GET',
      url: `${back.pathname}${back.search}`,
      headers: headers(),
    })
  );
  return headers();
}

function get(app: App, url: string, headers: Record<string, string> = {}) {
  return app.inject({ method: 'GET', url, headers });
}

describe('who reaches the lab', () => {
  it('asks for a session first', async () => {
    expectProblem(await get(kept.app, '/api/v1/lab'), {
      status: 401,
      code: 'auth.unauthenticated',
    });
  });

  it('answers 404 to an API key, and to an account that is not the owner', async () => {
    const stranger = await signInAs('ada@example.com');

    expectProblem(await get(kept.app, '/api/v1/lab', { authorization: `Bearer ${reader}` }), {
      status: 404,
      code: 'lab.not_found',
    });
    expectProblem(await get(kept.app, '/api/v1/lab', stranger), {
      status: 404,
      code: 'lab.not_found',
    });
    expectProblem(await get(kept.app, '/api/v1/lab/flags', stranger), {
      status: 404,
      code: 'lab.not_found',
    });
  });

  it("opens to the owner's account, whatever the case of the address, with the ways to sign in", async () => {
    const response = await get(kept.app, '/api/v1/lab', await signInAs(owner.toLowerCase()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ access: 'owner', signIn: ['email', 'passkey', 'google'] });
  });

  it('opens to every verified account when the lab is open, as on the laptop', async () => {
    const response = await get(open.app, '/api/v1/lab', await signInAs('ada@example.com'));

    expect(response.json()).toMatchObject({ access: 'open' });
  });

  it('stays shut to an address that is not verified, even when the lab is open', async () => {
    const unverified = await signInAs('katherine@example.com', false);
    const me = await get(open.app, '/api/v1/me', unverified);

    expect(me.json()).toMatchObject({ emailVerified: false });
    expectProblem(await get(open.app, '/api/v1/lab', unverified), {
      status: 404,
      code: 'lab.not_found',
    });
  });
});

describe('the flags of the lab', () => {
  it("lists every flag of the API's file, with its answer and its removal date", async () => {
    const file = JSON.parse(readFileSync(new URL('../../../flags.json', import.meta.url), 'utf8'));
    const response = await get(open.app, '/api/v1/lab/flags', await signInAs('ada@example.com'));
    const { flags } = response.json() as { flags: { key: string; removeBy: string | null }[] };

    expect(response.statusCode).toBe(200);
    expect(flags.map((flag) => flag.key)).toEqual(Object.keys(file.flags).sort());
    expect(flags.every((flag) => /^\d{4}-\d{2}-\d{2}$/.test(flag.removeBy ?? ''))).toBe(true);
  });
});

describe('the rate limit of the lab', () => {
  it(`answers ${limitedPerMinute} times a minute, then 429 with Retry-After, for each person`, async () => {
    const grace = await signInAs(owner);
    const answers = [];
    for (let call = 0; call <= limitedPerMinute; call += 1) {
      answers.push(await get(kept.app, '/api/v1/lab/limited', grace));
    }
    const refused = answers.at(-1);

    expect(answers.slice(0, limitedPerMinute).map((answer) => answer.statusCode)).toEqual(
      Array(limitedPerMinute).fill(200)
    );
    expect(answers[0]?.json()).toMatchObject({ answeredAt: expect.any(String) });
    expectProblem(refused as LightMyRequestResponse, {
      status: 429,
      code: 'request.rate_limited',
    });
    expect(Number(refused?.headers['retry-after'])).toBeGreaterThan(50);
  });

  it('answers a stranger 404 before it counts anything', async () => {
    const stranger = await signInAs('lin@example.com');
    const answers = [];
    for (let call = 0; call <= limitedPerMinute + 1; call += 1) {
      answers.push((await get(kept.app, '/api/v1/lab/limited', stranger)).statusCode);
    }

    expect(answers.every((status) => status === 404)).toBe(true);
  });
});

describe('the test email of the lab', () => {
  function send(headers: Record<string, string>, app: App = kept.app) {
    return app.inject({ method: 'POST', url: '/api/v1/lab/email', headers });
  }

  it("asks the notifications service for one email to the owner's address, in the owner's language", async () => {
    const grace = await signInAs(owner);

    const response = await send({ ...grace, 'accept-language': 'es-ES,es;q=0.9' });

    expect(response.statusCode).toBe(202);
    const { requestId, traceId } = response.json() as { requestId: string; traceId: null };
    expect(traceId).toBeNull();
    const request = await eventually('the lab email', () =>
      requested.find((event) => event.id === requestId)
    );
    expect(request.data.to.email.toLowerCase()).toBe(owner.toLowerCase());
    expect(request.data).toMatchObject({
      to: { name: 'Lab Visitor' },
      subject: labEmailTexts.es.subject.replace('{{product}}', 'Playground'),
      tags: { template: 'lab-email', locale: 'es' },
    });
  });

  it(`answers ${emailsPerMinute} time a minute for each person, then 429 with Retry-After`, async () => {
    const mary = await signInAs('mary@example.com');

    expect((await send(mary, open.app)).statusCode).toBe(202);
    const refused = await send(mary, open.app);

    expectProblem(refused, { status: 429, code: 'request.rate_limited' });
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(50);
  });

  it('sends nothing for a stranger, who gets 404', async () => {
    const stranger = await signInAs('dorothy@example.com');

    expectProblem(await send(stranger), { status: 404, code: 'lab.not_found' });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(requested.filter((event) => event.data.to.email === 'dorothy@example.com')).toHaveLength(
      0
    );
  });
});

describe('the test push of the lab', () => {
  function send(headers: Record<string, string>, app: App = kept.app) {
    return app.inject({ method: 'POST', url: '/api/v1/lab/push', headers });
  }

  async function addPhone(headers: Record<string, string>): Promise<{ id: string; token: string }> {
    const token = `lab-test-phone-${randomUUID()}`;
    const response = await kept.app.inject({
      method: 'POST',
      url: '/api/v1/devices',
      headers: { ...headers, 'content-type': 'application/json' },
      payload: JSON.stringify({ platform: 'android', token }),
    });
    expect(response.statusCode).toBe(201);
    return { id: (response.json() as { id: string }).id, token };
  }

  it("asks the notifications service for one push to each of the owner's phones, in the owner's language", async () => {
    const grace = await signInAs(owner);
    const phones = [await addPhone(grace), await addPhone(grace)];

    const response = await send({ ...grace, 'accept-language': 'es-ES,es;q=0.9' });

    expect(response.statusCode).toBe(202);
    const answer = response.json() as {
      requests: { requestId: string; deviceId: string }[];
      traceId: null;
    };
    expect(answer.traceId).toBeNull();
    expect(answer.requests.map((push) => push.deviceId)).toEqual(phones.map((phone) => phone.id));
    for (const [index, phone] of phones.entries()) {
      const push = await eventually('the lab push', () =>
        pushes.find((event) => event.id === answer.requests[index]?.requestId)
      );
      expect(push.data).toEqual({
        device: { id: phone.id, platform: 'android', token: phone.token },
        title: labPushTexts.es.title,
        body: labPushTexts.es.body.replace('{{product}}', 'Playground'),
        data: {},
        tags: { template: 'lab-push', locale: 'es' },
      });
    }
  });

  it('answers 409 to a person with no phone, and sends nothing', async () => {
    const before = pushes.length;

    expectProblem(await send(await signInAs('hedy@example.com'), open.app), {
      status: 409,
      code: 'device.none',
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(pushes.length).toBe(before);
  });

  it(`answers ${pushesPerMinute} time a minute for each person, then 429 with Retry-After`, async () => {
    const radia = await signInAs('radia@example.com');
    await addPhone(radia);

    expect((await send(radia, open.app)).statusCode).toBe(202);
    const refused = await send(radia, open.app);

    expectProblem(refused, { status: 429, code: 'request.rate_limited' });
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(50);
  });

  it('sends nothing for a stranger, who gets 404', async () => {
    const stranger = await signInAs('joan@example.com');
    const phone = await addPhone(stranger);

    expectProblem(await send(stranger), { status: 404, code: 'lab.not_found' });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(pushes.filter((event) => event.data.device.id === phone.id)).toHaveLength(0);
  });
});

describe('the alert cards of the lab', () => {
  type RunAnswer = { kind: string; startedAt: string; endsAt: string; sent: number };

  function alerts(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    headers: Record<string, string>,
    app: App = kept.app
  ) {
    return app.inject({ method, url: `/api/v1/lab/alerts${path}`, headers });
  }

  async function runsOf(headers: Record<string, string>): Promise<RunAnswer[]> {
    return ((await alerts('GET', '', headers)).json() as { runs: RunAnswer[] }).runs;
  }

  beforeAll(async () => {
    await kept.app.listen({ port: 0, host: '127.0.0.1' });
  });

  it('starts a run of failing requests that the API sends to itself, lists it, and stops it', async () => {
    const grace = await signInAs(owner);
    expect(await runsOf(grace)).toEqual([]);

    const response = await alerts('POST', '/errors', grace);

    expect(response.statusCode).toBe(202);
    const run = response.json() as RunAnswer;
    expect(run).toMatchObject({ kind: 'errors', sent: 0 });
    expect(Date.parse(run.endsAt) - Date.parse(run.startedAt)).toBe(470_000);
    const counted = await eventually('a failed request of the run', async () => {
      const [listed] = await runsOf(grace);
      return listed !== undefined && listed.sent > 0 ? listed : undefined;
    });
    expect(counted).toMatchObject({ kind: 'errors', startedAt: run.startedAt });

    const stopped = await alerts('DELETE', '/errors', grace);

    expect(stopped.statusCode).toBe(204);
    expect(await runsOf(grace)).toEqual([]);
  });

  it('starts a run of slow requests, whose first one answers after 1.5 seconds', async () => {
    const grace = await signInAs(owner);
    const started = Date.now();

    expect((await alerts('POST', '/slow', grace)).statusCode).toBe(202);
    await eventually('a slow request of the run', async () => {
      const [listed] = await runsOf(grace);
      return listed !== undefined && listed.sent > 0 ? listed : undefined;
    });

    expect(Date.now() - started).toBeGreaterThanOrEqual(1500);
    expect((await alerts('DELETE', '/slow', grace)).statusCode).toBe(204);
  });

  it("answers a run's request only to the run's own key, and anyone else 404 without asking for a session", async () => {
    expectProblem(
      await kept.app.inject({ method: 'GET', url: '/api/v1/lab/alerts/errors/request' }),
      {
        status: 404,
        code: 'lab.not_found',
      }
    );
    expectProblem(
      await kept.app.inject({
        method: 'GET',
        url: '/api/v1/lab/alerts/slow/request',
        headers: { [runKeyHeader]: 'a-key-the-lab-never-gave' },
      }),
      { status: 404, code: 'lab.not_found' }
    );
  });

  it('asks the notifications service for an email from a sender it refuses', async () => {
    const grace = await signInAs(owner);
    const before = requested.length;

    expect((await alerts('POST', '/email', grace)).statusCode).toBe(202);
    const request = await eventually('the refused email', () =>
      requested.slice(before).find((event) => event.data.from?.email === labRefusedSender)
    );

    expect(request.data.to.email.toLowerCase()).toBe(owner.toLowerCase());
    expect(request.data.tags).toMatchObject({ template: 'lab-refused-email' });
  });

  it('asks the notifications service for a push to an iPhone that does not exist', async () => {
    const grace = await signInAs(owner);
    const before = pushes.length;

    expect((await alerts('POST', '/push', grace)).statusCode).toBe(202);
    const push = await eventually('the failing push', () =>
      pushes.slice(before).find((event) => event.data.tags.template === 'lab-failing-push')
    );

    expect(push.data.device).toMatchObject({ platform: 'ios', token: labMadeUpToken });
    expect(push.data.tags).toMatchObject({ locale: 'en' });
  });

  it('sends an event the notifications service does not know, which its reader sets aside', async () => {
    const grace = await signInAs(owner);
    const before = setAside.length;

    expect((await alerts('POST', '/dead-letter', grace)).statusCode).toBe(202);
    const event = await eventually('the event set aside', () => setAside.slice(before).at(0));

    expect(event.type).toBe(labUnknownEvent.type);
  });

  it(`lets each person start ${runStartsPerMinute} runs a minute, then answers 429`, async () => {
    const katherine = await signInAs('katherine.j@example.com');
    const answers = [];
    for (let call = 0; call <= runStartsPerMinute; call += 1) {
      answers.push((await alerts('POST', '/errors', katherine, open.app)).statusCode);
    }

    expect(answers).toEqual([...Array(runStartsPerMinute).fill(202), 429]);
    expect((await alerts('DELETE', '/errors', katherine, open.app)).statusCode).toBe(204);
  });

  it('answers a kind it does not know with 400 to the owner, and 404 to a stranger', async () => {
    const grace = await signInAs(owner);
    const stranger = await signInAs('annie@example.com');

    expectProblem(await alerts('POST', '/outage', grace), {
      status: 400,
      code: 'request.invalid',
    });
    for (const [method, path] of [
      ['GET', ''],
      ['POST', '/errors'],
      ['DELETE', '/errors'],
      ['POST', '/outage'],
    ] as const) {
      expectProblem(await alerts(method, path, stranger), { status: 404, code: 'lab.not_found' });
    }
    expect(await runsOf(grace)).toEqual([]);
  });
});
