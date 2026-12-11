# Vercel Firewall: Moving The Managed OWASP Rules From Log To Block

Prepared 2026-12-11 by the front door security lane. NOT applied: live
Vercel settings are changed only by the main session.

## What Is Live Now (read 2026-12-11, `GET /v1/security/firewall/config/active`, project `hub-vanguard`)

- Firewall enabled, config version 1, last changed 2026-11-09 22:55 UTC.
- OWASP core ruleset (`crs`): four groups active, all with action `log`:
  `gen` (generic attacks), `rce` (remote code execution), `sqli` (SQL
  injection), `xss` (cross-site scripting). The other seven groups (`java`,
  `lfi`, `ma`, `php`, `rfi`, `sd`, `sf`) are inactive.
- IP blocks: four `deny` entries, all "Banned player 1003412 (owner
  instruction 2026-11-09)".
- Custom rules: none. Managed rulesets (`owasp` product toggle, bot filter, AI
  bots): inactive. BotID deep analysis: off (basic BotID needs no toggle).
- `GET /v1/security/firewall/events`, last 14 days: no customer action; one
  system DDoS mitigation (`challenge`, 53 requests from one address on
  2026-12-11 16:51-17:01 UTC).

## What Could Not Be Read

The logged CRS matches themselves. The API and CLI answer every
`vercel.firewall_action.count` query (grouped or not) with "Observability Plus
is required for this query", and buying that add-on is not authorised here. So
this file cannot certify that the logged rules "would have blocked only abusive
traffic". The dashboard does show logged matches without the add-on:
**Project hub-vanguard > Firewall > Traffic, last 7 days, filter Action = Log**.

## The Gate Before Switching

Switch only if, in that view, every logged match over the last 7 days is a
probe or an attack (scanners, `/wp-admin`, `/.env`, `union select`,
`<script>` in a query string, and the like) and none is a signed-in player's
normal request (a Messenger or social post body, a hand note, a search). If a
legitimate path shows up, add it to the bypass rule below first.

## The Exact Change (two steps, in this order)

1. A bypass for CSP reports, because a report body carries a `script-sample`
   of the refused code and the `xss` group would otherwise deny the very
   report that tells us an injection was attempted:

```json
{
  "action": "rules.insert",
  "value": {
    "name": "CSP Reports Skip Managed Rules",
    "description": "Browser CSP violation reports carry script samples; the endpoint validates, caps and size-limits them itself.",
    "active": true,
    "conditionGroup": [
      { "conditions": [
        { "type": "path", "op": "eq", "value": "/api/security/csp-report" },
        { "type": "method", "op": "eq", "value": "POST" }
      ] }
    ],
    "action": { "mitigate": { "action": "bypass" } }
  }
}
```

2. The four active OWASP groups from `log` to `deny` (the other seven stay
   inactive):

```json
{ "action": "crs.update", "id": "gen",  "value": { "active": true, "action": "deny" } }
{ "action": "crs.update", "id": "rce",  "value": { "active": true, "action": "deny" } }
{ "action": "crs.update", "id": "sqli", "value": { "active": true, "action": "deny" } }
{ "action": "crs.update", "id": "xss",  "value": { "active": true, "action": "deny" } }
```

Each is a `PATCH /v1/security/firewall/config?projectId=prj_op66GkZyZcygXQKm76iyycfVFAQx&teamId=team_SVD8r7AOPH065G3usBxVvrBc`
(or `vercel firewall rules add` / `vercel firewall managed-rulesets update`
then `vercel firewall publish --confirm-name hub-vanguard`). The four IP
denies are unchanged.

## After Switching

- Watch the same Traffic view for Action = Deny for an hour, and
  `/api/security/csp-report` samples (Production Alerts `CspViolationSpike`)
  for anything new.
- Roll back one group at a time with the same `crs.update` and
  `"action": "log"`.
