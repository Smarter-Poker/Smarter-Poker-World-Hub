# The last club money routes ask the freeze

Closes issue 1307. Follows #5060, which listed eight routes that wrote money or seats with the service key without
asking whether the platform was frozen.

**Retired (410):** `settle-period`, `settlement-history`, `clawback-chips`. Nothing calls them. The database settles
every week itself (`fn_process_weekly_accounting`), no club had the automatic close on, and an agent takes chips back
with `fn_agent_wallet_claim_back`. `scripts/cashier_e2e_settlement.js`, which only exercised `settle-period`, went too.

**Ask `refuseWhileFrozen` first:** `union-application` (approving cashes out seats), `marketplace-purchase` (spends
Diamonds), `union-invoice`, `manage-union` (creating a union) and `mint-chips`.

**The sentence.** The helper answered `error: 'platform_frozen'`, and screens show `error`. `error` is now the sentence
Club Arena already uses, and the word a program checks is `code`. The two Club Shop screens show it as well.

**The Monday statement backup moved from 13:00 to 13:30 UTC.** 13:00 is 07:00 Central in winter, the start of an engine
cutover, so the route would have refused its own schedule every week.

**The law** no longer has a list of excused routes. A check inside one branch no longer covers another branch.
