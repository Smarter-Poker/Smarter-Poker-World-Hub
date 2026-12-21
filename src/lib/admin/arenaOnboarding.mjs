const WEEK = 7 * 86400000;
const CAP = 2000;
const welcome = 'arena_support_welcome';
const delivered = m => m.status === 'sent' && m.sent && m.inbox;
const clicked = m => Object.keys(m.clicks || {}).length > 0;
const count = (rows, predicate) => rows.filter(predicate).length;
const reached = p => p.messages.some(m => m.kind === welcome && delivered(m));

// Account milestones have no compulsory order. Keep welcome opens and clicks
// relative to the actual recipients. Never turn an immature cohort into 0%.
export function onboardingSummary({ now, since, players, preferences }) {
  const sample = players.slice(0, CAP);
  const cohort = sample.filter(p => Date.parse(p.registered) >= Date.parse(since));
  const mature = cohort.filter(p => Date.parse(now) - Date.parse(p.registered) >= WEEK);
  const welcomed = cohort.filter(reached);
  const groups = new Map();
  const issues = { failed: 0, overdue: 0, missing: 0, links: 0, rewards: 0 };
  const actions = { verify: 0, spin: 0, rewards: 0, help: 0 };
  for (const p of sample) {
    let offered = false;
    for (const m of p.messages) {
      const at = Date.parse(m.sent || m.decision || m.due);
      if (!Number.isFinite(at) || at < Date.parse(since)) continue;
      if (m.status === 'failed') issues.failed++;
      if (m.status === 'pending' && Date.parse(now) - at > 120000) issues.overdue++;
      if (m.status === 'sent' && !delivered(m)) issues.missing++;
      if (!delivered(m)) continue;
      const phone = ['kings_phone_offer', 'arena_phone_reminder'].includes(m.kind);
      if (phone) offered = true;
      if ((phone && !m.phoneLink) || (m.kind === 'arena_spin_reminder' && !m.spinLink)) issues.links++;
      const key = m.kind + '/' + m.variant;
      if (!groups.has(key)) groups.set(key, {
        kind: m.kind, variant: m.variant, sent: 0, opened: 0, clicked: 0,
        paid: 0, spun: 0, optedOut: preferences ? 0 : null, mature: 0, returned: 0,
      });
      const group = groups.get(key);
      group.sent++;
      if (m.opened) group.opened++;
      if (clicked(m)) group.clicked++;
      for (const action of Object.keys(actions)) if (m.clicks?.[action]) actions[action]++;
      if (Date.parse(p.paidAt) >= at) group.paid++;
      if (Date.parse(p.lastFreeSpinAt) >= at) group.spun++;
      if (preferences && p.disabled) group.optedOut++;
      if (Date.parse(now) - at >= WEEK) {
        group.mature++;
        if (Date.parse(p.lastSeen) - at >= WEEK) group.returned++;
      }
    }
    if (offered && p.verified && !p.paidAt) issues.rewards++;
  }
  return {
    now, since, capped: players.length > CAP, issues, actions,
    groups: [...groups.values()].sort((a, b) => (a.kind + a.variant).localeCompare(b.kind + b.variant)),
    registered: cohort.length, welcomed: welcomed.length,
    opened: count(welcomed, p => p.messages.some(m => m.kind === welcome && delivered(m) && m.opened)),
    clicked: count(welcomed, p => p.messages.some(m => m.kind === welcome && delivered(m) && clicked(m))),
    spun: count(cohort, p => p.freeSpinAt), verified: count(cohort, p => p.verified),
    paid: count(cohort, p => p.paidAt), played: count(cohort, p => p.played),
    mature: mature.length, returned: count(mature, p => Date.parse(p.lastSeen) - Date.parse(p.registered) >= WEEK),
    optedOut: preferences ? count(cohort, p => p.disabled) : null,
    diamonds: cohort.reduce((sum, p) => sum + (p.diamonds ?? 0), 0),
    chips: cohort.reduce((sum, p) => sum + (p.chips ?? 0), 0),
  };
}
