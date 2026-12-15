import json
import urllib.request
import urllib.error
import urllib.parse
import re

def get_base_name(name):
    # E.g. "ACES Charity Poker - Del Rio" -> "ACES Charity Poker"
    # Or "Lodge Poker Series" -> "Lodge Poker Series"
    name = name.split(' - ')[0]
    name = name.split(' — ')[0]
    # For Lodge, let's treat "Lodge Championship Series" and "Lodge Poker Series" as special casing,
    # or just use the first 2 words if it's Lodge something.
    if name.lower().startswith('lodge '):
        return 'Lodge'
    return name.strip()

def is_venue_suppressed(supabase_url, service_key, venue_id):
    """
    Check if a venue is suppressed (permanently blocked from scraper re-insertion).
    Returns True if is_suppressed = true or is_active = false.
    """
    headers = {
        'apikey': service_key,
        'Authorization': f'Bearer {service_key}',
        'Content-Type': 'application/json',
    }
    check_url = f"{supabase_url}/rest/v1/poker_venues?id=eq.{venue_id}&select=id,is_suppressed,is_active"
    try:
        req = urllib.request.Request(check_url, headers=headers)
        resp = urllib.request.urlopen(req)
        rows = json.loads(resp.read().decode())
        if rows:
            return rows[0].get('is_suppressed', False) or not rows[0].get('is_active', True)
    except Exception:
        pass
    return False

# ── VENUE IDENTITY AND FILL-ONLY UPDATES (2026-11-29) ──────────────────────
# Twenty-five listed venues once carried another casino's street address and
# phone, and Texas Card House Austin carried page-menu text as its address and
# city ("7 PokerAtlas Promos Tournaments Texas Card", "House Dallas Dallas")
# and was retyped "charity". This helper caused the second and allowed the
# first: it matched an existing venue by NAME PREFIX alone (ilike "<base>%"),
# with no state or city, collapsed every "Lodge ..." name to "Lodge", and then
# PATCHed every scraped field over the matched row. Any scraper reading a page
# that showed another room's block therefore rewrote an unrelated venue.
#
# The rules now:
#   * an existing venue matches only on the same normalised name, the same
#     state and (when both sides have one) the same city;
#   * an update only FILLS fields the existing row leaves empty; it never
#     replaces a name, city, state, address, phone, website, type or source;
#   * an address is written only when it looks like a street address, never
#     site navigation text.
_NAVIGATION_WORDS = re.compile(
    r"(?i)\b(pokeratlas|promos?|promotions|tournaments?|sign in|log in|reviews|"
    r"directions|cash games|poker rooms?)\b"
)
_ADDRESS_START = re.compile(r"(?i)^(\d+[a-z]?\b|one\b|p\.?\s?o\.?\s+box\b)")
_PROTECTED_FIELDS = frozenset({"name", "slug", "is_active", "is_suppressed", "venue_type", "source"})


def plausible_street_address(address):
    """True when the text reads like a street address, not page chrome."""
    text = re.sub(r"\s+", " ", str(address or "")).strip()
    if len(text) < 5 or len(text) > 120:
        return False
    if _NAVIGATION_WORDS.search(text):
        return False
    return bool(_ADDRESS_START.match(text))


def _normalised(value):
    return re.sub(r"[^a-z0-9]", "", str(value or "").lower())


def _is_empty(value):
    return value is None or (isinstance(value, str) and not value.strip())


def same_name_rows(candidates, venue):
    """Existing rows with the same normalised name in the same state."""
    name = _normalised(venue.get("name"))
    state = str(venue.get("state") or "").strip().upper()
    if not name or not state:
        return []
    return [row for row in candidates or []
            if _normalised(row.get("name")) == name
            and str(row.get("state") or "").strip().upper() == state]


def find_matching_venue(candidates, venue):
    """Return the existing row that is the same venue, or None.

    Same normalised name and state are required; a city on both sides must
    agree as well. A name prefix is never enough.
    """
    name = _normalised(venue.get("name"))
    state = str(venue.get("state") or "").strip().upper()
    city = _normalised(venue.get("city"))
    if not name or not state:
        return None
    for row in candidates or []:
        if _normalised(row.get("name")) != name:
            continue
        if str(row.get("state") or "").strip().upper() != state:
            continue
        row_city = _normalised(row.get("city"))
        if city and row_city and city != row_city:
            continue
        return row
    return None


_OPERATOR_OWNED_FIELDS = frozenset({
    "address", "phone", "website", "zip",
    "hours", "hours_weekday", "hours_weekend",
    "games_offered", "stakes_cash",
})


