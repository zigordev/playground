import { Breadcrumbs } from '@zigordev/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getNextAuth } from '../../../lib/auth.ts';
import { labOf } from '../../../lib/lab.ts';

export const dynamic = 'force-dynamic';

const waitMs = 3000;

export default async function SlowPage() {
  await getNextAuth().requireUser('/lab/slow');
  if ((await labOf()) === undefined) {
    notFound();
  }
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  const t = await getTranslations('lab.slow');
  const nav = await getTranslations('nav');
  return (
    <>
      <Breadcrumbs
        label={nav('breadcrumbs')}
        links={[{ href: '/lab', label: nav('lab') }]}
        current={t('title')}
        renderLink={(link) => <Link href={link.href} />}
      />
      <h1>{t('title')}</h1>
      <p>{t('text', { seconds: waitMs / 1000 })}</p>
    </>
  );
}
