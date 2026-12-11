import { randomInt, randomUUID } from 'node:crypto';
import {
  createSoftwarePasskey,
  type GoogleStandIn,
  type PasskeyCreationOptions,
  type PasskeyRequestOptions,
  startGoogleStandIn,
  totpCode,
} from '@zigordev/auth/testing';
import {
  addToOutbox,
  type Database,
  deadLetterTopicOf,
  defineConsumer,
  startEvents,
} from '@zigordev/events';
import { createTopics } from '@zigordev/events/testing';
import {
  type EmailRequestedEvent,
  emailFailed,
  emailRequested,
  emailSent,
  type PushRequestedEvent,
  pushFailed,
  pushRequested,
  pushSent,
} from '@zigordev/notifications-events';
import { createLogger, type Logger } from '@zigordev/otel';
import { captureLogs, expectProblem, type LogLine, useApp } from '@zigordev/test/app';
import { uniqueTopic, useKafka } from '@zigordev/test/kafka';
import { useTestDatabase } from '@zigordev/test/postgres';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.ts';
import { readConfig } from '../../config.ts';
import { hashKey } from '../../plugins/api-keys.ts';
import type { NotificationTopics } from '../../plugins/notifications.ts';

const appUrl = 'http://playground.localhost';
const password = 'correct horse battery staple';
const reader = randomUUID();
const refused = '@refused.example.com';
const goneToken = 'fcm-token-gone-';
const database = useTestDatabase();
const kafka = useKafka();
const logs = captureLogs();
const logger = createLogger({ service: 'playground-api', destination: logs });
const topics: NotificationTopics = {
  requests: uniqueTopic('notifications.requests.playground-api'),
  outcomes: uniqueTopic('notifications.outcomes.playground-api'),
  outcomesGroup: uniqueTopic('playground-api.notification-outcomes'),
};
let google: GoogleStandIn;
let pool: pg.Pool;
let notifications: NotificationsStandIn;

interface NotificationsStandIn {
  readonly requests: readonly EmailRequestedEvent[];
  readonly pushes: readonly PushRequestedEvent[];
  stop(): Promise<void>;
}

async function answerPush(tx: Database, request: PushRequestedEvent): Promise<void> {
  const at = new Date().toISOString();
  const deviceId = request.data.device.id;
  if (request.data.device.token.startsWith(goneToken)) {
    await addToOutbox(tx, {
      topic: topics.outcomes,
      event: pushFailed,
      data: { requestId: request.id, deviceId, failedAt: at, attempts: 1, reason: 'unregistered' },
    });
    return;
  }
  await addToOutbox(tx, {
    topic: topics.outcomes,
    event: pushSent,
    data: { requestId: request.id, deviceId, sentAt: at, attempts: 1 },
  });
}

async function answer(tx: Database, request: EmailRequestedEvent): Promise<void> {
  const at = new Date().toISOString();
  if (request.data.to.email.endsWith(refused)) {
    await addToOutbox(tx, {
      topic: topics.outcomes,
      event: emailFailed,
      data: { requestId: request.id, failedAt: at, attempts: 1, reason: 'rejected', smtpCode: 550 },
    });
    return;
  }
  await addToOutbox(tx, {
    topic: topics.outcomes,
    event: emailSent,
    data: { requestId: request.id, sentAt: at, attempts: 1 },
  });
}

function startNotificationsStandIn(db: Database, quiet: Logger): NotificationsStandIn {
  const requests: EmailRequestedEvent[] = [];
  const pushes: PushRequestedEvent[] = [];
  const events = startEvents({
    connection: { clientId: 'notifications-api', ...kafka },
    db,
    logger: quiet,
    relay: false,
    consumers: [
      defineConsumer({
        group: uniqueTopic('notifications-api.requests'),
        topics: [topics.requests],
        events: [emailRequested, pushRequested],
        handle: async (request, { tx }) => {
          if (request.type === 'push.requested') {
            pushes.push(request);
            await answerPush(tx, request);
            return;
          }
          requests.push(request);
          await answer(tx, request);
        },
      }),
    ],
  });
  return { requests, pushes, stop: () => events.stop() };
}

