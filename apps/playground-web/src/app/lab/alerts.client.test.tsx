import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from '../../../test/render.tsx';
import { textsIn } from '../../../test/texts.ts';
import { LabAlert } from './alerts.client.tsx';

const api = vi.hoisted(() => ({ post: vi.fn(), delete: vi.fn() }));
const outage = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));

vi.mock('playground-api-client', () => ({
  createPlaygroundApiClient: () => ({ POST: api.post, DELETE: api.delete }),
}));
vi.mock('./outage-actions.ts', () => ({ startOutage: outage.start, stopOutage: outage.stop }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const t = textsIn('en');
const startedAt = '2026-12-12T10:00:00.000Z';
const endsAt = '2026-12-12T10:07:50.000Z';

function answer(status: number, data?: unknown, retryAfter?: number) {
  return {
    data,
    response: new Response(null, {
      status,
      headers: retryAfter === undefined ? {} : { 'retry-after': String(retryAfter) },
    }),
  };
}

function clock(iso: string, locale = 'en'): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone: 'UTC',
  }).format(new Date(iso));
}

function inAnHour(): string {
  return new Date(Date.now() + 3_600_000).toISOString();
}

function run(kind: string, ends = endsAt) {
  return { kind, startedAt, endsAt: ends, sent: 0 };
}

async function press(name: string): Promise<void> {
  await userEvent.click(page.getByRole('button', { name }));
}

describe('a loud alert card', () => {
  it('asks before it starts, then starts the run in the API and shows until when it runs', async () => {
    api.post.mockResolvedValueOnce(answer(202, run('errors')));
    await render(<LabAlert kind="errors" loud />);

    await press(t('lab.alerts.start'));

    await expect.element(page.getByText(t('lab.alerts.confirm'))).toBeVisible();
    expect(api.post).not.toHaveBeenCalled();
    await press(t('lab.alerts.yes'));
    await expect
      .element(page.getByText(t('lab.alerts.running', { time: clock(endsAt) })))
      .toBeVisible();
    expect(api.post).toHaveBeenCalledWith('/api/v1/lab/alerts/{kind}', {
      params: { path: { kind: 'errors' } },
      headers: { 'accept-language': 'en' },
    });
  });

  it('goes back without starting anything when the person cancels', async () => {
    await render(<LabAlert kind="errors" loud />);

    await press(t('lab.alerts.start'));
    await press(t('lab.alerts.cancel'));

    await expect.element(page.getByRole('button', { name: t('lab.alerts.start') })).toBeVisible();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("starts and stops the web app's outage through its server actions", async () => {
    outage.start.mockResolvedValueOnce('2026-12-12T10:15:00.000Z');
    outage.stop.mockResolvedValueOnce(true);
    await render(<LabAlert kind="outside" loud />);

    await press(t('lab.alerts.start'));
    await press(t('lab.alerts.yes'));
    await expect
      .element(page.getByText(t('lab.alerts.running', { time: clock('2026-12-12T10:15:00.000Z') })))
      .toBeVisible();
    await press(t('lab.alerts.stop'));

    await expect.element(page.getByRole('button', { name: t('lab.alerts.start') })).toBeVisible();
    expect(outage.start).toHaveBeenCalledOnce();
    expect(outage.stop).toHaveBeenCalledOnce();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('says so when the outage cannot start, and when it cannot stop', async () => {
    outage.start.mockResolvedValueOnce(undefined);
    await render(<LabAlert kind="outside" loud endsAt={inAnHour()} />);

    await press(t('lab.alerts.stop'));
    await expect.element(page.getByText(t('lab.alerts.failed'))).toBeVisible();
    await press(t('lab.alerts.start'));
    await press(t('lab.alerts.yes'));

    await expect.element(page.getByText(t('lab.alerts.failed'))).toBeVisible();
  });
});

describe('a quiet alert card', () => {
  it('starts a run without asking, and stops it in the API', async () => {
    api.post.mockResolvedValueOnce(answer(202, run('slow', '2026-12-12T10:14:50.000Z')));
    api.delete.mockResolvedValueOnce(answer(204));
    await render(<LabAlert kind="slow" loud={false} />);

    await press(t('lab.alerts.start'));
    await press(t('lab.alerts.stop'));

    await expect.element(page.getByRole('button', { name: t('lab.alerts.start') })).toBeVisible();
    expect(api.delete).toHaveBeenCalledWith('/api/v1/lab/alerts/{kind}', {
      params: { path: { kind: 'slow' } },
    });
  });

  it('sends a one-time event and says when, since there is nothing to stop', async () => {
    api.post.mockResolvedValueOnce(answer(202, run('dead-letter', startedAt)));
    await render(<LabAlert kind="dead-letter" loud={false} />, 'es');

    await userEvent.click(page.getByRole('button', { name: textsIn('es')('lab.alerts.send') }));

    await expect
      .element(page.getByText(textsIn('es')('lab.alerts.sent', { time: clock(startedAt, 'es') })))
      .toBeVisible();
    expect(api.post).toHaveBeenCalledWith('/api/v1/lab/alerts/{kind}', {
      params: { path: { kind: 'dead-letter' } },
      headers: { 'accept-language': 'es' },
    });
  });

  it('shows the wait after too many starts, and a failure when the API cannot answer', async () => {
    api.post.mockResolvedValueOnce(answer(429, undefined, 42));
    api.post.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await render(<LabAlert kind="email" loud={false} />);

    await press(t('lab.alerts.send'));
    await expect.element(page.getByText(t('lab.alerts.refused', { seconds: 42 }))).toBeVisible();
    await press(t('lab.alerts.send'));

    await expect.element(page.getByText(t('lab.alerts.failed'))).toBeVisible();
  });

  it('says so when the API refuses the start, or a stop fails', async () => {
    api.post.mockResolvedValueOnce(answer(404));
    api.delete.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await render(<LabAlert kind="slow" loud={false} endsAt={inAnHour()} />);

    await press(t('lab.alerts.stop'));
    await expect.element(page.getByText(t('lab.alerts.failed'))).toBeVisible();
    await press(t('lab.alerts.start'));

    await expect.element(page.getByText(t('lab.alerts.failed'))).toBeVisible();
    expect(api.post).toHaveBeenCalledOnce();
  });
});

describe('a run that was going on when the page opened', () => {
  it('shows until when it runs, then that it ended once that time passes', async () => {
    const soon = new Date(Date.now() + 300).toISOString();
    await render(<LabAlert kind="errors" loud endsAt={soon} />);

    await expect.element(page.getByRole('button', { name: t('lab.alerts.stop') })).toBeVisible();

    await expect
      .element(page.getByText(t('lab.alerts.ended', { time: clock(soon) })))
      .toBeVisible();
    await expect.element(page.getByRole('button', { name: t('lab.alerts.start') })).toBeVisible();
  });
});
