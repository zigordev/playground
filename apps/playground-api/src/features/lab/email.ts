import { type Span, TraceFlags } from '@opentelemetry/api';
import type { Language } from '@zigordev/email';
import type { EmailRequest, Mailbox } from '@zigordev/notifications-events';

export const labEmailTemplate = 'lab-email';

export const labEmailTexts = {
  en: {
    subject: 'A test email from the {{product}} lab',
    heading: 'Email works',
    body: 'You asked for this email in the lab of {{product}}. It went from the API through Kafka to the notifications service, which sent it to you.',
  },
  es: {
    subject: 'Un correo de prueba del laboratorio de {{product}}',
    heading: 'El correo funciona',
    body: 'Pediste este correo en el laboratorio de {{product}}. Fue de la API por Kafka al servicio de notificaciones, que te lo envió.',
  },
} as const satisfies Record<
  Language,
  { readonly subject: string; readonly heading: string; readonly body: string }
>;

const entities: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(text: string): string {
  return text.replaceAll(/[&<>"']/g, (character) => entities[character] ?? character);
}

export function labEmailOf(to: Mailbox, lang: Language, product: string): EmailRequest {
  const texts = labEmailTexts[lang];
  const fill = (text: string): string => text.replaceAll('{{product}}', product);
  const heading = fill(texts.heading);
  const body = fill(texts.body);
  return {
    to,
    subject: fill(texts.subject),
    text: `${heading}\n\n${body}\n`,
    html: `<!DOCTYPE html><html lang="${lang}"><body><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(body)}</p></body></html>`,
    tags: { template: labEmailTemplate, locale: lang },
  };
}

export const labRefusedEmailTemplate = 'lab-refused-email';

export const labRefusedSender = 'refused@example.com';

export function labRefusedEmailOf(to: Mailbox, lang: Language, product: string): EmailRequest {
  return {
    ...labEmailOf(to, lang, product),
    from: { email: labRefusedSender },
    tags: { template: labRefusedEmailTemplate, locale: lang },
  };
}

export function traceIdOf(span: Span | undefined): string | null {
  const context = span?.spanContext();
  if (context === undefined || (context.traceFlags & TraceFlags.SAMPLED) === 0) {
    return null;
  }
  return context.traceId;
}