beforeAll(async () => {
  google = await startGoogleStandIn();
  await createTopics({ clientId: 'playground-api-test', ...kafka }, [
    topics.requests,
    topics.outcomes,
    deadLetterTopicOf(topics.requests),
    deadLetterTopicOf(topics.outcomes),
  ]);
  pool = new pg.Pool({ connectionString: database.url, max: 3 });
  notifications = startNotificationsStandIn(
    drizzle({ client: pool, casing: 'snake_case' }),
    createLogger({ service: 'notifications-api', destination: captureLogs() })
  );
});

afterAll(async () => {
  await notifications.stop();
  await pool.end();
  await google.close();
});

const server = useApp(() =>
  buildApp({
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
    }),
    logger,
    notifications: { topics, relayInterval: 100 },
  })
);

class Browser {
  private readonly jar = new Map<string, string>();
  private readonly ip = `10.1.${randomInt(256)}.${randomInt(1, 255)}`;

  headers(): Record<string, string> {
    const cookie = [...this.jar].map(([name, value]) => `${name}=${value}`).join('; ');
    return { origin: appUrl, 'x-forwarded-for': this.ip, ...(cookie === '' ? {} : { cookie }) };
  }

  private keep(response: LightMyRequestResponse): LightMyRequestResponse {
    const header = response.headers['set-cookie'];
    const cookies = header === undefined ? [] : Array.isArray(header) ? header : [header];
    for (const cookie of cookies) {
      const [pair = ''] = cookie.split(';');
      const name = pair.slice(0, pair.indexOf('='));
      const value = pair.slice(pair.indexOf('=') + 1);
      if (value === '' || /max-age=0/i.test(cookie)) {
        this.jar.delete(name);
      } else {
        this.jar.set(name, value);
      }
    }
    return response;
  }

  async get(url: string): Promise<LightMyRequestResponse> {
    const target = new URL(url, appUrl);
    return this.keep(
      await server.app.inject({
        method: 'GET',
        url: `${target.pathname}${target.search}`,
        headers: this.headers(),
      })
    );
  }

  async post(url: string, body: unknown): Promise<LightMyRequestResponse> {
    return this.send('POST', url, body);
  }

  async postEmpty(
    url: string,
    headers: Readonly<Record<string, string>> = {}
  ): Promise<LightMyRequestResponse> {
    return this.keep(
      await server.app.inject({ method: 'POST', url, headers: { ...this.headers(), ...headers } })
    );
  }

  async patch(url: string, body: unknown): Promise<LightMyRequestResponse> {
    return this.send('PATCH', url, body);
  }

  async delete(url: string): Promise<LightMyRequestResponse> {
    return this.keep(await server.app.inject({ method: 'DELETE', url, headers: this.headers() }));
  }

  private async send(
    method: 'POST' | 'PATCH',
    url: string,
    body: unknown
  ): Promise<LightMyRequestResponse> {
    return this.keep(
      await server.app.inject({
        method,
        url,
        headers: { ...this.headers(), 'content-type': 'application/json' },
        payload: JSON.stringify(body),
      })
    );
  }
}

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

function requestFor(template: string, to: string): Promise<EmailRequestedEvent> {
  return eventually(`the ${template} request to ${to}`, () =>
    notifications.requests.findLast(
      (request) => request.data.tags.template === template && request.data.to.email === to
    )
  );
}

function logOf(event: string, requestId: string): Promise<LogLine> {
  return eventually(`the log line ${event} of ${requestId}`, () =>
    logs.find(event).find((line) => line.requestId === requestId)
  );
}

function linkOf(request: EmailRequestedEvent): string {
  const link = request.data.text?.match(/https?:\/\/\S+/)?.[0];
  if (link === undefined) {
    throw new Error(`the ${request.data.tags.template} email carries no link`);
  }
  return link;
}

async function signUp(address: string): Promise<Browser> {
  const browser = new Browser();
  const response = await browser.post('/api/auth/sign-up/email', {
    email: address,
    password,
    name: 'Ada Lovelace',
  });
  expect(response.statusCode).toBe(200);
  await browser.get(linkOf(await requestFor('verify-email', address)));
  return browser;
}

