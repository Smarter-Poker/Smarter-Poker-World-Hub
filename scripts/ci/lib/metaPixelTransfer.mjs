import assert from 'node:assert/strict';

// The website pixel is third-party JavaScript. connect.facebook.net serves
// fbevents.js and facebook.com (and its subdomains) serves
// /signals/config/<dataset>. Those hosts are outside every first-party jsKb
// ceiling. scripts/ci/mobile-budget.json thirdParty.metaPixel is their only
// allowance. An unparseable URL stays first-party, so a lookalike host cannot
// hide our own scripts by resembling the pixel.

export function metaPixelHostRules(patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) {
    throw new Error('Meta pixel host list is empty');
  }
  const exact = new Set();
  const suffixes = [];
  for (const pattern of patterns) {
    const value = String(pattern || '').trim().toLowerCase();
    if (!value || /[/:]/.test(value)) throw new Error(`Meta pixel host pattern is not a host: ${pattern}`);
    if (value.startsWith('*.')) {
      const apex = value.slice(2);
      if (!apex || apex.startsWith('.') || apex.includes('*')) {
        throw new Error(`Meta pixel host pattern is not a host: ${pattern}`);
      }
      exact.add(apex);
      suffixes.push(`.${apex}`);
    } else if (value.includes('*')) {
      throw new Error(`Meta pixel host pattern is not a host: ${pattern}`);
    } else {
      exact.add(value);
    }
  }
  return { exact, suffixes };
}

export function isMetaPixelRequest(url, rules) {
  let hostname = '';
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (!hostname) return false;
  if (rules.exact.has(hostname)) return true;
  return rules.suffixes.some((suffix) => hostname.endsWith(suffix));
}

export function partitionTransferScripts(scripts, rules) {
  const firstParty = [];
  const metaPixel = [];
  for (const script of scripts || []) {
    const bytes = Number(script?.bytes);
    const row = { url: String(script?.url || ''), bytes: Number.isFinite(bytes) ? bytes : 0 };
    (isMetaPixelRequest(row.url, rules) ? metaPixel : firstParty).push(row);
  }
  const sum = (rows) => rows.reduce((total, row) => total + row.bytes, 0);
  return {
    firstParty,
    metaPixel,
    firstPartyBytes: sum(firstParty),
    metaPixelBytes: sum(metaPixel),
  };
}

export function assertMetaPixelWithinAllowance(metaPixelBytes, allowanceKb, label = 'Meta pixel') {
  assert.ok(
    Number.isFinite(metaPixelBytes) && metaPixelBytes >= 0,
    `${label} transfer is not a measured byte count: ${metaPixelBytes}`,
  );
  assert.ok(
    Number.isFinite(allowanceKb) && allowanceKb > 0,
    `${label} allowance is not a positive KB ceiling: ${allowanceKb}`,
  );
  const kb = metaPixelBytes / 1024;
  assert.ok(
    kb <= allowanceKb,
    `${label} JavaScript is ${kb.toFixed(1)}KB, above the third-party allowance of ${allowanceKb}KB`,
  );
}
