# What a user can do with the playground

The playground is a test product, so its users are few: a visitor, a person who signs up and keeps notes, and a caller of its API with a key. This page lists what each one can do, flow by flow. Every page exists in English and in Spanish, and follows the person's light or dark setting.

## A visitor

| Flow                   | Where                                                                             | What happens                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Open the page          | <https://playground.zigordev.com>, or <http://playground.localhost> on the laptop | The page shows the greeting that the API returns, or says that the API does not answer          |
| Ask whether it is well | `/health` at the same address                                                     | JSON with `status`, the service's name, the `version` that runs, and the state of what it needs |

## A person with an account

| Flow                   | Where                          | What happens                                                                                                                                                                      |
| ---------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign up                | `/sign-up`                     | An email and a password. An email to confirm the address arrives from `no-reply@zigordev.com`, in the language the browser asks for                                               |
| Confirm the address    | The button in that email       | Confirms the address and signs the person in                                                                                                                                      |
| Sign in                | `/sign-in`                     | With the password or a passkey. A person who turned on two-factor goes on to `/two-factor`, for the authenticator's code or a backup code                                         |
| Look after the account | `/account`                     | Add a passkey, turn on two-factor, sign out, or delete the account, which an email confirms. The account's notes go with it                                                       |
| Keep notes             | `/notes`                       | The person's own notes, newest first, under tiles that count the open and the done ones, with a search on the titles, a filter on open or done, and "Show more" for the next page |
| Choose light or dark   | The account menu in the header | System, Light or Dark, kept in the cookie `playground.mode`. System follows the device's setting                                                                                  |
| Write a note           | `/notes/new`                   | A title and a text                                                                                                                                                                |
| Change a note          | `/notes/{noteId}`              | The same form, with the box "Done", and a delete that asks once more. Another person's note answers 404                                                                           |
| Change the language    | The language button at the top | English or Spanish, each named in its own language, kept in the cookie `playground.locale`. Without a choice, the browser's language, and then English                            |

Someone who tries to sign up with an address that already has an account gets no error on the page. The owner of the address gets an email instead, at most once in ten minutes.

### On the phone app

