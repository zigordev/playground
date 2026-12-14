# playground

The test product of the zigordev platform: an API with its own PostgreSQL and a web app, deployed to <https://playground.zigordev.com> by every green merge to `main`, and a phone app for iOS and Android, tried on this Mac's simulators. People sign up, sign in and keep their notes there, in English or Spanish, and the emails of sign-in go out through the notifications service. It was made on 2026-11-24 from the product template of [toolkit](https://github.com/zigordev/toolkit) at version 1.19.0, and keeps the template's shape on purpose. It took a fresh copy of the template at version 1.46.0 on 2026-11-26, its browser monitoring at 1.47.0 and its live updates at 1.49.0 on 2026-11-27, the template again at 1.65.0 on 2026-12-11, and its phone app at 1.67.0 on 2026-12-13.

## What it is

A product on the platform is an API and a web app that is one of its clients. The playground is the smallest product of that shape, wired with the shared packages that toolkit publishes on npm as `@zigordev/*`.

| Path                                   | What it holds                                                                                                                                                                                                                                                               |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/playground-api`                  | The API: a Fastify service on `@zigordev/api` with a greeting behind a feature flag, the notes and sign-in, whose emails it sends to the notifications service over Kafka. Its flags in `flags.json`, its migrations in `drizzle/`, its `openapi.json` and its `Dockerfile` |
| `apps/playground-web`                  | The web app: a Next.js app that shows what the API says and holds the sign-in pages, its texts in `messages/en.json` and `messages/es.json`, its inlang project in `project.inlang/`, and the `Dockerfile` of it                                                            |
| `apps/playground-mobile`               | The phone app: an Expo app for iOS and Android, one more client of the API, with sign-in, the notes and push. Its screens in `app/`, its logic in `src/`, its screen tests in `maestro/`                                                                                    |
| `packages/playground-api-client`       | The API's typed client: the types written from `openapi.json`, and `createPlaygroundApiClient()` on openapi-fetch                                                                                                                                                           |
| `packages/playground-client-generator` | The one package that writes those types, with openapi-typescript on its own TypeScript 5.9.3                                                                                                                                                                                |
| `compose.yaml`                         | The whole product as it runs everywhere: both apps, the API's migrate job and the product's PostgreSQL, each with its limits and health check                                                                                                                               |
| `compose.local.yaml`                   | What differs on the laptop: the images are built here, and the address is `playground.localhost`                                                                                                                                                                            |
| `compose.production.yaml`              | What differs in production: the address, and that the deploy runs the migrate job itself                                                                                                                                                                                    |
| `compose.test.ts`                      | The test that holds the three compose files and the two Dockerfiles to the container rules                                                                                                                                                                                  |
| `package.json`                         | The scripts `local:up`, `local:down`, `local:reset`, `check:contract` and `test:journeys`                                                                                                                                                                                   |
| `.env.production.example`              | The names of the secrets that production needs. Only the names: the values live in AWS Parameter Store                                                                                                                                                                      |
| `.github/workflows/ci.yml`             | The product's caller: the pipeline on every pull request, then publish and deploy on every merge to `main`                                                                                                                                                                  |
| `docs/`                                | How to start it on a clean laptop, how it reaches production, what a user can do, and the decisions about this repo                                                                                                                                                         |

Its product name is `playground`, so its apps are `playground-api`, `playground-web` and `playground-mobile`. Every app has one name, in its folder, its package, its compose service, its image and its telemetry.

## Why it exists

It has two jobs.

- **It proves the platform.** It is the product of step 3.9 of the Build plan: a version deployed from a merge with no manual step, a broken version that rolls itself back, and a host destroyed and rebuilt that serves it again within an hour. After that, every new version of toolkit reaches it through Renovate, as it reaches every product.
- **It is the owner's place to try the platform's pieces together**, through pull requests like any other change, and through [its lab](#the-lab) at `/lab`.

[Record 0001](docs/adr/0001-the-playground-is-the-platforms-public-test-product.md) holds the decision.

## What it is built with

| Tool                             | What it does here                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js 26                       | Runs both apps. The API's TypeScript files run directly, with no build step                                                                 |
| Fastify 5                        | Serves the API's routes                                                                                                                     |
| Next.js 16                       | Builds the web app, and renders its page on the server at each request                                                                      |
| React 19                         | The web app's pages                                                                                                                         |
| next-intl                        | Picks each request's language, and gives each page its texts in English or Spanish                                                          |
| `@zigordev/ui`                   | Every button, field, checkbox and message on the pages, from the design system, in light and in dark                                        |
| React Hook Form                  | Every form, checked by a Zod schema, with each problem shown under its field in the person's language                                       |
| TanStack Query                   | The notes forms' writes from the browser, through `openapi-react-query` on the typed client                                                 |
| Playwright and axe               | Open every page in Chromium and check it for accessibility and for its content security policy, and walk the journey against the containers |
| `@zigordev/rum`                  | Browser monitoring with Grafana Faro, sending to `/rum` on the product's own address                                                        |
| `@zigordev/live`                 | Tells the notes pages at once that a note changed, so they fetch it again                                                                   |
| Expo and React Native            | The mobile app, `apps/playground-mobile`, for iOS and Android, with one file per screen through Expo Router                                 |
| `@zigordev/ui-native`            | Every button, field, checkbox and message on the mobile app's screens, from the design system, in light and in dark                         |
| Better Auth's Expo client        | Sign-in on the mobile app, with the session kept in the phone's secure store through `expo-secure-store`                                    |
| The inlang CLI                   | Checks the texts inside `pnpm check`, through the `texts` rule of `zigordev check`                                                          |
| `@zigordev/config`               | Reads each app's settings from the environment once, and stops the app when one is wrong                                                    |
| `@zigordev/otel`                 | Each app's traces, metrics and log lines, and the answer of its health route                                                                |
| `@zigordev/api`                  | The API's base: the error format, paging, sign-in checks, the OpenAPI pages, the database and the stop                                      |
| PostgreSQL 18                    | The product's database, in a container of its own on a network of its own                                                                   |
| Drizzle                          | The API's queries, and with drizzle-kit the SQL of each migration                                                                           |
| `@zigordev/test`                 | A real PostgreSQL for the API's tests, with one migrated copy per test file, and a real Kafka                                               |
| `@zigordev/events`               | Saves each email request in the API's own database, sends it on to Kafka, and reads what became of it                                       |
| `@zigordev/notifications-events` | The request and outcome events of the notifications service, and the names of their topics                                                  |
| Docker Compose                   | Runs the product as one project of two containers, on the network of the shared services                                                    |
| The Node.js image                | The official image on Alpine Linux, at the same Node.js version as `mise.toml`. Both images are built on                                    |
| Vitest 5                         | Tests the routes and the page, each app once as a real process, and the compose files                                                       |

## Quick start

There are two ways to run it. The first is the product as it runs in production, in containers. The second is the two apps as plain processes, which needs no Docker.

### In containers, behind the shared services

It needs Docker. The shared services come with it: the ingress, the telemetry agent and Grafana are the package `@zigordev/stack`, which [platform](https://github.com/zigordev/platform) publishes and this folder takes from npm. From this folder:

```bash
pnpm local:up
```

The script has two halves. `zigordev-stack up` starts the shared services and waits until each one is healthy. When they already run, it changes nothing. `docker compose up` then builds both images, starts both containers, and returns when both are healthy. The first build takes a few minutes, most of them downloads.

| Address                                    | Answers                                                                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `http://playground.localhost`              | The page. It reads "Hello from playground-api"                                                                                              |
| `http://playground.localhost/api/v1/hello` | The API, at the same address as the page: `{"message":"Hello from playground-api"}`                                                         |
| `http://playground.localhost/health`       | The web app's health: `ok` while the API is up, and `degraded` while it is down                                                             |
| `http://grafana.localhost`                 | Grafana. The dashboard named App, in the folder zigordev, lists `playground-api` and `playground-web`                                       |
| `http://mail.localhost`                    | Mailpit, with the emails that sign-in sent, once the notifications service runs too, as [the emails](#the-emails-through-notifications) say |

`pnpm local:down` stops and removes the two containers, and leaves the shared services running, because other products use them. `pnpm local:reset` does the same, removes the product's volumes, and starts it again.

[The laptop platform](https://github.com/zigordev/toolkit/blob/main/docs/handbook/the-laptop-platform.md) explains the shared services and what an app does to be served. [Telemetry](https://github.com/zigordev/toolkit/blob/main/docs/handbook/telemetry.md) follows one request of the template, which this product copies, through Grafana, as a trace, a log line and a metric.

### While you edit one app: hot reload

With the product up in containers, run the one app you are editing on this Mac itself. From this folder:

```bash
pnpm dev web
pnpm dev api
```

| Command        | What runs                                                   | Its address             | A saved change                               |
| -------------- | ----------------------------------------------------------- | ----------------------- | -------------------------------------------- |
| `pnpm dev web` | `next dev`, the web app's dev server                        | `http://127.0.0.1:3001` | Shows on the next look at the page, at once  |
| `pnpm dev api` | The API under `node --watch`, which restarts it on a change | `http://127.0.0.1:3000` | The API answers with it about a second later |

No image is built, and the rest of the product keeps running in its containers, behind the shared services. `pnpm dev` alone says how to name the app.

By default the web app's dev server asks the API in its container, through the ingress at `http://playground.localhost`. So `pnpm local:up` has to run first. To see a change of the API on the page, run both: `pnpm dev api` in one terminal, and this in a second:

```bash
API_URL=http://127.0.0.1:3000 pnpm dev web
```

Each app reads its dev settings from its own `.env.development`. The file holds no secret, so it is committed. The app checks those settings with the same schema as in its container, and a variable set in the shell wins over the file. A missing setting stops the app with the same message as in its container. The API's watcher then waits for a change of a file before it tries again.

A dev process differs from its container in a few ways, all on purpose:

| What                | In its container                       | With `pnpm dev`                                                             |
| ------------------- | -------------------------------------- | --------------------------------------------------------------------------- |
| Where it listens    | Port 3000, reached through the ingress | `127.0.0.1` only, so nothing outside this Mac reaches it                    |
| Its version         | `local`                                | `dev`, so Grafana tells the two copies apart                                |
| Its log lines       | Read by the agent, and kept in Grafana | Printed in the terminal, where the agent does not read them                 |
| The API's telemetry | Sent to the agent at `alloy:4318`      | Sent to the agent at `127.0.0.1:4318`, giving up on a send after one second |
| The web's telemetry | Sent to the agent                      | None: `next dev` runs without `@zigordev/otel/register`, see below          |

The web app's dev server also keeps the browser's console out of its own log, with `logging.browserToTerminal: false` in `next.config.ts`. Next.js 16.4.6 writes each browser message into `.next/dev/logs`, and that write made the dev server rebuild and reload the page, which logged again, so every page reloaded forever.

It writes no instructions for AI agents into the app's folder either. `agentRules: false` keeps out Next.js's rules for agents. `experimental.agentUpgrade: false` keeps out the upgrade reminders that Next.js 16.5.1 writes into `AGENTS.md` at each start of `next dev`, and the request to npm for security notices that comes with them. The session rules of every repo come from `@zigordev/dev`, Renovate proposes each new version of Next.js, and the file's markers are comments, which the `comments` rule refuses.

The web app's dev server sends no traces and no metrics. `next dev` compiles a page the first time it is asked for, so its timings say nothing about the app. And the register entry turns every line printed to the console into a JSON line, which would hide the compiler's messages from the person reading the terminal. To see the web app's telemetry, run it in its container.

The API's dev process sends to the agent's port on this Mac, `127.0.0.1:4318`. The shared services publish it from `@zigordev/stack` 1.1.0 on, which this product takes. When the agent cannot be reached there, the dev API writes one error line a minute about it, and carries on. That happens while the shared services are stopped, or when they were last started by a product that holds an older `@zigordev/stack`. The short send timeout keeps a restart at about a second either way.

## The settings

| Variable                                             | Read by          | What it holds                                                                        | When it is not set                              |
| ---------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------- |
| `OTEL_SERVICE_NAME`                                  | Both             | The app's one name                                                                   | The app does not start                          |
| `OTEL_SERVICE_VERSION`                               | Both             | The version that runs, shown in its logs, traces and metrics                         | It is left out                                  |
| `LOG_LEVEL`                                          | Both             | `debug`, `info`, `warn` or `error`                                                   | `info`                                          |
| `PORT`                                               | Both             | The port the app listens on                                                          | 3000                                            |
| `HOST`                                               | The API          | The address it listens on                                                            | `0.0.0.0`, every one                            |
| `DATABASE_URL`                                       | The API, the job | The address of the app's database, as its own role                                   | The app does not start                          |
| `API_KEYS`                                           | The API          | The callers it knows, as JSON: a name, the SHA-256 of the key and the scopes         | Nobody, so every notes request gets 401         |
| `FLAGS_FILE`                                         | The API          | The path of its flags file                                                           | Its own `flags.json`, beside its `package.json` |
| `AUTH_SECRET`, `AUTH_URL`                            | The API          | Sign-in's secret of at least 32 characters, and the origin browsers use              | Sign-in is off: no `/api/auth/*`, only API keys |
| `AUTH_GOOGLE_CLIENT_ID`, `AUTH_GOOGLE_CLIENT_SECRET` | The API          | A Google OAuth client, to offer Google                                               | Sign-in offers email and passkeys only          |
| `KAFKA_BROKERS`, `KAFKA_USERNAME`, `KAFKA_PASSWORD`  | The API          | The broker as `host:port`, and the API's Kafka user and password. All three, or none | Kafka is off, and sign-in cannot be turned on   |
| `LAB_OPEN`                                           | The API          | `true` opens the lab to every verified account, as on the laptop                     | `false`: the lab opens to `LAB_OWNER_EMAIL`     |
| `LAB_OWNER_EMAIL`                                    | The API          | The address of the one account the lab opens to. The API stops if it is no address   | The lab opens to nobody, unless `LAB_OPEN`      |
| `DATABASE_ADMIN_URL`                                 | The job          | The superuser's address, to make the app's role and database                         | The job only migrates                           |
| `API_URL`                                            | The web          | Where the web app's server reaches the API                                           | The app does not start                          |
| `RUM_URL`                                            | The web          | The path on the product's own address where browser monitoring sends, `/rum`         | Browser monitoring is off                       |
| `OTEL_EXPORTER_OTLP_ENDPOINT`                        | OpenTelemetry    | Where the telemetry goes. The compose file names the agent                           | `http://localhost:4318`                         |
| `OTEL_RESOURCE_ATTRIBUTES`                           | OpenTelemetry    | The environment the app runs in, as `local` or `production`                          | It is left out                                  |

The compose files set every one of them that a container needs. An app reads nothing but environment variables.

## The notes API

Slice 2 gives the API its first real feature: notes, kept in the product's PostgreSQL.

| Method and path                 | Operation    | Scope         | Answers                                   |
| ------------------------------- | ------------ | ------------- | ----------------------------------------- |
| `GET /api/v1/notes`             | `listNotes`  | `notes:read`  | 200 with a page of notes                  |
| `GET /api/v1/notes/counts`      | `countNotes` | `notes:read`  | 200 with how many notes are open and done |
| `POST /api/v1/notes`            | `createNote` | `notes:write` | 201 with the note and its `Location`      |
| `GET /api/v1/notes/{noteId}`    | `getNote`    | `notes:read`  | 200 with the note, or 404                 |
| `PATCH /api/v1/notes/{noteId}`  | `updateNote` | `notes:write` | 200 with the changed note, or 404         |
| `DELETE /api/v1/notes/{noteId}` | `deleteNote` | `notes:write` | 204, or 404                               |

A list filters by `status` and by `q`, a text that the title holds in any case, sorts by `createdAt`, `updatedAt` or `title`, newest first unless asked, and pages with `limit` and `cursor`. The counts cover every note the caller reaches, whatever the list's filters, so the notes page can show them in its tiles. Every error is a problem in the platform's format, and the docs page at `/api/v1/docs` shows them all.

Who reaches which note, as [record 0054](https://github.com/zigordev/toolkit/blob/main/docs/adr/0054-a-signed-in-person-reaches-only-the-notes-they-wrote.md) says:

| Caller                                  | Reaches                                                                 | Needs                                                 |
| --------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------- |
| A person who is signed in               | The notes they wrote. Any other note answers 404, as a missing one does | Their session, and no scope                           |
| A caller with an API key                | Every note, including the people's. A note it makes belongs to nobody   | The scope of the route: `notes:read` or `notes:write` |
| Nobody, or an API key without the scope | Nothing: 401 without credentials, 403 without the scope                 |                                                       |

Each note keeps its writer in `owner_id`, and a person's notes are deleted with their account.

A caller signs in with an API key in `Authorization: Bearer <key>`. The API keeps only the SHA-256 of each key, in `API_KEYS`, so the key itself is never in a setting the API reads. To try the notes on this Mac, make a key and start the API with it:

```bash
KEY=$(openssl rand -hex 16)
DIGEST=$(printf '%s' "$KEY" | shasum -a 256 | cut -d' ' -f1)
API_KEYS="[{\"name\":\"me\",\"sha256\":\"$DIGEST\",\"scopes\":[\"notes:read\",\"notes:write\"]}]" pnpm dev api
```

Then `curl -H "authorization: Bearer $KEY" http://127.0.0.1:3000/api/v1/notes` lists the notes.

### The database

The product's PostgreSQL runs as `playground-postgres`, on the network `playground`, which only the API and its job join. On the laptop it also answers at `127.0.0.1:5434`, so that `pnpm dev api` reaches it. The API connects as its own role, `playground_api`, to its own database, `playground_api`.

Before the API starts, the one-shot job `playground-api-migrate` runs on the API's own image: it makes the role and the database when they are missing, and applies the migrations in `apps/playground-api/drizzle/`. On the laptop the API waits for it. In production the deploy runs it once, before the new version starts, and stops when it fails. The handbook page [Data](https://github.com/zigordev/toolkit/blob/main/docs/handbook/data.md) explains why.

A change to the tables is a migration, and a change to a route regenerates the OpenAPI file:

```bash
pnpm --dir apps/playground-api run db:generate --name add_notes_pinned
pnpm --dir apps/playground-api run openapi
```

The first writes the SQL of a schema change into `drizzle/`, which is read and committed as it is. The second writes `openapi.json`, and a test fails while the file and the code differ.

### The client

`packages/playground-api-client` is the typed client of the API. Its types are written from `openapi.json`, so a changed endpoint breaks the code that calls it when it compiles, not in production:

```ts
import { createPlaygroundApiClient } from 'playground-api-client';

const api = createPlaygroundApiClient({ baseUrl: 'http://playground-api:3000', key });
const { data, error } = await api.GET('/api/v1/notes', { params: { query: { status: 'open' } } });
```

After a change to `openapi.json`, write the types again with `pnpm --dir packages/playground-api-client run generate`. A test fails while they differ from the file. The generator runs on TypeScript 5.9.3, because openapi-typescript does not run on TypeScript 7. toolkit's [record 0036](https://github.com/zigordev/toolkit/blob/main/docs/adr/0036-the-client-generator-runs-on-its-own-typescript-5.md) says why, and when that ends.

## The phones for push

Each product keeps its people's phones, so that it can send them push messages through the notifications service, as [record 0070](https://github.com/zigordev/toolkit/blob/main/docs/adr/0070-push-uses-expo-notifications-and-a-firebase-project-per-product.md) says. A phone's push token belongs to the person who registered it last, and no answer ever carries it.

| Method and path                     | Operation        | Who                | Answers                                                                                                                     |
| ----------------------------------- | ---------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/devices`              | `registerDevice` | A signed-in person | 201 with the device and its `Location`, or 200 for a known token                                                            |
| `POST /api/v1/devices/test-push`    | `sendTestPush`   | A signed-in person | 202 with how many phones the test goes to, 409 `device.none` for a person with no phone, or 429 within a minute of the last |
| `DELETE /api/v1/devices/{deviceId}` | `removeDevice`   | A signed-in person | 204, or 404 for a device that is not theirs                                                                                 |

An API key gets 403 from all three, because it has no phone. Deleting a person deletes their phones. A token has the shape that the notifications service accepts, 1 to 4,096 visible ASCII characters, so a token the service would refuse is refused at registration.

### The test push

The mobile app's account screen shows "Send a test notification" once notifications are on, as [record 0073](https://github.com/zigordev/toolkit/blob/main/docs/adr/0073-a-phone-tests-its-push-with-a-button-once-a-minute.md) says. It proves the whole path with one press: the API, Kafka, the notifications service, FCM and the phone.

1. The API saves one `push.requested` event for each of the person's phones, in one transaction, in `events_outbox`, and answers 202. The relay hands them to the notifications service like an email, as [the next section](#the-emails-through-notifications) shows.
2. The push says "Notifications work" in the language that the request's `Accept-Language` names, English or Spanish, and in English for any other. Its title and body live in `src/features/devices/test-push.ts`, in code like the emails' texts in `@zigordev/email`, because only the web app has an inlang project. The labels `template` and `locale` go with it.
3. A person may ask once a minute. `limitEachCaller` of [`@zigordev/api`](https://github.com/zigordev/toolkit/blob/main/packages/api/README.md) counts each person, and each route, on its own, and the limit for each address that every route has stays in force. A second press within the minute gets 429 with `Retry-After`.
4. The service answers on the app's outcome topic, where the consumer that reads the emails' outcomes reads the pushes' too. When FCM says that a phone's token is no longer registered, or is no token, as `unregistered` or `invalid_token`, the consumer deletes that phone in the same transaction, so the next push goes only to phones that still listen. Every other failure stays a warning in the log.

| Log event        | Level | Fields                                                     | Written when                                                                             |
| ---------------- | ----- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `push.requested` | info  | `requestId`, `deviceId`, `template`                        | The request is saved in the outbox                                                       |
| `push.sent`      | info  | `requestId`, `deviceId`, `attempts`                        | The notifications service says FCM took it                                               |
| `push.failed`    | info  | `requestId`, `deviceId`, `attempts`, `reason`, `forgotten` | FCM says the phone is gone. `forgotten` says whether the API still had it and deleted it |
| `push.failed`    | warn  | `requestId`, `deviceId`, `attempts`, `reason`              | The notifications service says it will never send it, for any other reason               |

No line carries a token, a title or a body. Sent means that FCM took the push, not that the phone showed it: the phone may be off, or its notifications turned off.

An iPhone gets no push yet, because the notifications service sends through FCM only, which reaches Android. Its answer for an iPhone is `push.failed` with `not_configured`, a warning, until the service learns APNs, Apple's push service, as [record 0045](https://github.com/zigordev/toolkit/blob/main/docs/adr/0045-mobile-apps-are-built-with-expo-beside-the-web-app.md) plans.

On this Mac a push reaches a phone only when the laptop's notifications service has the key of the test project `zigordev-test`, at `~/.config/zigordev/firebase/zigordev-test.service-account.json`. `zigordev-stack up` passes it on when the file exists, and its last line says which. Without it every push fails as `not_configured`, and the API logs a warning.

## Sign-in

People sign in through [`@zigordev/auth`](https://github.com/zigordev/toolkit/blob/main/packages/auth/README.md), with email and a password, passkeys, optional two-factor and Google, as [record 0050](https://github.com/zigordev/toolkit/blob/main/docs/adr/0050-sign-in-carries-over-novembers-design.md) says. Better Auth runs in the API, which serves `/api/auth/*`, keeps users and sessions in the API's own database, and answers `GET /api/v1/me` with the person who is signed in. Every other route takes a session or an API key: a person who is signed in reaches the notes they wrote, and an API key needs the notes scopes, as [the notes API](#the-notes-api) says.

- **On this Mac, in containers:** sign-in is on at `http://playground.localhost`, as `compose.local.yaml` sets.
- **With the dev servers:** run `pnpm dev api`, and `API_URL=http://127.0.0.1:3000 pnpm dev web` as [hot reload](#while-you-edit-one-app-hot-reload) shows, then open `http://localhost:3001`. The web app forwards `/api/auth/*` to the API on its own origin, and the API has sign-in on for that origin, from `apps/playground-api/.env.development`. The API also reads an untracked `.env.local` beside it, which is where the Google client's two values go. Git ignores every `.env*.local` file.
- **In production:** sign-in is on at `https://playground.zigordev.com`, as `compose.production.yaml` sets. Its secret is `PLAYGROUND_API_AUTH_SECRET`, which the owner stores in Parameter Store, and its emails reach the notifications service, as [the emails](#the-emails-through-notifications) say. It offers email and passkeys, because Google needs a client for that address first.

Sign-in sends four emails: verify an address, choose a new password, someone tried to sign up with your address, and confirm a deletion. The API builds each with [`@zigordev/email`](https://github.com/zigordev/toolkit/blob/main/packages/email/README.md), in the language the browser asks for, and the notifications service delivers it, as the next section says.

The web app has the pages: `/sign-in` with a password, Google or a passkey, `/sign-up`, `/two-factor` for the authenticator's code or a backup code, and `/account` to add a passkey, turn on two-factor, sign out or delete the account. They use `@zigordev/auth/client`, and wear the design system, as [the pages and their security](#the-pages-and-their-security) says. `/sign-in` sends a person who is signed in on to `next`, only a path on this site, and `/account` sends a person who is not to `/sign-in` and back. The mobile app signs in too, with a password and the two-factor step, as [the mobile app](#the-mobile-app) says.

### Google on this Mac

The owner's client `template on this Mac`, in the Google Cloud project `zigordev`, sends people back to `http://localhost:3001/api/auth/callback/google`, because Google accepts plain http only for `localhost`. The playground's dev servers use that same address, so the client works here too, with the dev servers and not at `playground.localhost`:

1. Put `AUTH_GOOGLE_CLIENT_ID` and `AUTH_GOOGLE_CLIENT_SECRET` in `apps/playground-api/.env.local`.
2. With the product up, run `pnpm dev api`, and `API_URL=http://127.0.0.1:3000 pnpm dev web`.
3. Open `http://localhost:3001/sign-in` and choose "Continue with Google".

## The emails through notifications

The API never sends mail itself. It hands each email to the notifications service as a request event over Kafka, and reads what became of it, as [record 0042](https://github.com/zigordev/toolkit/blob/main/docs/adr/0042-notifications-takes-requests-and-gives-outcomes-over-kafka.md) says. Kafka is reached only through [`@zigordev/events`](https://github.com/zigordev/toolkit/blob/main/packages/events/README.md), and the events themselves come from [`@zigordev/notifications-events`](https://github.com/zigordev/notifications/blob/main/packages/notifications-events/README.md), which the notifications repo publishes.

```mermaid
flowchart LR
  signUp["A sign-up"] --> outbox["events_outbox in the API's database"]
  outbox --> relay["The relay, every second"]
  relay --> requests["notifications.requests.playground-api"]
  requests --> service["The notifications service: Mailpit or SES"]
  service --> outcomes["notifications.outcomes.playground-api"]
  outcomes --> consumer["The API's consumer logs email.sent or email.failed"]
```

1. Sign-in calls the API's sender, which saves the email as an `email.requested` event in the table `events_outbox`, in the API's own database. The request holds the address, the subject and both bodies, and the labels `template` and `locale`.
2. The relay of `@zigordev/events` sends the saved events to the topic `notifications.requests.playground-api` within a second. While Kafka is down they wait in the table, and sign-up keeps working.
3. The notifications service delivers the email, from `no-reply@zigordev.com`, the first sender of `playground-api` in its `producers.json`. On this Mac the email lands in Mailpit.
4. The service answers on `notifications.outcomes.playground-api`, and the API's consumer, in the group `playground-api.notification-outcomes`, logs the answer. The same consumer reads the outcomes of pushes, as [the test push](#the-test-push) says.

The request's id comes from the key that sign-in gives each email: it is the SHA-256 of the app's name and the key, written as a UUID of version 8. The notifications service accepts an id once, so a retry never sends twice, and the notice that someone tried to sign up with an address goes out at most once in each ten-minute window, as `@zigordev/auth` promises.

| Log event         | Level | Fields                                        | Written when                                           |
| ----------------- | ----- | --------------------------------------------- | ------------------------------------------------------ |
| `email.requested` | info  | `requestId`, `template`                       | The request is saved in the outbox                     |
| `email.sent`      | info  | `requestId`, `attempts`                       | The notifications service says the mail server took it |
| `email.failed`    | warn  | `requestId`, `attempts`, `reason`, `smtpCode` | The notifications service says it will never send it   |

No line carries an address, a subject or a link. `@zigordev/events` adds the numbers of the outbox, the consumer's lag and the dead letters, and `/health` names two parts. `kafka` turns the answer to `degraded`, not `error`, while Kafka is down. `topics` turns it to `error` while Kafka says that a topic the API reads does not exist, a mistake in the setup that a deploy must not ship.

Kafka is optional. The three `KAFKA_` settings come all together or not at all, and sign-in needs them. Without them the API starts no relay and no consumer.

### What the broker and the service need first

| What                                                                                                                                   | Where                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The two topics of `playground-api` with their dead-letter topics, and the rule that lets the notifications service set a request aside | `platform`, in `KAFKA_SETUP`, so on every broker, production's included, since [platform#91](https://github.com/zigordev/platform/pull/91): the service reads the request topic of every app in its `producers.json`, and one missing topic stops it reading any of them |
| The Kafka user `playground-api`, and the rules that let it write its requests and read its outcomes                                    | `platform`, in `KAFKA_SETUP` too, because the playground runs in production. Its password is `local-only-playground-api` on the laptop, and lives once at `/playground/KAFKA_PASSWORD` in production                                                                     |
| The entry of `playground-api` in `apps/notifications-api/producers.json`                                                               | `notifications`, since [notifications#29](https://github.com/zigordev/notifications/pull/29). It comes after the topics, which `platform` makes first                                                                                                                    |

The playground reads that password as `KAFKA_PASSWORD`, a name in its `.env.production.example` without the app's name in front, and the shared services read the same parameter to make its Kafka user, as `platform`'s record 0028 says.

### Try it on this Mac

Start the shared services and the playground, from this folder:

```bash
pnpm local:up
```

The shared services start the notifications service too, from its published image, after Kafka's topics and users are made. Nothing else has to run.

Sign up at `http://playground.localhost/sign-up`, or at `http://localhost:3001/sign-up` with the dev servers of [hot reload](#while-you-edit-one-app-hot-reload). The email arrives in Mailpit at `http://mail.localhost` within a few seconds, from `no-reply@zigordev.com`, and its button confirms the address and signs the person in. The API's `email.requested` and `email.sent`, and the service's `email.accepted` and `email.sent`, carry the same trace.

`pnpm dev api` reaches the broker at `localhost:9094`, the port that the shared services publish for apps outside a container, with the settings in `apps/playground-api/.env.development`.

### How the tests check it

`src/features/account/sign-in.db.test.ts` runs every sign-in path against a real PostgreSQL and a real Kafka, which the API tests' global setup starts. It also checks that a signed-in person reaches only the notes they wrote, and that their notes go with their account. The file makes topics of its own with `createTopics` from `@zigordev/events/testing`, and runs a stand-in for the notifications service on them: it reads each request, keeps it, and answers `email.sent`, or `email.failed` for an address at `refused.example.com`. The tests follow the links in the requests' plain text, and check the logs of both answers, the one notice in ten minutes, and that no log line carries an address or a link.

## The texts in English and Spanish

Every text of the web app exists in English and in Spanish, in `apps/playground-web/messages/en.json` and `messages/es.json`, under the same names. [Web apps](https://github.com/zigordev/toolkit/blob/main/docs/handbook/web-apps.md) explains the whole of it: how a page reads its texts, how a request picks its language, and the check.

- **The language:** the one the person chose with the language selector in the top bar of every page, kept in the cookie `playground.locale`. Without a choice, the browser's `Accept-Language`, and then English. The address stays the same in both languages.
- **The texts in a page:** `getTranslations('signIn')` in a server component, `useTranslations('signIn')` in a component that runs in the browser. The names are typed from `en.json`.
- **The sign-in pages' problems:** the functions in `src/lib/sign-in.ts` answer with a code, such as `wrong-credentials`, and the page puts it into words in the person's language. Better Auth's own messages are in English, so they never reach the page.
- **The check:** `pnpm exec zigordev check texts` runs `inlang check` on `apps/playground-web/project.inlang`, and fails on a text missing or empty in one language, short of a variable, or used by no code.

The emails of sign-in pick their language from the browser's `Accept-Language`, not from the selector: the API, which builds them, does not see the web app's cookie.

## The notes pages

A person who is signed in keeps their notes at `/notes`. Each page sends a person who is not signed in to `/sign-in`, and back afterwards.

| Page              | What it does                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/notes`          | Lists the person's notes, newest first, with a search on the titles, a filter on open or done, and "Show more" for the next page. The address holds all of it, as `?status=done&q=milk&cursor=…` |
| `/notes/new`      | A form for a new note: a title and a text                                                                                                                                                        |
| `/notes/{noteId}` | The note in the same form, with the box "Done", and a delete that asks once more. Another person's note answers 404                                                                              |

The pages follow the web rules. A server component reads the API on the server, through the typed client of `packages/playground-api-client`, with the person's cookie, so the list and the note arrive in the page. A form in the browser writes through TanStack Query and `openapi-react-query`, on the same typed client, then moves on and asks the server for the page again. The API decides whose notes these are, as [the notes API](#the-notes-api) says.

In containers the ingress sends `/api` to the API, so the browser's requests reach it at the page's own address. The dev server and the page check have no ingress, so `src/app/api/v1/[...path]/route.ts` hands those requests on to `API_URL`, as `src/app/api/auth/[...all]/route.ts` does for sign-in.

## Live updates

A notes page that is open hears at once when one of its notes changes, in another tab, on another device or through the API, and shows the change without a reload. [`@zigordev/live`](https://github.com/zigordev/toolkit/blob/main/packages/live/README.md) carries it, as toolkit's [record 0044](https://github.com/zigordev/toolkit/blob/main/docs/adr/0044-live-updates-reach-pages-as-server-sent-events.md) says.

- The API adds `GET /api/v1/live` when sign-in is on, in `apps/playground-api/src/plugins/live.ts`. Each person hears only the channel of their own notes, `notes:<their id>`. An API key gets 403, because the stream is for pages.
- The notes repository saves each new note, change and delete in a transaction that also sends a notice, `note.created`, `note.updated` or `note.deleted`, with the note's id. A note that belongs to nobody, made with an API key, sends none.
- The web app's `apps/playground-web/src/app/notes/live-notes.client.tsx` keeps the stream open on both notes pages. The list asks the server for the page again on any change, and a note's page on a change to that note.
- The health answer has the part `live`, which is up while the API listens to PostgreSQL. It is not required, so the API answers `degraded`, not `error`, while live updates are down.
- The page check proves it on the built app: the stand-in API changes a note and sends the change, and the list shows the new title, while the page keeps its own `<title>`.

## The mobile app

`apps/playground-mobile` is an Expo app for iOS and Android: Expo SDK 58, React Native 0.88 and Expo Router, as [record 0045](https://github.com/zigordev/toolkit/blob/main/docs/adr/0045-mobile-apps-are-built-with-expo-beside-the-web-app.md) says. It is one more client of the API, and it shares the web app's pieces instead of copying them: the typed client of `packages/playground-api-client`, with TanStack Query, and the texts of `apps/playground-web/messages`, through use-intl, in the phone's language. It follows the phone's light or dark setting.

Today it has its start screen, with the API's greeting, sign-in and the notes screens, drawn with the design system's native components, screen tests with Maestro, and push: a phone registers for it, and asks for a test notification through the notifications service.

- **The components.** The screens draw with [`@zigordev/ui-native`](https://github.com/zigordev/toolkit/blob/main/packages/ui-native/README.md): the Button, the fields, the checkbox and the alert, on the design tokens. `app/_layout.tsx` wraps every screen in its `ThemeProvider`, which follows the phone's light or dark setting, and a screen's own styles read the same tokens through `useTokens()`. When the API cannot be reached, the start screen shows a danger alert and a button that asks again. While it asks, the alert stays and the button shows a spinner, as `showsFailure` in `src/failure.ts` decides.
- **The navigation bar.** Android draws every app under its navigation bar, as Android 15 requires. A tap there reaches the bar, and on a phone with three buttons it can press Home. So `Screen` in `src/screen.native.tsx` and the notes list end with the height of that bar as extra space, through `spaceBelow` in `src/insets.ts`, and their last button stays above it. iOS adds its own safe area to these lists, through `contentInsetAdjustmentBehavior`. A new screen draws inside `Screen`, or does the same. Maestro counts the strip under the bar as part of the screen, so a flow scrolls to a button near the end with `centerElement: true` before it taps it. A button that ends a list can never reach the middle. Maestro then swipes five more times and takes it where it is. On GitHub's iOS simulator that takes longer than the step's default of 20 seconds, so the step sets `timeout: 60000`.
- **Permissions in the flows.** Every `launchApp` in `maestro/flows` names the permissions the app needs, `notifications: allow`, so Android never asks for them. Without a list, Maestro takes all of them, and on Android it first copies the whole app off the phone, to read which ones the app declares. On some of GitHub's runners that copy drops adb's link to the emulator, and the flow fails with `device offline`. On iOS, Maestro has no setting for notifications, so the list changes nothing there. `src/flows.test.ts` holds every flow to this, so a new flow names the permissions of its launches too.
- **Sign-in.** The start screen's "Your account" button opens `app/account.tsx`, or `app/sign-in.tsx` first when nobody is signed in. Sign-in then goes on to the screen that asked for it, such as the notes, as `localPath` from the web app allows. A person signs in with an email and a password, and `app/two-factor.tsx` asks for the authenticator's code or a backup code when the account has two-factor on. The account screen says who is signed in, and its button signs out and goes back to the start screen. The fields are checked with the web app's own rules, from `apps/playground-web/src/lib/forms.ts`, and a failure is named by the web app's `problemOf`, so both apps say the same thing. Sign-up, Google, passkeys, turning on two-factor and deleting the account are on the web only, for now. To try it on this Mac, create and confirm the account on the web app first.
- **The session.** The client is Better Auth's own, with its Expo plugin, in `src/auth-client.native.ts`, as [record 0065](https://github.com/zigordev/toolkit/blob/main/docs/adr/0065-the-mobile-app-signs-in-with-better-auths-expo-client.md) says. It keeps the session cookie in `expo-secure-store`, the Keychain on iOS and storage encrypted by the Keystore on Android, so a person stays signed in when the app restarts. The scheme in `app.json` names the product, and is also the prefix of the API's cookies and of the stored keys, as `authNamesOf` in `src/auth.ts` decides. The API trusts that scheme through `appSchemes` in `apps/playground-api/src/app.ts`, so the app's signed-in requests pass sign-in's cross-site check. Sign-out forgets the session on the phone first, so it works without the API. It also forgets "Trust this device", because Better Auth's Expo client clears every cookie it keeps, so the next sign-in asks for the code again. The web app keeps that trust after a sign-out. On the phone, the trust still spares the code when a session ends by itself.
- **The notes.** The start screen's "Your notes" button opens `app/notes/index.tsx`, the person's notes, newest first, with the web app's search of the titles and its All, Open and Done filter. "Show more" adds the next page below, through a cursor the API gives, and pulling the list down asks again. `app/notes/new.tsx` writes a note and opens it, and `app/notes/[noteId].tsx` changes its title, text and "Done", or deletes it after the phone's own question. The fields are checked with the web app's `noteFields`, and every text is the web app's. After each change the lists ask the API again, as `refreshNotes` in `src/query-client.ts` decides. Live updates are on the web only, for now.
- **The session in each request.** `withSession` in `src/session.ts` sends the cookie that the sign-in client keeps with every request to the API, and keeps the phone's own cookie store out of it. When the API answers 401, the screen asks Better Auth again, and a session that has ended sends the person to sign-in, as `SignedIn` in `src/signed-in.native.tsx` does. Sign-out forgets the person's notes on the phone, as `forgetPerson` does, so the next person never sees them.
- **Run it on this Mac.** Start the API first, with `pnpm dev api` beside the containers, as [hot reload](#while-you-edit-one-app-hot-reload) shows, because the app asks `http://localhost:3000`. The API in containers answers only at `http://playground.localhost`. Then `pnpm --dir apps/playground-mobile run ios` builds the app and starts it on the iOS simulator, and `run android` on the Android emulator. `pnpm dev mobile` starts only Expo's development server, for an app that is already installed.
- **The API's address.** The app asks `EXPO_PUBLIC_API_URL`, which Expo writes into the build, and `http://localhost:3000` without it. On the Android emulator, run `adb reverse tcp:3000 tcp:3000` first, so that `localhost` reaches this Mac. That rule lasts only as long as adb's link to the emulator, so the pipeline builds the Android app with `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000` instead, the address that the emulator keeps for the machine it runs on. An Android release build refuses plain `http://`, as Android does unless an app allows it, so only the debug build from `run android` reaches the API on this Mac, or a release build made with `EXPO_ALLOW_LOCAL_HTTP=1`, which `plugins/allow-local-http.cjs` allows for that build only. Never set it for a build that ships. A production API answers on `https://`.
- **A request gives up after 10 seconds.** `withTimeout` in `src/timeout.ts` wraps the fetch of the API's client and of the sign-in client. A request with no answer after 10 seconds fails with `RequestTimeoutError`, and the screen shows its failure state. It races a timer against the request, because Expo's fetch, which replaces React Native's, can stay stuck on Android after it is told to stop. The app's `QueryClient`, from `createQueryClient` in `src/query-client.ts`, asks again up to three times after a failure, but never after a timeout or after an answer that the API refused, from 400 to 499, as `shouldRetry` decides: the person has waited already, or the answer would not change, and the screen offers to try again.
- **A build that needs no server.** `pnpm exec expo run:ios --configuration Release`, from the app's folder, carries its own JavaScript.
- **CocoaPods** needs a UTF-8 locale, which a terminal has. In a shell without one, set `LANG=en_US.UTF-8`.
- **Push.** "Turn on notifications" on the account screen creates the Android notification channel, asks the person, reads the phone's push token with `expo-notifications`, and registers it with `POST /api/v1/devices`, as `turnOnPush` in `src/push.ts` does. Sign-out first asks the API to forget the phone, with the id the app kept in the secure store. A notification shows while the app is open too. Once notifications are on, "Send a test notification" asks the API for [the test push](#the-test-push), in the phone's language. The answer shows under the button: sent, wait a minute, turn notifications on again, or try again, as `sendTestPush` in `src/push.ts` decides. Maestro does not press it, because the pipeline's builds have no Firebase project.
- **Firebase for Android.** An Android build has push only when `GOOGLE_SERVICES_FILE` names the Firebase project's `google-services.json`, which stays out of git because it holds a Google API key. On this Mac that is the shared test project's file: `GOOGLE_SERVICES_FILE=~/.config/zigordev/firebase/zigordev-test.google-services.json pnpm --dir apps/playground-mobile run android`. The test project knows only the Android apps it holds: the template's, `com.zigordev.template`, and since 2026-12-13 the playground's, `com.zigordev.playground`, which the owner added in Firebase's console. Without the file the app says that this build cannot receive notifications. A push reaches an emulator only when its system image has Google Play services.
- **The native projects.** `ios/` and `android/` are written by `expo prebuild` at each build, and never committed.
- **React's version.** React Native runs only the React that Expo names for its SDK, so the app takes React from a catalog of its own, `mobile`, as [record 0059](https://github.com/zigordev/toolkit/blob/main/docs/adr/0059-the-mobile-app-keeps-the-react-version-of-its-expo-sdk.md) says.
- **Tests.** Vitest tests the logic in `src/`, held to the same floor of 90%. The screens in `app/` hold no logic of their own, and one Maestro journey proves that they are wired together, as the next point says.
- **Screen tests.** Maestro, pinned in the app's own `mise.toml`, runs the one flow in `maestro/flows`, the smoke journey: sign in, write a note, restart the app and find the session kept, then sign out. It proves the wiring that every product keeps: the session in the phone's secure store, signed-in calls to the API, the database and the navigation. It does not test each screen. A product adds the flows of its own features beside it, and can reuse the steps in `maestro/flows/steps`, as [record 0074](https://github.com/zigordev/toolkit/blob/main/docs/adr/0074-the-template-tests-its-phone-screens-with-one-smoke-journey.md) says. `pnpm --dir apps/playground-mobile run test:screens` runs `maestro/run.ts`, which first makes one account on a `screens.example` address through the API, confirms it in the database, and deletes the account of the run before. It refuses an API or a database that is not on this Mac. Before it, run `mise install` once in the app's folder, start the playground's database and API, and install a release build, made with `EXPO_ALLOW_LOCAL_HTTP=1` for Android. With `-- --with-api`, the runner migrates the API's database and starts the API itself, and stops it at the end, so only the database has to run. Give the migration the database's administrator then: `DATABASE_ADMIN_URL=postgresql://postgres:local-only@127.0.0.1:5434/postgres`. Pass `-- --platform ios` or `-- --device <id>` to choose a phone. Maestro's usage data stays off. The pipeline runs the same on every pull request that changes the app, with `--with-api`, as [The pipeline](https://github.com/zigordev/toolkit/blob/main/docs/handbook/the-pipeline.md) says.

## The pages and their security

Every page wears the design system, `@zigordev/ui`, and follows the person's light or dark setting. The root layout draws the design system's app shell: a skip link, a top bar with the product's name and the language selector, the main places, Home, Notes and Account, in a bar at the bottom of a phone and in a rail beside the content on a wider screen, and one `<main>`. The top bar has no search, as toolkit's [record 0079](https://github.com/zigordev/toolkit/blob/main/docs/adr/0079-the-template-has-no-command-palette.md) says. The notes list follows the product look of every zigordev product: tiles with how many notes are open and done, a segmented filter and a card for each note with its state in a pill. A note's page shows breadcrumbs back to the list. The language selector opens the app's languages, each named in its own language, signed in or not. Once signed in, the account menu beside it holds light or dark, the account page and sign out. The forms use React Hook Form with the Zod schemas of `apps/playground-web/src/lib/forms.ts`, so a field that fails says why under it, in the person's language. [Web apps](https://github.com/zigordev/toolkit/blob/main/docs/handbook/web-apps.md) explains each part.

`apps/playground-web/src/proxy.ts` gives every page a content security policy with a fresh nonce: only scripts and styles that carry it run, from the page's own address, and nothing may show the page in a frame. So every page is rendered per request. The app has its own 404 page and error page, in both languages, because those of Next.js set inline styles.

The root layout gives every page its title, the product's name, which a screen reader reads when the page loads. `apps/playground-web/next.config.ts` sets `htmlLimitedBots: /.*/`, so Next.js puts that title in the head of the first HTML for every browser, instead of streaming it after the page. A live refresh then never leaves the page without a title, as toolkit's [record 0072](https://github.com/zigordev/toolkit/blob/main/docs/adr/0072-web-apps-send-the-page-title-in-the-first-html.md) says.

`pnpm test:browser`, from the root, runs the web app's browser tests and then its page check, in Chromium. The browser tests render each form and the account's buttons, click and type as a person would, and cover every module named `*.client.tsx`, which `pnpm check` leaves out of its coverage, against the same floor of 90%. The page check starts the web app from its build with a stand-in for the API, and opens every page: in English and Spanish, in light and in dark. It fails on any finding of axe, on anything the policy blocks and on any error in the browser. The pipeline's Browser job runs both on every pull request. Run `pnpm build` first, and `pnpm exec playwright install chromium` once.

`pnpm test:journeys` runs the journey, `apps/playground-web/journeys/notes.test.ts`, in Chromium, against the playground's own containers behind the ingress at `http://playground.localhost`, so start them first with `pnpm local:up`. It makes an account on a `journeys.example` address through the API and confirms it in the database. Then it signs in, writes a note, signs out, and checks that the notes page asks to sign in again. It deletes the account at the end. It proves the wiring that every product keeps: the ingress, the session cookie, the web app's calls to the API, and the database. It does not test each page, which the page check does. On the way it measures LCP, INP and CLS on each page it loads, prints them, and fails above the thresholds that web.dev calls good: 2.5 seconds, 200 milliseconds and 0.1. A product adds journeys of its own beside it, as [record 0076](https://github.com/zigordev/toolkit/blob/main/docs/adr/0076-the-template-tests-its-web-app-with-one-journey-and-a-speed-check.md) says. The pipeline's Journeys job runs it on every pull request. Chromium has to be installed once: `pnpm exec playwright install chromium`.

Browser monitoring starts on every page once `RUM_URL` names a path on the product's own address. The compose files set it to `/rum`, which platform's shared services route to Alloy's Faro receiver on every address, the laptop's from `@zigordev/stack` 1.11.0 on. [`@zigordev/rum`](https://github.com/zigordev/toolkit/blob/main/packages/rum/README.md) runs Grafana Faro and keeps every query, user and console line in the browser. The playground tracks two interactions, `note.created` and `note.deleted`, listed in `apps/playground-web/src/lib/interactions.ts`. In Grafana, `{source="browser", app_name="playground-web"}` finds the browser's lines in Loki, and its traces continue in the API through the `traceparent` header.

A test of the web app never writes out a text: it reads it from the messages with `textsIn` from `apps/playground-web/test/texts.ts`, so a translator who changes a text in Fink breaks no test.

## The feature flags

The API keeps its flags in `apps/playground-api/flags.json`, and reads them in the app through [`@zigordev/flags`](https://github.com/zigordev/toolkit/blob/main/packages/flags/README.md). Its image carries the file, so a flag changes through a pull request and takes effect with the deploy. No flag server runs.

The playground has one flag, `friendly-greeting`, and it is off. `GET /api/v1/hello` answers `Hello from playground-api` while it is off, and `Hi there, from playground-api` once a pull request sets its `defaultVariant` to `on`. It is the smallest example of a feature that ships switched off.

Every flag carries a removal date in `metadata.removeBy`. The `flags` rule of `zigordev check` fails `pnpm check` on a flag past its date, so `friendly-greeting` has to go, or its date has to move, by 2027-11-30. The playground removes it with its first real flag.

A test sets a flag by pointing `FLAGS_FILE` at a file of its own, as the API's `app.test.ts` does for the friendly greeting.

## The lab

The lab is the owner's page for trying each capability of the platform in the running product, at `/lab`. Each card triggers one capability for real, or leads to where its result shows. [Record 0002](docs/adr/0002-the-lab-is-the-owners-alone-and-fires-real-alerts.md) holds the decision.

In production the lab opens to one account only: a signed-in person whose verified address is `LAB_OWNER_EMAIL`, which the API reads from Parameter Store. Anyone else gets 404, as if there were no lab, and only that account sees "Lab" in the navigation. An API key never opens it. On the laptop, `LAB_OPEN=true` opens it to every verified account.

The cards of what the template gives every product:

| Card                    | What it does                                                                                                                                 | Where the result shows                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Sign-in                 | Names the ways to sign in that the API offers, and leads to sign-up and the account page                                                     | The emails of sign-up, in the inbox                                                                          |
| Notes with live updates | Leads to the notes, to open in two windows                                                                                                   | A note written in one window shows in the other                                                              |
| Flags                   | Lists each flag of the API's `flags.json`, what it answers the person, and its removal date                                                  | The card                                                                                                     |
| Rate limit              | Sends 5 requests at once to a route that answers each person 3 times a minute                                                                | The card: 3 answered, 2 refused with their wait                                                              |
| Health                  | Shows the API's health check, part by part, with the version that runs                                                                       | The card                                                                                                     |
| API documentation       | Opens `/api/v1/docs`                                                                                                                         | The documentation pages                                                                                      |
| Languages               | Every text of the lab exists in English and in Spanish                                                                                       | The language menu at the top                                                                                 |
| Email                   | Sends the person one email through the notifications service, once a minute at most, and names its request                                   | The inbox, or Mailpit on the laptop. In Grafana: its trace, its log lines and the count of emails            |
| Push                    | Sends one push to each of the person's phones through the notifications service, once a minute at most, and names each request               | The phone app on the laptop's Android emulator. In Grafana: its trace, its log lines and the count of pushes |
| Browser monitoring      | Reports a page error as if it were uncaught, or loads `/lab/slow` as a whole new page, which waits 3 seconds on the server before it answers | Grafana: the browser's errors, and its load times and Web Vitals                                             |

The cards of what the platform watches:

| Card          | What it does                                                | Where the result shows |
| ------------- | ----------------------------------------------------------- | ---------------------- |
| App dashboard | Opens Grafana's App dashboard on the API, or on the web app | Grafana                |

The cards of the alerts:

| Card                                  | What it does                                                                                                                 | Where the result shows                                                                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| An app answers with errors            | Asks first. Then for about 8 minutes the API sends itself a request every 10 seconds, and each one fails with a server error | Loud: the owner's phone, through Grafana IRM. The alert fires once more than 5% of the API's requests have failed for 5 minutes             |
| An app is slow                        | For about 15 minutes the API sends itself a request every 10 seconds, and each one takes 1.5 seconds                         | Quiet: an email to the alerts inbox. The alert fires once the slowest 5% of the API's requests have taken more than 1 second for 10 minutes |
| An app cannot be reached from outside | Asks first. Then for 15 minutes the web app's `/health` answers 503 to a check from outside, while every page still works    | Loud: the owner's phone. The alert fires once Grafana's checks from Frankfurt and London have both failed for 5 minutes                     |
| An email failed for good              | Asks the notifications service for one email from `refused@example.com`, a sender it does not allow the API                  | Quiet: the alerts inbox, within about 2 minutes. The service sends nothing                                                                  |
| A message reached a dead-letter topic | Sends the notifications service one event of the type `lab.unknown`, which it does not know                                  | Quiet: the alerts inbox, within about 2 minutes. The service's reader sets the event aside                                                  |
| A push failed for good                | Asks the notifications service for one push to an iPhone that does not exist                                                 | Quiet: the alerts inbox, within about 2 minutes. The service sends nothing                                                                  |

Each alert card fires its alert through the real rule in `platform`, unchanged, and each alert clears by itself once its rule no longer sees the problem. A card that runs for minutes shows until when it runs, and Stop ends it at once. The API keeps its runs in memory and the web app keeps its outage there too, so a deploy, which starts new containers, ends them early.

The API sends a run's requests to itself, at `127.0.0.1`, so they never leave its container. Each carries the run's key, 32 random bytes that only the run knows, and the route that answers them gives 404 to every other caller, signed in or not. The rules count these requests like any other, because they are real requests to the API.

During the outage the web app's health check adds a required part, `lab`, that is down, but only for a request whose first `X-Forwarded-For` address is not this machine's. Next.js gives every request that header, with the address of the connection when the request has none. So the check that the container runs on itself, from `127.0.0.1`, still passes, and the app stays in service while the outside sees it fail.

The links into Grafana start at `LAB_GRAFANA_URL`, a setting of the web app: `http://grafana.localhost` on the laptop and the Grafana Cloud stack in production. They open Explore on the data sources `prometheus`, `loki` and `tempo`, which every Grafana of the platform has, so the same link works in both. Without the setting the cards leave the links out.

The email's trace starts at the API's request, goes through its outbox and Kafka, and goes on in the notifications service's delivery. Every log line written on it carries the trace's id, which the agent keeps as `trace_id`, so the card's second link finds the API's and the notifications service's lines by that id. The third counts `notifications_email_deliveries_total` for the API, the number that the alert "An email failed for good" reads. The push card's links work the same way, and its third counts `notifications_push_deliveries_total`, the number that the alert "A push failed for good" reads.

A push reaches a phone only on the laptop, as [record 0003](docs/adr/0003-the-labs-push-reaches-a-phone-only-on-the-laptop.md) says. There the notifications service has the key of the shared Firebase test project, `zigordev-test`, and the playground's app on the Android emulator registers for push, as [the mobile app](#the-mobile-app) says. Production has no key for push and no phone, so there the push card answers that the person has no phone, and the failure shows through the alert card instead.

The alert card's push goes to an iPhone, with a made-up token, because the notifications service cannot reach an iPhone yet, on the laptop or in production. It fails the push for good as `not_configured` without sending it, which the alert counts, and the API logs `push.failed` as a warning. A made-up Android phone would fail only in production: on the laptop Firebase refuses its token as `invalid_token`, a phone that is gone, which the alert leaves out on purpose. The made-up phone has a new id each time, which no phone of the API has, so the API never forgets a real phone for it.

| Request                                 | Answer                                                                                                                                                                                               |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/lab`                       | 200 with `access`, `owner` or `open`, and the ways to sign in. 401 without a session, and 404 for anyone else                                                                                        |
| `GET /api/v1/lab/flags`                 | 200 with every flag of `flags.json`: its key, whether it is on, its variant, its value and its removal date                                                                                          |
| `GET /api/v1/lab/limited`               | 200 with the time of the answer, 3 times a minute for each person, then 429 with `Retry-After`                                                                                                       |
| `POST /api/v1/lab/email`                | 202 with the email's `requestId` and the `traceId` that follows it, or null when no trace is recorded. Once a minute for each person, then 429 with `Retry-After`                                    |
| `POST /api/v1/lab/push`                 | 202 with a `requestId` and a `deviceId` for each of the person's phones, and the `traceId` that follows them. 409 `device.none` for a person with no phone. Once a minute, then 429                  |
| `GET /api/v1/lab/alerts`                | 200 with the runs that go on: the `kind` of each, its start, its end, and how many of its requests, emails or events went out as planned                                                             |
| `POST /api/v1/lab/alerts/{kind}`        | 202 with the run it starts, of `errors`, `slow`, `email`, `dead-letter` or `push`, or with the one of that kind that already goes on. 6 starts a minute for each person, then 429 with `Retry-After` |
| `DELETE /api/v1/lab/alerts/{kind}`      | 204, and the run of that kind stops                                                                                                                                                                  |
| `GET /api/v1/lab/alerts/{kind}/request` | The request a run sends the API itself: 500 for `errors`, and 200 after 1.5 seconds for `slow`. 404 without the run's key                                                                            |

The lab leaves out what would break or cost something shared: backups, restores, deploys, rollbacks, secret rotation, the bill, and any alert that needs a shared piece broken on purpose.

Its code sits apart from the template's, in `apps/playground-api/src/features/lab/`, `apps/playground-web/src/app/lab/` and `apps/playground-web/src/lib/lab.ts`, so a refresh from the template leaves it alone. Five of the template's files wire it in with a few lines each: the API's `src/config.ts` and `src/app.ts`, and the web app's `src/app/layout.tsx`, `src/lib/config.ts` and `src/app/health/route.ts`, whose test covers the outage too. The template's files that list every setting, route, place or page name it too: `src/config.test.ts` and `src/openapi.test.ts` of the API, and `src/lib/config.test.ts`, `src/app/layout.test.tsx` and `browser/pages.test.ts` of the web app. So do the compose files, `compose.test.ts`, both apps' `.env.development`, `.env.production.example` and the texts. A refresh keeps the lab's lines in all of them, and writes `openapi.json` and the client again.

## How each app starts

Both start the same way: Node.js loads `@zigordev/otel/register` with `--import`, before any code of the app. Telemetry is then in place when the web server is created, so each request gets a span and a duration, in the web app too. The last line of each `Dockerfile` is that same command.

An app that misses a setting stops at once: it writes which settings are wrong to its error output, and ends with code 1 before it takes a request. The API gets this from Node.js, which ends a process on an error that nobody caught. Next.js catches what its start hook throws and carries on, so the web app ends the process itself. Its start hook is `src/instrumentation.ts`, and the part of it that only Node.js can run is `src/lib/start.ts`.

The API's start lives in `src/start.ts` too. `start()` reads the settings, builds the app, listens and writes `service.started`. The server it returns has a `stop()`, which writes `service.stopping`, closes the app, sends the last telemetry and gives the exit code. `stopOnSignals()` calls it on a SIGTERM or a SIGINT. `src/main.ts` is the two lines that join them.

That keeps every line that does something inside the tests' reach. A test that starts `src/main.ts` as a process of its own proves the real start and stop, but coverage cannot see inside that process. This product counts the coverage of its apps and packages, against the same floor of 90% as toolkit.

## How it runs in containers

`compose.yaml` describes each service once, the way it runs everywhere. The other two files hold only what differs.

| What                 | In `compose.yaml`                                                                                                                                    | Why                                                                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The image            | `ghcr.io/zigordev/<app>:${VERSION:-local}`                                                                                                           | One image per app, tagged with the version that runs                                                                                                                 |
| The version          | `VERSION` also becomes `OTEL_SERVICE_VERSION`                                                                                                        | The telemetry names the same version as the image. A laptop build is `local`                                                                                         |
| The user             | `user: "1000:1000"`, the user `node` of the image                                                                                                    | Nothing runs as root                                                                                                                                                 |
| The file system      | `read_only: true`. Each app gets `/tmp` in memory, of 1 MiB, for the drain below, and the web app one more folder of 64 MiB for the cache of Next.js | A process that is broken into can change no file                                                                                                                     |
| The privileges       | `cap_drop: [ALL]` and `no-new-privileges`                                                                                                            | The process holds no special right and can gain none                                                                                                                 |
| The first process    | `init: true`                                                                                                                                         | Signals reach the app, and no dead child process stays behind                                                                                                        |
| The stop             | `stop_grace_period: 30s`                                                                                                                             | The app gets 30 seconds to finish its requests after a SIGTERM                                                                                                       |
| The limits           | 256 MiB and one CPU for the API, 384 MiB and one CPU for the web app                                                                                 | One app can never take the host down                                                                                                                                 |
| The health check     | It fails while `/tmp/drain` exists, and otherwise `wget` asks `http://127.0.0.1:3000/health`, every 2 seconds until it first passes, then every 10   | Compose and the deploy know when the app can take requests, and the ingress stops sending it requests while it drains                                                |
| The drain            | The label `docker-rollout.pre-stop-hook: "touch /tmp/drain && sleep 35"`                                                                             | On a deploy, docker-rollout writes `/tmp/drain` in the old container. Its health check fails within 30 seconds, the ingress takes it out, and only then does it stop |
| The restart          | `restart: unless-stopped`, for both apps and the database. The migrate job keeps `restart: "no"`                                                     | The host restarts itself at night for its updates, and everything comes back                                                                                         |
| Images of others     | The database's image is pinned by its digest: `postgres:18.7-alpine3.24@sha256:…`. The API's tests read it from `compose.yaml`                       | The host runs exactly the image that was checked, and the tests run the same one. Renovate proposes a new digest                                                     |
| The route            | Two labels: `traefik.enable`, and the port the app listens on                                                                                        | The ingress finds the app by its labels. No port is published                                                                                                        |
| The network          | `zigordev`, which the shared services create                                                                                                         | The ingress and the telemetry agent are reached by name on it                                                                                                        |
| The telemetry target | `OTEL_EXPORTER_OTLP_ENDPOINT: http://alloy:4318`                                                                                                     | Every app sends to the agent, and never to Grafana itself                                                                                                            |

`compose.local.yaml` adds how each image is built, the environment name `local`, and the address: the web app answers at `playground.localhost`, and the API at the same address under `/api`. `compose.production.yaml` adds the environment name `production` and the address `playground.zigordev.com`. The API's own health route is not reachable from outside: `/health` at the product's address is the web app's.

The limits come from a measurement. On 2026-11-23, after 800 requests through the ingress, the API held 65 MiB and the web app 110 MiB.

The start time of the health check comes from a slow start. On 2026-12-07, on a host that had just booted, the API took 64 seconds to answer, past the 50 seconds or so it had then. So each app gets 120 seconds, as toolkit's [record 0071](https://github.com/zigordev/toolkit/blob/main/docs/adr/0071-apps-get-120-seconds-to-start-before-their-health-check-counts.md) says. A failed check does not count until the app has passed one or the 120 seconds are over. An app that starts well is healthy at once, and one that never answers is unhealthy after about 140 seconds.

### How the images are built

Both images are built from the root of this repo, which `compose.local.yaml` names as the build context. Each `Dockerfile` has its own ignore file beside it, `Dockerfile.dockerignore`, which keeps `.git`, the docs, the tests and every `node_modules` out of the build.

Each `Dockerfile` has two stages on the same Node.js image.

1. **The build stage** installs pnpm at the version that `package.json` pins, installs from the lockfile, compiles the shared packages, and then runs `pnpm deploy --prod`. That command writes one self-contained folder: the app with its production dependencies only.
2. **The final stage** takes the current Alpine packages, removes npm, copies that folder in, and switches to the user `node`.

The web app's build stage has one more step. Next.js keeps a few modules outside its bundle, such as the logger, and links to them from `.next/node_modules` by a path relative to where it was built. So the web app is built inside a deployed copy of itself, where those paths are the ones the image has.

Inside that copy the build script runs through Node.js itself, with `node --run build`, and not through pnpm. pnpm installs a folder once more before it runs a script there, and the copy does not carry this repo's settings. In a product, where our own packages come from npm, that second install failed for a day after each of our releases: the copy did not know that `@zigordev/*` is exempt from pnpm's one-day wait. `pnpm deploy` has already installed the copy, under the settings of the repo, so nothing is skipped.

| Image            | Size as stored and sent | Built for |
| ---------------- | ----------------------- | --------- |
| `playground-api` | 79 MB                   | arm64     |
| `playground-web` | 167 MB                  | arm64     |

## How it reaches production

`.github/workflows/ci.yml` runs four jobs. On a pull request, the pipeline and its gate `check`. On a merge to `main`, also Publish, which builds both images for arm64, pushes them as `ghcr.io/zigordev/<app>:<commit>` and attests them, and then Deploy, which verifies them, asks the host to run the commit, and checks `https://<product>.zigordev.com/health` from outside. [Delivery](https://github.com/zigordev/toolkit/blob/main/docs/handbook/delivery.md) explains each step, and the four things a product needs before its first deploy.

The three workflows are toolkit's, pinned to one commit of it, and Renovate moves all three together. [How it reaches production](docs/cloud-first-deploy.md) says what each one needs and how to operate the product there.

## The contract test

Every app on the platform keeps twelve promises, and [the platform page](https://github.com/zigordev/toolkit/blob/main/docs/handbook/the-platform.md) lists them. The first six are checked on the images themselves, and promise 7 on the compose files and on each app that the ingress routes:

```bash
pnpm check:contract
```

It builds both images, starts them once more under the name `playground-contract`, on a network of their own, and holds each app to the promises with `zigordev contract`. It first reads `compose.yaml` and `compose.production.yaml` together, as the host does, and checks the rules of the deploy and the backup that [Delivery](https://github.com/zigordev/toolkit/blob/main/docs/handbook/delivery.md) lists. A product that already runs at `playground.localhost` is not touched. It takes about half a minute once the images are built, and it needs Docker running, but not the shared services. This is its output on 2026-11-26:

```text
the compose files
  kept    7  compose.yaml names the product playground, which is its project's name on the host
  kept    7  our images and their OTEL_SERVICE_VERSION follow VERSION: ghcr.io/zigordev/playground-api and ghcr.io/zigordev/playground-web
  kept    7  every other image is pinned by its digest: postgres
  kept    7  every long-running service restarts unless stopped, and a job never does
  kept    7  playground-api and playground-web drain before they stop: no fixed name or port, /tmp in memory, and the pre-stop hook of docker-rollout
  kept    7  .env.production.example names 5 secrets, with no value, and the compose files use no other
  kept    7  compose.production.yaml routes playground-api and playground-web to playground.zigordev.com
  kept    7  playground-postgres carries the label com.zigordev.backup: postgres, so the backup on the host finds it
playground-api
  kept    1  an arm64 image that runs as the user 1000:1000
  kept    2  without its settings it stops at once, with code 1
  kept    3  it listens on the port in PORT, and answers GET /health with 200 and its version local
  kept    4  8 lines, all JSON, with nothing a visitor sent
  kept    5  traces and metrics reached the agent under the name playground-api
  kept    6  it stopped 1.4 s after a SIGTERM with code 0, and answered the request it had begun
  kept    7  its health check fails while /tmp/drain exists, and passes again once it is gone
playground-web
  kept    1  an arm64 image that runs as the user 1000:1000
  kept    2  without its settings it stops at once, with code 1
  kept    3  it listens on the port in PORT, and answers GET /health with 200 and its version local
  kept    4  6 lines, all JSON, with nothing a visitor sent
  kept    5  traces and metrics reached the agent under the name playground-web
  kept    6  it stopped 1.4 s after a SIGTERM with code 143, and answered the request it had begun
  kept    7  its health check fails while /tmp/drain exists, and passes again once it is gone
playground-api-migrate, a job
  kept    1  it ended with code 0 before playground-api started
  kept    2  4 lines, all JSON
zigordev contract: 2 apps keep promises 1 to 7, the compose files keep promise 7, and 1 job keeps promises 1 and 2
```

The pipeline runs the same script on every pull request, in a job named Contract, on an arm64 machine. [The developer setup](https://github.com/zigordev/toolkit/blob/main/packages/dev/README.md) says what the command does to see each promise.

## What is left for later

The template grows in slices, and each new slice reaches this repo as one pull request that copies it in, checked by the same pipeline.

- **Google in production:** sign-in at `playground.zigordev.com` offers email and passkeys. Google needs an OAuth client for that address, and its two values in Parameter Store.
- **What a failed email changes:** the API logs `email.failed`, and nothing more. Telling the person, such as on `/account`, is left for later.

## Known limits

- The web app's duration metric has no route, and the first span of a request is named by its method only. Next.js names the route on a span of its own, one level down.
- The web app loses its last seconds of telemetry at each stop, and exits with code 143, because Next.js ends the process itself on a SIGTERM.
- More than half of the web image is Next.js. Its compiler alone is 87 MB unpacked, and a running app does not use it.
