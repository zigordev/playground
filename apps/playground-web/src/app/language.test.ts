import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from './language.ts';

const jar = vi.hoisted(() => ({ set: vi.fn() }));

vi.mock('next/headers', () => ({ cookies: async () => jar }));

afterEach(() => {
  jar.set.mockClear();
});

describe('choosing a language', () => {
  it('keeps the choice in a cookie for a year, which the page reads on the next render', async () => {
    await setLanguage('es');

    expect(jar.set).toHaveBeenCalledWith('playground.locale', 'es', {
      path: '/',
      maxAge: 31_536_000,
      sameSite: 'lax',
      httpOnly: true,
    });
  });

  it('ignores a language it does not know', async () => {
    await setLanguage('fr');
    await setLanguage(undefined);

    expect(jar.set).not.toHaveBeenCalled();
  });
});
