import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asHtml, textsIn } from '../../../../test/texts.ts';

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

let server: Server;
let labStatus: number;

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

beforeEach(async () => {
  labStatus = 200;
  server = createServer((incoming, response) => {
    const path = new URL(incoming.url ?? '/', 'http://stand-in').pathname;
    if (path === '/api/auth/get-session') {
      json(response, 200, incoming.headers.cookie === undefined ? null : session);
    } else if (path === '/api/v1/lab') {
      json(response, labStatus, { access: 'owner', signIn: ['email'] });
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
  await new Promise((resolve) => server.close(resolve));
  vi.unstubAllEnvs();
  vi.resetModules();
  Reflect.deleteProperty(globalThis, Symbol.for('zigordev.playground-web.logger'));
});

describe('the slow page of the lab', () => {
  it('answers only after 3 seconds, and says why, under a trail back to the lab', async () => {
    const t = textsIn('en');
    const { default: SlowPage } = await import('./page.tsx');
    const started = performance.now();

    const html = renderToStaticMarkup((await SlowPage()) as ReactNode);

    expect(performance.now() - started).toBeGreaterThanOrEqual(2900);
    expect(html).toContain(`<h1>${asHtml(t('lab.slow.title'))}</h1>`);
    expect(html).toContain(asHtml(t('lab.slow.text', { seconds: 3 })));
    expect(html).toContain('href="/lab"');
  }, 10_000);

  it('answers 404 to a person the API keeps out of the lab', async () => {
    labStatus = 404;
    const { default: SlowPage } = await import('./page.tsx');

    await expect(SlowPage()).rejects.toMatchObject({ digest: expect.stringContaining('404') });
  });

  it('sends a visitor without a session to sign in first', async () => {
    request.cookie = '';
    const { default: SlowPage } = await import('./page.tsx');

    await expect(SlowPage()).rejects.toMatchObject({
      digest: expect.stringContaining('/sign-in?next=%2Flab%2Fslow'),
    });
  });
});
