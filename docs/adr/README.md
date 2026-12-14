# Decision records

Each significant decision about this repo gets one short record: the context, the decision, its consequences and the alternatives that were not taken. A record is written for a reader who was not there.

The records are numbered from 0001. An accepted record is never edited: a new record supersedes it by naming it, and this index then marks the old one as superseded.

The decisions that shape the whole platform are not here. They are recorded once, [in toolkit](https://github.com/zigordev/toolkit/blob/main/docs/adr/README.md). A record here that follows from one there names it and does not repeat it.

To add one, use the `write-decision-record` skill, or copy [its template](../../.claude/skills/write-decision-record/template.md) to `NNNN-short-title.md` with the next free number, and add a row here in the same pull request.

| #                                                                   | Decision                                             | Date       | Status   |
| ------------------------------------------------------------------- | ---------------------------------------------------- | ---------- | -------- |
| [0001](0001-the-playground-is-the-platforms-public-test-product.md) | The playground is the platform's public test product | 2026-11-24 | accepted |
| [0002](0002-the-lab-is-the-owners-alone-and-fires-real-alerts.md)   | The lab is the owner's alone and fires real alerts   | 2026-12-11 | accepted |
| [0003](0003-the-labs-push-reaches-a-phone-only-on-the-laptop.md)    | The lab's push reaches a phone only on the laptop    | 2026-12-13 | accepted |
