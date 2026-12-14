import { randomBytes, timingSafeEqual } from 'node:crypto';

export const runKinds = ['errors', 'slow', 'email', 'dead-letter', 'push'] as const;

export type RunKind = (typeof runKinds)[number];

export interface RunPlan {
  readonly everyMs: number;
  readonly times: number;
}

export const runPlans: Readonly<Record<RunKind, RunPlan>> = {
  errors: { everyMs: 10_000, times: 48 },
  slow: { everyMs: 10_000, times: 90 },
  email: { everyMs: 0, times: 1 },
  'dead-letter': { everyMs: 0, times: 1 },
  push: { everyMs: 0, times: 1 },
};

export interface Run {
  readonly kind: RunKind;
  readonly startedAt: Date;
  readonly endsAt: Date;
  readonly sent: number;
}

export type RunEnd = 'ended' | 'stopped';

export type Act = (key: string) => Promise<boolean>;

export interface Runs {
  start(kind: RunKind, act: Act): Run;
  stop(kind: RunKind): void;
  list(): Run[];
  holds(kind: RunKind, key: string | undefined): boolean;
  close(): void;
}

export interface RunsOptions {
  readonly plans?: Partial<Record<RunKind, RunPlan>>;
  readonly now?: () => Date;
  readonly onStart?: (run: Run) => void;
  readonly onEnd?: (run: Run, end: RunEnd) => void;
  readonly onFailure?: (kind: RunKind, error: unknown) => void;
}

interface Active {
  readonly kind: RunKind;
  readonly key: Buffer;
  readonly startedAt: Date;
  readonly endsAt: Date;
  sent: number;
  acted: number;
  timer: NodeJS.Timeout | undefined;
}

function viewOf(run: Active): Run {
  return { kind: run.kind, startedAt: run.startedAt, endsAt: run.endsAt, sent: run.sent };
}

export function createRuns(options: RunsOptions = {}): Runs {
  const plans = { ...runPlans, ...options.plans };
  const now = options.now ?? (() => new Date());
  const active = new Map<RunKind, Active>();

  function end(run: Active, how: RunEnd): void {
    clearTimeout(run.timer);
    if (active.get(run.kind) === run) {
      active.delete(run.kind);
      options.onEnd?.(viewOf(run), how);
    }
  }

  function act(run: Active, work: Act): void {
    if (active.get(run.kind) !== run) {
      return;
    }
    const plan = plans[run.kind];
    run.acted += 1;
    const last = run.acted >= plan.times;
    if (!last) {
      run.timer = setTimeout(() => act(run, work), plan.everyMs).unref();
    }
    work(run.key.toString('base64url'))
      .then(
        (answered) => {
          if (answered) {
            run.sent += 1;
          }
        },
        (error: unknown) => options.onFailure?.(run.kind, error)
      )
      .finally(() => {
        if (last) {
          end(run, 'ended');
        }
      });
  }

  return {
    start(kind, work) {
      const running = active.get(kind);
      if (running !== undefined) {
        return viewOf(running);
      }
      const plan = plans[kind];
      const startedAt = now();
      const run: Active = {
        kind,
        key: randomBytes(32),
        startedAt,
        endsAt: new Date(startedAt.getTime() + (plan.times - 1) * plan.everyMs),
        sent: 0,
        acted: 0,
        timer: undefined,
      };
      active.set(kind, run);
      options.onStart?.(viewOf(run));
      act(run, work);
      return viewOf(run);
    },
    stop(kind) {
      const running = active.get(kind);
      if (running !== undefined) {
        end(running, 'stopped');
      }
    },
    list() {
      return [...active.values()].map(viewOf);
    },
    holds(kind, key) {
      const running = active.get(kind);
      if (running === undefined || key === undefined) {
        return false;
      }
      const given = Buffer.from(key, 'base64url');
      return given.length === running.key.length && timingSafeEqual(given, running.key);
    },
    close() {
      for (const run of [...active.values()]) {
        end(run, 'stopped');
      }
    },
  };
}