describe('sign-in with email and a password', () => {
  it('sends the verification email to notifications, and its link signs the person in', async () => {
    const browser = await signUp('ada@example.com');

    const me = await browser.get('/api/v1/me');

    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      emailVerified: true,
    });
    const request = await requestFor('verify-email', 'ada@example.com');
    expect(request.data).toMatchObject({
      to: { email: 'ada@example.com', name: 'Ada Lovelace' },
      subject: 'Confirm your email address for Playground',
      tags: { template: 'verify-email', locale: 'en' },
    });
  });

  it('signs in with the password once the address is verified', async () => {
    const browser = new Browser();

    const response = await browser.post('/api/auth/sign-in/email', {
      email: 'ada@example.com',
      password,
    });

    expect(response.statusCode).toBe(200);
    expect((await browser.get('/api/v1/me')).statusCode).toBe(200);
  });

  it('answers 401 to nobody and 403 to an API key on the account route', async () => {
    expectProblem(await new Browser().get('/api/v1/me'), {
      status: 401,
      code: 'auth.unauthenticated',
    });
    const response = await server.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { authorization: `Bearer ${reader}` },
    });
    expectProblem(response, { status: 403, code: 'auth.forbidden' });
  });

  it('sets a new password through the reset email', async () => {
    await signUp('grace@example.com');
    const visitor = new Browser();
    await visitor.post('/api/auth/request-password-reset', {
      email: 'grace@example.com',
      redirectTo: '/reset-password',
    });
    const landing = await visitor.get(
      linkOf(await requestFor('reset-password', 'grace@example.com'))
    );
    const token = new URL(String(landing.headers.location)).searchParams.get('token');

    const reset = await visitor.post('/api/auth/reset-password', {
      newPassword: 'a brand new passphrase for grace',
      token,
    });

    expect(reset.statusCode).toBe(200);
    const fresh = await new Browser().post('/api/auth/sign-in/email', {
      email: 'grace@example.com',
      password: 'a brand new passphrase for grace',
    });
    expect(fresh.statusCode).toBe(200);
  });

  it('tells the owner of an address when someone signs up with it again', async () => {
    await signUp('mary@example.com');

    await new Browser().post('/api/auth/sign-up/email', {
      email: 'mary@example.com',
      password,
      name: 'Someone Else',
    });

    const notice = await requestFor('account-exists', 'mary@example.com');
    expect(notice.data.subject).toBe('Someone tried to sign up to Playground with your address');
  });

  it('sends that notice once in ten minutes, however often someone tries', async () => {
    await signUp('rosalind@example.com');
    const window = 10 * 60 * 1000;
    const left = window - (Date.now() % window);
    if (left < 15_000) {
      await new Promise((resolve) => setTimeout(resolve, left + 100));
    }
    const before = logs.find('email.requested').length;

    for (const name of ['Someone Else', 'Someone Else Again']) {
      await new Browser().post('/api/auth/sign-up/email', {
        email: 'rosalind@example.com',
        password,
        name,
      });
    }
    const saved = await eventually('two notices in the outbox', () => {
      const lines = logs
        .find('email.requested')
        .slice(before)
        .filter((line) => line.template === 'account-exists');
      return lines.length === 2 ? lines : undefined;
    });
    await signUp('marker@example.com');

    expect(saved[0]?.requestId).toBe(saved[1]?.requestId);
    expect(
      notifications.requests.filter(
        (request) =>
          request.data.tags.template === 'account-exists' &&
          request.data.to.email === 'rosalind@example.com'
      )
    ).toHaveLength(1);
  });
});

describe('the mobile app', () => {
  function fromApp(url: string, body: unknown, cookie?: string) {
    return server.app.inject({
      method: 'POST',
      url,
      headers: {
        'expo-origin': 'playground://',
        'content-type': 'application/json',
        'x-forwarded-for': `10.4.${randomInt(256)}.${randomInt(1, 255)}`,
        ...(cookie === undefined ? {} : { cookie }),
      },
      payload: JSON.stringify(body),
    });
  }

  it('signs in and out from its own scheme, which the API trusts', async () => {
    await signUp('ada.mobile@example.com');

    const signIn = await fromApp('/api/auth/sign-in/email', {
      email: 'ada.mobile@example.com',
      password,
    });
    const header = signIn.headers['set-cookie'];
    const cookies = header === undefined ? [] : Array.isArray(header) ? header : [header];
    const session = cookies.find((cookie) => cookie.startsWith('playground.session_token='));
    const signOut = await fromApp('/api/auth/sign-out', {}, session?.split(';')[0]);

    expect(signIn.statusCode).toBe(200);
    expect(session).toBeDefined();
    expect(signOut.statusCode).toBe(200);
  });
});

