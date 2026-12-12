'use client';

import { Alert, Button } from '@zigordev/ui';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import styles from '../layout.module.css';
import { browserLink } from './grafana.ts';
import lab from './lab.module.css';

export interface LabBrowserProps {
  readonly grafana?: string | undefined;
  readonly children?: ReactNode;
}

const pageErrorMessage = 'A page error thrown on purpose in the lab';

export function LabBrowser({ grafana, children }: LabBrowserProps) {
  const t = useTranslations('lab.browser');
  const [thrown, setThrown] = useState(false);

  function throwPageError(): void {
    window.reportError(new Error(pageErrorMessage));
    setThrown(true);
  }

  return (
    <>
      <div className={styles.actions}>
        <Button variant="soft" onClick={throwPageError}>
          {t('throw')}
        </Button>
        {children}
      </div>
      {thrown ? <Alert tone="info">{t('thrown')}</Alert> : null}
      {grafana === undefined ? null : (
        <ul className={lab.links} aria-label={t('inGrafana')}>
          <li>
            <a href={browserLink(grafana, 'exception')} target="_blank" rel="noreferrer">
              {t('errors')}
            </a>
          </li>
          <li>
            <a href={browserLink(grafana, 'measurement')} target="_blank" rel="noreferrer">
              {t('vitals')}
            </a>
          </li>
        </ul>
      )}
    </>
  );
}
