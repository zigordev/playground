import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRuns, type Run, type RunEnd, runPlans } from './runs.ts';

const startedAt = new Date('2026-12-12T10:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers({ now: startedAt });
});

afterEach(() => {
  vi.useRealTimers();
});

function track() {
  const started: Run[] = [];
  const ended: Array<{ run: Run; end: RunEnd }> = [];
  const failed: unknown[] = [];
  const runs = createRuns({
    plans: { errors: { everyMs: 1000, times: 3 } },
    onStart: (run) => started.push(run),
    onEnd: (run, end) => ended.push({ run, end }),
    onFailure: (_kind, error) => failed.push(error),
  });
  return { runs, started, ended, failed };
}

describe('the plans of the alert runs', () => {
  it('runs the failing requests for about 8 minutes and the slow ones for about 15, every 10 seconds', () => {
    expect(runPlans.errors).toEqual({ everyMs: 10_000, times: 48 });
    expect(runPlans.slow).toEqual({ everyMs: 10_000, times: 90 });
  });

  it('sends one refused email, one unknown event and one failing push, since their counters start at zero', () => {
    expect(runPlans.email.times).toBe(1);
    expect(runPlans['dead-letter'].times).toBe(1);
    expect(runPlans.push.times).toBe(1);
  });
});

describe('an alert run', () => {
  it('acts at once, then at each step, and ends after its last act', async () => {
    const { runs, started, ended } = track();
    const keys: string[] = [];
    const run = runs.start('errors', async (key) => {
      keys.push(key);
      return true;
    });

    expect(run).toEqual({
      kind: 'errors',
      startedAt,
      endsAt: new Date('2026-12-12T10:00:02.000Z'),
      sent: 0,
    });
    expect(started).toEqual([run]);
    await vi.advanceTimersByTimeAsync(0);
    expect(keys).toHaveLength(1);
    expect(runs.list()).toEqual([{ ...run, sent: 1 }]);

    await vi.advanceTimersByTimeAsync(2000);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
    expect(runs.list()).toEqual([]);
    expect(ended).toEqual([{ run: { ...run, sent: 3 }, end: 'ended' }]);

    await vi.advanceTimersByTimeAsync(5000);
    expect(keys).toHaveLength(3);
  });

  it('counts only the acts that got the answer they asked for, and reports the ones that threw', async () => {
    const { runs, ended, failed } = track();
    const answers = [true, false];
    runs.start('errors', async () => {
      const answer = answers.shift();
      if (answer === undefined) {
        throw new Error('connection refused');
      }
      return answer;
    });

    await vi.advanceTimersByTimeAsync(2000);

    expect(ended.map(({ run, end }) => [run.sent, end])).toEqual([[1, 'ended']]);
    expect(failed).toEqual([new Error('connection refused')]);
  });

  it('answers a second start of the same kind with the run going on', async () => {
    const { runs, started } = track();
    const first = runs.start('errors', async () => true);
    await vi.advanceTimersByTimeAsync(500);
    const second = runs.start('errors', async () => true);

    expect(second).toEqual({ ...first, sent: 1 });
    expect(started).toHaveLength(1);
  });

  it('runs each kind on its own', async () => {
    const { runs } = track();
    runs.start('errors', async () => true);
    runs.start('email', async () => true);

    expect(runs.list().map((run) => run.kind)).toEqual(['errors', 'email']);
    await vi.advanceTimersByTimeAsync(0);
    expect(runs.list().map((run) => run.kind)).toEqual(['errors']);
  });

  it('stops when asked, acts no more, and ignores a stop when nothing runs', async () => {
    const { runs, ended } = track();
    let acts = 0;
    runs.start('errors', async () => {
      acts += 1;
      return true;
    });
    await vi.advanceTimersByTimeAsync(0);
    runs.stop('errors');
    runs.stop('slow');
    await vi.advanceTimersByTimeAsync(5000);

    expect(acts).toBe(1);
    expect(runs.list()).toEqual([]);
    expect(ended.map(({ end }) => end)).toEqual(['stopped']);
  });

  it('stops every run when it closes', async () => {
    const { runs, ended } = track();
    runs.start('errors', async () => true);
    runs.start('slow', async () => true);
    runs.close();
    await vi.advanceTimersByTimeAsync(20_000);

    expect(runs.list()).toEqual([]);
    expect(ended.map(({ run, end }) => [run.kind, end])).toEqual([
      ['errors', 'stopped'],
      ['slow', 'stopped'],
    ]);
  });

  it("holds only its own run's key, and nothing once the run is over", async () => {
    const { runs } = track();
    let key = '';
    runs.start('errors', async (given) => {
      key = given;
      return true;
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(runs.holds('errors', key)).toBe(true);
    expect(runs.holds('slow', key)).toBe(false);
    expect(runs.holds('errors', undefined)).toBe(false);
    expect(runs.holds('errors', 'short')).toBe(false);
    expect(runs.holds('errors', `${key.startsWith('A') ? 'B' : 'A'}${key.slice(1)}`)).toBe(false);
    runs.stop('errors');
    expect(runs.holds('errors', key)).toBe(false);
  });

  it('works without any callback, on the real clock', () => {
    vi.useRealTimers();
    const runs = createRuns();
    const run = runs.start('dead-letter', async () => true);

    expect(run.endsAt).toEqual(run.startedAt);
    runs.close();
  });
});
