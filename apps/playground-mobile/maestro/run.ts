import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

interface Person {
  readonly name: string;
  readonly email: string;
  readonly password: string;
}

interface Api {
  readonly log: string;
  readonly child: ChildProcess;
}

const apiUrl = process.env.API_URL ?? 'http://127.0.0.1:3000';
const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://playground_api:local-only@127.0.0.1:5434/playground_api';
const origin = new URL(process.env.AUTH_URL ?? 'http://localhost:3001').origin;
const apiFolder = fileURLToPath(new URL('../../playground-api/', import.meta.url));
const domain = 'screens.example';
const thisMachine = new Set(['127.0.0.1', 'localhost', '[::1]']);
const startTime = 90_000;

function onThisMachine(url: string, what: string): void {
  if (!thisMachine.has(new URL(url).hostname)) {
    throw new Error(`The screen tests delete accounts, so ${what} has to run on this machine`);
  }
}

function person(name: string, handle: string): Person {
  return {
    name,
    email: `${handle}@${domain}`,
    password: `screens-${randomBytes(12).toString('base64url')}`,
  };
}

function hide(...secrets: readonly string[]): void {
  if (process.env.GITHUB_ACTIONS !== 'true') {
    return;
  }
  for (const secret of secrets) {
    process.stdout.write(`::add-mask::${secret}\n`);
  }
}

async function signUp(who: Person): Promise<void> {
  const path = '/api/auth/sign-up/email';
  const response = await fetch(new URL(path, apiUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(who),
  });
  if (!response.ok) {
    throw new Error(`${path} answered ${response.status}`);
  }
}

function finished(child: ChildProcess): Promise<number> {
  return new Promise((resolve) => {
    child.on('exit', (code) => {
      resolve(code ?? 1);
    });
  });
}

const retries = /"event":"events\.(?:relay_failed|consumer_restarting)"|"source":"opentelemetry"/;

function tail(log: string): string {
  return readFileSync(log, 'utf8')
    .trimEnd()
    .split('\n')
    .filter((line) => !retries.test(line))
    .slice(-60)
    .join('\n');
}

async function answers(): Promise<boolean> {
  try {
    return (await fetch(new URL('/api/auth/ok', apiUrl))).ok;
  } catch {
    return false;
  }
}

async function startApi(): Promise<Api> {
  const migrate = spawn(process.execPath, ['--env-file=.env.development', 'src/migrate.ts'], {
    cwd: apiFolder,
    stdio: 'inherit',
  });
  if ((await finished(migrate)) !== 0) {
    throw new Error('The migrations of the API failed, so the screen tests cannot start it');
  }
  const log = join(tmpdir(), `screens-api-${process.pid}.log`);
  const output = openSync(log, 'w');
  const child = spawn(
    process.execPath,
    ['--env-file=.env.development', '--import', '@zigordev/otel/register', 'src/main.ts'],
    { cwd: apiFolder, stdio: ['ignore', output, output] }
  );
  closeSync(output);
  const deadline = Date.now() + startTime;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`The API stopped with code ${child.exitCode}:\n${tail(log)}`);
    }
    if (await answers()) {
      return { log, child };
    }
    await sleep(500);
  }
  child.kill();
  throw new Error(`The API did not answer within ${startTime / 1000} seconds:\n${tail(log)}`);
}

function stopApi(api: Api | undefined, failed: boolean): void {
  if (api === undefined) {
    return;
  }
  api.child.kill();
  if (failed) {
    process.stderr.write(
      `The last lines the API wrote, without its retries to reach Kafka and the telemetry agent:\n${tail(api.log)}\n`
    );
  }
  rmSync(api.log, { force: true });
}

onThisMachine(apiUrl, 'the API');
onThisMachine(databaseUrl, 'the database');

const given = process.argv.slice(2);
const args = given[0] === '--' ? given.slice(1) : given;
const withApi = args.includes('--with-api');
const options = args.filter((arg) => arg !== '--with-api');

const ada = person('Ada Lovelace', 'ada');
hide(ada.password);

const api = withApi ? await startApi() : undefined;
let code = 1;
try {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  try {
    await db.query('DELETE FROM users WHERE email LIKE $1', [`%@${domain}`]);
    await signUp(ada);
    await db.query('UPDATE users SET email_verified = true WHERE email LIKE $1', [`%@${domain}`]);
  } finally {
    await db.end();
  }

  const flows = fileURLToPath(new URL('flows', import.meta.url));
  const maestro = spawn('maestro', ['test', ...options, flows], {
    stdio: 'inherit',
    env: {
      ...process.env,
      MAESTRO_CLI_NO_ANALYTICS: '1',
      MAESTRO_NAME: ada.name,
      MAESTRO_EMAIL: ada.email,
      MAESTRO_PASSWORD: ada.password,
    },
  });
  code = await finished(maestro);
} finally {
  stopApi(api, code !== 0);
}
process.exitCode = code;
