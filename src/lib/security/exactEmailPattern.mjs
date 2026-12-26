// AN EMAIL IS MATCHED EXACTLY (CLAUDE.md 10.86, 2026-12-26).
// Emails are looked up with `.ilike()` because stored case can differ, and it
// reads `_`, `%` and `*` in the value as "anything". All three are legal in an
// address. PostgREST turns `*` into `%`, so an escaped `*` arrives as a literal
// percent sign: an address holding one finds nobody, never somebody else.

/** The only pattern an email (or an sms: key) may be given to `.ilike()` as. */
export function exactEmailPattern(value) {
    return String(value ?? '').trim().replace(/([\\%_*])/g, '\\$1');
}
