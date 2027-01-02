// Which tables a migration opens to browser writes, and which functions pay from one.
// A port of the reading in smarter-poker-club-arena/tests/a-new-browser-writable-table-is-named.law.test.ts.
// browser-writable-tables.json beside this file is a byte copy of the one in that repository: edit it there,
// then copy it here. hub-live-check.yml says when the two differ.
const BROWSER = /\b(anon|authenticated|public)\b/i;
const VALUE =
  /\b(add_diamonds_to_balance|award_diamonds\w*|fn_credit_and_log|atomic_credit_wallet_and_log)\s*\(|\bSET\s+[^;]*\b(chip_balance|diamond_balance|vip_expires_at|agent_wallet_balance)\s*=/i;
const plain = (sql) => sql.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ');
const table = (name) => name.replace(/"/g, '').replace(/^public\./i, '');

/** Tables a file opens to browser writes: by a policy, by a grant, or by having no row rules at all. */
export function opened(source) {
  // Words inside a quoted message are not statements.
  const sql = plain(source).replace(/'(?:[^']|'')*'/g, "''");
  const found = new Set();
  for (const [, on, rest] of sql.matchAll(
    /CREATE POLICY (?:"[^"]+"|\w+) ON ((?:\w+\.)?"?\w+"?)([^;]*);/gi
  )) {
    if (/\.\w/.test(on) && !/^public\./i.test(on)) continue;
    if (/\bAS RESTRICTIVE\b/i.test(rest) || /\bFOR SELECT\b/i.test(rest)) continue;
    const to = / TO ([\w, ]+?)(?= USING| WITH CHECK|$)/i.exec(rest)?.[1];
    if (to && !BROWSER.test(to)) continue;
    if (/(USING|WITH CHECK) ?\( ?false ?\)/i.test(rest) && !/auth\./i.test(rest)) continue;
    found.add(table(on));
  }
  for (const [, rights, on, to] of sql.matchAll(
    /GRANT ([^;]*?) ON (?:TABLE )?((?:public\.)?"?\w+"?(?: ?, ?(?:public\.)?"?\w+"?)*) TO ([^;]*);/gi
  )) {
    if (!/\b(INSERT|UPDATE|DELETE|ALL)\b/i.test(rights) || !BROWSER.test(to)) continue;
    for (const name of on.split(',')) found.add(table(name.trim()));
  }
  for (const [, name] of sql.matchAll(
    /CREATE TABLE (?:IF NOT EXISTS )?((?:public\.)?"?\w+"?) ?\(/gi
  )) {
    const own = table(name);
    const guarded = new RegExp(
      `ALTER TABLE (?:ONLY )?(?:public\\.)?"?${own}"? ENABLE ROW LEVEL SECURITY|REVOKE [^;]* ON (?:TABLE )?[^;]*\\b${own}\\b[^;]* FROM [^;]*authenticated`,
      'i'
    );
    if (!guarded.test(sql)) found.add(own);
  }
  return [...found];
}

/** Functions a file writes that pay or credit somebody, with the tables they read. */
export function paidFrom(source, tables) {
  return plain(source)
    .split(/(?=CREATE (?:OR REPLACE )?FUNCTION )/i)
    .filter((part) => /^CREATE (OR REPLACE )?FUNCTION /i.test(part) && VALUE.test(part))
    .map((part) => ({
      name: /FUNCTION (?:\w+\.)?"?(\w+)/i.exec(part)[1],
      reads: tables.filter((t) =>
        new RegExp(`\\b(FROM|JOIN) (?:ONLY )?(?:public\\.)?"?${t}"?\\b`, 'i').test(part)
      ),
    }))
    .filter((f) => f.reads.length > 0);
}

export const REGISTER_SOURCE = 'https://raw.githubusercontent.com/Smarter-Software-PIQ/Smarter-Poker-Club-Arena/main/scripts/ci/browser-writable-tables.json';

/** null when the copy is the same, otherwise what is wrong in plain words. Unread is never "the same". */
export async function registerCopyProblem(copy, fetchImpl = fetch) {
  let original;
  try {
    const response = await fetchImpl(REGISTER_SOURCE, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    original = await response.text();
    JSON.parse(original);
  } catch (error) {
    return `Club Arena's list of browser-writable tables could not be read: ${error?.message || error}`;
  }
  return original === copy ? null : 'scripts/ci/browser-writable-tables.json differs from Club Arena main. Copy it from there.';
}
