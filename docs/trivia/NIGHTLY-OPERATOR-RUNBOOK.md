# Smarter.Poker Trivia 7:50 PM CT Operator Runbook

This runbook governs pre-flight verification and incident response for the daily **8:00 PM CT Nightly Trivia Tournament**, **1v1 PvP**, and **Solo Trivia** surfaces.

---

## 1. Routine 7:50 PM CT Go/No-Go Preflight (2 Minutes)

Run either the in-browser panel or the read-only CLI:

- **In-Browser:** Open `/admin/trivia-pool` -> **Ops Watchdog** tab -> click **Run 7:50 PM Preflight**.
- **CLI:**
  ```bash
  node scripts/trivia/verify-nightly-preflight-http.mjs --base=https://smarter.poker
  node scripts/trivia/benchmark-round-open-load.mjs --base=https://smarter.poker --suite=8pm --requests=20 --concurrency=8
  ```

### Green Criteria
1. `GET /api/health` returns HTTP `200`, `db: ok`, and current `main` SHA.
2. `TRIVIA_TOURNAMENTS_ENABLED=true` and `TRIVIA_PVP_ENABLED=true`.
3. Eligible question pool depth `>= 200` (and zero thin-category alerts below 30-day supply).
4. Open player reports backlog `< 25`.
5. Critical fair-play anomalies `=== 0`.
6. `--suite=8pm` burst load returns `80/80` HTTP `200`, `0%` errors, and `/hub/trivia/tournaments` Edge-cached (`Cache-Control: public, s-maxage=60, stale-while-revalidate=300`).

---

## 2. Incident Playbooks

### A. Pool Liquidity Dip (Thin Category Alert)
1. Open `/admin/trivia-pool` -> **Batch Curation Queue**.
2. Enable **Thin Categories First** (`priority=thin_categories`).
3. Click **Select Top 10 Clean (100/100)**, enter an 8+ character audit reason, and click **Approve Selected** (complete MFA step-up if prompted).
4. Confirm `fullReviewsRecorded > 0` and verify the refreshed category depth count.

### B. Mid-Round Question Mass-Report
1. Player reports via `POST /api/trivia/report-question` automatically exclude a validly reported question from paid/competitive pools immediately (`trivia_submit_question_report_v2`).
2. Open `/admin/trivia-pool` -> **Player Reports** tab -> inspect the reported question and click **Uphold Report** (quarantine confirmed + reporter credited) or **Dismiss**.
3. Never edit a question row in-place during an active tournament; quarantine changes eligibility only.

### C. Fair-Play Integrity Anomaly Before Payout
1. Review any `critical` or `high` risk sessions flagged by **Fair-Play Anomaly Scanner** (e.g., sub-600ms median on multi-line GTO questions at >=90% accuracy, elevated clipboard/tab-blur signals in paid modes, or velocity bursts).
2. Cross-check session receipts and `/api/admin/trivia-integrity` user aggregates before clearing disputes.

### D. Vercel Edge Cache Miss Spike At 7:59 PM CT
1. Verify `Cache-Control` on `/hub/trivia/tournaments`, `/hub/trivia/pvp`, `/hub/trivia`, `/api/trivia/nightly/schedule`, `/api/trivia/pvp/ratings`, and `/api/trivia/championship`.
2. Confirm polling jitter (`computeJitteredPollDelay`) and Supabase Realtime subscriptions (`useTriviaRealtimeSync`) are active so clients do not synchronize fallback polls.

### E. Pending SQL Migration (`trivia_pool_batch_curate_v1` Admin Precedence)
- Prepared script: `docs/trivia/pending-migrations/trivia_pool_batch_curate_v1_admin_precedence.sql`.
- Apply during a quiet window via Supabase SQL Editor, verify `profiles.is_admin = true` operator execution, and then move the file into `supabase/migrations/` in a follow-up PR so `CHECK 17` validates live parity.
