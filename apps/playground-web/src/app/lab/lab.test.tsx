import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testLocale } from '../../../test/locale.ts';
import { asHtml, textsIn } from '../../../test/texts.ts';
import type { Locale } from '../../i18n/locales.ts';
import { messagesOf } from '../../i18n/messages.ts';

const request = vi.hoisted(() => ({ cookie: 'playground.session_token=abc' }));

vi.mock('next/headers.js', () => ({
  headers: async () => new Headers(request.cookie === '' ? {} : { cookie: request.cookie }),
}));

const session = {
  user: {
    id: '01938c2e-0000-7000-8000-000000000001',
    email: 'grace@example.com',
    name: 'Grace Hopper',
    emailVerified: true,
    image: null,
    createdAt: '2026-12-11T10:00:00.000Z',
    updatedAt: '2026-12-11T10:00:00.000Z',
  },
  session: {
    id: '01938c2e-0000-7000-8000-000000000002',
    userId: '01938c2e-0000-7000-8000-000000000001',
    expiresAt: '2026-12-18T10:00:00.000Z',
    createdAt: '2026-12-11T10:00:00.000Z',
    updatedAt: '2026-12-11T10:00:00.000Z',
  },
};

const flags = [
  {
    key: 'friendly-greeting',
    enabled: true,
    variant: 'off',
    value: false,
    removeBy: '2027-11-30',
  },
  { key: 'greeting-tone', enabled: true, variant: 'warm', value: 'warm', removeBy: null },
  { key: 'new-greeting', enabled: true, variant: 'on', value: true, removeBy: '2027-01-31' },
];

const health = {
  status: 'degraded',
  version: '482a641',
  components: {
    database: { status: 'up' },
    kafka: { status: 'down' },
    flags: { status: 'unknown' },
  },
};

let server: Server;
let answerLab: (response: ServerResponse) => void;
let answerFlags: (response: ServerResponse) => void;
let answerHealth: (response: ServerResponse) => void;
let answerRuns: (response: ServerResponse) => void;
let seen: { path: string; cookie: string | undefined }[];

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

beforeEach(async () => {
  seen = [];
  answerLab = (response) =>
    json(response, 200, { access: 'owner', signIn: ['email', 'passkey', 'google'] });
  answerFlags = (response) => json(response, 200, { flags });
  answerHealth = (response) => json(response, 200, health);
  answerRuns = (response) => json(response, 200, { runs: [] });
  server = createServer((incoming: IncomingMessage, response) => {
    const url = new URL(incoming.url ?? '/', 'http://stand-in');
    seen.push({ path: url.pathname, cookie: incoming.headers.cookie });
    if (url.pathname === '/api/auth/get-session') {
      json(response, 200, incoming.headers.cookie === undefined ? null : session);
    } else if (url.pathname === '/api/v1/lab') {
      answerLab(response);
    } else if (url.pathname === '/api/v1/lab/flags') {
      answerFlags(response);
    } else if (url.pathname === '/api/v1/lab/alerts') {
      answerRuns(response);
    } else if (url.pathname === '/health') {
      answerHealth(response);
    } else {
      json(response, 404, { title: 'Not found' });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  vi.stubEnv('OTEL_SERVICE_NAME', 'playground-web');
  vi.stubEnv('LOG_LEVEL', 'error');
  vi.stubEnv('API_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
});

afterEach(async () => {
  request.cookie = 'playground.session_token=abc';
  const { endOutage } = await import('./outage.ts');
  endOutage();
  await new Promise((resolve) => server.close(resolve));
  vi.unstubAllEnvs();
  vi.resetModules();
  Reflect.deleteProperty(globalThis, Symbol.for('zigordev.playground-web.logger'));
});

function clock(at: string | Date, locale: Locale = 'en'): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone: 'UTC',
  }).format(new Date(at));
}

function count(html: string, part: string): number {
  return html.split(part).length - 1;
}

async function lab(locale: Locale = 'en'): Promise<string> {
  testLocale.current = locale;
  const { default: Lab } = await import('./page.tsx');
  const page = await Lab();
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={messagesOf(locale)} timeZone="UTC">
      <QueryClientProvider client={new QueryClient()}>{page as ReactNode}</QueryClientProvider>
    </NextIntlClientProvider>
  );
}

