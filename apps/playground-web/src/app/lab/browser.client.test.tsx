import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from '../../../test/render.tsx';
import { textsIn } from '../../../test/texts.ts';
import { LabBrowser } from './browser.client.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const t = textsIn('en');
const grafana = 'https://example.grafana.net';

describe('the browser monitoring card', () => {
  it('reports a page error as an uncaught one, and says it went', async () => {
    const reported = vi.spyOn(window, 'reportError').mockImplementation(() => undefined);
    await render(<LabBrowser grafana={grafana} />);

    expect(page.getByText(t('lab.browser.thrown')).query()).toBeNull();
    await userEvent.click(page.getByRole('button', { name: t('lab.browser.throw') }));

    await expect.element(page.getByText(t('lab.browser.thrown'))).toBeVisible();
    expect(reported).toHaveBeenCalledOnce();
    expect(reported.mock.calls[0]?.[0]).toEqual(
      new Error('A page error thrown on purpose in the lab')
    );
  });

  it('shows the way to the slow page beside its button, and leads to the browser data in Grafana', async () => {
    await render(
      <LabBrowser grafana={grafana}>
        <a href="/lab/slow">{t('lab.browser.slow')}</a>
      </LabBrowser>
    );

    await expect
      .element(page.getByRole('link', { name: t('lab.browser.slow') }))
      .toHaveAttribute('href', '/lab/slow');
    const links = page.getByRole('list', { name: t('lab.browser.inGrafana') });
    for (const [name, kind] of [
      [t('lab.browser.errors'), 'exception'],
      [t('lab.browser.vitals'), 'measurement'],
    ] as const) {
      const href = links.getByRole('link', { name }).element().getAttribute('href') ?? '';
      expect(href.startsWith(`${grafana}/explore?`)).toBe(true);
      expect(decodeURIComponent(href)).toContain(`kind=\\"${kind}\\"`);
    }
  });

  it('links to no Grafana when the app has none, and speaks Spanish too', async () => {
    const es = textsIn('es');
    await render(<LabBrowser />, 'es');

    await expect.element(page.getByRole('button', { name: es('lab.browser.throw') })).toBeVisible();
    expect(page.getByRole('list', { name: es('lab.browser.inGrafana') }).query()).toBeNull();
  });
});
