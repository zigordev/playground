import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { type Browser, chromium, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { textsIn } from '../test/texts.ts';

declare global {
  interface Window {
    speed: Speed;
  }
}

interface Speed {
  lcp: number;
  cls: number;
  inp: number;
}

interface Shift extends PerformanceEntry {
  readonly value: number;
  readonly hadRecentInput: boolean;
}

interface Interaction extends PerformanceEntry {
  readonly interactionId: number;
}

const site = new URL(process.env.JOURNEY_URL ?? 'http://playground.localhost');
const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://playground_api:local-only@127.0.0.1:5434/playground_api';
const domain = 'journeys.example';
const budget: Speed = { lcp: 2500, cls: 0.1, inp: 200 };
const t = textsIn('en');
const ada = {
  name: 'Ada Lovelace',
  email: `ada@${domain}`,
  password: `journeys-${randomBytes(12).toString('base64url')}`,
};
const title = 'Milk from the journey';

let db: pg.Client | undefined;
let browser: Browser | undefined;

function onThisMachine(url: URL, what: string): void {
  const host = url.hostname;
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(host) && !host.endsWith('.localhost')) {
    throw new Error(`The journeys delete accounts, so ${what} has to run on this machine`);
  }
}

function watchSpeed(): void {
  window.speed = { lcp: 0, cls: 0, inp: 0 };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      window.speed.lcp = entry.startTime;
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as Shift[]) {
      if (!entry.hadRecentInput) {
        window.speed.cls += entry.value;
      }
    }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as Interaction[]) {
      if (entry.interactionId > 0) {
        window.speed.inp = Math.max(window.speed.inp, entry.duration);
      }
    }
  }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
}

async function speedOf(page: Page): Promise<Speed> {
  return page.evaluate(() => ({ ...window.speed }));
}

async function answers(): Promise<void> {
  const answer = await fetch(site).catch(() => undefined);
  if (!answer?.ok) {
    throw new Error(`Nothing answers at ${site.origin}. Start the containers first: pnpm local:up`);
  }
}

async function signUp(): Promise<void> {
  const path = '/api/auth/sign-up/email';
  const answer = await fetch(new URL(path, site), {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: site.origin },
    body: JSON.stringify(ada),
  });
  if (!answer.ok) {
    throw new Error(`${path} answered ${answer.status}`);
  }
}

beforeAll(async () => {
  onThisMachine(site, 'the site');
  onThisMachine(new URL(databaseUrl), 'the database');
  await answers();
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  db = client;
  await db.query('DELETE FROM users WHERE email LIKE $1', [`%@${domain}`]);
  await signUp();
  await db.query('UPDATE users SET email_verified = true WHERE email LIKE $1', [`%@${domain}`]);
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  await db?.query('DELETE FROM users WHERE email LIKE $1', [`%@${domain}`]);
  await db?.end();
});

describe('the journey', () => {
  it('signs in, writes a note and signs out, and each page keeps within the speed budget', async () => {
    const context = await (browser as Browser).newContext({ locale: 'en' });
    await context.addInitScript(watchSpeed);
    const page = await context.newPage();
    const speeds: Record<string, Speed> = {};
    try {
      await page.goto(new URL('/sign-in?next=/notes', site).href);
      await page.getByRole('textbox', { name: t('signIn.email') }).fill(ada.email);
      await page.getByLabel(t('signIn.password')).fill(ada.password);
      speeds['/sign-in'] = await speedOf(page);
      await page.getByRole('button', { name: t('signIn.submit'), exact: true }).click();

      await page.getByText(t('notes.empty')).waitFor();
      await page.getByRole('link', { name: t('notes.new') }).click();
      await page.getByRole('textbox', { name: t('notes.titleLabel') }).fill(title);
      await page.getByRole('button', { name: t('notes.save') }).click();
      await page.getByRole('heading', { level: 1, name: title }).waitFor();
      speeds['/notes'] = await speedOf(page);

      await page.getByRole('button', { name: t('accountMenu.label', { name: ada.name }) }).click();
      await page.getByRole('menuitem', { name: t('account.signOut') }).click();
      await page.waitForURL(new URL('/', site).href);
      await page.getByRole('heading', { level: 1, name: t('home.title') }).waitFor();
      speeds['/'] = await speedOf(page);

      await page.goto(new URL('/notes', site).href);
      expect(new URL(page.url()).pathname).toBe('/sign-in');
    } catch (error) {
      process.stdout.write(`${page.url()} showed:\n${await page.locator('body').ariaSnapshot()}\n`);
      throw error;
    } finally {
      await context.close();
    }

    for (const [path, speed] of Object.entries(speeds)) {
      process.stdout.write(
        `${path}: LCP ${Math.round(speed.lcp)} ms, CLS ${speed.cls.toFixed(3)}, INP ${Math.round(speed.inp)} ms\n`
      );
      expect.soft(speed.lcp, `LCP of ${path} in ms`).toBeLessThanOrEqual(budget.lcp);
      expect.soft(speed.cls, `CLS of ${path}`).toBeLessThanOrEqual(budget.cls);
      expect.soft(speed.inp, `INP of ${path} in ms`).toBeLessThanOrEqual(budget.inp);
    }
    expect(Object.keys(speeds)).toEqual(['/sign-in', '/notes', '/']);
  });
});