describe('the lab', () => {
  it("opens for the person the API lets in, with the person's cookie, and says whose it is", async () => {
    const t = textsIn('en');

    const html = await lab();

    expect(html).toContain(`<h1>${asHtml(t('lab.title'))}</h1>`);
    expect(html).toContain(`<p>${asHtml(t('lab.introOwner'))}</p>`);
    expect(html).toContain(`<h2 id="lab-template">${asHtml(t('lab.template'))}</h2>`);
    for (const path of ['/api/v1/lab', '/api/v1/lab/flags']) {
      expect(seen.find((call) => call.path === path)).toEqual({
        path,
        cookie: 'playground.session_token=abc',
      });
    }
  });

  it('says the lab is open to everyone, as on the laptop', async () => {
    answerLab = (response) => json(response, 200, { access: 'open', signIn: ['email'] });

    expect(await lab()).toContain(`<p>${asHtml(textsIn('en')('lab.introOpen'))}</p>`);
  });

  it('names the ways to sign in that the API offers, and links to sign-up and the account', async () => {
    const t = textsIn('en');

    const html = await lab();

    expect(html).toContain(
      asHtml(
        t('lab.signIn.text', {
          methods: 'a password, a passkey, and Google',
        })
      )
    );
    expect(html).toContain('href="/sign-up"');
    expect(html).toContain('href="/account"');
    expect(html).toContain('href="/notes"');
    expect(html).toContain('href="/api/v1/docs"');
  });

  it('lists every flag with its answer and its removal date', async () => {
    const t = textsIn('en');

    const html = await lab();

    expect(html).toContain('<code>friendly-greeting</code>');
    expect(html).toContain(
      `<span class="ds-pill" data-tone="neutral">${t('lab.flags.off')}</span>`
    );
    expect(html).toContain(asHtml(t('lab.flags.removeBy', { date: new Date('2027-11-30') })));
    expect(html).toContain(`<span class="ds-pill" data-tone="neutral">warm</span>`);
    expect(html).toContain(`<span class="ds-pill" data-tone="success">${t('lab.flags.on')}</span>`);
    expect(html).toContain('Remove by Jan 31, 2027');
  });

  it('says so when the API has no flags, or does not list them', async () => {
    const t = textsIn('en');
    answerFlags = (response) => json(response, 200, { flags: [] });

    expect(await lab()).toContain(`<p>${asHtml(t('lab.flags.none'))}</p>`);

    vi.resetModules();
    answerFlags = (response) => json(response, 500, { title: 'Broken' });

    expect(await lab()).toContain(asHtml(t('lab.flags.failed')));
  });

  it("shows the API's health, part by part, with its version", async () => {
    const t = textsIn('en');

    const html = await lab();

    expect(html).toContain(
      `<span class="ds-pill" data-tone="warning">${t('lab.health.status.degraded')}</span>`
    );
    expect(html).toContain(asHtml(t('lab.health.version', { version: '482a641' })));
    expect(html).toContain('<code>database</code>');
    expect(html).toContain(
      `<span class="ds-pill" data-tone="success">${t('lab.health.part.up')}</span>`
    );
    expect(html).toContain(
      `<span class="ds-pill" data-tone="danger">${t('lab.health.part.down')}</span>`
    );
    expect(html).toContain(
      `<span class="ds-pill" data-tone="neutral">${t('lab.health.part.unknown')}</span>`
    );
  });

  it('says so when the health check does not answer as it should', async () => {
    answerHealth = (response) => json(response, 503, { status: 'nothing like it' });

    expect(await lab()).toContain(asHtml(textsIn('en')('lab.health.failed')));
  });

  it('shows the rate limit with the button that sends the requests', async () => {
    const t = textsIn('en');

    const html = await lab();

    expect(html).toContain(asHtml(t('lab.rateLimit.text', { max: 3, count: 5 })));
    expect(html).toContain(asHtml(t('lab.rateLimit.send', { count: 5 })));
  });

  it('offers a test email, a test push and browser monitoring, with the buttons that start them', async () => {
    const t = textsIn('en');

    const html = await lab();

    expect(html).toContain(asHtml(t('lab.email.text')));
    expect(html).toContain(asHtml(t('lab.email.send')));
    expect(html).toContain(asHtml(t('lab.push.text')));
    expect(html).toContain(asHtml(t('lab.push.send')));
    expect(count(html, `>${asHtml(t('lab.where.app'))}<`)).toBe(1);
    expect(html).toContain(asHtml(t('lab.browser.text')));
    expect(html).toContain(asHtml(t('lab.browser.throw')));
    expect(html).toContain('href="/lab/slow"');
  });

  it("links each app to Grafana's App dashboard, in what the platform watches", async () => {
    const t = textsIn('en');
    vi.stubEnv('LAB_GRAFANA_URL', 'https://example.grafana.net');

    const html = await lab();

    expect(html).toContain(`<h2 id="lab-platform">${asHtml(t('lab.platform'))}</h2>`);
    expect(html).toContain('href="https://example.grafana.net/d/app?var-app=playground-api"');
    expect(html).toContain('href="https://example.grafana.net/d/app?var-app=playground-web"');
    expect(html).toContain('href="https://example.grafana.net/explore?schemaVersion=1&amp;panes=');
    expect(html).not.toContain(asHtml(t('lab.grafanaMissing')));
  });

  it('offers every alert card, the loud ones paging the phone and the quiet ones sending an alert email', async () => {
    const t = textsIn('en');

    const html = await lab();

    expect(html).toContain(`<h2 id="lab-alerts">${asHtml(t('lab.alerts.title'))}</h2>`);
    expect(html).toContain(asHtml(t('lab.alerts.text')));
    for (const card of ['errors', 'slow', 'outside', 'email', 'deadLetter', 'push'] as const) {
      expect(html).toContain(asHtml(t(`lab.alerts.${card}.title`)));
      expect(html).toContain(asHtml(t(`lab.alerts.${card}.text`)));
    }
    expect(count(html, `>${asHtml(t('lab.where.phone'))}<`)).toBe(2);
    expect(count(html, `>${asHtml(t('lab.where.alertEmail'))}<`)).toBe(4);
    expect(count(html, `>${asHtml(t('lab.alerts.start'))}<`)).toBe(3);
    expect(count(html, `>${asHtml(t('lab.alerts.send'))}<`)).toBe(3);
    expect(html).not.toContain(asHtml(t('lab.alerts.stop')));
  });

  it("shows a run of the API and the web app's own outage while they go on, with when each ends", async () => {
    const t = textsIn('en');
    const endsAt = '2026-12-12T10:14:50.000Z';
    answerRuns = (response) =>
      json(response, 200, {
        runs: [
          { kind: 'slow', startedAt: '2026-12-12T10:00:00.000Z', endsAt, sent: 12 },
          {
            kind: 'email',
            startedAt: '2026-12-12T10:00:00.000Z',
            endsAt: '2026-12-12T10:00:00.000Z',
            sent: 0,
          },
        ],
      });
    const { beginOutage } = await import('./outage.ts');
    const outage = beginOutage();

    const html = await lab();

    expect(html).toContain(asHtml(t('lab.alerts.running', { time: clock(endsAt) })));
    expect(html).toContain(asHtml(t('lab.alerts.running', { time: clock(outage.endsAt) })));
    expect(count(html, `>${asHtml(t('lab.alerts.stop'))}<`)).toBe(2);
    expect(count(html, `>${asHtml(t('lab.alerts.send'))}<`)).toBe(3);
  });

  it('shows every alert card ready to start when the API does not list its runs', async () => {
    const t = textsIn('en');
    answerRuns = (response) => json(response, 500, { title: 'Broken' });

    const html = await lab('es');

    expect(count(html, `>${asHtml(textsIn('es')('lab.alerts.start'))}<`)).toBe(3);
    expect(html).not.toContain(asHtml(t('lab.alerts.stop')));
  });

  it('says so when the app has no address of Grafana, and links to none', async () => {
    const html = await lab();

    expect(html).toContain(asHtml(textsIn('en')('lab.grafanaMissing')));
    expect(html).not.toContain('/d/app');
    expect(html).not.toContain('/explore');
  });

  it('speaks Spanish too', async () => {
    const t = textsIn('es');

    const html = await lab('es');

    expect(html).toContain(`<h1>${asHtml(t('lab.title'))}</h1>`);
    expect(html).toContain(asHtml(t('lab.flags.removeBy', { date: new Date('2027-11-30') })));
  });

  it('answers 404 to a person the API keeps out', async () => {
    answerLab = (response) => json(response, 404, { title: 'Not found', code: 'lab.not_found' });
    const { default: Lab } = await import('./page.tsx');

    await expect(Lab()).rejects.toMatchObject({ digest: expect.stringContaining('404') });
  });

  it('sends a visitor without a session to sign in first', async () => {
    request.cookie = '';
    const { default: Lab } = await import('./page.tsx');

    await expect(Lab()).rejects.toMatchObject({
      digest: expect.stringContaining('/sign-in?next=%2Flab'),
    });
  });

  it('takes an API that cannot be reached as no lab, no flags, no runs and no health', async () => {
    const { apiHealth, labFlags, labOf, labRuns } = await import('../../lib/lab.ts');
    vi.stubEnv('API_URL', 'http://127.0.0.1:9');

    expect(await labOf()).toBeUndefined();
    expect(await labFlags()).toBeUndefined();
    expect(await labRuns()).toBeUndefined();
    expect(await apiHealth()).toBeUndefined();
  });
});
