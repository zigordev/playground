import { randomUUID } from 'node:crypto';
import type { Language } from '@zigordev/email';
import type { PushRequest } from '@zigordev/notifications-events';
import type { PushTarget } from '../devices/test-push.ts';

export const labPushTemplate = 'lab-push';

export const labPushTexts = {
  en: {
    title: 'Push works',
    body: 'You asked for this push in the lab of {{product}}. It went from the API through Kafka to the notifications service, which handed it to Firebase.',
  },
  es: {
    title: 'Las notificaciones push funcionan',
    body: 'Pediste esta notificación en el laboratorio de {{product}}. Fue de la API por Kafka al servicio de notificaciones, que se la entregó a Firebase.',
  },
} as const satisfies Record<Language, { readonly title: string; readonly body: string }>;

export function labPushOf(target: PushTarget, lang: Language, product: string): PushRequest {
  const texts = labPushTexts[lang];
  return {
    device: { id: target.id, platform: target.platform, token: target.token },
    title: texts.title,
    body: texts.body.replaceAll('{{product}}', product),
    data: {},
    tags: { template: labPushTemplate, locale: lang },
  };
}

export const labFailingPushTemplate = 'lab-failing-push';

export const labMadeUpToken = 'lab-made-up-iphone';

export function labFailingPushOf(lang: Language, product: string): PushRequest {
  return {
    ...labPushOf({ id: randomUUID(), platform: 'ios', token: labMadeUpToken }, lang, product),
    tags: { template: labFailingPushTemplate, locale: lang },
  };
}
