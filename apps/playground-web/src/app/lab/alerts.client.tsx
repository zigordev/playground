'use client';

import { Alert, Button } from '@zigordev/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { createPlaygroundApiClient } from 'playground-api-client';
import { useEffect, useState } from 'react';
import styles from '../layout.module.css';
import { startOutage, stopOutage } from './outage-actions.ts';

export type AlertKind = 'errors' | 'slow' | 'outside' | 'email' | 'dead-letter' | 'push';

export interface LabAlertProps {
  readonly kind: AlertKind;
  readonly loud: boolean;
  readonly endsAt?: string | undefined;
}

type State =
  | { readonly step: 'idle' }
  | { readonly step: 'confirming' }
  | { readonly step: 'running'; readonly endsAt: Date }
  | { readonly step: 'ended'; readonly endedAt: Date }
  | { readonly step: 'sent'; readonly sentAt: Date }
  | { readonly step: 'refused'; readonly seconds: number }
  | { readonly step: 'failed' };

const api = createPlaygroundApiClient({ baseUrl: '' });

function isOneShot(kind: AlertKind): boolean {
  return kind === 'email' || kind === 'dead-letter' || kind === 'push';
}

async function start(kind: AlertKind, locale: string): Promise<State> {
  try {
    if (kind === 'outside') {
      const endsAt = await startOutage();
      return endsAt === undefined
        ? { step: 'failed' }
        : { step: 'running', endsAt: new Date(endsAt) };
    }
    const { data, response } = await api.POST('/api/v1/lab/alerts/{kind}', {
      params: { path: { kind } },
      headers: { 'accept-language': locale },
    });
    if (data !== undefined) {
      return isOneShot(kind)
        ? { step: 'sent', sentAt: new Date(data.startedAt) }
        : { step: 'running', endsAt: new Date(data.endsAt) };
    }
    if (response.status === 429) {
      return { step: 'refused', seconds: Number(response.headers.get('retry-after')) };
    }
    return { step: 'failed' };
  } catch {
    return { step: 'failed' };
  }
}

async function stop(kind: AlertKind): Promise<boolean> {
  try {
    if (kind === 'outside') {
      return await stopOutage();
    }
    const { response } = await api.DELETE('/api/v1/lab/alerts/{kind}', {
      params: { path: { kind } },
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function LabAlert({ kind, loud, endsAt }: LabAlertProps) {
  const t = useTranslations('lab.alerts');
  const format = useFormatter();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<State>(
    endsAt === undefined || isOneShot(kind)
      ? { step: 'idle' }
      : { step: 'running', endsAt: new Date(endsAt) }
  );

  useEffect(() => {
    if (state.step !== 'running') {
      return;
    }
    const timer = setTimeout(
      () => setState({ step: 'ended', endedAt: state.endsAt }),
      Math.max(state.endsAt.getTime() - Date.now(), 0)
    );
    return () => clearTimeout(timer);
  }, [state]);

  const time = (date: Date): string =>
    format.dateTime(date, { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });

  async function begin(): Promise<void> {
    setBusy(true);
    setState(await start(kind, locale));
    setBusy(false);
  }

  async function end(): Promise<void> {
    setBusy(true);
    setState((await stop(kind)) ? { step: 'idle' } : { step: 'failed' });
    setBusy(false);
  }

  if (state.step === 'confirming') {
    return (
      <>
        <Alert tone="warning">{t('confirm')}</Alert>
        <div className={styles.actions}>
          <Button tone="danger" loading={busy} onClick={() => void begin()}>
            {t('yes')}
          </Button>
          <Button variant="outline" tone="neutral" onClick={() => setState({ step: 'idle' })}>
            {t('cancel')}
          </Button>
        </div>
      </>
    );
  }

  if (state.step === 'running') {
    return (
      <>
        <Alert tone="info">{t('running', { time: time(state.endsAt) })}</Alert>
        <div className={styles.actions}>
          <Button variant="outline" tone="neutral" loading={busy} onClick={() => void end()}>
            {t('stop')}
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      {state.step === 'ended' ? (
        <Alert tone="success">{t('ended', { time: time(state.endedAt) })}</Alert>
      ) : null}
      {state.step === 'sent' ? (
        <Alert tone="success">{t('sent', { time: time(state.sentAt) })}</Alert>
      ) : null}
      {state.step === 'refused' ? (
        <Alert tone="warning">{t('refused', { seconds: state.seconds })}</Alert>
      ) : null}
      {state.step === 'failed' ? <Alert tone="danger">{t('failed')}</Alert> : null}
      <div className={styles.actions}>
        <Button
          variant="soft"
          tone={loud ? 'danger' : 'accent'}
          loading={busy}
          onClick={() => (loud ? setState({ step: 'confirming' }) : void begin())}
        >
          {t(isOneShot(kind) ? 'send' : 'start')}
        </Button>
      </div>
    </>
  );
}
