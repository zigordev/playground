import { Alert, Card, LinkButton, Pill, type PillTone } from '@zigordev/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { getNextAuth } from '../../lib/auth.ts';
import { apiHealth, type Health, labFlags, labOf } from '../../lib/lab.ts';
import styles from '../layout.module.css';
import lab from './lab.module.css';
import { RateLimit } from './rate-limit.client.tsx';

export const dynamic = 'force-dynamic';

const limitedPerMinute = 3;
const burst = 5;
const where = { page: 'neutral', inbox: 'info' } satisfies Record<string, PillTone>;
const healthTone = { ok: 'success', degraded: 'warning', error: 'danger' } as const;
const partTone = { up: 'success', down: 'danger', unknown: 'neutral' } as const;

const labTexts = () => getTranslations('lab');

type LabTexts = Awaited<ReturnType<typeof labTexts>>;
type Flags = NonNullable<Awaited<ReturnType<typeof labFlags>>>;

function whereOf(t: LabTexts, place: keyof typeof where): ReactNode {
  return <Pill tone={where[place]}>{t(`where.${place}`)}</Pill>;
}

function FlagsList({ t, flags }: { readonly t: LabTexts; readonly flags: Flags | undefined }) {
  if (flags === undefined) {
    return <Alert tone="danger">{t('flags.failed')}</Alert>;
  }
  if (flags.length === 0) {
    return <p>{t('flags.none')}</p>;
  }
  return (
    <dl className={lab.facts}>
      {flags.map((flag) => (
        <div key={flag.key}>
          <dt>
            <code>{flag.key}</code>
          </dt>
          <dd>
            <Pill tone={flag.value === true ? 'success' : 'neutral'}>
              {typeof flag.value === 'boolean'
                ? t(flag.value ? 'flags.on' : 'flags.off')
                : String(flag.value)}
            </Pill>
            {flag.removeBy === null ? null : (
              <span>{t('flags.removeBy', { date: new Date(`${flag.removeBy}T00:00:00Z`) })}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function HealthParts({ t, health }: { readonly t: LabTexts; readonly health: Health | undefined }) {
  if (health === undefined) {
    return <Alert tone="danger">{t('health.failed')}</Alert>;
  }
  return (
    <>
      <p className={styles.actions}>
        <Pill tone={healthTone[health.status]}>{t(`health.status.${health.status}`)}</Pill>
        <span>{t('health.version', { version: health.version })}</span>
      </p>
      <dl className={lab.facts}>
        {Object.entries(health.components).map(([name, part]) => (
          <div key={name}>
            <dt>
              <code>{name}</code>
            </dt>
            <dd>
              <Pill tone={partTone[part.status]}>{t(`health.part.${part.status}`)}</Pill>
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export default async function Lab() {
  await getNextAuth().requireUser('/lab');
  const visit = await labOf();
  if (visit === undefined) {
    notFound();
  }
  const t = await labTexts();
  const format = await getFormatter();
  const [flags, health] = await Promise.all([labFlags(), apiHealth()]);
  const methods = format.list(visit.signIn.map((method) => t(`signIn.methods.${method}`)));
  return (
    <>
      <h1>{t('title')}</h1>
      <p>{t(visit.access === 'owner' ? 'introOwner' : 'introOpen')}</p>
      <section className={lab.section} aria-labelledby="lab-template">
        <h2 id="lab-template">{t('template')}</h2>
        <ul className={lab.cards}>
          <li>
            <Card title={t('signIn.title')} end={whereOf(t, 'inbox')}>
              <p>{t('signIn.text', { methods })}</p>
              <div className={styles.actions}>
                <LinkButton render={<Link href="/sign-up" />} variant="soft">
                  {t('signIn.signUp')}
                </LinkButton>
                <LinkButton render={<Link href="/account" />} variant="outline" tone="neutral">
                  {t('signIn.account')}
                </LinkButton>
              </div>
            </Card>
          </li>
          <li>
            <Card title={t('live.title')} end={whereOf(t, 'page')}>
              <p>{t('live.text')}</p>
              <div className={styles.actions}>
                <LinkButton render={<Link href="/notes" />} variant="soft">
                  {t('live.open')}
                </LinkButton>
              </div>
            </Card>
          </li>
          <li>
            <Card title={t('flags.title')} end={whereOf(t, 'page')}>
              <p>{t('flags.text')}</p>
              <FlagsList t={t} flags={flags} />
            </Card>
          </li>
          <li>
            <Card title={t('rateLimit.title')} end={whereOf(t, 'page')}>
              <p>{t('rateLimit.text', { max: limitedPerMinute, count: burst })}</p>
              <RateLimit count={burst} />
            </Card>
          </li>
          <li>
            <Card title={t('health.title')} end={whereOf(t, 'page')}>
              <p>{t('health.text')}</p>
              <HealthParts t={t} health={health} />
            </Card>
          </li>
          <li>
            <Card title={t('docs.title')} end={whereOf(t, 'page')}>
              <p>{t('docs.text')}</p>
              <div className={styles.actions}>
                <LinkButton render={<a href="/api/v1/docs" />} variant="soft">
                  {t('docs.open')}
                </LinkButton>
              </div>
            </Card>
          </li>
          <li>
            <Card title={t('languages.title')} end={whereOf(t, 'page')}>
              <p>{t('languages.text')}</p>
            </Card>
          </li>
        </ul>
      </section>
    </>
  );
}
