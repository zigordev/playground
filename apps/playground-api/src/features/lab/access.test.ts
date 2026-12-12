import { describe, expect, it } from 'vitest';
import { readConfig } from '../../config.ts';
import { labAccessOf } from './access.ts';

const verified = { email: 'grace@example.com', emailVerified: true };

describe('the access to the lab', () => {
  it('is kept for the owner, whatever the case of the address', () => {
    const accessOf = labAccessOf({ LAB_OPEN: false, LAB_OWNER_EMAIL: 'Grace@Example.com' });

    expect(accessOf(verified)).toBe('owner');
    expect(accessOf({ email: 'ada@example.com', emailVerified: true })).toBeUndefined();
  });

  it('is open to every verified address when the lab is open', () => {
    const accessOf = labAccessOf({ LAB_OPEN: true, LAB_OWNER_EMAIL: 'grace@example.com' });

    expect(accessOf({ email: 'ada@example.com', emailVerified: true })).toBe('open');
  });

  it('is never given to an address that is not verified, or to nobody', () => {
    const accessOf = labAccessOf({ LAB_OPEN: true, LAB_OWNER_EMAIL: 'grace@example.com' });

    expect(accessOf({ ...verified, emailVerified: false })).toBeUndefined();
    expect(accessOf(null)).toBeUndefined();
    expect(accessOf(undefined)).toBeUndefined();
  });

  it('is given to nobody without an owner or the open lab', () => {
    expect(labAccessOf({ LAB_OPEN: false })(verified)).toBeUndefined();
  });
});

describe('the settings of the lab', () => {
  const base = {
    OTEL_SERVICE_NAME: 'playground-api',
    DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/nothing',
  };

  it('keep the lab shut, with no owner, unless told otherwise', () => {
    const config = readConfig(base);

    expect(config.LAB_OPEN).toBe(false);
    expect(config.LAB_OWNER_EMAIL).toBeUndefined();
  });

  it('read an empty owner, as a compose file passes on a missing secret, as no owner', () => {
    expect(readConfig({ ...base, LAB_OWNER_EMAIL: '' }).LAB_OWNER_EMAIL).toBeUndefined();
  });

  it('open the lab with true, and refuse an owner that is not an address', () => {
    expect(readConfig({ ...base, LAB_OPEN: 'true' }).LAB_OPEN).toBe(true);
    expect(() => readConfig({ ...base, LAB_OWNER_EMAIL: 'grace' })).toThrow(/LAB_OWNER_EMAIL/);
  });
});
