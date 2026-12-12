import { trace } from '@opentelemetry/api';
import { emailRequestSchema } from '@zigordev/notifications-events';
import { describe, expect, it } from 'vitest';
import { labEmailOf, labEmailTexts, traceIdOf } from './email.ts';

const to = { email: 'grace@example.com', name: 'Grace Hopper' };

describe('the lab email', () => {
  it('goes to the person in their language, with the product named, as a valid request', () => {
    const email = labEmailOf(to, 'es', 'Playground');

    expect(emailRequestSchema.parse(email)).toEqual(email);
    expect(email).toMatchObject({
      to,
      subject: 'Un correo de prueba del laboratorio de Playground',
      tags: { template: 'lab-email', locale: 'es' },
    });
    expect(email.text).toBe(
      `${labEmailTexts.es.heading}\n\n${labEmailTexts.es.body.replace('{{product}}', 'Playground')}\n`
    );
    expect(email.html).toContain('<html lang="es">');
    expect(email.html).toContain(`<h1>${labEmailTexts.es.heading}</h1>`);
  });

  it('has every text in both languages, each naming the product', () => {
    for (const texts of Object.values(labEmailTexts)) {
      expect(texts.subject).toContain('{{product}}');
      expect(texts.body).toContain('{{product}}');
    }
    expect(Object.keys(labEmailTexts)).toEqual(['en', 'es']);
  });

  it('writes a product name into the HTML as text, never as markup', () => {
    const email = labEmailOf(to, 'en', 'A & B <i>"Lab"</i>');

    expect(email.subject).toBe('A test email from the A & B <i>"Lab"</i> lab');
    expect(email.html).toContain('A &amp; B &lt;i&gt;&quot;Lab&quot;&lt;/i&gt;');
    expect(email.html).not.toContain('<i>');
  });
});

describe('the trace of a request', () => {
  const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
  const spanId = '00f067aa0ba902b7';

  it('is the id of the trace that is recorded', () => {
    expect(traceIdOf(trace.wrapSpanContext({ traceId, spanId, traceFlags: 1 }))).toBe(traceId);
  });

  it('is null when no span runs, or when its trace is not recorded', () => {
    expect(traceIdOf(undefined)).toBeNull();
    expect(traceIdOf(trace.wrapSpanContext({ traceId, spanId, traceFlags: 0 }))).toBeNull();
  });
});
