import { afterEach, describe, expect, it } from 'vitest';
import {
  beginOutage,
  comesFromOutside,
  currentOutage,
  endOutage,
  outageMinutes,
  outageParts,
} from './outage.ts';

afterEach(() => {
  endOutage();
});

function from(forwardedFor?: string): Request {
  return new Request('http://playground.localhost/health', {
    headers: forwardedFor === undefined ? {} : { 'x-forwarded-for': forwardedFor },
  });
}

describe("the lab's outage", () => {
  it('runs for 15 minutes from its start, and a second start keeps the first', () => {
    const outage = beginOutage(new Date('2026-12-12T10:00:00.000Z'));

    expect(outageMinutes).toBe(15);
    expect(outage).toEqual({
      startedAt: new Date('2026-12-12T10:00:00.000Z'),
      endsAt: new Date('2026-12-12T10:15:00.000Z'),
    });
    expect(beginOutage(new Date('2026-12-12T10:05:00.000Z'))).toBe(outage);
    expect(currentOutage(new Date('2026-12-12T10:14:59.999Z'))).toBe(outage);
  });

  it('ends by itself when its time is up, and when it is stopped', () => {
    beginOutage(new Date('2026-12-12T10:00:00.000Z'));

    expect(currentOutage(new Date('2026-12-12T10:15:00.000Z'))).toBeUndefined();
    expect(currentOutage(new Date('2026-12-12T10:01:00.000Z'))).toBeUndefined();

    beginOutage();
    endOutage();

    expect(currentOutage()).toBeUndefined();
  });

  it('takes a request as one from outside only when its first forwarded address is not this machine', () => {
    for (const outside of ['203.0.113.7', '203.0.113.7, 172.18.0.4', '172.18.0.4', '2001:db8::7']) {
      expect(comesFromOutside(from(outside))).toBe(true);
    }
    for (const inside of [
      '127.0.0.1',
      '127.0.0.11',
      '::1',
      '::ffff:127.0.0.1',
      ' 127.0.0.1 , 203.0.113.7',
      '',
      undefined,
    ]) {
      expect(comesFromOutside(from(inside))).toBe(false);
    }
  });

  it('adds a required lab part that is down to the health check, only during the outage and only for a check from outside', async () => {
    expect(outageParts(from('203.0.113.7'))).toEqual([]);

    beginOutage();

    expect(outageParts(from('127.0.0.1'))).toEqual([]);
    const [part] = outageParts(from('203.0.113.7'));
    expect(part).toMatchObject({ name: 'lab', required: true });
    expect(await part?.check()).toBe('down');
  });
});
