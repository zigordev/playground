import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from '../../test/render.tsx';
import { textsIn } from '../../test/texts.ts';
import type { Locale } from '../i18n/locales.ts';
import { Languages } from './language-selector.client.tsx';

const language = vi.hoisted(() => ({ setLanguage: vi.fn(async (_locale: unknown) => {}) }));

vi.mock('./language.ts', () => language);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function propsIn(locale: Locale) {
  const t = textsIn(locale);
  return {
    locale,
    label: t('language.label'),
    names: { en: t('language.en'), es: t('language.es') },
  };
}

async function open(locale: Locale) {
  const t = textsIn(locale);
  await userEvent.click(
    page.getByRole('button', { name: `${t('language.label')} ${t(`language.${locale}`)}` })
  );
  const menu = page.getByRole('menu', { name: t('language.label') });
  await expect.element(menu).toBeVisible();
  await expect.element(menu).toHaveFocus();
  return menu;
}

describe('the language selector', () => {
  it("shows the page's language, lists each language in its own name and keeps a new choice through the server action", async () => {
    const t = textsIn('en');
    await render(<Languages {...propsIn('en')} />);

    const menu = await open('en');

    await expect
      .element(menu.getByRole('menuitemradio', { name: t('language.en') }))
      .toHaveAttribute('aria-checked', 'true');
    const spanish = menu.getByRole('menuitemradio', { name: t('language.es') });
    await expect.element(spanish).toHaveAttribute('aria-checked', 'false');
    await expect.element(spanish.getByText(t('language.es'))).toHaveAttribute('lang', 'es');

    await userEvent.click(spanish);

    await vi.waitFor(() => expect(language.setLanguage).toHaveBeenCalledWith('es'));
    await expect.element(menu).not.toBeInTheDocument();
  });

  it('speaks Spanish, and goes back to English from the keyboard', async () => {
    await render(<Languages {...propsIn('es')} />, 'es');

    await open('es');
    await userEvent.keyboard('{Home}{Enter}');

    await vi.waitFor(() => expect(language.setLanguage).toHaveBeenCalledWith('en'));
    expect(language.setLanguage).toHaveBeenCalledOnce();
  });
});