The phone app runs on this Mac's iOS simulator and Android emulator, and is in no app store yet. It talks to the API on this Mac, in the phone's language and its light or dark setting, and gives a person with an account their notes, as [the mobile app](../README.md#the-mobile-app) says. An account is made on the web.

| Flow                  | Where                                  | What happens                                                                                                                                                                    |
| --------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open the app          | The start screen                       | The greeting that the API returns, or a message that it does not answer, with a button that asks again                                                                          |
| Sign in               | "Your account" on the start screen     | With the email and the password. A person who turned on two-factor goes on to a screen for the authenticator's code or a backup code. The app stays signed in after a restart   |
| Keep notes            | "Your notes" on the start screen       | The person's own notes, newest first, with the search on the titles and the All, Open and Done filter. "Show more" adds the next page, and pulling the list down asks again     |
| Write a note          | "New note" in the notes                | A title and a text                                                                                                                                                              |
| Change a note         | A note in the list                     | Its title, its text and the box "Done", or a delete that the phone asks about once more                                                                                         |
| Turn on notifications | "Turn on notifications" on the account | The phone asks for permission, and the API keeps the phone, so that it can send it a notification. A build without a Firebase project says that it cannot receive notifications |
| Send a test           | "Send a test notification"             | A notification reaches each of the person's phones within a few seconds, at most once a minute                                                                                  |
| Sign out              | "Sign out" on the account              | Signs out, forgets the person's notes on the phone, and goes back to the start screen                                                                                           |

## The owner

The owner's own account also has the lab, where each capability of the platform can be tried for real. On the laptop every verified account has it. Anyone else gets the page for a missing page, and sees no "Lab" in the navigation. [Record 0002](adr/0002-the-lab-is-the-owners-alone-and-fires-real-alerts.md) says why.

| Flow                   | Where                              | What happens                                                                                                                                                                                                                                                                                                              |
| ---------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open the lab           | `/lab`, or "Lab" in the navigation | The cards, each with where its result shows                                                                                                                                                                                                                                                                               |
| Try sign-in            | The card "Sign-in"                 | The ways to sign in that the API offers, with the way to sign-up and to the account page                                                                                                                                                                                                                                  |
| Watch a live update    | The card "Notes with live updates" | The notes, to open in two windows: a note written in one shows in the other                                                                                                                                                                                                                                               |
| Read the flags         | The card "Flags"                   | Each flag of the API, what it answers the owner, and the day by which it must be gone                                                                                                                                                                                                                                     |
| Hit the rate limit     | The card "Rate limit"              | 5 requests at once: 3 are answered, and 2 are refused with the seconds to wait                                                                                                                                                                                                                                            |
| Check the API's health | The card "Health"                  | The state of the API and of each part it needs, and the version that runs                                                                                                                                                                                                                                                 |
| Read the API's pages   | The card "API documentation"       | Opens `/api/v1/docs`                                                                                                                                                                                                                                                                                                      |
| Send a test email      | The card "Email"                   | One email to the owner's own address, with its request, and links to its trace, its log lines and the count of emails in Grafana. Once a minute                                                                                                                                                                           |
| Send a test push       | The card "Push"                    | One push to each of the owner's phones with notifications on, with its requests, and links to its trace, its log lines and the count of pushes in Grafana. Once a minute. Only the laptop's Android emulator gets one, because production has no key for push                                                             |
| Watch the browser      | The card "Browser monitoring"      | Throws a page error, or opens a page that takes 3 seconds, and links to both in Grafana                                                                                                                                                                                                                                   |
| Open the dashboards    | The card "App dashboard"           | Grafana's App dashboard, for the API or for the web app                                                                                                                                                                                                                                                                   |
| Fire an alert          | The cards under "Alerts"           | A real alert through its real rule. The loud ones, "An app answers with errors" and "An app cannot be reached from outside", page the owner's phone and ask first. The quiet ones send an email to the alerts inbox. A card that runs for minutes shows until when, and Stop ends it at once. Each alert clears by itself |

The lab's routes, `GET /api/v1/lab`, `GET /api/v1/lab/flags`, `GET /api/v1/lab/limited`, `POST /api/v1/lab/email`, `POST /api/v1/lab/push`, and `GET /api/v1/lab/alerts` with `POST` and `DELETE /api/v1/lab/alerts/{kind}`, answer the owner's session only. A key gets 404. The route that a run of requests calls, `GET /api/v1/lab/alerts/{kind}/request`, answers only the run's own key.

## A caller of the API

A caller signs in with an API key in `Authorization: Bearer <key>`. Each key has scopes: `notes:read` to read, and `notes:write` to change. In production the keys' digests live in the secret `PLAYGROUND_API_KEYS`, which the owner sets. A person who is signed in reaches the same routes with the session's cookie, and only their own notes.

| Flow                     | Request                         | Answer                                                                   |
| ------------------------ | ------------------------------- | ------------------------------------------------------------------------ |
| Read the greeting        | `GET /api/v1/hello`             | 200 with a message, with no key                                          |
| List notes               | `GET /api/v1/notes`             | 200 with a page of notes, filtered by `status` and `q`, sorted and paged |
| Write a note             | `POST /api/v1/notes`            | 201 with the note and its `Location`                                     |
| Read one note            | `GET /api/v1/notes/{noteId}`    | 200 with the note, or 404                                                |
| Change a note            | `PATCH /api/v1/notes/{noteId}`  | 200 with the changed note, or 404                                        |
| Delete a note            | `DELETE /api/v1/notes/{noteId}` | 204, or 404                                                              |
| Read the API's own pages | `GET /api/v1/docs`              | The OpenAPI pages, with every request and every error                    |

Every error is a problem in the platform's format: `type`, `title`, `status`, `detail`, `instance`, and a stable `code` with its `params`. The [README](../README.md) shows how to make a key on the laptop.

## Critical paths

Sign-up with its email, sign-in, the notes pages, and the health route are the critical paths.

- Every sign-in path runs against a real PostgreSQL and a real Kafka in `apps/playground-api/src/features/account/sign-in.db.test.ts`, with a stand-in for the notifications service. It also checks that a person reaches only the notes they wrote.
- The API's routes are tested on a real PostgreSQL, and the web app's routes on their own and as the built server.
- `pnpm test:browser` clicks through every form in Chromium, as a person would, and then opens every page in English and Spanish, in light and in dark, with axe and the content security policy. The pipeline's Browser job runs it on every pull request.
- In production, a real email reaches any address only once SES is out of its sandbox.
