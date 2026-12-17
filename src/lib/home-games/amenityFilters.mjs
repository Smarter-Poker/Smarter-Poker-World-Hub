// Multi-select listing filters. A choice set travels as one comma-separated
// string ('parking,food') so saved searches, which hold only strings and
// booleans, keep working, and a search saved with a single value still loads.

export function selectedKeys(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',');
  return [...new Set(list.map(key => String(key).trim()).filter(Boolean))];
}

/** Add or remove one key, returning the stored string ('' when nothing is selected). */
export function toggleKey(value, key) {
  const keys = selectedKeys(value);
  return (keys.includes(key) ? keys.filter(k => k !== key) : [...keys, key]).join(',');
}

/**
 * A game must offer EVERY selected amenity, and ANY one of the selected styles.
 * No selection in a group means that group does not filter.
 */
export function matchesListingChoices(listed, { amenity, style } = {}) {
  const has = new Set(Array.isArray(listed) ? listed : []);
  const amenities = selectedKeys(amenity);
  const styles = selectedKeys(style);
  return amenities.every(key => has.has(key)) && (!styles.length || styles.some(key => has.has(key)));
}
