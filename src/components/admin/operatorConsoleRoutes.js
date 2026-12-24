// The Stable Admin console lives at /admin with three tools beside it. It was
// published at /horses until 2026-12-24; next.config.js redirects that address.
const STABLE_ADMIN_TOOL_ROUTES = ['/admin/sql-console', '/admin/hg-moderation', '/admin/hand-reviews'];

/** True for the Stable Admin console and its tools, and for nothing else under /admin. */
export function isStableAdminRoute(pathname = '') {
  return pathname === '/admin'
    || STABLE_ADMIN_TOOL_ROUTES.some(route => pathname === route || pathname.startsWith(`${route}/`));
}

export function isOperatorConsoleRoute(pathname = '') {
  return pathname === '/admin'
    || pathname.startsWith('/admin/')
    || pathname === '/hub/admin'
    || pathname.startsWith('/hub/admin/');
}

export function operatorConsoleLabel(pathname = '') {
  if (pathname === '/admin') return 'Stable Admin';
  if (isStableAdminRoute(pathname)) return 'Stable Admin Tool';
  if (pathname.startsWith('/hub/admin/')) return 'World Hub Operations';
  return 'Platform Operations';
}
