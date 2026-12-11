export function finiteFinancialNumber(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^-?\d+(?:\.\d+)?$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function financialNumber(value) {
  const number = finiteFinancialNumber(value);
  return number === null ? 'Unknown' : number.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function financialUsd(value) {
  const number = finiteFinancialNumber(value);
  return number === null ? 'Unknown' : number.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function centralTime(value) {
  if (!value) return 'Time Unavailable';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Time Unavailable';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short',
  }).format(date);
}

export function receiptCheckState(check, stale = false) {
  if (stale) return 'unknown';
  if (check?.status === 'attention') return 'attention';
  const count = finiteFinancialNumber(check?.count);
  return check?.status === 'pass' && Number.isSafeInteger(count) && count >= 0 ? 'verified' : 'unknown';
}

/** A stale or incomplete observation cannot certify an account or system. */
export function integrityVerdict(integrity, stale = false) {
  if (stale) return { state: 'unknown', label: 'Snapshot Needs Refresh' };
  const checks = Array.isArray(integrity?.checks) ? integrity.checks : [];
  if (integrity?.status === 'attention' || checks.some((check) => check.status === 'attention')) {
    return { state: 'attention', label: 'Review Required' };
  }
  if (integrity?.status !== 'verified' || !checks.length
    || !Array.isArray(integrity.coverage) || !integrity.coverage.length
    || checks.some((check) => receiptCheckState(check) !== 'verified')) {
    return { state: 'unknown', label: 'Verification Incomplete' };
  }
  return { state: 'verified', label: 'Covered Checks Verified' };
}
