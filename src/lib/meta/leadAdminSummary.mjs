/**
 * Pure summary & per-ad conversion scorecard builder for /api/admin/leads.
 * Kept dependency-free (.mjs) so both Next.js API routes and node:test suites
 * can import and verify it directly.
 */
export function summarizeLeadsForAdmin(leads = []) {
  const rows = Array.isArray(leads) ? leads : [];
  const total = rows.length;
  const signedUp = rows.filter((r) => r.signed_up).length;
  const vip = rows.filter((r) => r.is_vip).length;
  const activeList = rows.filter((r) => r.list_active === true).length;
  const unsubscribed = rows.filter((r) => r.list_active === false).length;
  const bounced = rows.filter((r) => Boolean(r.bounced_at)).length;
  const replied = rows.filter((r) => Boolean(r.replied_at)).length;
  const capiSynced = rows.filter((r) => Boolean(r.capi_synced)).length;

  const adMap = new Map();
  for (const r of rows) {
    const ad = (r.ad_name || '').trim() || '(no ad name)';
    const cur = adMap.get(ad) || { ad, leads: 0, signedUp: 0, vip: 0, bounced: 0 };
    cur.leads += 1;
    if (r.signed_up) cur.signedUp += 1;
    if (r.is_vip) cur.vip += 1;
    if (r.bounced_at) cur.bounced += 1;
    adMap.set(ad, cur);
  }
  const byAd = [...adMap.values()]
    .map((x) => ({
      ...x,
      conversionPct: x.leads > 0 ? Math.round((x.signedUp / x.leads) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.leads - a.leads || a.ad.localeCompare(b.ad));

  return {
    summary: {
      total,
      signedUp,
      conversionPct: total > 0 ? Math.round((signedUp / total) * 1000) / 10 : 0,
      vip,
      activeList,
      unsubscribed,
      bounced,
      replied,
      capiSynced,
    },
    byAd,
  };
}
