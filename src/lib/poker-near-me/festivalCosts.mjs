// A fee breakdown, negative or range is not a single price.
export function festivalAmount(value) {
  const match = String(value ?? '').trim().match(/^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*([km])?$/i);
  if (!match) return 0;
  const cents = Number(match[1].replaceAll(',', '') + (match[2] || '').padEnd(2, '0'));
  const scale = { k: 1000, m: 1000000 }[match[3]?.toLowerCase()] || 1;
  return Number.isSafeInteger(cents * scale) ? cents * scale / 100 : 0;
}

export function budgetEntries(events, limit, currency = "USD") {
  let remaining = Math.round(festivalAmount(limit) * 100);
  const priced = (Array.isArray(events) ? events : [])
    .filter(e => e && (!e.currency || String(e.currency).toUpperCase() === currency) && e.is_active !== false && !e.cancelled && !e.canceled &&
      !/^(cancelled|canceled|completed|postponed)$/i.test(String(e.status || '').trim()))
    .map(e => ({
      cents: Math.round(festivalAmount(e.buy_in ?? e.buyin ?? e.main_event_buyin) * 100),
      gtd: festivalAmount(e.guarantee ?? e.guaranteed ?? e.main_event_guaranteed),
    }))
    .filter(x => x.cents > 0).sort((a, b) => a.cents - b.cents);
  let playableCount = 0, spent = 0, highestGtd = 0;
  for (const item of priced) {
    if (item.cents > remaining) break;
    remaining -= item.cents;
    spent += item.cents;
    playableCount++;
    // Flights may share a prize pool.
    highestGtd = Math.max(highestGtd, item.gtd);
  }
  return { totalPriced: priced.length, playableCount, totalBuyins: spent / 100, highestGtd };
}
