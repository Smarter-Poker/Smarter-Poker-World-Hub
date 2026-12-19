/**
 * Pure, zero-dependency name splitting shared by client and server Meta CAPI helpers.
 * Never imports node:* modules so browser bundles stay strictly client-safe.
 */
export function splitFullName(fullName) {
  if (typeof fullName !== 'string') return { firstName: undefined, lastName: undefined };
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: undefined, lastName: undefined };
  if (parts.length === 1) return { firstName: parts[0], lastName: undefined };
  return { firstName: parts[0], lastName: parts[parts.length - 1] };
}
