# One magazine fault, one page

On December 24 one magazine fault messaged the owner four times in an hour, because each retry of the daily
refresh counted as a new problem. A failing streak is now one page. A failure after a clean refresh is a new one,
and a refresh that stays broken for 13.5 hours still says so separately.

Test: `__tests__/magazine-safeguards.law.test.mjs`. Evidence:
`docs/production-alerts/evidence/one-magazine-fault-one-page/`.
