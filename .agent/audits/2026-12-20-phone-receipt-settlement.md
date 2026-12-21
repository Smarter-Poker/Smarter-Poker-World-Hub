# First phone verification settlement, December 20, 2026

The owner authorized the missing 500 promotional Diamonds for tom5274. The first verification at 19:07:00 UTC created the verified phone binding. The Mint timed out computing its supply stamp. The confirmation worker stopped after three attempts with PAM01. The only existing credit was a 100-Diamond referral. No signup, seed, manual adjustment, pending operation, or corresponding Diamond transaction accounted for the missing award.

The Mint supply snapshot change (#4395) removed that scan. Two subsequent verification receipts matched both journals and Support confirmations before this settlement.

## Settlement controls

The authenticated service can settle only the original receipt. The function checks the exact signup and verification timestamps, verified phone binding, account eligibility, balance, alternative prior awards, claims and Mint policy. Any change aborts. It uses the original signup key, checks both balance projections, verifies the paired receipt and finalized claim, and records the original failure in a resolved financial alert. Only the existing confirmation delivery can resume. A repeated call refuses the original completed settlement.

The production preview returned 100 before, 500 issued and 600 after, with committed false. Readback found 100 and zero new claims, transactions, alerts or notices. The preview moves no funds. The authoritative commit evidence is a resolved arena_phone_reward_settlement alert joined to its exact Mint and Diamond transaction on the original key.

The maintained PostgreSQL suite exercises the actual Mint, phone checks and settlement, including a changed balance, an unresolved claim, duplicate settlement, denied callers, a freeze, prior signup credit and rollback. The receipt-level migration never automatically grants a reward at installation.

## Production result at 21:29 UTC

The service committed the reviewed 500 Diamonds at 21:28:14 UTC. Aggregate readback confirmed exactly one finalized claim, one Mint entry and one matched promotional Diamond transaction for the approved operation. The resolved audit links to that transaction. The regular dispatcher delivered one matching official Support inbox confirmation.
