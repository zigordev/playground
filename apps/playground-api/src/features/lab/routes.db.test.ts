import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type GoogleStandIn, startGoogleStandIn } from '@zigordev/auth/testing';
import { deadLetterTopicOf, defineConsumer, startEvents } from '@zigordev/events';
import { createTopics } from '@zigordev/events/testing';
import { type EmailRequestedEvent, emailRequested } from '@zigordev/notifications-events';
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
import { labEmailTexts } from './email.ts';
import { emailsPerMinute, limitedPerMinute } from './routes.ts';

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
        events: [emailRequested],
        handle: async (request) => {
          requested.push(request);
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

async function eventually<T>(what: string, find: () => T | undefined): Promise<T> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const found = find();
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
