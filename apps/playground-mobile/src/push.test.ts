import { describe, expect, it, vi } from 'vitest';
import en from '../../playground-web/messages/en.json';
import es from '../../playground-web/messages/es.json';
import {
  type Permission,
  type PushDevice,
  pushTextOf,
  rememberDevice,
  sendTestPush,
  stopPush,
  type TestPushOutcome,
  testPushOutcomeOf,
  testPushTextOf,
  turnOnPush,
} from './push';

function device(answers: {
  readonly permission?: Permission;
  readonly asked?: Permission;
  readonly token?: string | Error;
  readonly prepare?: Error;
}): PushDevice & { readonly calls: string[] } {
  const calls: string[] = [];
  return {
    platform: 'android',
    calls,
    async prepare(channelName) {
      calls.push(`prepare ${channelName}`);
      if (answers.prepare) {
        throw answers.prepare;
      }
    },
    async permission() {
      calls.push('permission');
      return answers.permission ?? 'granted';
    },
    async ask() {
      calls.push('ask');
      return answers.asked ?? 'granted';
    },
    async token() {
      calls.push('token');
      if (answers.token instanceof Error) {
        throw answers.token;
      }
      return answers.token ?? 'fcm-token';
    },
  };
}

describe('turnOnPush', () => {
  it('creates the channel first, reads the token of a phone that allows it, and registers it', async () => {
    const phone = device({});
    const register = vi.fn().mockResolvedValue('device-1');

    expect(await turnOnPush(phone, register, 'Notes')).toEqual({
      state: 'on',
      deviceId: 'device-1',
    });
    expect(phone.calls).toEqual(['prepare Notes', 'permission', 'token']);
    expect(register).toHaveBeenCalledWith('fcm-token', 'android');
  });

  it('asks the person when they have not answered yet, and takes their yes', async () => {
    const phone = device({ permission: 'undetermined', asked: 'granted' });

    expect(await turnOnPush(phone, async () => 'device-2', 'Notes')).toEqual({
      state: 'on',
      deviceId: 'device-2',
    });
    expect(phone.calls).toEqual(['prepare Notes', 'permission', 'ask', 'token']);
  });

  it('stops without a token when the person says no, or said no before', async () => {
    const register = vi.fn();

    expect(
      await turnOnPush(device({ permission: 'undetermined', asked: 'denied' }), register, 'Notes')
    ).toEqual({ state: 'denied' });
    expect(await turnOnPush(device({ permission: 'denied' }), register, 'Notes')).toEqual({
      state: 'denied',
    });
    expect(register).not.toHaveBeenCalled();
  });

  it('says the build cannot receive push when the phone has no channel or no token, as without Firebase', async () => {
    expect(
      await turnOnPush(device({ prepare: new Error('no channel') }), vi.fn(), 'Notes')
    ).toEqual({ state: 'unavailable', failedStep: 'prepare' });
    expect(
      await turnOnPush(
        device({ token: new Error('FirebaseApp is not initialized') }),
        vi.fn(),
        'Notes'
      )
    ).toEqual({ state: 'unavailable', failedStep: 'token' });
  });

  it('says it failed when the API does not keep the token', async () => {
    expect(await turnOnPush(device({}), async () => undefined, 'Notes')).toEqual({
      state: 'failed',
      failedStep: 'register',
    });
  });
});

describe('turnOnPush on a phone that does not answer', () => {
  const never = () => new Promise<never>(() => undefined);

  it('gives up on each step of the phone after its time, and names the step', async () => {
    const stuck = (step: 'prepare' | 'permission' | 'token') => ({
      ...device({}),
      [step]: never,
    });

    expect(await turnOnPush(stuck('prepare'), vi.fn(), 'Notes', 5)).toEqual({
      state: 'unavailable',
      failedStep: 'prepare',
    });
    expect(await turnOnPush(stuck('permission'), vi.fn(), 'Notes', 5)).toEqual({
      state: 'unavailable',
      failedStep: 'permission',
    });
    expect(await turnOnPush(stuck('token'), vi.fn(), 'Notes', 5)).toEqual({
      state: 'failed',
      failedStep: 'token',
    });
  });

  it('waits for the person to answer the question, however long they take', async () => {
    const slow = device({ permission: 'undetermined' });
    const answered = {
      ...slow,
      ask: () =>
        new Promise<'granted'>((resolve) => {
          setTimeout(() => resolve('granted'), 20);
        }),
    };

    expect(await turnOnPush(answered, async () => 'device-8', 'Notes', 5)).toEqual({
      state: 'on',
      deviceId: 'device-8',
    });
  });
});

