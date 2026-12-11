import type { PillTone } from '@zigordev/ui';

export interface Outcome {
  readonly status: number;
  readonly retryAfter: number;
}

export type OutcomeKind = 'answered' | 'refused' | 'failed' | 'unreachable';

export function kindOf(status: number): OutcomeKind {
  if (status === 200) {
    return 'answered';
  }
  if (status === 429) {
    return 'refused';
  }
  return status === 0 ? 'unreachable' : 'failed';
}

const tones: Readonly<Record<OutcomeKind, PillTone>> = {
  answered: 'success',
  refused: 'warning',
  failed: 'danger',
  unreachable: 'danger',
};

export function toneOf(status: number): PillTone {
  return tones[kindOf(status)];
}
