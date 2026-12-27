# Micro Tasks fraud protection

## Why it broke

Micro Tasks paid a verified partner conversion as soon as it arrived, unless the reward was 5,000 Diamonds or more. That 7-day hold exists because partners claw payments back. It was never a fraud control.

The gaps were specific:

1. Start, launch and activity recorded a click and opened the partner page with no check of VPN, proxy, datacenter, emulator or automation.
2. Partner postbacks already parsed `fraudFlags` for VPN, duplicate and multi-account reasons, then `fn_offerwall_settle` stored those flags and credited anyway.
3. `samePerson.mjs` only stopped a second account from opening a one-time task a linked account had already finished. It failed open, and it did not stop farming across devices or payments.
4. The chargeback shield on launch waited until three confirmed reversals. By then the partner had already seen the abuse.
5. Nothing recorded a fraud decision, so an owner could not review a held credit or see why a start was refused.
6. Kings Club uses the same World Hub `/api/offerwall/*` routes. Because those routes did not check, Club Arena could not enforce a policy the server did not have.

A silent drop would have been worse: a legitimate player on a mobile carrier IP would lose a real reward, and a partner retry would have nothing to settle.

## What holds now

- `$1` publisher revenue is still 100 Diamonds.
- A single reward of 5,000 Diamonds or more still uses the existing 7-day hold.
- Screen-out consolation is still capped at 500 Diamonds a day.
- Dedup, inbox storage and settlement stay on `fn_offerwall_settle`.
- High-risk starts are refused with a recorded reason.
- High-risk verified credits are held for owner review, not discarded.
- Mobile carrier addresses are never treated as VPN or datacenter.
- Device ids and IP addresses are hashed before they are stored.
- `/admin/micro-task-health` lists held credits to release or reject.

## Hardening

`__tests__/micro-task-fraud-cannot-farm-diamonds.law.test.mjs` fails if a start path skips the gate, if settlement stops holding fraud credits, if payment constants change, if fraud holds auto-release, or if the disclosure leaves the terms.
