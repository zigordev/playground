import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from '../../../test/render.tsx';
import { textsIn } from '../../../test/texts.ts';
import { LabEmail } from './email.client.tsx';

const api = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock('playground-api-client', () => ({ createPlaygroundApiClient: () => ({ POST: api.post }) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const t = textsIn('en');
const grafana = 'https://example.grafana.net';
const requestId = '0193a1b2-0000-7000-8000-00000000e001';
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

async function press(name = t('lab.email.send')): Promise<void> {
  await userEvent.click(page.getByRole('button', { name }));
}

describe('the email card', () => {
  it("asks the API for the email in the page's language, then names the request and links to its trace, lines and metric", async () => {
    api.post.mockResolvedValueOnce(answer(202, { requestId, traceId }));
    await render(<LabEmail grafana={grafana} />);

    await press();

    await expect.element(page.getByText(t('lab.email.requested'))).toBeVisible();
    expect(api.post).toHaveBeenCalledWith('/api/v1/lab/email', {
      headers: { 'accept-language': 'en' },
    });
    await expect.element(page.getByText(requestId)).toBeVisible();
    const links = page.getByRole('list', { name: t('lab.email.inGrafana') });
    const trace = links.getByRole('link', { name: t('lab.email.trace') });
    await expect.element(trace).toHaveAttribute('target', '_blank');
    expect(decodeURIComponent(trace.element().getAttribute('href') ?? '')).toContain(
      `"query":"${traceId}"`
    );
    expect(
      decodeURIComponent(
        links
          .getByRole('link', { name: t('lab.email.logs') })
          .element()
          .getAttribute('href') ?? ''
      )
    ).toContain(`trace_id=\\"${traceId}\\"`);
    expect(
      decodeURIComponent(
        links
          .getByRole('link', { name: t('lab.email.metric') })
          .element()
          .getAttribute('href') ?? ''
      )
    ).toContain('notifications_email_deliveries_total');
  });

  it('leaves out the trace and its lines when the API recorded none, and every link without Grafana', async () => {
    api.post.mockResolvedValueOnce(answer(202, { requestId, traceId: null }));
    await render(<LabEmail grafana={grafana} />);

    await press();

    const links = page.getByRole('list', { name: t('lab.email.inGrafana') });
    await expect.element(links.getByRole('link', { name: t('lab.email.metric') })).toBeVisible();
    expect(links.getByRole('link', { name: t('lab.email.trace') }).query()).toBeNull();
    cleanup();

    api.post.mockResolvedValueOnce(answer(202, { requestId, traceId }));
    await render(<LabEmail />);
    await press();

    await expect.element(page.getByText(requestId)).toBeVisible();
    expect(page.getByRole('list', { name: t('lab.email.inGrafana') }).query()).toBeNull();
  });

  it('says when to try again after a refusal, and when the API did not take the request', async () => {
    api.post.mockResolvedValueOnce(answer(429, undefined, 42));
    api.post.mockResolvedValueOnce(answer(500));
    api.post.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await render(<LabEmail grafana={grafana} />);

    await press();
    await expect.element(page.getByText(t('lab.email.refused', { seconds: 42 }))).toBeVisible();
    await press();
    await expect.element(page.getByText(t('lab.email.failed'))).toBeVisible();
    cleanup();
    await render(<LabEmail grafana={grafana} />);
    await press();
    await expect.element(page.getByText(t('lab.email.failed'))).toBeVisible();
  });

  it('asks for the email in Spanish from a Spanish page', async () => {
    const es = textsIn('es');
    api.post.mockResolvedValueOnce(answer(202, { requestId, traceId }));
    await render(<LabEmail grafana={grafana} />, 'es');

    await press(es('lab.email.send'));

    await expect.element(page.getByText(es('lab.email.requested'))).toBeVisible();
    expect(api.post).toHaveBeenCalledWith('/api/v1/lab/email', {
      headers: { 'accept-language': 'es' },
    });
  });
});
