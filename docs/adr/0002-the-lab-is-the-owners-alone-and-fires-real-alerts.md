# 0002. The lab is the owner's alone and fires real alerts

- Status: accepted
- Date: 2026-12-11
- Supersedes: none

## Context

By 2026-12-11 the template held every capability the platform gives a product: sign-in, notes with live updates, emails and pushes through the notifications service, flags, two languages, the rate limit, the health check, the API's documentation, and the telemetry with its dashboards and alerts. Each one was proven once, by hand, on the step of the Build plan that built it. Nothing let the owner try them again, together, in a running product.

On 2026-12-11, before the CV step, the owner asked for the playground to get a way to trigger each capability, and said where it belongs: the template holds the features themselves, and the playground is the dummy product to test them in.

The owner then took three choices, one at a time:

- **Who may open it:** "Only my account". In production the lab answers only the owner's account. On the laptop it is open.
- **Which alerts it fires:** "Real, loud included". A card fires the real alert through the real rule, including those that page the owner's phone.
- **The phone app:** "Add it now". The playground gets the template's phone app, for the push card.

## Decision

- The playground has a lab: a page at `/lab` and routes under `/api/v1/lab`. Each card triggers one capability for real, or links to where its result shows.
- In production the lab opens to one account only: a signed-in person whose address is verified and equals `LAB_OWNER_EMAIL`, compared without case. The API reads that address from Parameter Store, as `/playground/PLAYGROUND_API_LAB_OWNER_EMAIL`. Everyone else gets 404 `lab.not_found`, as if there were no lab, and the navigation shows the lab only to the account it opens to.
- On the laptop `LAB_OPEN=true` opens it to every verified account.
- A card that fires an alert uses the real rule, unchanged. A card whose alert pages the owner's phone warns before it is pressed. No alert rule changes for the lab.
- The lab lives in this repo only, in `features/lab/` of the API and in `app/lab/` and `lib/lab.ts` of the web app. The template gets no lab code. Three of the template's files wire the lab in with a few lines each: the API's `config.ts` and `app.ts`, and the web app's `layout.tsx`.
- The lab leaves out what would break or cost something shared: backups, restores, deploys, rollbacks, secret rotation, the bill, and any alert that needs a shared piece broken on purpose.

## Consequences

- The owner can try every capability in production, through the product's own pages, and see each result where a user or an alert would.
- Production needs one more value in Parameter Store. The deploy refuses to start while it is missing, so the owner stores it before the merge that reads it.
- The address is personal data, so it lives only in Parameter Store, as a SecureString, and never in git.
- Every signed-in page asks the API once whether the lab opens to the person. A person it does not open to costs one 404, which no log line and no alert counts as a failure.
- A loud card rings the owner's phone like a real incident. That is the point, and the card says so first.
- A refresh from the template must keep the lab's lines in the template's files: the wiring, the tests that list every setting, route and page, the compose files and the texts. The lab's own code sits in files the template does not have.

## Alternatives considered

- **Open to every verified account.** The simplest rule, but anyone who signs up could ring the owner's phone, send emails in the owner's name and fill the logs.
- **A role on the account, kept in the database.** It fits a product with many administrators. Here it needs a migration and a way to grant the role, for one person.
- **An API key with a lab scope.** Keys are for callers of the API, and the lab is a page a person signs in to.
- **A gate in front of the product, by address or by password.** It needs a change in platform's routing, and it would hide the lab's own sign-in path from the test.
- **Quiet alerts only, or copies of the rules for the lab.** Neither proves that a real incident reaches the owner's phone, and copies would prove the copies.
- **The lab in the template.** Every product would carry it. The owner placed it in the playground.
