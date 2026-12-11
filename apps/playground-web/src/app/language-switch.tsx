import { Segment, SegmentedControl } from '@zigordev/ui';
import { type Locale, locales } from '../i18n/locales.ts';
import { chooseLanguage } from './language.ts';

export interface LanguageSwitchProps {
  readonly current: Locale;
  readonly label: string;
  readonly names: Readonly<Record<Locale, string>>;
}

export function LanguageSwitch({ current, label, names }: LanguageSwitchProps) {
  return (
    <form action={chooseLanguage}>
      <SegmentedControl label={label}>
        {locales.map((locale) => (
          <Segment
            key={locale}
            type="submit"
            name="locale"
            value={locale}
            lang={locale}
            current={current === locale}
          >
            {names[locale]}
          </Segment>
        ))}
      </SegmentedControl>
    </form>
  );
}
