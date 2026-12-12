import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginOutage, endOutage } from '../lab/outage.ts';

let server: Server;

beforeEach(async () => {
  server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  vi.stubEnv('OTEL_SERVICE_NAME', 'playground-web');
  vi.stubEnv('OTEL_SERVICE_VERSION', '1f3a9c2');
});

afterEach(async () => {
  endOutage();
  await new Promise((resolve) => server.close(resolve));
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function health(
  apiUrl: string,
  forwardedFor = '127.0.0.1'
): Promise<{ status: number; body: unknown }> {
  vi.stubEnv('API_URL', apiUrl);
  const { GET } = await import('./route.ts');
  const response = await GET(
    new Request('http://playground.localhost/health', {
      headers: { 'x-forwarded-for': forwardedFor },
    })
  );
  return { status: response.status, body: await response.json() };
}

function apiUrl(): string {
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe('GET /health', () => {
  it('answers 200 ok while the API is up', async () => {
    const answer = await health(apiUrl());

    expect(answer).toEqual({
      status: 200,
      body: {
        status: 'ok',
        service: 'playground-web',
        version: '1f3a9c2',
        components: { api: { status: 'up' } },
      },
    });
  });

  it('answers 200 degraded while the API is down, because the pages still render', async () => {
    const answer = await health('http://127.0.0.1:9');

    expect(answer).toEqual({
      status: 200,
      body: {
        status: 'degraded',
        service: 'playground-web',
        version: '1f3a9c2',
        components: { api: { status: 'down' } },
      },
    });
  });

  it("answers 503 to a check from outside while the lab's outage runs, naming the lab", async () => {
    beginOutage();

    expect(await health(apiUrl(), '203.0.113.7, 172.18.0.4')).toEqual({
      status: 503,
      body: {
        status: 'error',
        service: 'playground-web',
        version: '1f3a9c2',
        components: { api: { status: 'up' }, lab: { status: 'down' } },
      },
    });
  });

  it("keeps answering 200 to the container's own check during the outage, so the app stays in service", async () => {
    beginOutage();

    expect((await health(apiUrl(), '127.0.0.1')).status).toBe(200);
    expect((await health(apiUrl(), '::ffff:127.0.0.1')).status).toBe(200);
  });
});