describe('sign-in with Google', () => {
  it('signs in through the stand-in and creates the account with a verified address', async () => {
    google.signInAs({
      sub: 'google-katherine',
      email: 'katherine@example.com',
      name: 'Katherine Johnson',
    });
    const browser = new Browser();
    const start = await browser.post('/api/auth/sign-in/social', {
      provider: 'google',
      callbackURL: '/',
    });
    const atGoogle = await fetch((start.json() as { url: string }).url, { redirect: 'manual' });

    await browser.get(atGoogle.headers.get('location') ?? '');

    const me = await browser.get('/api/v1/me');
    expect(me.json()).toMatchObject({ email: 'katherine@example.com', emailVerified: true });
  });
});

describe('passkeys', () => {
  it('lets a signed-in person add a passkey, and then sign in with it', async () => {
    const owner = await signUp('hedy@example.com');
    const passkey = createSoftwarePasskey();
    const creation = await owner.get('/api/auth/passkey/generate-register-options');
    const added = await owner.post('/api/auth/passkey/verify-registration', {
      response: passkey.register(creation.json() as PasskeyCreationOptions, appUrl),
      name: 'Laptop',
    });
    expect(added.statusCode).toBe(200);

    const browser = new Browser();
    const options = await browser.get('/api/auth/passkey/generate-authenticate-options');
    const signedIn = await browser.post('/api/auth/passkey/verify-authentication', {
      response: passkey.assert(options.json() as PasskeyRequestOptions, appUrl),
    });

    expect(signedIn.statusCode).toBe(200);
    expect((await browser.get('/api/v1/me')).json()).toMatchObject({ email: 'hedy@example.com' });
  });
});

describe('two-factor', () => {
  it('asks for the authenticator code after the password, once two-factor is on', async () => {
    const owner = await signUp('margaret@example.com');
    const enable = await owner.post('/api/auth/two-factor/enable', { password });
    const { totpURI } = enable.json() as { totpURI: string };
    expect(
      (await owner.post('/api/auth/two-factor/verify-totp', { code: totpCode(totpURI) })).statusCode
    ).toBe(200);

    const browser = new Browser();
    const first = await browser.post('/api/auth/sign-in/email', {
      email: 'margaret@example.com',
      password,
    });
    expect(first.json()).toMatchObject({ twoFactorRedirect: true });
    expect((await browser.get('/api/v1/me')).statusCode).toBe(401);

    const second = await browser.post('/api/auth/two-factor/verify-totp', {
      code: totpCode(totpURI),
    });

    expect(second.statusCode).toBe(200);
    expect((await browser.get('/api/v1/me')).statusCode).toBe(200);
  });
});

describe('account deletion', () => {
  it('deletes the account and its notes through the confirmation link, opened while signed in', async () => {
    const owner = await signUp('barbara@example.com');
    const note = (await owner.post('/api/v1/notes', { title: 'Mine alone' })).json() as NoteBody;
    await owner.post('/api/auth/delete-user', {});
    const request = await requestFor('delete-account', 'barbara@example.com');

    await owner.get(linkOf(request));

    expect((await owner.get('/api/v1/me')).statusCode).toBe(401);
    const again = await new Browser().post('/api/auth/sign-in/email', {
      email: 'barbara@example.com',
      password,
    });
    expect(again.statusCode).toBe(401);
    const gone = await server.app.inject({
      method: 'GET',
      url: `/api/v1/notes/${note.id}`,
      headers: { authorization: `Bearer ${reader}` },
    });
    expectProblem(gone, { status: 404, code: 'note.not_found' });
  });
});

interface NoteBody {
  readonly id: string;
  readonly title: string;
  readonly status: string;
}

interface NotesPage {
  readonly items: readonly NoteBody[];
}

function titlesOf(response: LightMyRequestResponse): string[] {
  return (response.json() as NotesPage).items.map((note) => note.title).sort();
}

