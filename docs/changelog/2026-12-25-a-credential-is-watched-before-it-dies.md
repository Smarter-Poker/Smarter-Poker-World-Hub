# A credential is watched before it dies

**What broke.** The World Hub's `VERCEL_TOKEN` and its Printful token both stopped working, and each was found only when something that needed it failed.

**Why.** The provider account watch reads what an account looks like, so a dead token showed up as pages it could not read, not as a dead token. Nothing asked Printful, Stripe, Resend, Twilio or the AI providers at all.

**What changed.** The same daily run (12:41 UTC on Open Claw, no new schedule) asks each provider one read-only question about the credential this deployment holds, in `src/lib/security/credentialWatch.mjs`: Vercel, GitHub, Printful, Stripe, Resend, Twilio, Anthropic and xAI.

- Refused twice: `CredentialNeedsRenewal`, saying which variable to replace and where.
- Vercel and GitHub say when a credential ends. That warns 14 days ahead. The others do not say, so they can only be caught on the day they die.
- One open row per credential, closed by the first run its provider accepts it again. A timeout or a provider's own error opens and closes nothing.
- A dead credential is that one row. The pages it can no longer read are not a second alert.

Each key goes only to the provider that issued it, in a header. No value is stored, logged or returned.

**Not asked:** LiveKit, OneSignal, PostHog, npm, Reddit, Manus and ScraperAPI. The two Supabase keys and the credentials only the Mac holds are asked by Club Arena `operations/ops-mac/credential_watch.py`.

**First live run, December 25, 12:33 PM Chicago.** It opened four alerts: the Vercel and Printful tokens that were already known to be dead, and `OPENAI_API_KEY` and `AUTOFIX_GITHUB_TOKEN`, which were not. No code in the World Hub reads the last two, so the watch no longer asks about them, and a test keeps it to credentials something uses.

**Severity.** A dead credential is critical when money, orders or messages to players stop without it, or when the watch over the platform's GitHub accounts goes blind. The Vercel token (used for one billing figure in the daily digest) and the AI keys are a warning.
