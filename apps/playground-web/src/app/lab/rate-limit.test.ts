import { describe, expect, it } from 'vitest';
import { kindOf, toneOf } from './rate-limit.ts';

describe('an answer of the rate limit', () => {
  it('is answered on 200, refused on 429, failed on any other status, and unreachable without one', () => {
    expect([200, 429, 500, 404, 0].map(kindOf)).toEqual([
      'answered',
      'refused',
      'failed',
      'failed',
      'unreachable',
    ]);
  });

  it('shows success, a warning for a refusal, and danger for the rest', () => {
    expect([200, 429, 500, 0].map(toneOf)).toEqual(['success', 'warning', 'danger', 'danger']);
  });
});
