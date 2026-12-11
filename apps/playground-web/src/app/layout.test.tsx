import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testLocale } from '../../test/locale.ts';
import { asHtml, textsIn } from '../../test/texts.ts';
import { generateMetadata } from './layout.tsx';

const request = vi.hoisted(() => ({
  mode: undefined as string | undefined,
  user: null as { readonly name: string; readonly email: string } | null,
  lab: undefined as { readonly access: 'open' | 'owner'; readonly signIn: string[] } | undefined,
  labAsked: 0,
}));

vi.mock('next/navigation', () => ({ usePathname: () => '/notes', useRouter: () => ({}) }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === 'playground.mode' && request.mode !== undefined
        ? { value: request.mode }
        : undefined,
  }),
}));
vi.mock('../lib/auth.ts', () => ({ signedInUser: async () => request.user }));
vi.mock('../lib/lab.ts', () => ({
  labOf: async () => {
    request.labAsked += 1;
    return request.lab;
  },
}));

beforeEach(() => {
  vi.stubEnv('OTEL_SERVICE_NAME', 'playground-web');
  vi.stubEnv('API_URL', 'http://playground-api:3000');
});

afterEach(() => {
  request.mode = undefined;
  request.user = null;
  request.lab = undefined;
  request.labAsked = 0;
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function layout(children: string): Promise<string> {
  const { default: RootLayout } = await import('./layout.tsx');
  return renderToStaticMarkup(await RootLayout({ children }));
}

describe('the root layout', () => {
  it('wraps every page in the shell: a skip link, a top bar, the main places and one main', async () => {
    const t = textsIn('en');

    const html = await layout('page');

    expect(html).toMatch(
      /^<html lang="en" data-mode="system"><head><\/head><body><div class="ds-app-shell">/
    );
    expect(html).toContain(
      `<a class="ds-skip-link" href="#main">${asHtml(t('app.skipToContent'))}</a>`
    );
    expect(html).toContain('<header class="ds-top-bar">');
    expect(html).toContain(`aria-label="${asHtml(t('app.home'))}"`);
    expect(html).toContain(`href="/">${asHtml(t('app.name'))}</a>`);
    expect(html).toMatch(
      new RegExp(
        `<button type="button"[^>]* aria-haspopup="dialog" aria-expanded="false" aria-label="${asHtml(t('palette.label'))}" aria-keyshortcuts="Control\\+K Meta\\+K" class="ds-command-palette__trigger">`
      )
    );
    expect(html).toContain('<span class="ds-command-palette__keys" aria-hidden="true"></span>');
    expect(html).not.toContain('role="dialog"');
    expect(html).toMatch(
      /<button type="button"[^>]* aria-haspopup="menu" aria-expanded="false"[^>]* aria-labelledby="(\S+)label \1current" class="ds-language-selector__trigger">/
    );
    expect(html).toContain(`hidden="">${asHtml(t('language.label'))}</span>`);
    expect(html).toContain(
      `class="ds-language-selector__current" lang="en">${asHtml(t('language.en'))}</span>`
    );
    expect(html).not.toContain(asHtml(t('language.es')));
    expect(html).not.toContain('role="menu"');
    expect(html).not.toContain('ds-account-menu');
    expect(html).toContain(`<nav aria-label="${asHtml(t('nav.label'))}" class="ds-app-nav">`);
    expect(html).toContain('<a class="ds-app-nav__link" aria-current="page" href="/notes">');
    expect(html).toContain('<a class="ds-app-nav__link" href="/">');
    for (const place of ['nav.home', 'nav.notes', 'nav.account'] as const) {
      expect(html).toContain(`<span class="ds-app-nav__label">${asHtml(t(place))}</span>`);
    }
    expect(html).toMatch(
      /<main id="main" tabindex="-1" class="ds-app-shell__main"><div class="[^"]+">page<\/div><\/main>/
    );
    expect(await generateMetadata()).toEqual({ title: t('app.name') });
  });

  it('renders the same with browser monitoring on, which starts in the browser only', async () => {
    vi.stubEnv('RUM_URL', '/rum');
    vi.stubEnv('OTEL_RESOURCE_ATTRIBUTES', 'deployment.environment.name=local');

    expect(await layout('page')).toMatch(
      /<main id="main" tabindex="-1" class="ds-app-shell__main"><div class="[^"]+">page<\/div><\/main>/
    );
  });

  it('puts the account menu after the language selector for someone signed in', async () => {
    request.user = { name: 'Ada Lovelace', email: 'ada@example.com' };
    const t = textsIn('en');

    const html = await layout('page');

    expect(html).toMatch(
      new RegExp(
        `<button type="button"[^>]* aria-haspopup="menu" aria-expanded="false"[^>]* aria-label="${asHtml(t('accountMenu.label', { name: 'Ada Lovelace' }))}" class="ds-account-menu__trigger">`
      )
    );
    expect(html).toContain(
      '<span class="ds-account-menu__avatar" aria-hidden="true" data-initials="AL"></span>'
    );
    const selector = html.indexOf('class="ds-language-selector__trigger"');
    expect(selector).toBeGreaterThan(-1);
    expect(selector).toBeLessThan(html.indexOf('class="ds-account-menu__trigger"'));
    expect(html).not.toContain('ada@example.com');
    expect(html).not.toContain('role="menu"');
  });

  it('shows the lab among the places only to a person the API lets in', async () => {
    const t = textsIn('en');
    const lab = `<span class="ds-app-nav__label">${asHtml(t('nav.lab'))}</span>`;
    request.user = { name: 'Grace Hopper', email: 'grace@example.com' };

    const kept = await layout('page');
    request.lab = { access: 'owner', signIn: ['email'] };
    const open = await layout('page');

    expect(kept).not.toContain('href="/lab"');
    expect(kept).not.toContain(lab);
    expect(open).toContain('<a class="ds-app-nav__link" href="/lab">');
    expect(open).toContain(lab);
  });

  it('never asks the API about the lab for a visitor without a session', async () => {
    request.lab = { access: 'open', signIn: ['email'] };

    const html = await layout('page');

    expect(request.labAsked).toBe(0);
    expect(html).not.toContain('href="/lab"');
  });

  it('draws the page in the mode the person chose, and in the system setting otherwise', async () => {
    request.mode = 'dark';
    expect(await layout('page')).toMatch(/^<html lang="en" data-mode="dark">/);

    request.mode = 'sepia';
    expect(await layout('page')).toMatch(/^<html lang="en" data-mode="system">/);
  });

  it('says it all in Spanish when Spanish is chosen', async () => {
    testLocale.current = 'es';
    const t = textsIn('es');

    const html = await layout('página');

    expect(html).toMatch(/^<html lang="es" data-mode="system">/);
    expect(html).toContain(`hidden="">${asHtml(t('language.label'))}</span>`);
    expect(html).toContain(
      `class="ds-language-selector__current" lang="es">${asHtml(t('language.es'))}</span>`
    );
    expect(html).toContain(`aria-label="${asHtml(t('palette.label'))}"`);
    expect(html).toContain(`<nav aria-label="${asHtml(t('nav.label'))}" class="ds-app-nav">`);
    expect(html).toContain(`>${asHtml(t('app.skipToContent'))}</a>`);
  });
});
