'use client';

import { Button, Pill } from '@zigordev/ui';
import { useTranslations } from 'next-intl';
import { createPlaygroundApiClient } from 'playground-api-client';
import { useState } from 'react';
import lab from './lab.module.css';
import { kindOf, type Outcome, toneOf } from './rate-limit.ts';

export interface RateLimitProps {
  readonly count: number;
}

const api = createPlaygroundApiClient({ baseUrl: '' });

async function tryOnce(): Promise<Outcome> {
  try {
    const { response } = await api.GET('/api/v1/lab/limited');
    return { status: response.status, retryAfter: Number(response.headers.get('retry-after')) };
  } catch {
    return { status: 0, retryAfter: 0 };
  }
}

export function RateLimit({ count }: RateLimitProps) {
  const t = useTranslations('lab.rateLimit');
  const [busy, setBusy] = useState(false);
  const [outcomes, setOutcomes] = useState<readonly Outcome[]>([]);

  function textOf(outcome: Outcome): string {
    switch (kindOf(outcome.status)) {
      case 'answered':
        return t('answered');
      case 'refused':
        return t('refused', { seconds: outcome.retryAfter });
      case 'unreachable':
        return t('unreachable');
      default:
        return t('failed', { status: outcome.status });
    }
  }

  async function send(): Promise<void> {
    setBusy(true);
    setOutcomes(await Promise.all(Array.from({ length: count }, tryOnce)));
    setBusy(false);
  }

  return (
    <>
      <div>
        <Button variant="soft" loading={busy} onClick={() => void send()}>
          {t('send', { count })}
        </Button>
      </div>
      {outcomes.length === 0 ? null : (
        <ol className={lab.outcomes} aria-label={t('results')}>
          {outcomes.map((outcome, index) => (
            <li key={`${index}-${outcome.status}`}>
              <Pill tone={toneOf(outcome.status)}>{textOf(outcome)}</Pill>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
