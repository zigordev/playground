import en from '../../playground-web/messages/en.json';
import es from '../../playground-web/messages/es.json';
import type { Locale } from './locale';

export const messages: Readonly<Record<Locale, typeof en>> = { en, es };