describe('the notes of a signed-in person', () => {
  it('lists, reads, changes and deletes only the notes the person wrote', async () => {
    const grace = await signUp('grace.notes@example.com');
    const alan = await signUp('alan.notes@example.com');
    const created = await grace.post('/api/v1/notes', { title: 'Compile the report' });
    expect(created.statusCode).toBe(201);
    const graces = created.json() as NoteBody;
    const alans = (
      await alan.post('/api/v1/notes', { title: 'Break the code' })
    ).json() as NoteBody;

    expect(titlesOf(await grace.get('/api/v1/notes'))).toEqual(['Compile the report']);
    expect(titlesOf(await alan.get('/api/v1/notes'))).toEqual(['Break the code']);
    expect((await grace.get(`/api/v1/notes/${graces.id}`)).json()).toMatchObject({
      title: 'Compile the report',
    });
    const changed = await grace.patch(`/api/v1/notes/${graces.id}`, { status: 'done' });
    expect(changed.json()).toMatchObject({ status: 'done' });
    expect((await grace.get('/api/v1/notes/counts')).json()).toEqual({ open: 0, done: 1 });
    expect((await alan.get('/api/v1/notes/counts')).json()).toEqual({ open: 1, done: 0 });

    expectProblem(await grace.get(`/api/v1/notes/${alans.id}`), {
      status: 404,
      code: 'note.not_found',
    });
    expectProblem(await grace.patch(`/api/v1/notes/${alans.id}`, { title: 'Mine now' }), {
      status: 404,
      code: 'note.not_found',
    });
    expectProblem(await grace.delete(`/api/v1/notes/${alans.id}`), {
      status: 404,
      code: 'note.not_found',
    });
    expect((await alan.get(`/api/v1/notes/${alans.id}`)).json()).toMatchObject({
      title: 'Break the code',
    });

    expect((await grace.delete(`/api/v1/notes/${graces.id}`)).statusCode).toBe(204);
    expect(titlesOf(await grace.get('/api/v1/notes'))).toEqual([]);
  });

  it('leaves every note to an API key that has the scope', async () => {
    const katherine = await signUp('katherine.notes@example.com');
    const written = (
      await katherine.post('/api/v1/notes', { title: 'Check the orbit' })
    ).json() as NoteBody;

    const response = await server.app.inject({
      method: 'GET',
      url: `/api/v1/notes/${written.id}`,
      headers: { authorization: `Bearer ${reader}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ title: 'Check the orbit' });
  });
});

interface DeviceBody {
  readonly id: string;
  readonly platform: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

async function idOf(browser: Browser): Promise<string> {
  return ((await browser.get('/api/v1/me')).json() as { id: string }).id;
}

async function ownerOfDevice(deviceId: string): Promise<unknown> {
  const rows = await server.app.db.execute(
    sql`SELECT owner_id, platform FROM devices WHERE id = ${deviceId}`
  );
  return rows.rows;
}

describe('the phones of a signed-in person', () => {
  it('registers a phone with 201 and its address, and never answers with its token', async () => {
    const grace = await signUp('grace.phones@example.com');

    const response = await grace.post('/api/v1/devices', {
      token: 'fcm-token-of-grace',
      platform: 'android',
    });

    expect(response.statusCode).toBe(201);
    const device = response.json() as DeviceBody;
    expect(response.headers.location).toBe(`/api/v1/devices/${device.id}`);
    expect(device).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      platform: 'android',
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      updatedAt: device.createdAt,
    });
    expect(response.body).not.toContain('fcm-token-of-grace');
    expect(logs.find('device.registered')).toContainEqual(
      expect.objectContaining({ deviceId: device.id, created: true })
    );
    expect(await ownerOfDevice(device.id)).toEqual([
      { owner_id: await idOf(grace), platform: 'android' },
    ]);
  });

  it('answers 200 with the same device for a known token, and moves it to whoever registers it', async () => {
    const ada = await signUp('ada.phones@example.com');
    const alan = await signUp('alan.phones@example.com');
    const first = (
      await ada.post('/api/v1/devices', { token: 'fcm-token-shared', platform: 'android' })
    ).json() as DeviceBody;

    const again = await ada.post('/api/v1/devices', {
      token: 'fcm-token-shared',
      platform: 'android',
    });
    const moved = await alan.post('/api/v1/devices', {
      token: 'fcm-token-shared',
      platform: 'ios',
    });

    expect(again.statusCode).toBe(200);
    expect((again.json() as DeviceBody).id).toBe(first.id);
    expect(moved.statusCode).toBe(200);
    expect((moved.json() as DeviceBody).id).toBe(first.id);
    expect(await ownerOfDevice(first.id)).toEqual([
      { owner_id: await idOf(alan), platform: 'ios' },
    ]);
  });

  it('answers 400 and names every invalid field', async () => {
    const mary = await signUp('mary.phones@example.com');

    const response = await mary.post('/api/v1/devices', {
      token: '   ',
      platform: 'windows',
      colour: 'red',
    });

    const problem = expectProblem(response, { status: 400, code: 'request.invalid' });
    expect(problem.params.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ in: 'body', pointer: '/token' }),
        expect.objectContaining({ in: 'body', pointer: '/platform' }),
        expect.objectContaining({ in: 'body', pointer: '/colour', code: 'unrecognized_key' }),
      ])
    );
  });

  it("forgets a phone with 204, and answers 404 for another person's phone or one already gone", async () => {
    const katherine = await signUp('katherine.phones@example.com');
    const dorothy = await signUp('dorothy.phones@example.com');
    const device = (
      await katherine.post('/api/v1/devices', { token: 'fcm-token-of-k', platform: 'android' })
    ).json() as DeviceBody;

    expectProblem(await dorothy.delete(`/api/v1/devices/${device.id}`), {
      status: 404,
      code: 'device.not_found',
    });
    expect((await katherine.delete(`/api/v1/devices/${device.id}`)).statusCode).toBe(204);
    expect(logs.find('device.removed')).toContainEqual(
      expect.objectContaining({ deviceId: device.id })
    );
    expect(await ownerOfDevice(device.id)).toEqual([]);
    expectProblem(await katherine.delete(`/api/v1/devices/${device.id}`), {
      status: 404,
      code: 'device.not_found',
    });
  });

  it('answers 401 without credentials, and 403 to an API key, which has no phone', async () => {
    const anonymous = await server.app.inject({
      method: 'POST',
      url: '/api/v1/devices',
      payload: { token: 'fcm-token', platform: 'android' },
    });
    const key = await server.app.inject({
      method: 'POST',
      url: '/api/v1/devices',
      headers: { authorization: `Bearer ${reader}` },
      payload: { token: 'fcm-token', platform: 'android' },
    });

    expectProblem(anonymous, { status: 401, code: 'auth.unauthenticated' });
    expectProblem(key, { status: 403, code: 'auth.forbidden' });
  });

  it('forgets every phone of a person whose account goes', async () => {
    const hedy = await signUp('hedy.phones@example.com');
    const device = (
      await hedy.post('/api/v1/devices', { token: 'fcm-token-of-hedy', platform: 'android' })
    ).json() as DeviceBody;

    await server.app.db.execute(sql`DELETE FROM users WHERE id = ${await idOf(hedy)}`);

    expect(await ownerOfDevice(device.id)).toEqual([]);
  });
});

async function phoneOf(browser: Browser, token: string, platform = 'android'): Promise<string> {
  return ((await browser.post('/api/v1/devices', { token, platform })).json() as DeviceBody).id;
}

function pushesTo(count: number, ...deviceIds: string[]): Promise<PushRequestedEvent[]> {
  return eventually(`${count} pushes to ${deviceIds.join(', ')}`, () => {
    const found = notifications.pushes.filter((push) => deviceIds.includes(push.data.device.id));
    return found.length === count ? found : undefined;
  });
}

describe('a test push to the phones of a signed-in person', () => {
  it('asks notifications for one push to each phone, in the language asked for, and answers 202 with how many', async () => {
    const lin = await signUp('lin.push@example.com');
    const phone = await phoneOf(lin, 'fcm-token-of-lin-phone');
    const tablet = await phoneOf(lin, 'fcm-token-of-lin-tablet', 'ios');

    const response = await lin.postEmpty('/api/v1/devices/test-push', {
      'accept-language': 'es-ES,es;q=0.9,en;q=0.8',
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ devices: 2 });
    const pushes = await pushesTo(2, phone, tablet);
    const texts = {
      title: 'Las notificaciones funcionan',
      body: 'Esta es la notificación de prueba que pediste en Playground.',
      data: {},
      tags: { template: 'test-push', locale: 'es' },
    };
    expect(pushes.map((push) => push.data)).toEqual([
      { device: { id: phone, platform: 'android', token: 'fcm-token-of-lin-phone' }, ...texts },
      { device: { id: tablet, platform: 'ios', token: 'fcm-token-of-lin-tablet' }, ...texts },
    ]);
    for (const push of pushes) {
      expect(await logOf('push.requested', push.id)).toMatchObject({
        level: 'info',
        deviceId: push.data.device.id,
        template: 'test-push',
      });
      expect(await logOf('push.sent', push.id)).toMatchObject({
        level: 'info',
        deviceId: push.data.device.id,
        attempts: 1,
      });
    }
  });

  it('writes in English when the phone asks for no language the product has', async () => {
    const tim = await signUp('tim.push@example.com');
    const phone = await phoneOf(tim, 'fcm-token-of-tim');

    await tim.postEmpty('/api/v1/devices/test-push', { 'accept-language': 'fr-FR' });

    const [push] = await pushesTo(1, phone);
    expect(push?.data).toMatchObject({
      title: 'Notifications work',
      body: 'This is the test notification you asked for in Playground.',
      tags: { template: 'test-push', locale: 'en' },
    });
  });

  it('answers 429 with Retry-After to a second test within a minute, and counts each person on their own', async () => {
    const ken = await signUp('ken.push@example.com');
    const joan = await signUp('joan.push@example.com');
    const kensPhone = await phoneOf(ken, 'fcm-token-of-ken');
    await phoneOf(joan, 'fcm-token-of-joan');

    const first = await ken.postEmpty('/api/v1/devices/test-push');
    const second = await ken.postEmpty('/api/v1/devices/test-push');
    const joans = await joan.postEmpty('/api/v1/devices/test-push');

    expect(first.statusCode).toBe(202);
    expectProblem(second, { status: 429, code: 'request.rate_limited' });
    expect(Number(second.headers['retry-after'])).toBeGreaterThan(50);
    expect(joans.statusCode).toBe(202);
    expect(await pushesTo(1, kensPhone)).toHaveLength(1);
  });

  it('answers 409 to a person with no phone, and asks notifications for nothing', async () => {
    const ida = await signUp('ida.push@example.com');
    const before = notifications.pushes.length;

    const response = await ida.postEmpty('/api/v1/devices/test-push');

    expectProblem(response, { status: 409, code: 'device.none' });
    expect(notifications.pushes).toHaveLength(before);
  });

  it('forgets a phone whose token Firebase says is no longer registered', async () => {
    const ada = await signUp('ada.push@example.com');
    const phone = await phoneOf(ada, `${goneToken}of-ada`);

    await ada.postEmpty('/api/v1/devices/test-push');

    const [push] = await pushesTo(1, phone);
    expect(await logOf('push.failed', push?.id ?? '')).toMatchObject({
      level: 'info',
      deviceId: phone,
      reason: 'unregistered',
      forgotten: true,
    });
    expect(await ownerOfDevice(phone)).toEqual([]);
  });

  it('answers 401 without credentials, and 403 to an API key, which has no phone', async () => {
    const anonymous = await server.app.inject({ method: 'POST', url: '/api/v1/devices/test-push' });
    const key = await server.app.inject({
      method: 'POST',
      url: '/api/v1/devices/test-push',
      headers: { authorization: `Bearer ${reader}` },
    });

    expectProblem(anonymous, { status: 401, code: 'auth.unauthenticated' });
    expectProblem(key, { status: 403, code: 'auth.forbidden' });
  });

  it('never writes a push token or the texts of a push into a log line', async () => {
    const lines = JSON.stringify(logs.lines);

    expect(notifications.pushes.length).toBeGreaterThan(0);
    expect(lines).not.toContain('fcm-token-of-');
    expect(lines).not.toContain(goneToken);
    expect(lines).not.toContain('Las notificaciones funcionan');
    expect(lines).not.toContain('Notifications work');
  });
});

interface Frame {
  readonly event?: string;
  readonly data?: string;
}

interface Stream {
  readonly status: number;
  readonly changes: () => unknown[];
  readonly leave: () => void;
}

async function liveAddress(): Promise<string> {
  if (!server.app.server.listening) {
    await server.app.listen({ port: 0, host: '127.0.0.1' });
  }
  const address = server.app.server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return `http://127.0.0.1:${port}/api/v1/live`;
}

async function openStream(headers: Record<string, string>): Promise<Stream> {
  const controller = new AbortController();
  const response = await fetch(await liveAddress(), { headers, signal: controller.signal });
  const frames: Frame[] = [];
  if (response.ok && response.body !== null) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    void (async () => {
      let buffer = '';
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) {
            return;
          }
          buffer += value;
          for (let end = buffer.indexOf('\n\n'); end !== -1; end = buffer.indexOf('\n\n')) {
            const lines = buffer.slice(0, end).split('\n');
            buffer = buffer.slice(end + 2);
            const event = lines.find((line) => line.startsWith('event: '))?.slice(7);
            const data = lines.find((line) => line.startsWith('data: '))?.slice(6);
            frames.push({ event, data });
          }
        }
      } catch {
        return;
      }
    })();
  } else {
    await response.body?.cancel();
  }
  return {
    status: response.status,
    changes: () =>
      frames
        .filter((frame) => frame.event === 'change')
        .map((frame) => JSON.parse(frame.data ?? 'null') as unknown),
    leave: () => controller.abort(),
  };
}

describe('live updates of notes', () => {
  it('tell a signed-in person, and nobody else, what changed in their notes', async () => {
    const mary = await signUp('mary.live@example.com');
    const john = await signUp('john.live@example.com');
    const maryId = ((await mary.get('/api/v1/me')).json() as { id: string }).id;
    const marys = await openStream(mary.headers());
    const johns = await openStream(john.headers());
    expect(marys.status).toBe(200);

    const note = (
      await mary.post('/api/v1/notes', { title: 'Plot the course' })
    ).json() as NoteBody;
    const first = await eventually('the change of the new note', () => marys.changes()[0]);
    await mary.patch(`/api/v1/notes/${note.id}`, { status: 'done' });
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    await mary.delete(`/api/v1/notes/${note.id}`);
    await eventually('the change of the deleted note', () => marys.changes()[2]);

    expect(first).toEqual({
      channel: `notes:${maryId}`,
      changes: [{ type: 'note.created', id: note.id }],
    });
    expect(marys.changes().slice(1)).toEqual([
      { channel: `notes:${maryId}`, changes: [{ type: 'note.updated', id: note.id }] },
      { channel: `notes:${maryId}`, changes: [{ type: 'note.deleted', id: note.id }] },
    ]);
    expect(johns.changes()).toEqual([]);
    marys.leave();
    johns.leave();
  });

  it('refuse a stream to an API key and to nobody', async () => {
    const withKey = await openStream({ authorization: `Bearer ${reader}` });
    const nobody = await openStream({});

    expect(withKey.status).toBe(403);
    expect(nobody.status).toBe(401);
  });
});

describe('the outcomes', () => {
  it('logs the email that notifications sent, and the one it could not send, with its reason', async () => {
    await signUp('lin@example.com');
    const sent = await requestFor('verify-email', 'lin@example.com');
    await new Browser().post('/api/auth/sign-up/email', {
      email: `nobody${refused}`,
      password,
      name: 'Nobody',
    });
    const failed = await requestFor('verify-email', `nobody${refused}`);

    expect(await logOf('email.sent', sent.id)).toMatchObject({ level: 'info', attempts: 1 });
    expect(await logOf('email.failed', failed.id)).toMatchObject({
      level: 'warn',
      reason: 'rejected',
      smtpCode: 550,
    });
  });
});

describe('the logs of the emails', () => {
  it('carry the request and its kind, never the address or the link', () => {
    const lines = logs.lines.filter((line) => String(line.event).startsWith('email.'));

    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(Object.keys(line)).not.toContain('to');
      expect(JSON.stringify(line)).not.toMatch(/@example\.com|token=/);
    }
    expect(logs.find('auth.email_failed')).toEqual([]);
  });
});
