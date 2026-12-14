# 0003. The lab's push reaches a phone only on the laptop

- Status: accepted
- Date: 2026-12-13
- Supersedes: none

## Context

[Record 0002](0002-the-lab-is-the-owners-alone-and-fires-real-alerts.md) gave the lab a push card, and the playground took the template's phone app for it on 2026-12-13, in playground#71.

The notifications service sends a push through Firebase's push service, FCM, with the key of the product's Firebase project. toolkit's [record 0070](https://github.com/zigordev/toolkit/blob/main/docs/adr/0070-push-uses-expo-notifications-and-a-firebase-project-per-product.md) gives each product its own Firebase project when its app first ships, and puts every laptop and test build on one shared test project, `zigordev-test`. The playground's app never ships, so it uses only the test project. Production's notifications service holds no key for it.

The owner's phone is an iPhone, and the service cannot reach an iPhone yet: that waits for Apple's paid membership, which a product opens when it first ships. So on 2026-12-13 the only phone that could get a real push was the Android emulator on this Mac.

The alert "A push failed for good" counts every push that fails for good, except for a phone that is gone: FCM's `unregistered` and `invalid_token` are a phone that was reset or uninstalled, which is normal.

On 2026-12-13 the owner chose "A: this Mac only" out of three options, and then added the playground's Android app, `com.zigordev.playground`, to the test project.

## Decision

- The push card sends a real push only on the laptop, to the Android emulator, through the shared test project. The laptop's notifications service has the test project's key, and the app's Android build has its `google-services.json`.
- Production gets no key for push for the lab. Neither the test project's key nor one of the playground's own is stored in Parameter Store.
- In production the push card finds no phone and says so, and the lab shows the failure instead, through the alert card "A push failed for good".
- The alert card asks for a push to an iPhone that does not exist. The service fails it for good as `not_configured` without sending it, on the laptop and in production, so the real alert fires in both places through its real rule.

## Consequences

- A push from the lab costs nothing: FCM is free on Firebase's free plan, as Firebase's own page said on 2026-12-07.
- No new secret exists, so none has to be stored, rotated or kept out of logs.
- Production never sends a real push for the playground. The path from production's notifications service to FCM is proven only when the first product ships its app with its own key.
- The alert card depends on the service not reaching an iPhone. When the service learns Apple's push service, APNs, the card must send a push that fails for another reason, and this record is superseded.
- A push on the laptop needs the owner's step once: the playground's app in the test project, and its file in `~/.config/zigordev/firebase/`.

## Alternatives considered

- **B: this Mac and production.** The same, and production sends a real push too, which proves the whole production path. It needs the test project's key stored in production as `/notifications/FCM_TEST_KEY`, one more secret to rotate, against record 0070's rule that only laptops and test builds use the test project. It also needs an emulator build that talks to production, and a broken phone token to fire the alert.
- **C: no real push yet.** The card shows only the failure and its alert. Nothing to do, but the owner never sees a push arrive.
- **A made-up Android phone for the alert card.** It fails as `not_configured` in production, where there is no key. On the laptop the key reaches FCM, which refuses the made-up token as `invalid_token`, a phone that is gone, so the alert would not fire there.
