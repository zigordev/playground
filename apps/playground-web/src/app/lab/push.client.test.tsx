import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from '../../../test/render.tsx';
import { textsIn } from '../../../test/texts.ts';
import { LabPush } from './push.client.tsx';

const api = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock('playground-api-client', () => ({ createPlaygroundApiClient: () => ({ POST: api.post }) }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const t = textsIn('en');
const grafana = 'https://example.grafana.net';
const requests = [
  {
    requestId: '0193a1b2-0000-7000-8000-00000000e001',
    deviceId: '0193a1b2-0000-7000-8000-00000000d001',
  },
  {
    requestId: '0193a1b2-0000-7000-8000-00000000e002',
    deviceId: '0193a1b2-0000-7000-8000-00000000d002',
  },
];
const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';

function answer(status: number, data?: unknown, retryAfter?: number) {
  return {
    data,
    response: new Response(null, {
      status,
      headers: retryAfter === undefined ? {} : { 'retry-after': String(retryAfter) },
    }),
  };
}

function hrefOf(name: string): string {
  return decodeURIComponent(
    page
      .getByRole('list', { name: t('lab.push.inGrafana') })
      .getByRole('link', { name })
      .element()
      .getAttribute('href') ?? ''
  );
}

async function press(name = t('lab.push.send')): Promise<void> {
  await userEvent.click(page.getByRole('button', { name }));
}

describe('the push card', () => {
  it("asks the API for a push to each phone in the page's language, then names each request and links to its trace, lines and metric", async () => {
    api.post.mockResolvedValueOnce(answer(202, { requests, traceId }));
    await render(<LabPush grafana={grafana} />);

    await press();

    await expect.element(page.getByText(t('lab.push.requested', { count: 2 }))).toBeVisible();
    expect(api.post).toHaveBeenCalledWith('/api/v1/lab/push', {
      headers: { 'accept-language': 'en' },
    });
    for (const { requestId } of requests) {
      await expect.element(page.getByText(requestId)).toBeVisible();
    }
    const trace = page
      .getByRole('list', { name: t('lab.push.inGrafana') })
      .getByRole('link', { name: t('lab.push.trace') });
    await expect.element(trace).toHaveAttribute('target', '_blank');
    expect(hrefOf(t('lab.push.trace'))).toContain(`"query":"${traceId}"`);
    expect(hrefOf(t('lab.push.logs'))).toContain(`trace_id=\\"${traceId}\\"`);
    expect(hrefOf(t('lab.push.metric'))).toContain('notifications_push_deliveries_total');
  });

  it('leaves out the trace and its lines when the API recorded none, and every link without Grafana', async () => {
    api.post.mockResolvedValueOnce(answer(202, { requests: requests.slice(0, 1), traceId: null }));
    await render(<LabPush grafana={grafana} />);

    await press();

    await expect.element(page.getByText(t('lab.push.requested', { count: 1 }))).toBeVisible();
    const links = page.getByRole('list', { name: t('lab.push.inGrafana') });
    await expect.element(links.getByRole('link', { name: t('lab.push.metric') })).toBeVisible();
    expect(links.getByRole('link', { name: t('lab.push.trace') }).query()).toBeNull();
    cleanup();

    api.post.mockResolvedValueOnce(answer(202, { requests, traceId }));
    await render(<LabPush />);
    await press();

    await expect.element(page.getByText(requests[1]?.requestId ?? '')).toBeVisible();
    expect(page.getByRole('list', { name: t('lab.push.inGrafana') }).query()).toBeNull();
  });

  it('says how to get a phone when the person has none', async () => {
    api.post.mockResolvedValueOnce(answer(409));
    await render(<LabPush grafana={grafana} />);

    await press();

    await expect.element(page.getByText(t('lab.push.none'))).toBeVisible();
  });

  it('says when to try again after a refusal, and when the API did not take the request', async () => {
    api.post.mockResolvedValueOnce(answer(429, undefined, 42));
    api.post.mockResolvedValueOnce(answer(500));
    api.post.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await render(<LabPush grafana={grafana} />);

    await press();
    await expect.element(page.getByText(t('lab.push.refused', { seconds: 42 }))).toBeVisible();
    await press();
    await expect.element(page.getByText(t('lab.push.failed'))).toBeVisible();
    cleanup();
    await render(<LabPush grafana={grafana} />);
    await press();
    await expect.element(page.getByText(t('lab.push.failed'))).toBeVisible();
  });

  it('asks for the push in Spanish from a Spanish page', async () => {
    const es = textsIn('es');
    api.post.mockResolvedValueOnce(answer(202, { requests, traceId }));
    await render(<LabPush grafana={grafana} />, 'es');

    await press(es('lab.push.send'));

    await expect.element(page.getByText(es('lab.push.requested', { count: 2 }))).toBeVisible();
    expect(api.post).toHaveBeenCalledWith('/api/v1/lab/push', {
      headers: { 'accept-language': 'es' },
    });
  });
});
