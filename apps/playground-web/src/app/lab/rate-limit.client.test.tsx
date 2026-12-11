import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from '../../../test/render.tsx';
import { textsIn } from '../../../test/texts.ts';
import { RateLimit } from './rate-limit.client.tsx';

const api = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('playground-api-client', () => ({ createPlaygroundApiClient: () => ({ GET: api.get }) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const t = textsIn('en');

function answer(status: number, retryAfter?: number) {
  return {
    response: new Response(null, {
      status,
      headers: retryAfter === undefined ? {} : { 'retry-after': String(retryAfter) },
    }),
  };
}

describe('the rate limit card', () => {
  it('sends the requests at once, and shows the ones answered and the ones refused', async () => {
    for (const status of [200, 200, 200]) {
      api.get.mockResolvedValueOnce(answer(status));
    }
    api.get.mockResolvedValueOnce(answer(429, 42));
    api.get.mockResolvedValueOnce(answer(429, 1));
    await render(<RateLimit count={5} />);

    expect(page.getByRole('list', { name: t('lab.rateLimit.results') }).query()).toBeNull();
    await userEvent.click(
      page.getByRole('button', { name: t('lab.rateLimit.send', { count: 5 }) })
    );

    const results = page.getByRole('list', { name: t('lab.rateLimit.results') });
    await expect.element(results).toBeVisible();
    expect(api.get).toHaveBeenCalledTimes(5);
    expect(api.get).toHaveBeenCalledWith('/api/v1/lab/limited');
    expect(results.getByText(t('lab.rateLimit.answered')).all()).toHaveLength(3);
    await expect
      .element(results.getByText(t('lab.rateLimit.refused', { seconds: 42 })))
      .toBeVisible();
    await expect
      .element(results.getByText(t('lab.rateLimit.refused', { seconds: 1 })))
      .toBeVisible();
  });

  it('shows an answer that failed, and a request that got no answer', async () => {
    api.get.mockResolvedValueOnce(answer(500));
    api.get.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await render(<RateLimit count={2} />);

    await userEvent.click(
      page.getByRole('button', { name: t('lab.rateLimit.send', { count: 2 }) })
    );

    const results = page.getByRole('list', { name: t('lab.rateLimit.results') });
    await expect
      .element(results.getByText(t('lab.rateLimit.failed', { status: 500 })))
      .toBeVisible();
    await expect.element(results.getByText(t('lab.rateLimit.unreachable'))).toBeVisible();
  });

  it('speaks Spanish too', async () => {
    const es = textsIn('es');
    api.get.mockResolvedValueOnce(answer(429, 30));
    await render(<RateLimit count={1} />, 'es');

    await userEvent.click(
      page.getByRole('button', { name: es('lab.rateLimit.send', { count: 1 }) })
    );

    await expect
      .element(page.getByText(es('lab.rateLimit.refused', { seconds: 30 })))
      .toBeVisible();
  });
});