describe('pushTextOf', () => {
  it('names the text of each state', () => {
    expect(pushTextOf('on')).toBe('push.on');
    expect(pushTextOf('denied')).toBe('push.denied');
    expect(pushTextOf('unavailable')).toBe('push.unavailable');
    expect(pushTextOf('failed')).toBe('push.failed');
  });
});

function memory(stored: string | null = null, failing = false) {
  const state = { stored, cleared: false };
  return {
    state,
    async read() {
      if (failing) {
        throw new Error('the keychain is locked');
      }
      return state.stored;
    },
    async write(deviceId: string) {
      if (failing) {
        throw new Error('the keychain is locked');
      }
      state.stored = deviceId;
    },
    async clear() {
      state.cleared = true;
      state.stored = null;
    },
  };
}

describe('rememberDevice', () => {
  it('keeps the id of a registered phone, and nothing otherwise', async () => {
    const kept = memory();
    await rememberDevice(kept, { state: 'on', deviceId: 'device-3' });
    expect(kept.state.stored).toBe('device-3');

    const none = memory();
    await rememberDevice(none, { state: 'denied' });
    expect(none.state.stored).toBeNull();
  });

  it('carries on when the phone cannot keep it', async () => {
    await expect(
      rememberDevice(memory(null, true), { state: 'on', deviceId: 'device-4' })
    ).resolves.toBeUndefined();
  });
});

describe('stopPush', () => {
  it("tells the API to forget the phone it registered, before the person's session ends, and forgets the id", async () => {
    const kept = memory('device-5');
    const remove = vi.fn().mockResolvedValue(undefined);

    await stopPush(kept, remove);

    expect(remove).toHaveBeenCalledWith('device-5');
    expect(kept.state).toEqual({ stored: null, cleared: true });
  });

  it('does nothing for a phone that never turned push on, or cannot read its memory', async () => {
    const remove = vi.fn();

    await stopPush(memory(), remove);
    await stopPush(memory('device-6', true), remove);

    expect(remove).not.toHaveBeenCalled();
  });

  it('forgets the id even when the API cannot be reached, so sign-out goes on', async () => {
    const kept = memory('device-7');

    await expect(
      stopPush(kept, async () => {
        throw new Error('fetch failed');
      })
    ).resolves.toBeUndefined();
    expect(kept.state.cleared).toBe(true);
  });
});

describe('sendTestPush', () => {
  it('says the test is on its way when the API answers 202', async () => {
    expect(await sendTestPush(async () => 202)).toBe('sent');
  });

  it('asks the person to wait when the API answers 429, after a test less than a minute ago', async () => {
    expect(await sendTestPush(async () => 429)).toBe('wait');
  });

  it('says the phone is no longer registered when the API answers 409', async () => {
    expect(await sendTestPush(async () => 409)).toBe('none');
  });

  it.each([400, 401, 500, 503])('calls any other answer, such as %i, a failure', async (status) => {
    expect(await sendTestPush(async () => status)).toBe('failed');
  });

  it('calls a request that never answers a failure', async () => {
    expect(
      await sendTestPush(async () => {
        throw new Error('timed out');
      })
    ).toBe('failed');
  });
});

describe('testPushTextOf', () => {
  const outcomes: readonly TestPushOutcome[] = ['sent', 'wait', 'none', 'failed'];

  it('names a text that exists in both languages for every outcome', () => {
    for (const outcome of outcomes) {
      const key = testPushTextOf(outcome).replace('push.', '') as keyof typeof en.push;
      expect(en.push[key]).toEqual(expect.any(String));
      expect(es.push[key]).toEqual(expect.any(String));
    }
    expect(new Set(outcomes.map(testPushTextOf)).size).toBe(outcomes.length);
  });

  it('maps each answer of the API to one outcome', () => {
    expect([202, 409, 429, 500].map(testPushOutcomeOf)).toEqual(['sent', 'none', 'wait', 'failed']);
  });
});
