'use client';

import { Alert, Button } from '@zigordev/ui';
import { useLocale, useTranslations } from 'next-intl';
import { createPlaygroundApiClient } from 'playground-api-client';
import { useState } from 'react';
import { isTraceId, pushMetricLink, traceLink, traceLogsLink } from './grafana.ts';
import lab from './lab.module.css';

export interface LabPushProps {
  readonly grafana?: string | undefined;
}

interface Requested {
  readonly requestId: string;
  readonly deviceId: string;
}

type Outcome =
  | {
      readonly kind: 'requested';
      readonly requests: readonly Requested[];
      readonly traceId: string | null;
    }
  | { readonly kind: 'none' }
  | { readonly kind: 'refused'; readonly seconds: number }
  | { readonly kind: 'failed' };

const api = createPlaygroundApiClient({ baseUrl: '' });

async function request(locale: string): Promise<Outcome> {
  try {
    const { data, response } = await api.POST('/api/v1/lab/push', {
      headers: { 'accept-language': locale },
    });
    if (data !== undefined) {
      return { kind: 'requested', requests: data.requests, traceId: data.traceId };
    }
    if (response.status === 409) {
      return { kind: 'none' };
    }
    if (response.status === 429) {
      return { kind: 'refused', seconds: Number(response.headers.get('retry-after')) };
    }
    return { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}

export function LabPush({ grafana }: LabPushProps) {
  const t = useTranslations('lab.push');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | undefined>();

  async function send(): Promise<void> {
    setBusy(true);
    setOutcome(await request(locale));
    setBusy(false);
  }

  return (
    <>
      <div>
        <Button variant="soft" loading={busy} onClick={() => void send()}>
          {t('send')}
        </Button>
      </div>
      {outcome?.kind === 'none' ? <Alert tone="info">{t('none')}</Alert> : null}
      {outcome?.kind === 'refused' ? (
        <Alert tone="warning">{t('refused', { seconds: outcome.seconds })}</Alert>
      ) : null}
      {outcome?.kind === 'failed' ? <Alert tone="danger">{t('failed')}</Alert> : null}
      {outcome?.kind === 'requested' ? (
        <>
          <Alert tone="success">{t('requested', { count: outcome.requests.length })}</Alert>
          <dl className={lab.facts}>
            {outcome.requests.map(({ requestId }) => (
              <div key={requestId}>
                <dt>{t('request')}</dt>
                <dd>
                  <code>{requestId}</code>
                </dd>
              </div>
            ))}
          </dl>
          {grafana === undefined ? null : (
            <ul className={lab.links} aria-label={t('inGrafana')}>
              {isTraceId(outcome.traceId) ? (
                <>
                  <li>
                    <a href={traceLink(grafana, outcome.traceId)} target="_blank" rel="noreferrer">
                      {t('trace')}
                    </a>
                  </li>
                  <li>
                    <a
                      href={traceLogsLink(grafana, outcome.traceId)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t('logs')}
                    </a>
                  </li>
                </>
              ) : null}
              <li>
                <a href={pushMetricLink(grafana)} target="_blank" rel="noreferrer">
                  {t('metric')}
                </a>
              </li>
            </ul>
          )}
        </>
      ) : null}
    </>
  );
}