def fill_only_patch(existing, scraped):
    """Fields from `scraped` that may be written onto `existing`.

    Only fields the existing row leaves empty are filled; protected identity
    fields are never written by an update. When a venue is claimed AND
    Commander-enabled, operator-owned fields are also never overwritten by
    background scrapers.
    """
    is_commander_claimed = bool(existing.get("is_claimed")) and bool(existing.get("commander_enabled"))
    patch = {}
    for key, value in scraped.items():
        if key in _PROTECTED_FIELDS or _is_empty(value):
            continue
        if is_commander_claimed and key in _OPERATOR_OWNED_FIELDS:
            continue
        if key == "address" and not plausible_street_address(value):
            continue
        if _is_empty(existing.get(key)):
            patch[key] = value
    return patch


_EXISTING_COLUMNS = (
    "id,name,city,state,is_suppressed,is_active,address,phone,website,zip,"
    "hours,hours_weekday,hours_weekend,games_offered,stakes_cash,"
    "latitude,longitude,venue_type,source,pokeratlas_url,data_quality,"
    "is_claimed,commander_enabled"
)


def upsert_venue_python(supabase_url, service_key, venue):
    headers = {
        'apikey': service_key,
        'Authorization': f'Bearer {service_key}',
        'Content-Type': 'application/json',
        'Prefer': 'return=representation',
    }

    venue_name = str(venue.get('name') or '').strip()
    state = str(venue.get('state') or '').strip().upper()
    if not venue_name or not state:
        print(f"  [SKIP] venue without a name and state cannot be matched safely: {venue_name!r}")
        return "skipped"

    search_url = (
        f"{supabase_url}/rest/v1/poker_venues?state=eq.{urllib.parse.quote(state)}"
        f"&select={_EXISTING_COLUMNS}&limit=2000"
    )
    try:
        req = urllib.request.Request(search_url, headers=headers)
        resp = urllib.request.urlopen(req)
        candidates = json.loads(resp.read().decode())
    except Exception as e:
        # Without the existing rows we cannot tell an update from an insert;
        # inserting blind is how duplicates were born, so do nothing.
        print(f"  [ERROR] could not read existing venues for {state}: {e}")
        return "error"

    existing = find_matching_venue(candidates, venue)
    if existing is None and same_name_rows(candidates, venue):
        # Same name and state but another city: either a different room or a
        # misread city. Neither may create a second row or edit the first.
        print(f"  [SKIP] {venue_name} ({state}) exists with another city; not inserting a twin")
        return "skipped"

    # SUPPRESSION GUARD: a suppressed or retired venue is never re-inserted or updated.
    if existing and (existing.get('is_suppressed') or not existing.get('is_active', True)):
        print(f"  [SUPPRESSED] permanently skipping: {venue_name} (ID: {existing['id']})")
        return "suppressed"

    clean = {k: v for k, v in venue.items() if not _is_empty(v)}
    clean.pop('is_suppressed', None)   # a scraper never sets suppression

    if existing:
        patch = fill_only_patch(existing, clean)
        if not patch:
            return "skipped"
        update_url = f"{supabase_url}/rest/v1/poker_venues?id=eq.{existing['id']}"
        try:
            body = json.dumps(patch).encode()
            req = urllib.request.Request(update_url, data=body, method='PATCH', headers=headers)
            urllib.request.urlopen(req).read()
            print(f"  [UPDATED] filled {sorted(patch)} on venue {existing['id']}: {venue_name}")
            return "updated"
        except urllib.error.HTTPError as e:
            err_body = ''
            try:
                err_body = e.read().decode()
            except Exception:
                pass
            print(f"  [ERROR] failed to update ({e.code}): {venue_name} - {err_body[:300]}")
            return "error"

    if 'address' in clean and not plausible_street_address(clean['address']):
        clean.pop('address')
    if 'is_active' in clean:
        clean['is_active'] = True
    insert_url = f"{supabase_url}/rest/v1/poker_venues"
    try:
        body = json.dumps(clean).encode()
        req = urllib.request.Request(insert_url, data=body, method='POST', headers=headers)
        urllib.request.urlopen(req).read()
        print(f"  [INSERTED] new venue: {venue_name} ({clean.get('city', '')}, {state})")
        return "inserted"
    except urllib.error.HTTPError as e:
        err_body = ''
        try:
            err_body = e.read().decode()
        except Exception:
            pass
        if '23505' in err_body or 'duplicate' in err_body.lower():
            print(f"  [SKIP] unique constraint duplicate: {venue_name}")
            return "skipped"
        print(f"  [ERROR] failed to insert ({e.code}): {venue_name} - {err_body[:300]}")
        return "error"
