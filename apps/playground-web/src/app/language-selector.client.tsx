'use client';

import { LanguageSelector } from '@zigordev/ui';
import { useTransition } from 'react';
import { type Locale, locales } from '../i18n/locales.ts';
import { setLanguage } from './language.ts';

export interface LanguagesProps {
  readonly locale: Locale;
  readonly label: string;
  readonly names: Readonly<Record<Locale, string>>;
}

export function Languages({ locale, label, names }: LanguagesProps) {
  const [, startTransition] = useTransition();
  return (
    <LanguageSelector
      label={label}
      value={locale}
      languages={locales.map((value) => ({ value, label: names[value] }))}
      onValueChange={(value) => startTransition(() => setLanguage(value))}
    />
  );
}
