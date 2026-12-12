import type { HealthComponent } from '@zigordev/otel';

export const outageMinutes = 15;

export interface Outage {
  readonly startedAt: Date;
  readonly endsAt: Date;
}

const shared = globalThis as typeof globalThis & { playgroundLabOutage?: Outage };

const loopback = /^(127\.|::1$|::ffff:127\.)/;

export function currentOutage(now: Date = new Date()): Outage | undefined {
  const outage = shared.playgroundLabOutage;
  if (outage !== undefined && outage.endsAt <= now) {
    shared.playgroundLabOutage = undefined;
    return undefined;
  }
  return outage;
}

export function beginOutage(now: Date = new Date()): Outage {
  const running = currentOutage(now);
  if (running !== undefined) {
    return running;
  }
  const outage = { startedAt: now, endsAt: new Date(now.getTime() + outageMinutes * 60_000) };
  shared.playgroundLabOutage = outage;
  return outage;
}

export function endOutage(): void {
  shared.playgroundLabOutage = undefined;
}

export function comesFromOutside(request: Request): boolean {
  const [client = ''] = (request.headers.get('x-forwarded-for') ?? '').split(',');
  const address = client.trim();
  return address !== '' && !loopback.test(address);
}

export function outageParts(request: Request): readonly HealthComponent[] {
  return currentOutage() !== undefined && comesFromOutside(request)
    ? [{ name: 'lab', required: true, check: () => 'down' }]
    : [];
}
