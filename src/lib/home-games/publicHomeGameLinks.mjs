/**
 * Crawlable public home game links. A row appears only when the same
 * visibility rule the sitemap uses says the group is public.
 */

export function publicHomeGameLinks(rows = []) {
  const seen = new Set();
  const links = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const slug = String(row?.slug || '').trim();
    const name = String(row?.name || '').trim();
    if (!slug || !name || seen.has(slug)) continue;
    seen.add(slug);
    links.push({
      slug,
      name,
      city: String(row.city || row.location_city || '').trim(),
      state: String(row.state || row.location_state || '').trim(),
      href: `/hub/home-games/${encodeURIComponent(slug)}`,
    });
  }
  return links;
}
