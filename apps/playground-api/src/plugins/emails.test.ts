import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { recipientOf, requestIdOf } from './emails.ts';

describe('requestIdOf', () => {
  it('gives one UUID for one key of one app, and another for any other', () => {
    const id = requestIdOf('playground-api', 'auth-verify-email-abc');

    expect(z.uuid().safeParse(id).success).toBe(true);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(requestIdOf('playground-api', 'auth-verify-email-abc')).toBe(id);
    expect(requestIdOf('playground-api', 'auth-verify-email-abd')).not.toBe(id);
    expect(requestIdOf('shop-api', 'auth-verify-email-abc')).not.toBe(id);
  });
});

describe('recipientOf', () => {
  it('keeps the name when an address header can carry it, and the address alone when not', () => {
    expect(recipientOf('ada@example.com', '  Ada Lovelace ')).toEqual({
      email: 'ada@example.com',
      name: 'Ada Lovelace',
    });
    expect(recipientOf('ada@example.com', 'Ada\r\nBcc: eve@example.com')).toEqual({
      email: 'ada@example.com',
    });
  });
});
