import type { Language } from '@zigordev/email';
import type { Platform, PushRequest } from '@zigordev/notifications-events';

export interface PushTarget {
  readonly id: string;
  readonly platform: Platform;
  readonly token: string;
}

export const testPushTexts = {
  en: {
    title: 'Notifications work',
    body: 'This is the test notification you asked for in {{product}}.',
  },
  es: {
    title: 'Las notificaciones funcionan',
    body: 'Esta es la notificación de prueba que pediste en {{product}}.',
  },
} as const satisfies Record<Language, { readonly title: string; readonly body: string }>;

export function testPushOf(target: PushTarget, lang: Language, product: string): PushRequest {
  const texts = testPushTexts[lang];
  return {
    device: { id: target.id, platform: target.platform, token: target.token },
    title: texts.title,
    body: texts.body.replaceAll('{{product}}', product),
    data: {},
    tags: { template: 'test-push', locale: lang },
  };
}
