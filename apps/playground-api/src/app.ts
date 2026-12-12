import { type Authenticate, addDatabase, addHealthComponent, createApi } from '@zigordev/api';
import { createAuth } from '@zigordev/auth';
import { authenticateWith, serveAuth } from '@zigordev/auth/fastify';
import { startEvents } from '@zigordev/events';
import { startFlags } from '@zigordev/flags';
import type { Logger } from '@zigordev/otel';
import { type Config, kafkaOf, signInOf } from './config.ts';
import { devices as devicesTable, notes as notesTable } from './db/schema.ts';
import { account } from './features/account/routes.ts';
import { forgetDevice } from './features/devices/repository.ts';
import { devices } from './features/devices/routes.ts';
import { hello } from './features/hello/routes.ts';
import { lab } from './features/lab/routes.ts';
import { notes } from './features/notes/routes.ts';
import { apiKeys } from './plugins/api-keys.ts';
import { serveLive } from './plugins/live.ts';
import {
  type NotificationTopics,
  notificationOutcomes,
  notificationTopicsOf,
} from './plugins/notifications.ts';
import { anyOf, sendAuthEmails } from './plugins/sign-in.ts';

export interface NotificationsTuning {
  readonly topics?: NotificationTopics;
  readonly relayInterval?: number;
}

export interface AppOptions {
  readonly config: Config;
  readonly logger: Logger;
  readonly notifications?: NotificationsTuning;
}

function productOf(service: string): { readonly name: string; readonly displayName: string } {
  const name = service.replace(/-api$/, '');
  return { name, displayName: `${name.charAt(0).toUpperCase()}${name.slice(1)}` };
}

export async function buildApp(options: AppOptions) {
  const { config, logger } = options;
  const service = config.OTEL_SERVICE_NAME;
  const signIn = signInOf(config);
  let sessions: Authenticate | undefined;
  const app = await createApi({
    service,
    logger,
    docs: {
      title: 'Playground API',
      description: 'The API of the playground: a greeting, and notes kept in PostgreSQL',
      version: '1.0.0',
      tags: [
        { name: 'hello', description: 'A greeting, to see that the API answers' },
        { name: 'notes', description: 'Notes to list, read, write and delete' },
        { name: 'account', description: 'The person who is signed in' },
        { name: 'devices', description: 'The phones that receive push messages' },
        {
          name: 'lab',
          description: "The owner's lab, where each capability of the platform can be tried",
        },
      ],
    },
    authenticate: anyOf(apiKeys(config.API_KEYS), (request) => sessions?.(request)),
  });
  const db = addDatabase(app, {
    url: config.DATABASE_URL,
    schema: { notes: notesTable, devices: devicesTable },
  });
  const topics = options.notifications?.topics ?? notificationTopicsOf(service);
  const product = productOf(service);
  if (signIn !== undefined) {
    const auth = createAuth({
      appName: product.name,
      displayName: product.displayName,
      config: signIn.config,
      methods: signIn.methods,
      appSchemes: [product.name],
      db,
      logger,
      sendEmail: sendAuthEmails({
        db,
        app: service,
        topic: topics.requests,
        product: product.displayName,
        logger,
      }),
    });
    sessions = authenticateWith(auth);
    await serveAuth(app, auth);
    serveLive(app, { url: config.DATABASE_URL, logger });
  }
  const flags = await startFlags({ app: service, file: config.FLAGS_FILE });
  addHealthComponent(app, flags.health);
  app.addHook('onClose', () => flags.stop());
  const kafka = kafkaOf(config);
  if (kafka !== undefined) {
    const relayInterval = options.notifications?.relayInterval;
    const events = startEvents({
      connection: kafka,
      db,
      logger,
      consumers: [notificationOutcomes({ topics, logger, forgetDevice })],
      ...(relayInterval === undefined ? {} : { relay: { interval: relayInterval } }),
    });
    addHealthComponent(app, events.health);
    addHealthComponent(app, events.topics);
    app.addHook('onClose', () => events.stop());
  }
  await app.register(hello, { prefix: '/api/v1', service, flags: flags.client });
  await app.register(notes, { prefix: '/api/v1/notes', db });
  await app.register(account, { prefix: '/api/v1' });
  await app.register(devices, {
    prefix: '/api/v1/devices',
    db,
    requestsTopic: topics.requests,
    product: product.displayName,
  });
  await app.register(lab, {
    prefix: '/api/v1/lab',
    settings: config,
    signIn: signIn?.methods ?? [],
    flags: flags.client,
    flagsFile: config.FLAGS_FILE,
    db,
    requestsTopic: topics.requests,
    product: product.displayName,
  });
  await app.ready();
  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
