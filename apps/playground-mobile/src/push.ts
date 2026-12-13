export type Permission = 'granted' | 'denied' | 'undetermined';

export type Platform = 'android' | 'ios';

export interface PushDevice {
  readonly platform: Platform;
  prepare(channelName: string): Promise<void>;
  permission(): Promise<Permission>;
  ask(): Promise<Permission>;
  token(): Promise<string>;
}

export type Register = (token: string, platform: Platform) => Promise<string | undefined>;

export type PushState = 'on' | 'denied' | 'unavailable' | 'failed';

export type PushStep = 'prepare' | 'permission' | 'token' | 'register';

export interface PushOutcome {
  readonly state: PushState;
  readonly deviceId?: string;
  readonly failedStep?: PushStep;
}

export type PushTextKey = `push.${PushState}`;

export const pushStepTime = 15_000;

class StepTimeout extends Error {}

function within<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new StepTimeout()), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function turnOnPush(
  device: PushDevice,
  register: Register,
  channelName: string,
  stepTime: number = pushStepTime
): Promise<PushOutcome> {
  try {
    await within(device.prepare(channelName), stepTime);
  } catch {
    return { state: 'unavailable', failedStep: 'prepare' };
  }
  let permission: Permission;
  try {
    permission = await within(device.permission(), stepTime);
  } catch {
    return { state: 'unavailable', failedStep: 'permission' };
  }
  if (permission === 'undetermined') {
    permission = await device.ask();
  }
  if (permission !== 'granted') {
    return { state: 'denied' };
  }
  let token: string;
  try {
    token = await within(device.token(), stepTime);
  } catch (error) {
    return { state: error instanceof StepTimeout ? 'failed' : 'unavailable', failedStep: 'token' };
  }
  const deviceId = await register(token, device.platform);
  return deviceId === undefined
    ? { state: 'failed', failedStep: 'register' }
    : { state: 'on', deviceId };
}

export function pushTextOf(state: PushState): PushTextKey {
  return `push.${state}`;
}

export type TestPushOutcome = 'sent' | 'wait' | 'none' | 'failed';

export type SendTestPush = () => Promise<number>;

const testPushTexts = {
  sent: 'push.testSent',
  wait: 'push.testWait',
  none: 'push.testNone',
  failed: 'push.testFailed',
} as const satisfies Record<TestPushOutcome, `push.${string}`>;

export type TestPushTextKey = (typeof testPushTexts)[TestPushOutcome];

export function testPushOutcomeOf(status: number): TestPushOutcome {
  switch (status) {
    case 202:
      return 'sent';
    case 409:
      return 'none';
    case 429:
      return 'wait';
    default:
      return 'failed';
  }
}

export async function sendTestPush(send: SendTestPush): Promise<TestPushOutcome> {
  try {
    return testPushOutcomeOf(await send());
  } catch {
    return 'failed';
  }
}

export function testPushTextOf(outcome: TestPushOutcome): TestPushTextKey {
  return testPushTexts[outcome];
}

export interface DeviceMemory {
  read(): Promise<string | null>;
  write(deviceId: string): Promise<void>;
  clear(): Promise<void>;
}

export async function rememberDevice(memory: DeviceMemory, outcome: PushOutcome): Promise<void> {
  if (outcome.deviceId === undefined) {
    return;
  }
  await memory.write(outcome.deviceId).catch(() => undefined);
}

export async function stopPush(
  memory: DeviceMemory,
  remove: (deviceId: string) => Promise<void>
): Promise<void> {
  const deviceId = await memory.read().catch(() => null);
  if (deviceId === null) {
    return;
  }
  await remove(deviceId).catch(() => undefined);
  await memory.clear().catch(() => undefined);
}
