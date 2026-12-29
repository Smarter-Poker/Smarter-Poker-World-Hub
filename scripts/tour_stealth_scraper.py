#!/usr/bin/env python3
"""
Tour Stealth Scraper — Scrapling StealthySession + camoufox for ALL tour pages.

MANDATE (Dan, 2026-08-09): every scrape goes through Scrapling + camoufox so
Cloudflare-protected schedules (wsop.com, worldpokertour.com, pokergo.com,
pokerstarslive.com) are actually reachable. The workers-route fetch() path is
demoted to a non-CF backup; THIS script is the authoritative tour scraper.

Reads the tour list from tour_source_registry (fallback: builtin list matching
06-seed-tour-scraper-registry.sql), scrapes each schedule page, extracts stop
candidates (name + date range + venue context), and inserts NEW rows into
tour_stop_events. Existing (tour_code, normalized stop_name, start_date)
identities are never duplicated.
Registry rows get last_checked_at / scrape_status / events_count stamped so
tours_due_for_refresh finally drains.

Battle-tested patterns carried over from poker_series_scraper.py and
tournament-schedule-daemon.py, all of which failed in production without them:
  - configured runtime injects SUPABASE_SERVICE_ROLE_KEY; loud exit(2) when absent
    (a None key silently 100%-failed series writes for months)
  - asyncio-loop clear before StealthySession.start() (the "Playwright Sync API
    inside the asyncio loop" crash that killed 3 scraper families)
  - CURRENT_SESSION holder so a mid-retry session replacement is never leaked
    as a closed handle
  - browser self-heal before first session
  - upserts verified via return=representation row counts, never assumed
  - heartbeat JSON with records_written (a fresh heartbeat is not health;
    records are health — the watchdog alerts on zero)
"""

import argparse
import html as html_lib
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
LOG_DIR = PROJECT_ROOT / "data" / "tour-logs"
LOG_DIR.mkdir(parents=True, exist_ok=True)
HEARTBEAT = LOG_DIR / "heartbeat.json"
LOG_FILE = LOG_DIR / f"tour_stealth_{datetime.now().strftime('%Y%m%d_%H%M%S')}.log"

sys.path.insert(0, str(PROJECT_ROOT / "scripts"))
from scraper_data_truth import tour_stop_identity, US_STATE_NAME_TO_CODE, classify_persisted_run


def _runtime_identity() -> dict:
    parent_name = Path(__file__).resolve().parent.parent.name
    loaded_rev = parent_name if re.fullmatch(r"[0-9a-f]{40}", parent_name) else None
    env_rev = os.environ.get("SMARTER_RUNTIME_RELEASE_REVISION") or ""
    rev = loaded_rev or (env_rev if re.fullmatch(r"[0-9a-f]{40}", env_rev) else None)
    sup_sha = os.environ.get("SMARTER_RUNTIME_SUPERVISOR_SHA256") or ""
    run_id = os.environ.get("SMARTER_RUNTIME_RUN_ID") or ""
    out = {}
    if rev:
        out["release_revision"] = rev
    if re.fullmatch(r"[0-9a-f]{64}", sup_sha):
        out["supervisor_sha256"] = sup_sha
    if re.fullmatch(r"[0-9a-f]{32}", run_id):
        out["runtime_run_id"] = run_id
    return out

try:
    import browser_heal as _browser_heal
except Exception:
    _browser_heal = None


def log(msg: str):
    line = f"[{datetime.now().strftime('%H:%M:%S')}] {msg}"
    print(line, flush=True)
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except OSError:
        pass


# ── Supabase config ───────────────────────────────────────────────────────────
SUPABASE_URL = "https://kuklfnapbkmacvwxktbh.supabase.co"


def _load_supabase_key():
    """Only the configured runtime may supply the canonical service identity."""
    return os.environ.get("SUPABASE_SERVICE_ROLE_KEY")


SUPABASE_KEY = _load_supabase_key()

SB_HDRS = {
    "apikey": SUPABASE_KEY or "",
    "Authorization": f"Bearer {SUPABASE_KEY or ''}",
    "Content-Type": "application/json",
}
SB_INSERT_HDRS = {**SB_HDRS, "Prefer": "return=representation"}
SB_PATCH_HDRS = {**SB_HDRS, "Prefer": "return=representation"}


def sb_get(path: str, params: str):
    """Return rows, or None when PostgREST could not be read.

    An unreadable identity query must never be treated as an empty table: that
    would turn a transient API failure into duplicate tour rows.
    """
    req = urllib.request.Request(f"{SUPABASE_URL}/rest/v1/{path}{params}", headers=SB_HDRS)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read()) or []
    except Exception as e:
        log(f"  [SB_GET ERR] {path}: {str(e)[:120]}")
        return None


def sb_insert(path: str, rows: list) -> int:
    """POST rows; return the count the DB CONFIRMED writing."""
    if not rows:
        return 0
    # PostgREST requires identical object keys within each JSON-array request.
    # Keep absent optional fields absent (database defaults remain authoritative)
    # and retain partial acknowledgments if a later independent group fails.
    groups = {}
    for row in rows:
        groups.setdefault(tuple(sorted(row)), []).append(row)
    return sum(_sb_insert_homogeneous(path, batch) for batch in groups.values())


def _sb_insert_homogeneous(path: str, rows: list) -> int:
    req = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/{path}", data=json.dumps(rows).encode(),
        method="POST", headers=SB_INSERT_HDRS)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            returned = json.loads(r.read() or b"[]")
            return len(returned) if isinstance(returned, list) else 0
    except urllib.error.HTTPError as e:
        log(f"  [INSERT ERR] HTTP {e.code}: {e.read().decode('utf-8', 'ignore')[:300]}")
        return 0
    except Exception as e:
        log(f"  [INSERT ERR] {str(e)[:150]}")
        return 0


def sb_patch(path: str, filt: str, patch: dict) -> bool:
    req = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/{path}?{filt}", data=json.dumps(patch).encode(),
        method="PATCH", headers=SB_PATCH_HDRS)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            returned = json.loads(r.read() or b"[]")
        if not isinstance(returned, list) or len(returned) != 1:
            log(f"  [PATCH ERR] {path}: expected one exact row, confirmed {len(returned) if isinstance(returned, list) else 0}")
            return False
        return True
    except Exception as e:
        log(f"  [PATCH ERR] {path}: {str(e)[:120]}")
        return False


def sb_patch_exact_ids(path: str, ids: list[str], patch: dict) -> bool:
    """Patch an already-read exact UUID set and verify every returned row."""

    if not ids:
        return True
    encoded = ",".join(urllib.parse.quote(str(row_id), safe="-") for row_id in ids)
    return sb_patch(path, f"id=in.({encoded})", patch) if len(ids) == 1 else _sb_patch_many(
        path, f"id=in.({encoded})", patch, len(ids)
    )


def _sb_patch_many(path: str, filt: str, patch: dict, expected: int) -> bool:
    req = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/{path}?{filt}",
        data=json.dumps(patch).encode(),
        method="PATCH",
        headers=SB_PATCH_HDRS,
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            returned = json.loads(response.read() or b"[]")
        if not isinstance(returned, list) or len(returned) != expected:
            log(
                f"  [PATCH ERR] {path}: expected {expected} exact rows, "
                f"confirmed {len(returned) if isinstance(returned, list) else 0}"
            )
            return False
        return True
    except Exception as exc:
        log(f"  [PATCH ERR] {path}: {str(exc)[:120]}")
        return False


# ── Network / session (proven patterns) ───────────────────────────────────────
def network_ok() -> bool:
    try:
        req = urllib.request.Request("https://1.1.1.1", method="HEAD")
        with urllib.request.urlopen(req, timeout=10):
            return True
    except urllib.error.HTTPError:
        # Any HTTP status IS a network response. 1.1.1.1 began returning 403
        # (2026-08); treating that as "no network" killed every scrape run.
        return True
    except Exception:
        return False


CURRENT_SESSION = None


def create_session():
    """New StealthySession with network pre-check + asyncio-loop guard."""
    global CURRENT_SESSION
    if not network_ok():
        raise ConnectionError("Network unavailable - cannot start StealthySession")
    if _browser_heal is not None:
        _browser_heal.ensure_browser(log=log)

    # CRITICAL: clear any dangling asyncio event loop before starting Playwright.
    # Scrapling's StealthySession.start() calls sync_playwright().start(), which
    # raises "Playwright Sync API inside the asyncio loop" if a loop is set on
    # this thread. Same guard as every other daemon in this repo.
    import asyncio
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        asyncio.set_event_loop_policy(asyncio.DefaultEventLoopPolicy())
        asyncio.set_event_loop(None)
    else:
        raise RuntimeError("cannot start sync Playwright inside a running event loop")

    from scrapling.fetchers import StealthySession
    session = StealthySession(headless=True, solve_cloudflare=True)
    session.start()
    CURRENT_SESSION = session
    return session


def fetch_page(session, url: str, retries: int = 3):
    """Fetch with retry; publishes any replacement session to CURRENT_SESSION."""
    global CURRENT_SESSION
    resp = None
    for attempt in range(retries):
        try:
            resp = session.fetch(url, google_search=False, timeout=60000,
                                 wait_until="domcontentloaded")
            if resp and resp.status == 200:
                body = resp.body if isinstance(resp.body, bytes) else str(resp.body).encode("utf-8")
                html = body.decode("utf-8", "ignore")
                final_url = str(getattr(resp, "url", None) or url)
                return html, hashlib.sha256(body).hexdigest(), session, final_url
            if resp:
                log(f"    [FETCH] attempt {attempt + 1}: HTTP {resp.status}")
        except Exception as e:
            log(f"    [FETCH] attempt {attempt + 1}: {str(e)[:100]}")
            if attempt < retries - 1:
                time.sleep(2 ** attempt)
                try:
                    session.close()
                except Exception:
                    pass
                session = create_session()
    return "", "", session, ""


# ── Extraction ────────────────────────────────────────────────────────────────
MONTHS = {m: i + 1 for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}

# "Aug 6 - 17, 2026" | "Aug 6 - Sep 2, 2026" | "August 6-17" | "Aug. 6 to 17, 2026"
DATE_RANGE = re.compile(
    r"(?P<m1>[A-Za-z]{3,9})\.?\s+(?P<d1>\d{1,2})(?:\s*,?\s*(?P<y1>20\d{2}))?\s*(?:-|–|—|to|through)\s*"
    r"(?:(?P<m2>[A-Za-z]{3,9})\.?\s+)?(?P<d2>\d{1,2})(?:\s*,?\s*(?P<y2>20\d{2}))?", re.I)

TAG_STRIP = re.compile(r"<[^>]+>")
NAV_WORDS = re.compile(
    r"^(home|menu|schedule|login|sign|search|results|news|about|contact|shop|"
    r"cookie|privacy|terms|share|follow|subscribe|more|next|prev)", re.I)

STOP_NAME_NOISE = re.compile(
    r"(?:giveaway|drawing|sweepstakes|jackpot|promotion|bonus|learn more|"
    r"sign up|register now|buy tickets|hotel offer|room offer|chip counts?|"
    r"redraws?|live updates?|event results?|view results?|payouts?|"
    r"structure sheets?|view schedules?|leaderboards?)", re.I)
MONEY_ONLY_STOP = re.compile(
    r"^\s*\$[\d,.]+\s*(?:k|m|million)?\s*(?:gtd|guaranteed)?\s*$", re.I)


def normalize_stop_name(value: object) -> str:
    text = html_lib.unescape(TAG_STRIP.sub(" ", str(value or "")))
    return re.sub(r"\s+", " ", text).strip()


def seminole_schedule_title(page_html: str) -> str | None:
    """The persisted SEMINOLE family and older SHRPO alias share this source."""
    titles = [normalize_stop_name(value) for value in re.findall(
        r'<h1\b[^>]*>(.*?)</h1>', page_html or '', re.I | re.S,
    )]
    return next((value for value in titles if re.fullmatch(
        r'20\d{2}\s+(?:.+\s+)?Poker\s+(?:Open|Showdown|Championship)\s+Schedule', value, re.I,
    )), None)


def is_plausible_tour_stop_name(value: object) -> bool:
    """Conservative guard against casino promotions becoming tour stops."""

    name = normalize_stop_name(value)
    if len(name) < 4 or len(name) > 90 or NAV_WORDS.match(name):
        return False
    if STOP_NAME_NOISE.search(name) or MONEY_ONLY_STOP.match(name):
        return False
    if re.match(r"^\$[\d,.]+", name) and re.search(r"\b(?:gtd|guaranteed)\b", name, re.I):
        return False
    words = re.findall(r"[A-Za-z]{2,}", name)
    return len(words) >= 2


def response_preserves_schedule_context(requested_url: str, final_url: str) -> bool:
    """Reject a schedule URL that silently redirects to a generic home page."""

    if not final_url:
        return False
    requested = urllib.parse.urlsplit(requested_url)
    final = urllib.parse.urlsplit(final_url)
    requested_path = requested.path.rstrip("/").lower()
    final_path = final.path.rstrip("/").lower()
    context_words = ("schedule", "tournament", "tour", "circuit", "event", "poker")
    requested_has_context = any(word in requested_path for word in context_words)
    final_has_context = any(word in final_path for word in context_words)
    if requested_has_context and not final_has_context:
        return False

    requested_host = (requested.hostname or "").lower()
    final_host = (final.hostname or "").lower()
    if not requested_host or not final_host:
        return False
    if requested_host != final_host:
        host_noise = {
            "www", "com", "net", "org", "co", "us", "uk", "ca", "io",
            "ai", "app", "test", "local", "tour", "poker", "casino",
            "schedule", "events", "event", "official", "live",
        }

        def host_tokens(host: str) -> set[str]:
            tokens = {
                token for token in re.findall(r"[a-z0-9]+", host)
                if token not in host_noise and len(token) > 2
            }
            tokens.update(
                token[3:] for token in list(tokens)
                if token.startswith("the") and len(token) > 6
            )
            return tokens

        if not (host_tokens(requested_host) & host_tokens(final_host)):
            return False
    return True


def tour_page_identity(code: str, tour_name: str, requested_url: str,
                       final_url: str, page_html: str) -> tuple[bool, str]:
    """Prove that a fetched schedule still belongs to the requested tour."""
    if not response_preserves_schedule_context(requested_url, final_url):
        return False, "schedule_context_mismatch"

    def url_identity(value: str) -> tuple[str, str]:
        parsed = urllib.parse.urlsplit(str(value or ""))
        host = (parsed.hostname or "").lower()
        if host.startswith("www."):
            host = host[4:]
        return host, parsed.path.rstrip("/").lower()

    requested_identity = url_identity(requested_url)
    final_identity = url_identity(final_url)
    canonical = ""
    for tag in re.findall(r"<link\b[^>]*>", page_html or "", re.I):
        attrs = {
            key.lower(): value
            for key, _quote, value in re.findall(
                r"([:\w-]+)\s*=\s*(['\"])(.*?)\2", tag, re.I | re.DOTALL,
            )
        }
        if "canonical" in attrs.get("rel", "").lower():
            canonical = urllib.parse.urljoin(final_url, attrs.get("href", ""))
            break
    canonical_identity = url_identity(canonical) if canonical else ("", "")
    exact_route = requested_identity == final_identity
    canonical_contract = (
        not canonical or canonical_identity in {requested_identity, final_identity}
    )
    route_words = {
        word for word in re.findall(r"[a-z0-9]+", final_identity[1])
        if word not in {
            "casino", "event", "events", "html", "poker", "schedule",
            "schedules", "the", "tour", "tournament", "tournaments",
        }
    }
    # Exact equality to a generic route such as /tournaments/ proves only that
    # the request did not redirect; it does not prove which tour owns the
    # schedule. Generic routes must still name the requested tour in a
    # source-owned title or heading below.
    if str(code).upper() == 'CLUBWPTG':
        # An old freeroll article contains other tours in the navigation. The
        # only eligible primary source is a branded special-event schedule.
        live = re.sub(r'<!--.*?-->|<(script|style|noscript)\b[^>]*>.*?</\1>', ' ',
                      page_html or '', flags=re.I | re.S)
        own_card = bool(re.search(
            r'/event/special-events-(?:special-event-)?clubwpt-gold-[a-z0-9-]+-season-20\d{2}', live))
        if (exact_route and canonical_contract and final_identity == ('worldpokertour.com', '/event/schedule')
                and own_card and urllib.parse.urlsplit(final_url).scheme == 'https'):
            return True, 'source_owned_clubwpt_gold_schedule'
        return False, 'tour_identity_mismatch'
    if exact_route and canonical_contract and route_words:
        return True, "exact_route"

    labels = []
    for tag_name in ("title", "h1", "h2", "h3"):
        labels.extend(
            normalize_stop_name(match.group(1))
            for match in re.finditer(
                rf"<{tag_name}\b[^>]*>(.*?)</{tag_name}>",
                page_html or "", re.I | re.DOTALL,
            )
        )
    for tag in re.findall(r"<meta\b[^>]*>", page_html or "", re.I):
        attrs = {
            key.lower(): value
            for key, _quote, value in re.findall(
                r"([:\w-]+)\s*=\s*(['\"])(.*?)\2", tag, re.I | re.DOTALL,
            )
        }
        if attrs.get("property", "").lower() in ("og:title", "twitter:title"):
            labels.append(attrs.get("content", ""))

    label = " ".join(labels).lower()
    label_words = set(re.findall(r"[a-z0-9]+", label))
    expected_code = re.sub(r"[^a-z0-9]", "", str(code or "").lower())
    if (expected_code in {'wpt', 'wptprime'}
            and requested_identity == final_identity
            and final_identity[0] == 'worldpokertour.com'
            and final_identity[1] == '/event/schedule'
            and canonical_contract
            and re.search(r'/event/(?:main-tour|prime)-[a-z0-9-]+-season-20\d{2}', page_html or '')):
        return True, 'source_owned_wpt_schedule'
    if (expected_code in {'seminole', 'shrpo'}
            and final_identity[0] == 'seminolehardrockpokeropen.com'
            and seminole_schedule_title(page_html)):
        return True, 'source_owned_seminole_schedule'
    if (expected_code == 'tch'
            and final_identity[0] == 'trailblazer.texascardhouse.com'
            and 'trailblazer poker tour' in label
            and re.search(r'<script\b[^>]*class=[\"\']ts-data[\"\']', page_html or '', re.I)):
        return True, 'source_owned_trailblazer_stops'
    if (expected_code == 'wsopc' and final_identity[0] in {'wsop.com', 'www.wsop.com'}
            and re.search(r'<li\b[^>]*data-competition-type=[\"\']circuit[\"\']', page_html or '', re.I)
            and re.search(r'WSOP Circuit\s*-', page_html or '', re.I)):
        return True, 'source_owned_circuit_cards'
    if (expected_code == 'mspt' and final_identity[0] == 'msptpoker.com'
            and 'UPCOMING EVENTS' in (page_html or '') and 'MSPT' in (page_html or '')
            and re.search(r'class=[\"\']event_schedule[\"\']', page_html or '', re.I)):
        return True, 'source_owned_mspt_upcoming_events'
    if (expected_code == 'lips' and final_identity[0] == 'lipstour.com'
            and 'ladies international poker series' in label):
        return True, 'source_owned_lips_schedule'
    if expected_code and expected_code in label_words:
        return True, "source_owned_tour_code"

    name_words = [
        word for word in re.findall(r"[a-z0-9]+", str(tour_name or "").lower())
        if word not in {
            "the", "of", "and", "world", "poker", "tour", "series",
            "schedule", "events", "event", "tournament", "tournaments",
        }
    ]
    # Common source spelling for the registry's WSOPC code.
    if expected_code == "wsopc":
        name_words = list(dict.fromkeys(["wsop", "circuit", *name_words]))
    if name_words and all(word in label_words for word in set(name_words)):
        return True, "source_owned_tour_name"
    return False, "tour_identity_mismatch"


def _iso(month_name: str, day: int, year):
    m = MONTHS.get(month_name[:3].lower())
    if not m or not (1 <= day <= 31):
        return None
    if year is None:
        return None
    try:
        datetime(year, m, day)
    except ValueError:
        return None
    return f"{year}-{m:02d}-{day:02d}"


WEEKDAYS = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


def weekday_certified_year(month_name: str, day: int, weekday: str, today: date = None):
    """Return the one nearby year whose calendar puts the PUBLISHED weekday on
    this month/day, or None.

    Yearless schedule copy is never rolled forward into the current year: a
    stale page would turn last season's dates into fake current rows. A source
    that prints the weekday next to the date does certify its year, because the
    weekday of a date moves by one or two days a year, so the previous, current
    and next year can never share it.
    """
    month = MONTHS.get(str(month_name or "")[:3].lower())
    wanted = WEEKDAYS.get(str(weekday or "")[:3].lower())
    if not month or wanted is None:
        return None
    base = (today or datetime.now(timezone.utc).date()).year
    years = []
    for year in (base - 1, base, base + 1):
        try:
            if date(year, month, int(day)).weekday() == wanted:
                years.append(year)
        except ValueError:
            continue
    return years[0] if len(years) == 1 else None


def _yearless_span(match, year: int):
    """Dates for a DATE_RANGE match whose year was certified by the source."""
    month1 = MONTHS.get(match["m1"][:3].lower())
    month2 = MONTHS.get((match["m2"] or match["m1"])[:3].lower())
    if not month1 or not month2:
        return None
    try:
        start = date(year, month1, int(match["d1"]))
        end = date(year + (1 if month2 < month1 else 0), month2, int(match["d2"]))
    except ValueError:
        return None
    return (start, end) if end >= start else None


PDF_TEXT_MAX_BYTES = 8 * 1024 * 1024
WYNN_PDF_MAX_BYTES = 32 * 1024 * 1024


def schedule_pdf_text(url: str, asset_host: str = "assets.contentstack.io") -> str:
    """Text of a source-linked schedule PDF on the venue's own asset host.

    Returns '' (and the caller fails closed) when the link is not an https PDF
    on that host, the download fails, or pdftotext is unavailable.
    """
    try:
        parsed = urllib.parse.urlsplit(url)
    except ValueError:
        return ""
    if (parsed.scheme != "https" or parsed.hostname != asset_host
            or not parsed.path.lower().endswith(".pdf")):
        return ""
    exe = shutil.which("pdftotext") or next(
        (path for path in ("/opt/homebrew/bin/pdftotext", "/usr/local/bin/pdftotext")
         if os.path.exists(path)), None)
    if not exe:
        log("    [PDF] pdftotext is unavailable; the schedule year cannot be certified")
        return ""
    try:
        limit = WYNN_PDF_MAX_BYTES if asset_host == 'cdn.wynnresorts.com' else PDF_TEXT_MAX_BYTES
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as response:
            if asset_host == 'cdn.wynnresorts.com' and getattr(response, 'url', url) != url:
                return ''
            data = response.read(limit + 1)
    except Exception as e:
        log(f"    [PDF] download failed: {str(e)[:100]}")
        return ""
    if len(data) > limit:
        log(f"    [PDF] schedule exceeds {limit} bytes on {asset_host}")
        return ""
    if not data.startswith(b"%PDF"):
        return ""
    with tempfile.NamedTemporaryFile(suffix=".pdf") as handle:
        handle.write(data)
        handle.flush()
        try:
            result = subprocess.run([exe, "-layout", handle.name, "-"],
                                    capture_output=True, timeout=60, check=False)
        except (OSError, subprocess.SubprocessError):
            return ""
    return result.stdout.decode("utf-8", "ignore") if result.returncode == 0 else ""


def schedule_image_text(url: str, asset_host: str) -> str:
    """OCR text of a schedule the source publishes only as a picture.

    Returns '' when the link is not an https JPEG/PNG on the source's own host,
    the download fails or tesseract is unavailable. The text is never trusted by
    itself: ocr_certified_span accepts it only when its weekdays prove its dates.
    """
    try:
        parsed = urllib.parse.urlsplit(url)
    except ValueError:
        return ""
    if (parsed.scheme != "https" or parsed.hostname != asset_host
            or not re.search(r"\.(?:jpe?g|png)$", parsed.path, re.I)):
        return ""
    exe = shutil.which("tesseract") or next(
        (path for path in ("/opt/homebrew/bin/tesseract", "/usr/local/bin/tesseract")
         if os.path.exists(path)), None)
    if not exe:
        log("    [OCR] tesseract is unavailable; the schedule picture cannot be read")
        return ""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as response:
            data = response.read(PDF_TEXT_MAX_BYTES + 1)
    except Exception as e:
        log(f"    [OCR] download failed: {str(e)[:100]}")
        return ""
    if len(data) > PDF_TEXT_MAX_BYTES or not data.startswith((b"\xff\xd8", b"\x89PNG")):
        return ""
    with tempfile.NamedTemporaryFile(suffix=".img") as handle:
        handle.write(data)
        handle.flush()
        try:
            result = subprocess.run([exe, handle.name, "-", "--psm", "11"],
                                    capture_output=True, timeout=120, check=False)
        except (OSError, subprocess.SubprocessError):
            return ""
    return result.stdout.decode("utf-8", "ignore") if result.returncode == 0 else ""


OCR_DAY_TOKEN = re.compile(
    r"\b(?:(?P<wd>mon|tues?|wed|thu(?:rs?)?|fri|sat|sun|(?:mon|tues|wednes|thurs|fri|satur|sun)day)"
    r"|(?P<m>jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|"
    r"sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?[ \t]*(?P<d>\d{1,2}))\b", re.I)


def ocr_certified_span(text: str, today: date = None):
    """(start, end) of a picture's schedule, or None.

    Each row prints a weekday beside its date. At least three such pairs must
    each be true in one nearby year, the days they name must run without a gap
    of more than three days, and every other date in the picture must fall
    inside them. A misread digit or weekday therefore yields nothing, not a
    wrong date.
    """
    days, loose, weekday = set(), [], None
    for token in OCR_DAY_TOKEN.finditer(text or ""):
        if token["wd"]:
            weekday = token["wd"]
            continue
        if weekday is None:
            loose.append((token["m"], int(token["d"])))
            continue
        year = weekday_certified_year(token["m"], int(token["d"]), weekday, today)
        weekday = None
        if not year:
            return None
        days.add(date(year, MONTHS[token["m"][:3].lower()], int(token["d"])))
    ordered = sorted(days)
    if len(ordered) < 3 or any((b - a).days > 3 for a, b in zip(ordered, ordered[1:])):
        return None
    start, end = ordered[0], ordered[-1]
    for month, day in loose:
        inside = {_iso(month, day, year) for year in {start.year, end.year}}
        if not any(value and start.isoformat() <= value <= end.isoformat() for value in inside):
            return None
    return start, end


WYNN_POKER_PAGE = 'https://www.wynnlasvegas.com/casino/poker'
WYNN_CHAMPIONSHIPS = {
    'WPT': 'WPT World Championship',
    'WPTPRIME': 'WPT Prime Championship',
    'CLUBWPTG': 'Super Gold Million Mystery Bounty',
}


def wynn_championship_schedule(code, page, today, *, include_ended=False):
    """Read the host venue's linked WPT schedule, from first flight through final table."""
    links = set(re.findall(
        r'href=["\'](https://cdn\.wynnresorts\.com/[^"\'?#]+/Poker/WPT/WPT_World_Championship_Schedule\.pdf)["\']',
        page, re.I))
    if len(links) != 1 or code not in WYNN_CHAMPIONSHIPS:
        return [], '', ''
    url = links.pop()
    schedule = schedule_pdf_text(url, 'cdn.wynnresorts.com')
    header = re.search(r'^\s*([A-Z]+) (\d+) - ([A-Z]+) (\d+), (20\d{2})\s*$', schedule, re.M)
    if not header:
        return [], '', ''
    name = WYNN_CHAMPIONSHIPS[code]
    dates = {}
    day = None
    try:
        year = int(header[5])
        first = date(year, MONTHS[header[1][:3].lower()], int(header[2]))
        last = date(year, MONTHS[header[3][:3].lower()], int(header[4]))
        for line in schedule.splitlines():
            if line.strip() == header[0].strip():
                day = None
            stamp = re.match(r'^([A-Z][a-z]{2})\.? (\d{1,2})\s+', line)
            if stamp:
                day = date(year, MONTHS[stamp[1].lower()], int(stamp[2]))
            event = re.search(r'\b[ap]\.m\.\s+' + re.escape(name) + r' (Day 1A|Final Table)(?:\s{2,}|\s*$)', line)
            if event:
                if not day or not first <= day <= last or event[1] in dates:
                    return [], '', ''
                dates[event[1]] = day
    except (ValueError, KeyError):
        return [], '', ''
    start, end = dates.get('Day 1A'), dates.get('Final Table')
    if not start or not end or end < start or (not include_ended and end < today - timedelta(days=14)):
        return [], '', ''
    stop = {'stop_name': name, 'start': start.isoformat(), 'end': end.isoformat(),
            'venue': 'Wynn Las Vegas', 'city': 'Las Vegas', 'state': 'NV'}
    return [stop], url, hashlib.sha256(schedule.encode()).hexdigest()


def wynn_championship_terms(code, page, today):
    """Independently read the venue's rules, never carry over a nearby event's dates."""
    titles = {'WPTPRIME': 'WPT Prime Championship', 'CLUBWPTG': 'Super Gold Million'}
    missing = ([], '', '')
    if code not in titles:
        return missing
    links = set(re.findall(
        r"""<a\b[^>]*\bhref=["'](https://cdn\.wynnresorts\.com/image/upload/v[0-9]+/visitwynn_pdfs_files/Poker/WPT/WPT_World_Championship_Structures\.pdf)["']""",
        page, re.I))
    if len(links) != 1:
        return missing
    url = links.pop()
    text = schedule_pdf_text(url, 'cdn.wynnresorts.com')
    # The structures sheet and the actual rules each have a title page.
    # Only the latter binds a date span and flights to this championship.
    heading = re.compile(r'^\$[\d,]+ ' + re.escape(titles[code]) + r'(?:\r?\n|$)')
    pages = [section.strip() for section in text.split('\f') if heading.match(section.strip())]
    if len(pages) != 1:
        return missing
    terms = pages[0]
    lines = [line.strip() for line in terms.splitlines()]
    if (len(lines) < 5 or 'TERMS AND CONDITIONS' not in lines[1:3]
            or not any(re.fullmatch(r'\$[\d,]+ GUARANTEED?', line, re.I) for line in lines[1:3])
            or re.search(r'\b(?:cancelled|canceled|postponed)\b', terms, re.I)):
        return missing
    if code == 'CLUBWPTG' and 'Mystery Bounty Prize Pool' not in terms:
        return missing
    dates = re.fullmatch(r'([A-Z][a-z]+) (\d{1,2})[-–](\d{1,2}), (20\d\d)', lines[3])
    if not dates:
        return missing
    try:
        start, end = [datetime.strptime(f'{dates[1]} {day} {dates[4]}', '%B %d %Y').date()
                      for day in (dates[2], dates[3])]
    except ValueError:
        return missing
    if end < start or end < today - timedelta(days=120) or start > today + timedelta(days=366):
        return missing
    # Later terms also use 'Final Table:' to describe blind levels. The
    # dated sessions are above Entry Fee, never in those general rules.
    flights = terms.partition('Entry Fee:')[0].splitlines()
    for marker, day in (('Day 1A', start), ('Final Table', end)):
        matches = [line.strip() for line in flights if line.strip().startswith(marker + ':')]
        expected = f'{marker}: {day:%A, %B} {day.day}, {day.year} at '
        if len(matches) != 1 or not re.fullmatch(
                re.escape(expected) + r'(?:[1-9]|1[012])(?::[0-5]\d)? [ap]\.m\.', matches[0]):
            return missing
    stop = {'stop_name': WYNN_CHAMPIONSHIPS[code], 'start': start.isoformat(), 'end': end.isoformat(),
            'venue': 'Wynn Las Vegas', 'city': 'Las Vegas', 'state': 'NV'}
    return [stop], url, hashlib.sha256(text.encode()).hexdigest()


def verified_wynn_sources(code, page, today):
    """Return current rows and optional proof of a completed championship.

    Never renew expired dates. For a recently finished event require two
    independently parsed PDFs on the current host page before checking the
    persisted schedule evidence. Neither parser silence nor an old URL counts.
    """
    visible = re.sub(r'<!--.*?-->|<(script|style|noscript)\b[^>]*>.*?</\1>', ' ', page, flags=re.I | re.S)
    schedule = wynn_championship_schedule(code, visible, today, include_ended=True)
    empty = ([], '', '')
    if schedule[0] and date.fromisoformat(schedule[0][0]['end']) >= today - timedelta(days=14):
        return schedule, None
    terms = wynn_championship_terms(code, visible, today)
    if not terms[0]:
        return empty, None
    if date.fromisoformat(terms[0][0]['end']) >= today - timedelta(days=14):
        return terms, None
    if not schedule[0] or terms[0] != schedule[0]:
        return empty, None
    # A newer festival schedule on the same page must be read, never hidden.
    for href in re.findall(r"""<a\b[^>]*\bhref=["']([^"']+)["']""", visible, re.I):
        if ('wpt' in href.lower() and re.search('schedule|structures', href, re.I)
                and href.strip() not in {schedule[1], terms[1]}):
            return empty, None
    return empty, schedule


def unread_wpt_domestic_listing(code, page, proof):
    """An unparsed US card or a newer linked schedule beats historical evidence."""
    family = {'WPTPRIME': 'prime-', 'CLUBWPTG': 'special-events-(?:special-event-)?clubwpt-gold-'}[code]
    visible = re.sub(r'<!--.*?-->|<(script|style|noscript)\b[^>]*>.*?</\1>', ' ', page or '', flags=re.I | re.S)
    for _, body in re.findall(r'<(tr|li|article)\b[^>]*>(.*?)</\1>', visible, re.I | re.S):
        if (re.search(r'/event/' + family, body, re.I)
                and re.search(r'\b(?:USA|United States)\b', normalize_stop_name(body), re.I)):
            return True
    return bool(next_season_links(visible, 'https://www.worldpokertour.com/event/schedule', proof[0]))


def held_wynn_championship(code, proof, today):
    """Confirm the exact original source, date span, venue and content digest."""
    rows, source, digest = proof
    held = sb_get('tour_stop_events',
                  '?select=stop_name,stop_start_date,stop_end_date,start_date,stop_venue,stop_city,stop_state,'
                  'data_quality,source_url,scrape_script,scrape_html_hash'
                  f'&tour_code=eq.{code}&stop_start_date=eq.{rows[0]["start"]}')
    if held is None:
        return None
    exact = [row for row in held if row.get('source_url') == source
             and row.get('scrape_script') == 'tour_stealth_scraper.py'
             and row.get('data_quality') == 'scraped_inferred' and row.get('scrape_html_hash') == digest
             and row.get('stop_end_date') == rows[0]['end'] and row.get('start_date') == rows[0]['start']
             and (row.get('stop_venue'), row.get('stop_city'), row.get('stop_state')) ==
             ('Wynn Las Vegas', 'Las Vegas', 'NV')]
    return len(exact) == 1 and season_ended_on_known_page(rows, exact, source, today, code)


def ante_up_finale_dates_pending(code: str, url: str, page: str, today: date) -> bool:
    """Recognize the official season finale with unpublished dates after its dated stops."""
    location = urllib.parse.urlsplit(url)
    if (code != 'AUPT' or location.scheme != 'https'
            or location.hostname not in {'anteupmagazine.com', 'www.anteupmagazine.com'}
            or location.path.rstrip('/') != '/where-to-play/tour'):
        return False
    visible = re.sub(r'<!--.*?-->|<(script|style|noscript)\b[^>]*>.*?</\1>', ' ', page, flags=re.I | re.S)
    text = normalize_stop_name(visible)
    seasons = re.findall(r'\bThe (20\d{2}) Ante Up Poker Tour\b', text)
    if set(seasons) != {str(today.year)}:
        return False
    finale = re.search(r'\bThe Grand Finale\b(.+?)\bfinal dates are still being confirmed\b', text)
    if not finale or f'close out the {today.year} season' not in finale[1]:
        return False
    if 'Ante Up Poker Championship' not in finale[1]:
        return False
    # Require the previously parseable dated schedule. A changed or unreadable
    # calendar must continue to surface as a source error.
    season_stops = extract_stops(visible, url, date(today.year, 1, 1), 'AUPT')
    cutoff = today - timedelta(days=14)
    return bool(season_stops) and all(date.fromisoformat(s['end']) < cutoff for s in season_stops)


def curated_stop_spans(rows: list) -> set:
    """(start, end) of every curated stop: an editorial name for the same dates."""
    return {
        (str(row.get('stop_start_date') or row.get('start_date') or '')[:10],
         str(row.get('stop_end_date') or row.get('stop_start_date')
             or row.get('start_date') or '')[:10])
        for row in rows if row.get('data_quality') == 'manual_research'
    }


def season_ended_on_known_page(page_stops: list, stored_rows: list, source_url: str,
                               today: date, code: str = '',
                               diagnostics: list | None = None) -> bool:
    """A verified source page that still shows only stops we already hold from it,
    all ended, is between seasons - not a broken source (2026-11-20).

    Every extractor drops stops that ended over 14 days ago. A tour with one
    published event therefore parses as empty 14 days after it ends: World
    Tavern Poker's OPEN 2026 (Oct 31 - Nov 5) left the page's recency window on
    Nov 19, and the Nov 20 run marked WTP 'error' and exited the collector 1
    (LocalScraperRuntimeFailure, incident 747a7b32). ante_up_finale_dates_pending
    handled the same state for one tour only. The proof required here is
    strict: the page's own schedule, read without the recency cutoff, must be
    non-empty, every stop on it must have ended before the cutoff, and every one
    must match a stop already stored for this tour FROM THIS SAME SOURCE URL. A
    changed, re-laid-out or unreadable page matches nothing and stays an error.

    Two cases that proof missed (2026-12-22, RGPS, alerts 458753 and 458792):
    a stop that ended before the collector first read the page was never stored
    under the page's wording, only as a curated row for the same dates; and a
    tour moved to a new schedule address keeps rows recorded under the old one.
    A curated row with the same dates counts, as it does when stops are written,
    but at least one stop must still be held from this source itself.
    """
    if not page_stops or stored_rows is None:
        return False
    cutoff = today - timedelta(days=14)
    here = str(source_url or '').rstrip('/')
    stored = {
        tour_stop_identity(row) for row in stored_rows
        if here in {
            str(row.get('source_url') or '').rstrip('/'),
            select_schedule_url(code, str(row.get('source_url') or '')).rstrip('/'),
        }
    }
    curated = curated_stop_spans(stored_rows)
    held_from_source, unknown = 0, []
    for stop in page_stops:
        try:
            ended = date.fromisoformat(str(stop.get('end'))) < cutoff
        except ValueError:
            return False
        identity = tour_stop_identity({
            'stop_name': stop.get('stop_name'), 'stop_start_date': stop.get('start'),
        })
        if not ended:
            return False
        if identity in stored:
            held_from_source += 1
        elif (stop.get('start'), stop.get('end')) not in curated:
            unknown.append(f"{stop.get('stop_name')} {stop.get('start')}")
    if unknown and diagnostics is not None:
        diagnostics.append(f"{len(unknown)} ended stop(s) on the page are not held: "
                           f"{', '.join(unknown[:3])}")
    return held_from_source > 0 and not unknown


def source_error_reason(valid_page: bool, context_ok: bool, context_reason: str,
                        parser_notes: list) -> str:
    """Why this source failed. The identity check's reason is a failure only when
    the check failed: 'exact_route' is how it reports a page it accepted."""
    if parser_notes:
        return "; ".join(parser_notes[:4])
    if valid_page:
        return "0 stops extracted from a verified page"
    if not context_ok:
        return context_reason or "page identity not verified"
    return "empty, blocked or non-poker page"


def run_exit_code(tours_ok: int, total_rejected: int, write_errors: int) -> int:
    """The collector's exit status reports the RUNTIME, not each tour site (2026-11-20).

    One tour site failing to verify or parse is that tour's state, recorded on
    its tour_source_registry row ('error', last_successful_scrape kept) and in
    the run's 'partial' heartbeat. Exiting 1 for it told local_scraper_runtime
    the collector had crashed and paged LocalScraperRuntimeFailure critical for
    a run that fetched 20 of 21 tours. A non-zero exit is kept for what is
    really the runtime's failure: no tour fetched at all, a rejected write, or
    a database read/write this run could not complete.
    """
    return 1 if (tours_ok == 0 or total_rejected > 0 or write_errors > 0) else 0


US_STATE_CODES = {
    name.lower(): abbr for name, abbr in (
        ("Alabama", "AL"), ("Alaska", "AK"), ("Arizona", "AZ"), ("Arkansas", "AR"),
        ("California", "CA"), ("Colorado", "CO"), ("Connecticut", "CT"), ("Delaware", "DE"),
        ("Florida", "FL"), ("Georgia", "GA"), ("Hawaii", "HI"), ("Idaho", "ID"),
        ("Illinois", "IL"), ("Indiana", "IN"), ("Iowa", "IA"), ("Kansas", "KS"),
        ("Kentucky", "KY"), ("Louisiana", "LA"), ("Maine", "ME"), ("Maryland", "MD"),
        ("Massachusetts", "MA"), ("Michigan", "MI"), ("Minnesota", "MN"), ("Mississippi", "MS"),
        ("Missouri", "MO"), ("Montana", "MT"), ("Nebraska", "NE"), ("Nevada", "NV"),
        ("New Hampshire", "NH"), ("New Jersey", "NJ"), ("New Mexico", "NM"), ("New York", "NY"),
        ("North Carolina", "NC"), ("North Dakota", "ND"), ("Ohio", "OH"), ("Oklahoma", "OK"),
        ("Oregon", "OR"), ("Pennsylvania", "PA"), ("Rhode Island", "RI"),
        ("South Carolina", "SC"), ("South Dakota", "SD"), ("Tennessee", "TN"), ("Texas", "TX"),
        ("Utah", "UT"), ("Vermont", "VT"), ("Virginia", "VA"), ("Washington", "WA"),
        ("West Virginia", "WV"), ("Wisconsin", "WI"), ("Wyoming", "WY"),
        ("District of Columbia", "DC"),
    )
}
WSOP_US_LOCATION = re.compile(r'(.+),\s*([^,]+),\s*United States', re.I)


def wsop_series_cards(page_html: str) -> list[dict]:
    """Series cards on wsop.com/schedule/: kind, name, ISO dates, venue, location."""
    cards = []
    for match in re.finditer(
            r'<li\b[^>]*\bdata-competition-type=["\']([^"\']+)["\'][^>]*>(.*?)</li>',
            page_html or '', re.I | re.S):
        kind, body = match[1].strip().lower(), match[2]
        name_m = re.search(
            r'<(\w+)\b[^>]*class=["\'][^"\']*\bseries-name\b[^"\']*["\'][^>]*>(.*?)</\1\s*>',
            body, re.I | re.S)
        if not name_m:
            continue
        name = normalize_stop_name(name_m[2])
        start = end = None
        times = re.findall(r'<time\b[^>]*\bdatetime=["\'](20\d{2}-\d{2}-\d{2})', body, re.I)
        if times:
            start, end = times[0], times[1] if len(times) > 1 else times[0]
        else:
            date_m = re.search(
                r'<span\b[^>]*class=["\'][^"\']*\bdate\b[^"\']*["\'][^>]*>(.*?)</span>', body, re.I | re.S)
            span = DATE_RANGE.fullmatch(normalize_stop_name(date_m[1])) if date_m else None
            if span and span['y1'] and span['y2']:
                start = _iso(span['m1'], int(span['d1']), int(span['y1']))
                end = _iso(span['m2'] or span['m1'], int(span['d2']), int(span['y2']))
        try:
            if start and end and date.fromisoformat(end) < date.fromisoformat(start):
                start = end = None
        except ValueError:
            start = end = None
        venue_m = re.search(
            r'<div\b[^>]*class=["\']venue["\'][^>]*>\s*<span\b[^>]*>(.*?)</span>', body, re.I | re.S)
        location_m = re.search(
            r'<span\b[^>]*class=["\'][^"\']*\blocation\b[^"\']*["\'][^>]*>(.*?)</span>', body, re.I | re.S)
        cards.append({
            'kind': kind, 'name': name, 'start': start, 'end': end,
            'venue': normalize_stop_name(venue_m[1]) if venue_m else '',
            'location': normalize_stop_name(location_m[1]) if location_m else '',
        })
    return cards


# A schedule the source has published and this collector could not read. A tour
# with one is never "between seasons".
UNREAD_SCHEDULE = 'published schedule not read'


def season_page_links(html: str, base_url: str) -> list:
    """Schedule pages a tour's own site links beside the stored one, newest season first.

    Seminole publishes every series on a page of its own
    (/2027-poker-showdown-schedule/), so one stored address is always the page
    of a season that ends. The site's menu names the others.
    """
    here = urllib.parse.urlsplit(base_url)
    own = re.search(r'/(20\d{2})-', here.path)
    links = {}
    for href in re.findall(r'<a\b[^>]*href=["\']([^"\']+)["\']', html or '', re.I):
        try:
            link = urllib.parse.urlsplit(urllib.parse.urljoin(base_url, html_lib.unescape(href)))
        except ValueError:
            continue
        season = re.fullmatch(r'/(20\d{2})-[a-z0-9-]*poker[a-z0-9-]*-schedule', link.path.rstrip('/').lower())
        if (link.scheme != 'https' or link.hostname != here.hostname or not season
                or link.path.rstrip('/').lower() == here.path.rstrip('/').lower()
                or (own and int(season[1]) < int(own[1]))):
            continue
        links[f'https://{link.hostname}{link.path}'] = int(season[1])
    return sorted(links, key=lambda url: (-links[url], url))[:SEASON_PAGE_LIMIT]


# Tours whose parser reads every season page of their own site.
SEASON_PAGE_CODES = {'SEMINOLE', 'SHRPO'}
SEASON_PAGE_LIMIT = 8


def next_season_links(html: str, base_url: str, page_stops: list) -> list:
    """Links on a finished season's page to a later season's schedule (2026-12-24).

    "Between seasons" was decided from the stored page alone. Seminole's 2027
    Showdown schedule was linked from that page from December 5 while the tour
    was recorded as waiting for dates. A later year in a schedule link means the
    dates are published and unread, which is an error, not a pause.
    """
    host = urllib.parse.urlsplit(base_url).hostname
    last = max((int(str(stop.get('end'))[:4]) for stop in page_stops or []), default=None)
    found = []
    for href, label in re.findall(r'<a\b[^>]*href=["\']([^"\'#]+)["\'][^>]*>(.*?)</a>', html or '', re.I | re.S):
        try:
            url = urllib.parse.urljoin(base_url, html_lib.unescape(href))
            link = urllib.parse.urlsplit(url)
        except ValueError:
            continue
        words = f'{link.path} {normalize_stop_name(label)}'
        years = [int(year) for year in re.findall(r'(?<!\d)(20\d{2})(?!\d)', words)]
        if (last and link.hostname == host and re.search(r'schedule', words, re.I)
                and years and max(years) > last and url not in found):
            found.append(url)
    return found


# Tours whose stops name a venue but no city: the city and state are taken from
# our own venue record when exactly one listed venue has that name.
VENUE_RECORD_CODES = {'AUPT', 'SEMINOLE', 'SHRPO'}


def add_venue_record_locations(code: str, stops: list) -> None:
    for stop in stops:
        venue = normalize_stop_name(stop.get('venue'))
        if code not in VENUE_RECORD_CODES or not venue or stop.get('city'):
            continue
        rows = sb_get('poker_venues', '?select=name,city,state&is_active=eq.true&is_suppressed=eq.false'
                      f'&is_sandbox=eq.false&name=ilike.{urllib.parse.quote(venue)}')
        places = {(row.get('city'), row.get('state')) for row in rows or []
                  if normalize_stop_name(row.get('name')).lower() == venue.lower()}
        if len(places) == 1 and all(next(iter(places))):
            stop['city'], stop['state'] = next(iter(places))
            stop['location_from_venue_record'] = True
        else:
            log(f"    {stop['stop_name']}: no single listed venue is named {venue!r}; "
                "stored without a city")


def extract_stops(html: str, base_url: str, today: date = None, tour_code: str = None,
                  default_year: int = None, diagnostics: list | None = None) -> list:
    """Generic stop extractor: date-range matches paired with the nearest
    preceding heading/link text. Conservative by design - a missed stop is
    recoverable on the next run, a garbage stop pollutes the calendar.

    ``diagnostics``, when given, collects why a source-specific parser
    produced no stop, so a zero is logged with its cause instead of silently.
    """
    # Disabled HTML is not an active schedule, including embedded JSON-LD and
    # source-specific tables. Strip it before every extraction branch.
    html = re.sub(r'<!--.*?-->', ' ', html, flags=re.S)
    code = str(tour_code or '').upper()
    host = urllib.parse.urlparse(base_url).hostname
    cutoff_day = (today or datetime.now(timezone.utc).date()) - timedelta(days=14)
    if code == 'EASTERNPT' and host in {'easternpokertour.com', 'www.easternpokertour.com'}:
        visible = re.sub(r'<(script|style|noscript)\b[^>]*>.*?</\1>', ' ', html, flags=re.I | re.S)
        text = normalize_stop_name(visible)
        events = {}
        for match in re.finditer(
                r'\b(?:the )?(\d{1,2}(?:st|nd|rd|th) \$[\d,]+ monthly event for season \d+) '
                r'has been scheduled for ([A-Za-z]+ \d{1,2}, 20\d{2})\b', text, re.I):
            try:
                when = datetime.strptime(match[2], '%B %d, %Y').date()
            except ValueError:
                continue
            if when >= cutoff_day:
                name = 'Eastern Poker Tour ' + match[1].title()
                events[(name, when)] = {'stop_name': name, 'start': when.isoformat(),
                                        'end': when.isoformat(), 'source_scope': 'published event-calendar start'}
        if events:
            return list(events.values())
    if code == 'MSPT' and host in {'msptpoker.com', 'www.msptpoker.com'}:
        # The home page's UPCOMING EVENTS list prints "Oct 13 - Oct 18" with no
        # year. It is a chronological list of upcoming stops, so the first
        # stop is in the current season and every month that goes backwards
        # starts the next year. Any year the source does print in a stop name
        # ("2027 Diamond Poker Championship") must agree, or nothing is used.
        at = html.find('UPCOMING EVENTS')
        if at < 0:
            return []
        section = html[at:]
        rows = list(re.finditer(
            r'<li\b[^>]*class=["\']date["\'][^>]*>\s*<div\b[^>]*class=["\']date_in["\'][^>]*>\s*'
            r'<span>\s*([A-Za-z]{3})\.?\s+(\d{1,2})\s*</span>\s*<span\b[^>]*>\s*-\s*</span>\s*'
            r'<span>\s*([A-Za-z]{3})\.?\s+(\d{1,2})\s*</span>', section, re.I))
        stops, seen, year, previous_month = [], set(), None, None
        for index, row in enumerate(rows):
            segment = section[row.end():rows[index + 1].start() if index + 1 < len(rows) else row.end() + 6000]
            venue_html = re.search(r'<h4\b[^>]*>(.*?)</h4>', segment, re.I | re.S)
            name_html = re.search(r'<h6\b[^>]*>(.*?)</h6>', segment, re.I | re.S)
            month1, month2 = MONTHS.get(row[1].lower()), MONTHS.get(row[3].lower())
            if not venue_html or not name_html or not month1 or not month2:
                return []  # The list changed shape; never guess around it.
            if year is None:
                year = (today or datetime.now(timezone.utc).date()).year
                try:
                    first_end = date(year + (1 if month2 < month1 else 0), month2, int(row[4]))
                except ValueError:
                    return []
                if first_end < cutoff_day:
                    year += 1
            elif month1 < previous_month:
                year += 1
            previous_month = month1
            try:
                start = date(year, month1, int(row[2]))
                end = date(year + (1 if month2 < month1 else 0), month2, int(row[4]))
            except ValueError:
                return []
            name = re.split(r'\s+[–—]\s+', normalize_stop_name(name_html[1]), maxsplit=1)[0].strip()
            printed_years = set(re.findall(r'\b(20\d{2})\b', name))
            if printed_years and printed_years != {str(start.year)}:
                return []  # The source contradicts the chronology; fail closed.
            if re.search(r'\bTBD\b', name, re.I):
                continue  # "Dates TBD" rows carry placeholder ranges, not dates.
            if end < cutoff_day or not is_plausible_tour_stop_name(name) or (name.lower(), start) in seen:
                continue
            seen.add((name.lower(), start))
            stop = {'stop_name': name, 'start': start.isoformat(), 'end': end.isoformat(),
                    'source_scope': 'upcoming list chronology'}
            venue_parts = re.split(r'\s+[–—]\s+', normalize_stop_name(venue_html[1]), maxsplit=1)
            if venue_parts[0]:
                stop['venue'] = venue_parts[0]
            location = re.fullmatch(r'(.+),\s*([^,]+)', venue_parts[1]) if len(venue_parts) == 2 else None
            state = US_STATE_NAME_TO_CODE.get(location[2].strip().upper()) if location else None
            if state:
                stop.update({'city': location[1].strip(), 'state': state})
            stops.append(stop)
        return stops
    if code == 'LIPS' and host in {'lipstour.com', 'www.lipstour.com'}:
        # EventPrime list items: "/ LIPS Tournament", title link, venue, and a
        # "Fri, 16 Oct - 17 Oct" span. The printed weekday certifies the year.
        stops, seen = [], set()
        day_pattern = (r'(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+(\d{1,2})\s+([A-Za-z]{3,9})')
        for item in re.split(r'<div\b[^>]*class=["\'][^"\']*\bep-event-list-item\b', html)[1:]:
            head = re.search(
                r'class=["\'][^"\']*\bep-box-title\b[^"\']*["\'][^>]*>\s*<div\b[^>]*>(.*?)</div>\s*'
                r'<a\b[^>]*href=["\']([^"\']+)["\'][^>]*>(.*?)</a>\s*</div>\s*<div\b[^>]*>(.*?)</div>',
                item, re.I | re.S)
            when = re.search(r'class=["\'][^"\']*\bep-event-list-view-action\b[^"\']*["\'][^>]*>(.*?)</div>',
                             item, re.I | re.S)
            if not head or not when or 'lips' not in normalize_stop_name(head[1]).lower():
                continue
            try:
                link = urllib.parse.urlsplit(urllib.parse.urljoin(base_url, head[2]))
            except ValueError:
                continue
            if link.scheme != 'https' or link.hostname not in {'lipstour.com', 'www.lipstour.com'}:
                continue
            span = re.fullmatch(day_pattern + r'(?:\s*-\s*(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?(\d{1,2})\s+([A-Za-z]{3,9}))?',
                                normalize_stop_name(when[1]), re.I)
            if not span:
                continue
            year = weekday_certified_year(span[3], int(span[2]), span[1], today)
            month1 = MONTHS.get(span[3][:3].lower())
            month2 = MONTHS.get((span[5] or span[3])[:3].lower())
            if not year or not month1 or not month2:
                continue
            try:
                start = date(year, month1, int(span[2]))
                end = date(year + (1 if month2 < month1 else 0), month2, int(span[4] or span[2]))
            except ValueError:
                continue
            name, venue = normalize_stop_name(head[3]), normalize_stop_name(head[4])
            if re.search(r'\bonline\b', f'{name} {venue}', re.I):
                continue  # Online events are not a physical tour stop.
            if end < start or end < cutoff_day or not is_plausible_tour_stop_name(name) or (name.lower(), start) in seen:
                continue
            seen.add((name.lower(), start))
            stop = {'stop_name': name, 'start': start.isoformat(), 'end': end.isoformat(),
                    'source_scope': 'weekday-certified listing'}
            if venue:
                stop['venue'] = venue
            stops.append(stop)
        return stops
    if code == 'BORGATA' and host == 'borgata.mgmresorts.com':
        # Borgata publishes multi-day series on borgata.mgmresorts.com in two
        # MGM Vega layouts:
        #   1. "Borgata Poker Opens" showcase cards (data-testid="showcase-item-N")
        #      printing "November 4 - 17" without a year, linked to an official
        #      assets.contentstack.io schedule PDF.
        #   2. SingleTwoColumn series blocks (<h2> + markdown body with explicit
        #      date ranges + data-testid="single-two-column-primary-cta" linking
        #      an official assets.contentstack.io structure/schedule PDF), e.g.
        #      "December Deep Stack Week" ("$750 Deep Stack: December 7-9",
        #      "$1,500 Deep Stack: December 10-12").
        # In both layouts the year is NEVER guessed: every weekday/date pair
        # inside the linked official PDF ("WED NOV 4", "Mon, Dec 7") must
        # certify one single year covering the card's dates.
        weekday_re = re.compile(
            r'\b(MON|TUE|TUES|WED|THU|THUR|THURS|FRI|SAT|SUN)[,.]?\s+'
            r'(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)\.?\s+(\d{1,2})\b',
            re.I,
        )
        stops, seen = [], set()
        items = re.split(r'data-testid=["\']showcase-item-\d+["\']', html)[1:]
        for item in items:
            label = (
                re.search(r'aria-label=["\']View details for ([^"\']+)["\'][^>]*href=["\']([^"\']+)["\']', item, re.I)
                or re.search(r'href=["\']([^"\']+)["\'][^>]*aria-label=["\']View details for ([^"\']+)["\']', item, re.I)
            )
            title = re.search(r'data-testid=["\']showcase-item-title["\'][^>]*>(.*?)</(?:h[1-6]|div|p|span)>', item, re.I | re.S)
            subtitle = re.search(r'data-testid=["\']showcase-item-subtitle["\'][^>]*>(.*?)</(?:p|div|span|h[1-6])>', item, re.I | re.S)
            if not label or not title or not subtitle:
                if diagnostics is not None:
                    if title and subtitle and not label:
                        card_name = normalize_stop_name(title[1])
                        card_when = normalize_stop_name(subtitle[1])
                        if DATE_RANGE.fullmatch(card_when) and is_plausible_tour_stop_name(card_name):
                            diagnostics.append(f'{card_name}: schedule PDF link not published yet')
                            continue
                    diagnostics.append('showcase card without its title, date line or details link')
                continue
            label_text, label_href = (label[1], label[2]) if 'aria-label' in label.group(0)[:20] else (label[2], label[1])
            name, when = normalize_stop_name(title[1]), normalize_stop_name(subtitle[1])
            span = DATE_RANGE.fullmatch(when)
            if (normalize_stop_name(label_text) != name or not span or span['y1'] or span['y2']
                    or not is_plausible_tour_stop_name(name)):
                if diagnostics is not None:
                    diagnostics.append(f'{name}: date line {when!r} is not a yearless range of this card')
                continue
            pdf_url = html_lib.unescape(label_href)
            text = schedule_pdf_text(pdf_url)
            pairs = weekday_re.findall(text)
            years = {weekday_certified_year(month, int(day), weekday, today) for weekday, month, day in pairs}
            first_day = any(month[:3].upper() == span['m1'][:3].upper() and int(day) == int(span['d1'])
                            for _weekday, month, day in pairs)
            if not pairs or not first_day or len(years) != 1 or None in years:
                if diagnostics is not None:
                    reason = ('schedule PDF unreadable or not on assets.contentstack.io'
                              if not text else 'schedule PDF has no weekday dates' if not pairs
                              else 'schedule PDF does not list the first day' if not first_day
                              else f'schedule PDF weekdays certify no single year ({sorted(map(str, years))})')
                    diagnostics.append(f'{name}: {reason} ({pdf_url[:100]})')
                continue
            dates = _yearless_span(span, years.pop())
            if not dates or dates[1] < cutoff_day or (name.lower(), dates[0]) in seen:
                if diagnostics is not None and dates and dates[1] < cutoff_day:
                    diagnostics.append(f'{name}: ended {dates[1].isoformat()}')
                continue
            seen.add((name.lower(), dates[0]))
            stops.append({'stop_name': name, 'start': dates[0].isoformat(), 'end': dates[1].isoformat(),
                          'source_scope': 'weekday-certified schedule'})

        # SingleTwoColumn series blocks (e.g. "December Deep Stack Week")
        # anchored only on semantic h2 + data-testid="single-two-column-primary-cta",
        # never on volatile generated CSS class names.
        two_col_blocks = re.split(r'(?=<h2\b[^>]*data-testid=["\']typography["\'][^>]*>)', html, flags=re.I)[1:]
        two_col_found = 0
        for block in two_col_blocks:
            # Bound the block before any Showcase section or next section header.
            chunk = re.split(r'data-testid=["\'](?:showcase|showcase-header-title|grid)["\']', block, maxsplit=1)[0]
            heading = re.search(r'<h2\b[^>]*data-testid=["\']typography["\'][^>]*>(.*?)</h2>', chunk, re.I | re.S)
            cta = (
                re.search(r'<a\b[^>]*data-testid=["\']single-two-column-primary-cta["\'][^>]*href=["\']([^"\']+)["\']', chunk, re.I | re.S)
                or re.search(r'<a\b[^>]*href=["\']([^"\']+)["\'][^>]*data-testid=["\']single-two-column-primary-cta["\']', chunk, re.I | re.S)
            )
            if not heading or not cta:
                continue
            name = normalize_stop_name(heading[1])
            pdf_url = html_lib.unescape(cta[1])
            if not is_plausible_tour_stop_name(name):
                continue
            body_html = chunk[heading.end():cta.start()]
            body_text = normalize_stop_name(re.sub(r'<br\s*/?>|</p>', ' | ', body_html, flags=re.I))
            spans = [m for m in DATE_RANGE.finditer(body_text) if not m['y1'] and not m['y2']]
            if not spans:
                continue
            two_col_found += 1
            text = schedule_pdf_text(pdf_url)
            pairs = weekday_re.findall(text)
            years = {weekday_certified_year(month, int(day), weekday, today) for weekday, month, day in pairs}
            if not pairs or len(years) != 1 or None in years:
                if diagnostics is not None:
                    reason = ('schedule PDF unreadable or not on assets.contentstack.io'
                              if not text else 'schedule PDF has no weekday dates' if not pairs
                              else f'schedule PDF weekdays certify no single year ({sorted(map(str, years))})')
                    diagnostics.append(f'{name}: {reason} ({pdf_url[:100]})')
                continue
            cert_year = years.pop()
            resolved = [d for d in (_yearless_span(s, cert_year) for s in spans) if d]
            if not resolved:
                continue
            start_day = min(d[0] for d in resolved)
            end_day = max(d[1] for d in resolved)
            pdf_month_days = {(MONTHS.get(m[:3].lower()), int(d)) for _wd, m, d in pairs}
            if (start_day.month, start_day.day) not in pdf_month_days or (end_day.month, end_day.day) not in pdf_month_days:
                if diagnostics is not None:
                    diagnostics.append(f'{name}: schedule PDF does not list start/end dates ({start_day.isoformat()}..{end_day.isoformat()})')
                continue
            if end_day < cutoff_day or (name.lower(), start_day) in seen:
                if diagnostics is not None and end_day < cutoff_day:
                    diagnostics.append(f'{name}: ended {end_day.isoformat()}')
                continue
            seen.add((name.lower(), start_day))
            stops.append({'stop_name': name, 'start': start_day.isoformat(), 'end': end_day.isoformat(),
                          'source_scope': 'weekday-certified schedule'})

        if not items and not two_col_found and diagnostics is not None:
            diagnostics.append('no Borgata showcase cards (data-testid="showcase-item-N") on the page')
        return stops
    if code == 'WYNN' and host in {'www.wynnlasvegas.com', 'wynnlasvegas.com'}:
        # Series cards are "<h3>TITLE</h3>" then a rich-text "<h3>September
        # 28–October 25</h3><p>…</p>". The range has no year; the card's own
        # copy ("New for 2026") or the carousel label naming the series
        # ("Wynn Fall Classic 2026") must state exactly one.
        visible = re.sub(r'<(script|style|noscript)\b[^>]*>.*?</\1>', ' ', html, flags=re.I | re.S)
        labels = [normalize_stop_name(value) for value in re.findall(
            r'<div\b[^>]*aria-live=["\']polite["\'][^>]*>(.*?)</div>', visible, re.I | re.S)]
        stops, seen = [], set()
        for title, when, copy in re.findall(
                r'<h3\b[^>]*>([^<>]{4,90})</h3>\s*<div\b[^>]*data-testid=["\']ml-rich-text["\'][^>]*>\s*'
                r'<h3\b[^>]*>([^<>]{6,60})</h3>\s*<p\b[^>]*>(.*?)</p>', visible, re.I | re.S):
            name, span = normalize_stop_name(title), DATE_RANGE.fullmatch(normalize_stop_name(when))
            if not span or span['y1'] or span['y2'] or not is_plausible_tour_stop_name(name):
                continue
            years = set(re.findall(r'\b(20\d{2})\b', normalize_stop_name(copy)))
            for label in labels:
                named = re.fullmatch(re.escape(name) + r'\s+(20\d{2})', label, re.I)
                if named:
                    years.add(named[1])
            if len(years) != 1:
                continue
            dates = _yearless_span(span, int(years.pop()))
            if not dates or dates[1] < cutoff_day or (name.lower(), dates[0]) in seen:
                continue
            seen.add((name.lower(), dates[0]))
            stops.append({'stop_name': name, 'start': dates[0].isoformat(), 'end': dates[1].isoformat(),
                          'source_scope': 'source-stated series year'})
        return stops
    if code == 'AUPT' and host in {'anteupmagazine.com', 'www.anteupmagazine.com'}:
        # The tour page is prose ("From October 16-25 …") under the visible
        # statement "The 2026 Ante Up Poker Tour …". That statement, and only
        # when it names one season, supplies the year for the generic pairing.
        visible = normalize_stop_name(re.sub(r'<(script|style|noscript)\b[^>]*>.*?</\1>', ' ', html, flags=re.I | re.S))
        seasons = set(re.findall(r'\bThe (20\d{2}) Ante Up Poker Tour\b', visible))
        stops = (extract_stops(html, base_url, today, default_year=int(seasons.pop()))
                 if len(seasons) == 1 else [])
        # Since December 2026 the season finale and the next season's opener are
        # published as schedule pictures: the prose names the stop, the picture
        # carries the dates, each beside its weekday.
        position = 0
        for picture in re.finditer(r'<a\b[^>]*href=["\']([^"\']+\.(?:jpe?g|png))["\'][^>]*>\s*<img\b', html, re.I):
            prose, position = normalize_stop_name(html[position:picture.start()]), picture.end()
            if not re.search(r'\bschedule\b', prose, re.I):
                continue
            finale = re.search(r'\bclose out the 20\d{2} season with the (Ante Up Poker Championship) at the '
                               r'(?:beautiful )?([A-Z][A-Za-z&\' ]{3,60}?)\s*\.', prose)
            opener = re.search(r'\bstarting things off at ([A-Za-z][A-Za-z&\' ]{3,60}?)\s*\.', prose)
            named = (finale[1], finale[2]) if finale else (f'Ante Up Poker Tour {opener[1]}', opener[1]) if opener else None
            picture_url = urllib.parse.urljoin(base_url, html_lib.unescape(picture[1]))
            span = ocr_certified_span(schedule_image_text(picture_url, host), today) if named else None
            if not named or not span:
                if diagnostics is not None:
                    diagnostics.append(f'{UNREAD_SCHEDULE}: {named[0] if named else "unnamed stop"}: '
                                       f'{"dates not certified by the picture" if named else "no stop named beside the picture"}'
                                       f' ({picture_url[:140]})')
                continue
            if span[1] >= cutoff_day:
                stops.append({'stop_name': named[0], 'start': span[0].isoformat(), 'end': span[1].isoformat(),
                              'venue': named[1], 'source_scope': 'weekday-certified schedule picture'})
        return stops
    if code == 'BPO' and host and (host == 'barpokeropen.com' or host.endswith('.barpokeropen.com')):
        # The championship site's title names the season and the hero prints
        # "ATLANTIC CITY<br>NEW JERSEY" over "November 13-16, 2026".
        title = re.search(r'<title\b[^>]*>(.*?)</title>', html, re.I | re.S)
        season = re.fullmatch(r'Bar Poker Open - (20\d{2}) (.{4,60}?Championship)',
                              normalize_stop_name(title[1]) if title else '')
        hero = re.search(r'<h1\b[^>]*>(.*?)</h1>\s*<p\b[^>]*>([^<>]{8,40})</p>', html, re.I | re.S)
        if not season or not hero:
            return []
        span = DATE_RANGE.fullmatch(normalize_stop_name(hero[2]))
        place = [normalize_stop_name(part) for part in re.split(r'<br\s*/?>', hero[1], flags=re.I)]
        if not span or span['y2'] != season[1] or len(place) != 2:
            return []
        dates = _yearless_span(span, int(season[1]))
        state = US_STATE_NAME_TO_CODE.get(place[1].upper())
        if not dates or dates[1] < cutoff_day or not state:
            return []
        return [{'stop_name': f'Bar Poker Open {season[1]} {season[2]}', 'start': dates[0].isoformat(),
                 'end': dates[1].isoformat(), 'city': place[0].title(), 'state': state,
                 'source_scope': 'championship announcement'}]
    if code == 'WTP' and host in {'www.worldtavernpoker.info', 'worldtavernpoker.info'}:
        # "World Tavern Poker OPEN 2026" page: "… is coming this Oct 31-Nov 5,
        # 2026 at The Orleans Casino in Las Vegas." The printed year must be
        # the title's season.
        title = re.search(r'<title\b[^>]*>(.*?)</title>', html, re.I | re.S)
        season = re.search(r'\bWorld Tavern Poker (OPEN (20\d{2}))\b', normalize_stop_name(title[1]) if title else '')
        visible = normalize_stop_name(re.sub(r'<(script|style|noscript)\b[^>]*>.*?</\1>', ' ', html, flags=re.I | re.S))
        announced = re.search(
            r'\bis coming this ([A-Za-z]{3,9}\.? \d{1,2}\s*-\s*(?:[A-Za-z]{3,9}\.? )?\d{1,2}, 20\d{2}) at '
            r'(.{4,80}?) in ([A-Z][A-Za-z .]{2,40}?)\s*\.', visible)
        if not season or not announced:
            return []
        span = DATE_RANGE.fullmatch(announced[1])
        if not span or span['y2'] != season[2]:
            return []
        dates = _yearless_span(span, int(season[2]))
        if not dates or dates[1] < cutoff_day:
            return []
        return [{'stop_name': f'World Tavern Poker {season[1]}', 'start': dates[0].isoformat(),
                 'end': dates[1].isoformat(), 'venue': announced[2].strip(),
                 'source_scope': 'announced festival span'}]
    if code in {'WPT', 'WPTPRIME', 'CLUBWPTG'}:
        # The current combined schedule contains multiple tour families and
        # incidental international navigation. Only its dated USA table cards
        # prove a domestic stop; the displayed date is not a festival span.
        parsed = urllib.parse.urlsplit(base_url)
        if (parsed.scheme != 'https' or host not in {'worldpokertour.com', 'www.worldpokertour.com'}
                or parsed.path.rstrip('/') != '/event/schedule'):
            return []
        stops, seen = [], set()
        cutoff = (today or datetime.now(timezone.utc).date()) - timedelta(days=14)
        family = {'WPT': 'main-tour', 'WPTPRIME': 'prime',
                  'CLUBWPTG': 'special-events-(?:special-event-)?clubwpt-gold'}[code]
        visible = re.sub(r'<(script|style|noscript)\b[^>]*>.*?</\1>', ' ', html, flags=re.I | re.S)
        for card in re.findall(r'<tr\b[^>]*>(.*?)</tr>', visible, re.I | re.S):
            spans = [normalize_stop_name(s) for s in re.findall(r'<span\b[^>]*>(.*?)</span>', card, re.I | re.S)]
            if len(spans) < 4 or not re.fullmatch(r'20\d{2}', spans[2]):
                continue
            try:
                start = datetime.strptime(' '.join(spans[:3]), '%b %d %Y').date()
            except ValueError:
                continue
            if start < cutoff or not any(re.search(r',\s*(?:USA|United States)\s*$', s) for s in spans[3:]):
                continue
            links = re.findall(r'<a\b[^>]*href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', card, re.I | re.S)
            if len(links) < 2:
                continue
            try:
                event_url = urllib.parse.urljoin(base_url, links[0][0])
                venue_url = urllib.parse.urljoin(base_url, links[1][0])
                event = urllib.parse.urlsplit(event_url)
            except ValueError:
                continue
            if (event.scheme != 'https' or event.hostname not in {'worldpokertour.com', 'www.worldpokertour.com'}
                    or not re.fullmatch(r'/event/' + family + r'-[a-z0-9-]+-season-' + spans[2], event.path.rstrip('/'))
                    or venue_url != event_url):
                continue
            name, venue = normalize_stop_name(links[0][1]), normalize_stop_name(links[1][1])
            if code == 'CLUBWPTG' and (not re.fullmatch(r'(?:Special Event: )?ClubWPT Gold .+', name, re.I)
                                       or re.search(r'\b(?:online|virtual|satellite)\b', name, re.I)):
                continue
            if not is_plausible_tour_stop_name(name) or not venue:
                continue
            key = (name.lower(), start.isoformat())
            if key in seen:
                continue
            seen.add(key)
            stops.append({'stop_name': name, 'start': start.isoformat(), 'end': start.isoformat(),
                          'venue': venue, 'source_scope': 'published WPT USA calendar start'})
        return stops
    if code in {'RRPT', 'ROUGHRIDER'} and host in {'roughriderpokertour.com', 'www.roughriderpokertour.com'}:
        # EventON's visible event descriptions contain unrelated Golden Ticket
        # promotion dates. Read only its source-owned Event calendar records.
        # Some published end dates contradict the description, so certify only
        # the actual calendar start, never invent a complete festival duration.
        stops, seen = [], set()
        cutoff = (today or datetime.now(timezone.utc).date()) - timedelta(days=14)
        for raw in re.findall(r'<script\b[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', html, re.I | re.S):
            try:
                event = json.loads(raw)
            except (TypeError, ValueError):
                continue
            if not isinstance(event, dict) or event.get('@type') != 'Event' or event.get('eventStatus') != 'https://schema.org/EventScheduled':
                continue
            if not isinstance(event.get('name'), str) or not isinstance(event.get('url'), str):
                continue
            try:
                event_url = urllib.parse.urlsplit(event['url'])
            except ValueError:
                continue
            if event_url.scheme != 'https' or event_url.hostname not in {'roughriderpokertour.com', 'www.roughriderpokertour.com'} or not event_url.path.startswith('/events/') or event_url.path == '/events/':
                continue
            full_name = normalize_stop_name(event.get('name'))
            quoted = re.match(r'^["“]([^"”]+)["”]', full_name)
            name = quoted[1] if quoted else full_name.split(' LIVE from ', 1)[0]
            if not is_plausible_tour_stop_name(name):
                continue
            match = re.fullmatch(r'(20\d{2})-(\d{1,2})-(\d{1,2})(?:T\d{1,2}:\d{2}(?:[+-]\d{1,2}:\d{2}|Z)?)?', str(event.get('startDate') or ''))
            if not match:
                continue
            try:
                start = date(*map(int, match.groups()))
            except ValueError:
                continue
            if start < cutoff or (name.lower(), start) in seen:
                continue
            seen.add((name.lower(), start))
            stop = {'stop_name': name, 'start': start.isoformat(), 'end': start.isoformat(),
                    'source_scope': 'published event-calendar start'}
            location = event.get('location')
            if isinstance(location, list) and len(location) == 1 and isinstance(location[0], dict) and location[0].get('@type') == 'Place':
                stop['venue'] = normalize_stop_name(location[0].get('name'))
            stops.append(stop)
        return stops
    if code == 'TCH' and host == 'trailblazer.texascardhouse.com':
        stops, seen = [], set()
        cutoff = (today or datetime.now(timezone.utc).date()) - timedelta(days=14)
        for attrs, raw in re.findall(r'<script\b([^>]*)>(.*?)</script>', html, re.I | re.S):
            if (not re.search(r'\btype=[\"\']application/json[\"\']', attrs, re.I)
                    or not re.search(r'\bclass=[\"\']ts-data[\"\']', attrs, re.I)):
                continue
            try:
                payload = json.loads(raw)
            except (TypeError, ValueError):
                continue
            if not isinstance(payload, list):
                continue
            for entry in payload:
                if not isinstance(entry, dict):
                    continue
                name = normalize_stop_name(entry.get('name'))
                number = entry.get('stop')
                named_number = re.match(r'^Stop (\d+)\b', name)
                if (not isinstance(number, (float, int)) or isinstance(number, bool)
                        or number <= 0 or int(number) != number or not named_number
                        or int(named_number[1]) != number or not is_plausible_tour_stop_name(name)):
                    continue
                start, end = entry.get('start_iso'), entry.get('end_iso')
                if not all(isinstance(value, str) and re.fullmatch(r'20\d{2}-\d{2}-\d{2}', value) for value in (start, end)):
                    continue
                try:
                    start_day, end_day = date.fromisoformat(start), date.fromisoformat(end)
                except ValueError:
                    continue
                if end_day < start_day or end_day < cutoff or (name, start) in seen:
                    continue
                seen.add((name, start))
                stop = {'stop_name': name, 'start': start, 'end': end,
                        'source_scope': 'announced festival span'}
                if entry.get('venues'):
                    stop['venue'] = normalize_stop_name(entry['venues'])
                if entry.get('schedule_published') in (0, 1, False, True):
                    stop['schedule_published'] = bool(entry['schedule_published'])
                stops.append(stop)
        return stops
    if code == 'VENETIAN' and host in {'www.venetianlasvegas.com', 'venetianlasvegas.com'}:
        # Series labels and ranges are adjacent visible lines in one paragraph.
        # A nearest-heading scan steals the surrounding marketing header or CTA.
        stops = []
        for paragraph in re.findall(r'<p\b[^>]*>(.*?)</p>', html, re.I | re.S):
            if not re.match(r'\s*<b\b[^>]*>\s*(?:Current|Next) Series:', paragraph, re.I):
                continue
            content = re.sub(r'^\s*<b\b[^>]*>.*?</b>', '', paragraph, count=1, flags=re.I | re.S)
            lines = [normalize_stop_name(line) for line in re.split(r'<br\s*/?>', content, flags=re.I)]
            lines = [line for line in lines if line]
            if len(lines) < 2 or not DATE_RANGE.fullmatch(lines[1]):
                continue  # "May-July TBD" is not a dated stop.
            stops.extend(extract_stops(
                f'<h2>{html_lib.escape(lines[0])}</h2><p>{html_lib.escape(lines[1])}</p>',
                base_url, today,
            ))
        return stops
    if code == 'RGPS' and host in {'www.rungood.com', 'rungood.com'}:
        stops = []
        # Scope the explicit year to the schedule heading and its adjacent table;
        # archived navigation, JSON app data and copyright cannot supply a year.
        for year, table in re.findall(
            r'<h2\b[^>]*>\s*(20\d{2}) RunGood Poker Series (?:(?:Spring|Summer|Fall|Winter)\s+)?Schedule\s*</h2>\s*'
            r'(?:<div\b[^>]*\bclass=["\']table-wrapper["\'][^>]*>\s*)?'
            r'<table\b[^>]*>(.*?)</table>',
            html, re.I | re.S,
        ):
            headings = [normalize_stop_name(cell).lower() for cell in re.findall(r'<th\b[^>]*>(.*?)</th>', table, re.I | re.S)]
            if headings != ['dates', 'venue', 'location']:
                continue
            for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', table, re.I | re.S):
                cells = [normalize_stop_name(cell) for cell in re.findall(r'<td\b[^>]*>(.*?)</td>', row, re.I | re.S)]
                if len(cells) != 3 or not DATE_RANGE.fullmatch(cells[0]):
                    continue
                location = re.fullmatch(r'(.+),\s*([^,]+)', cells[2])
                state = US_STATE_NAME_TO_CODE.get(location[2].upper()) if location else None
                if not state:
                    continue  # International stops are outside the US discovery scope.
                candidates = extract_stops(
                    f'<h1>{year} Schedule</h1><h2>{html_lib.escape(cells[1])}</h2><p>{html_lib.escape(cells[0])}</p>',
                    base_url, today,
                )
                for stop in candidates:
                    stop.update({'venue': cells[1], 'city': location[1], 'state': state})
                    stops.append(stop)
        return stops
    if code in {'SEMINOLE', 'SHRPO'} and host in {'www.seminolehardrockpokeropen.com', 'seminolehardrockpokeropen.com'}:
        # This official schedule publishes dated individual rows, not stop ranges.
        # Derive only the source-owned series envelope, without inventing a Main
        # Event, buy-in, venue, time or a fabricated aggregate tournament number.
        title = seminole_schedule_title(html)
        dates = []
        if title:
            for table in re.findall(r'<table\b[^>]*>(.*?)</table>', html, re.I | re.S):
                headings = [normalize_stop_name(cell).lower() for cell in re.findall(r'<th\b[^>]*>(.*?)</th>', table, re.I | re.S)]
                # The money, description and link columns are renamed from one
                # series to the next; the numbered, dated rows are not.
                if len(headings) != 6 or headings[:3] != ['event', 'date', 'time'] or 'buy-in' not in headings[3]:
                    continue
                for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', table, re.I | re.S):
                    cells = [normalize_stop_name(cell) for cell in re.findall(r'<td\b[^>]*>(.*?)</td>', row, re.I | re.S)]
                    if len(cells) != 6 or not re.fullmatch(r'\d+[A-Z]?', cells[0]):
                        continue
                    match = re.fullmatch(r'[A-Za-z]+,\s*([A-Za-z]+) (\d{1,2}), (20\d{2})', cells[1])
                    if match and match[3] == title[:4]:
                        iso = _iso(match[1], int(match[2]), int(match[3]))
                        if iso:
                            dates.append(iso)
        if dates and date.fromisoformat(max(dates)) >= (today or datetime.now(timezone.utc).date()) - timedelta(days=14):
            stop = {'stop_name': title.removesuffix(' Schedule'), 'start': min(dates), 'end': max(dates), 'source_scope': 'dated schedule envelope'}
            site = re.search(r'<h1\b[^>]*class=["\'][^"\']*\bsite-title\b[^"\']*["\'][^>]*>(.*?)</h1>', html, re.I | re.S)
            if site and normalize_stop_name(site[1]).endswith(' Poker'):
                stop['venue'] = normalize_stop_name(site[1]).removesuffix(' Poker')
            return [stop]
        return []
    if (str(tour_code or '').upper() == 'PGT'
            and urllib.parse.urlparse(base_url).hostname in {'www.pgt.com', 'pgt.com'}):
        stops, seen = [], set()
        cutoff = (today or datetime.now(timezone.utc).date()) - timedelta(days=14)
        def walk(value):
            if isinstance(value, list):
                for entry in value:
                    yield from walk(entry)
            elif isinstance(value, dict):
                if value.get('@type') == 'Event':
                    yield value
                for entry in value.values():
                    if isinstance(entry, (dict, list)):
                        yield from walk(entry)
        for raw in re.findall(r'<script\b[^>]*type=[\"\']application/ld\+json[\"\'][^>]*>(.*?)</script>', html, re.I | re.S):
            try:
                payload = json.loads(raw)
            except (TypeError, ValueError):
                continue
            for event in walk(payload):
                organizer = event.get('organizer') or {}
                if not isinstance(organizer, dict) or organizer.get('name') != 'PokerGO Tour':
                    continue
                name = normalize_stop_name(str(event.get('name') or ''))
                raw_start = str(event.get('startDate') or '')
                if not re.fullmatch(r'20\d{2}-\d{2}-\d{2}(?:T.*)?', raw_start) or not is_plausible_tour_stop_name(name):
                    continue
                try:
                    start = date.fromisoformat(raw_start[:10])
                except ValueError:
                    continue
                if start < cutoff or (name, start) in seen:
                    continue
                seen.add((name, start))
                stop = {'stop_name': name, 'start': start.isoformat(), 'end': start.isoformat(), 'start_only': True}
                location = event.get('location') or {}
                if isinstance(location, dict) and location.get('name'):
                    stop['venue'] = normalize_stop_name(location['name'])
                stops.append(stop)
        return stops
    if code in {'WSOP', 'WSOPC'} and host in {'www.wsop.com', 'wsop.com'}:
        # wsop.com/schedule/ (where /tournaments/ and /circuit/ now redirect)
        # lists one series card per festival. Since 2026-11-26 each date is
        # wrapped in <time datetime="YYYY-MM-DD">, which broke the text date
        # pairing and left WSOP and WSOPC with 0 stops; the machine-readable
        # datetime is read first, the printed text only as a fallback.
        cards = wsop_series_cards(html)
        if not cards and diagnostics is not None:
            diagnostics.append('no WSOP series cards (li[data-competition-type] with a series-name) on the page')
        stops, seen = [], set()
        for card in cards:
            name, start, end = card['name'], card['start'], card['end']
            if not start or not end:
                if diagnostics is not None:
                    diagnostics.append(f'{name}: no readable date')
                continue
            if date.fromisoformat(end) < cutoff_day or (name.lower(), start) in seen:
                continue
            us = WSOP_US_LOCATION.fullmatch(card['location'])
            state = US_STATE_CODES.get(us[2].strip().lower(), us[2].strip()) if us else ''
            if not re.fullmatch('[A-Z]{2}', state):
                us = None
            if code == 'WSOPC':
                if card['kind'] != 'circuit' or not name.startswith('WSOP Circuit -') or not us:
                    continue
                stop = {'stop_name': name, 'start': start, 'end': end,
                        'venue': name.removeprefix('WSOP Circuit - ').strip(),
                        'city': us[1].strip(), 'state': state}
            else:
                stop = {'stop_name': name, 'start': start, 'end': end}
                if card['venue']:
                    stop['venue'] = card['venue']
                if us:
                    stop.update({'city': us[1].strip(), 'state': state})
            seen.add((name.lower(), start))
            stops.append(stop)
        if cards and not stops and diagnostics is not None:
            diagnostics.append(f'{len(cards)} WSOP series card(s), none current and in scope for {code}')
        return stops
    stops, seen = [], set()
    cutoff = (today or datetime.now(timezone.utc).date()) - timedelta(days=14)
    # Date-like copy in scripts, image alt text, element IDs, analytics payloads,
    # and link URLs is not a visible schedule row.  Scanning raw attributes let
    # a Wynn image alt date inherit the preceding CHIP COUNTS/REDRAWS CTA as a
    # stop name.  Preserve tag boundaries/text while discarding those hidden
    # attribute and script surfaces before pairing headings with dates.
    scan_html = re.sub(
        r"<!--.*?-->|<(?:script|style|noscript)\b[^>]*>.*?</(?:script|style|noscript)>",
        " ",
        html,
        flags=re.I | re.DOTALL,
    )
    scan_html = re.sub(
        r"<([A-Za-z][A-Za-z0-9]*)\b[^>]*>",
        r"<\1>",
        scan_html,
    )
    # Visible schedule-year headings qualify yearless rows; copyright years do not.
    headings = re.findall(r'<h[1-6]>([^<>]+)</h[1-6]>', scan_html, re.I)
    schedule_years = {
        int(year) for heading in headings
        if re.search(r'\b(schedule|calendar)\b', heading, re.I)
        for year in re.findall(r'\b(20\d{2})\b', heading)
    }
    anchor_year = (next(iter(schedule_years)) if len(schedule_years) == 1
                   else default_year if not schedule_years else None)
    prev_end = 0
    for m in DATE_RANGE.finditer(scan_html):
        context_start = prev_end
        prev_end = m.end()
        m1, d1, m2, d2, yr = m['m1'], int(m['d1']), m['m2'], int(m['d2']), m['y2']
        year = int(yr) if yr else int(m['y1']) if m['y1'] else anchor_year
        # A trailing explicit year belongs to the ending date of a crossing
        # range, while a schedule-heading anchor belongs to its starting year.
        crosses_year = bool(m2 and MONTHS.get(m2[:3].lower(), 0) < MONTHS.get(m1[:3].lower(), 0))
        start_year = int(m['y1']) if m['y1'] else year - 1 if year and yr and crosses_year else year
        start = _iso(m1, d1, start_year)
        end = _iso(m2 or m1, d2, year)
        if not start or not end:
            continue
        if end < start and yr:
            continue  # An explicitly contradictory end year is never repaired.
        if end < start:  # yearless end range wrapped (Dec 28 - Jan 4 only; never reversed same-month typos or invalid Feb 29)
            if not crosses_year:
                continue
            y, _mo, _dd = end.split("-")
            wrapped = _iso(m2 or m1, d2, int(y) + 1)
            if not wrapped:
                continue
            end = wrapped
        if datetime.strptime(end, "%Y-%m-%d").date() < cutoff:
            continue
        # walk back for the nearest heading/anchor text - but never past the
        # previous date match, or a rejected nav heading lets the walker steal
        # an OLDER stop's name and mispair it with this date range.
        ctx = scan_html[max(0, m.start() - 1200, context_start):m.start()]
        name = None
        for hm in reversed(list(re.finditer(
                r"<(?:h[1-6]|a|strong|b|span|div|td|p)[^>]*>([^<>]{4,90})</", ctx, re.I))):
            cand = normalize_stop_name(hm.group(1))
            if not is_plausible_tour_stop_name(cand):
                continue
            if not re.search(r"[A-Za-z]{3}", cand):
                continue
            if DATE_RANGE.search(cand):
                continue
            name = cand[:90]
            break
        if not name:
            continue
        key = (name.lower(), start)
        if key in seen:
            continue
        seen.add(key)
        stops.append({"stop_name": name, "start": start, "end": end})
    return stops


def build_stop_row(code: str, stop: dict, source_url: str,
                   html_hash: str, scraped_at: str) -> dict:
    """Build one explicitly inferred stop-summary row with full provenance."""

    row = {
        "tour_code": code,
        "stop_name": stop["stop_name"],
        "event_name": stop["stop_name"],
        "stop_start_date": stop["start"],
        "stop_end_date": stop["end"],
        "start_date": stop["start"],
        "source_url": source_url,
        "scrape_url": source_url,
        "scrape_html_hash": html_hash,
        "scrape_timestamp": scraped_at,
        "scrape_script": "tour_stealth_scraper.py",
        "data_quality": "scraped_inferred",
        "notes": f"Auto-extracted from {source_url} on {scraped_at[:10]}; "
                 "generic date-range extractor; venue/city remain unverified.",
    }
    for field in ('venue', 'city', 'state'):
        if stop.get(field):
            row['stop_' + field] = stop[field]
    if stop.get('city') and stop.get('state'):
        row['notes'] = f"Source-owned stop summary from {source_url} on {scraped_at[:10]}; not an individual tournament or priced event."
    if stop.get('start_only'):
        row['notes'] = f"Source-owned JSON-LD event-start summary from {source_url} on {scraped_at[:10]}; calendar point date only, duration and event pricing not published."
    if stop.get('source_scope') == 'published event-calendar start':
        row['notes'] = f"Source-owned event-calendar start from {source_url} on {scraped_at[:10]}; point date only, full festival duration and event pricing unqualified."
    if stop.get('source_scope') == 'published WPT USA calendar start':
        row['notes'] = f"Source-owned WPT USA calendar start from {source_url} on {scraped_at[:10]}; point date only, full festival duration and event pricing unqualified."
    if stop.get('source_scope') == 'dated schedule envelope':
        row['notes'] = f"Source-owned series summary from dated schedule rows at {source_url} on {scraped_at[:10]}; schedule date envelope, not an individual tournament or priced event."
    if stop.get('source_scope') == 'upcoming list chronology':
        row['notes'] = (f"Source-owned upcoming-stop list at {source_url} on {scraped_at[:10]}; the source prints "
                        "no year, so years follow the list's chronology and agree with every year it prints; "
                        "not an individual tournament or priced event.")
    if stop.get('source_scope') in ('weekday-certified listing', 'weekday-certified schedule'):
        row['notes'] = (f"Source-owned listing at {source_url} on {scraped_at[:10]}; the source prints no year, "
                        "the year is the one its printed weekday allows; not an individual tournament or priced event.")
    if stop.get('source_scope') == 'weekday-certified schedule picture':
        row['notes'] = (f"Source-owned schedule picture on {source_url} read on {scraped_at[:10]}; every date is "
                        "certified by the weekday printed beside it; not an individual tournament or priced event.")
    if stop.get('source_scope') == 'source-stated series year':
        row['notes'] = (f"Source-owned series card at {source_url} on {scraped_at[:10]}; year as the source states it "
                        "for this series; not an individual tournament or priced event.")
    if stop.get('source_scope') == 'announced festival span':
        publication = ('individual schedule published' if stop.get('schedule_published') is True
                       else 'individual schedule unpublished' if stop.get('schedule_published') is False
                       else 'individual schedule publication unknown')
        row['notes'] = f"Source-owned announced festival span from {source_url} on {scraped_at[:10]}; {publication}; source-reported venue labels, address/city unverified; not an individual tournament or priced event."
    if stop.get('location_from_venue_record'):
        row['notes'] += " City and state from our venue record of the same name."
    return row


def retirable_stop_ids(existing_rows: list[dict], current_stops: list[dict],
                       source_url: str, today: date = None) -> list[str]:
    """Return future/current inferred rows disproved by a complete source page.

    Only rows emitted by this exact scraper/source are eligible. Curated rows,
    event-detail rows, other sources, and undated history remain untouched.
    """

    if not current_stops or not source_url:
        return []
    current = {
        tour_stop_identity({
            "stop_name": stop.get("stop_name"),
            "stop_start_date": stop.get("start"),
        })
        for stop in current_stops
    }
    cutoff = (today or datetime.now(timezone.utc).date()) - timedelta(days=14)
    retire = []
    for row in existing_rows or []:
        if row.get("data_quality") != "scraped_inferred":
            continue
        if row.get("event_number") is not None:
            continue
        if row.get("scrape_script") != "tour_stealth_scraper.py":
            continue
        if str(row.get("source_url") or "").rstrip("/") != source_url.rstrip("/"):
            continue
        raw_end = str(row.get("stop_end_date") or "")[:10]
        try:
            end_date = datetime.strptime(raw_end, "%Y-%m-%d").date()
        except ValueError:
            continue
        if end_date < cutoff or tour_stop_identity(row) in current:
            continue
        if row.get("id"):
            retire.append(str(row["id"]))
    return retire


def reactivatable_stop_matches(existing_rows: list[dict], current_stops: list[dict],
                               source_url: str) -> list[tuple[dict, dict]]:
    """Pair exact stale scraper rows with current source-owned stop evidence."""

    if not current_stops or not source_url:
        return []
    current_by_identity = {
        tour_stop_identity({
            "stop_name": stop.get("stop_name"),
            "stop_start_date": stop.get("start"),
        }): stop
        for stop in current_stops
    }
    expected_source = source_url.rstrip("/")
    # A curated or already-current row with the same normalized name/date owns
    # the public identity. Do not revive an older scraper row beside it and
    # recreate the duplicate that the quarantine removed.
    servable_qualities = {
        "scraped_verified", "scraped_inferred", "manual_research",
    }
    current_existing_identities = {
        tour_stop_identity(row)
        for row in existing_rows or []
        if row.get("data_quality") in servable_qualities
    }
    matches_by_identity = {}
    for row in existing_rows or []:
        if row.get("data_quality") != "stale" or not row.get("id"):
            continue
        if row.get("event_number") is not None:
            continue
        if row.get("scrape_script") != "tour_stealth_scraper.py":
            continue
        if str(row.get("source_url") or "").rstrip("/") != expected_source:
            continue
        identity = tour_stop_identity(row)
        if identity in current_existing_identities:
            continue
        current = current_by_identity.get(identity)
        if current:
            matches_by_identity.setdefault(identity, []).append((row, current))
    # Historical duplicates have no implicit canonical owner. Leave them stale;
    # main counts their unservable identity as rejected rather than reviving both.
    return [matches[0] for matches in matches_by_identity.values() if len(matches) == 1]


def refreshable_stop_matches(existing_rows: list[dict], current_stops: list[dict],
                             source_url: str) -> list[tuple[dict, dict]]:
    """Select only exact active stop summaries owned by this source/writer.

    Re-observation refreshes provenance, not manually researched records, event
    details, dates or identity. A curated equivalent remains the public owner.
    """
    current = {tour_stop_identity({'stop_name': stop.get('stop_name'),
                                   'stop_start_date': stop.get('start')}): stop
               for stop in current_stops}
    curated = {tour_stop_identity(row) for row in existing_rows
               if row.get('data_quality') in {'scraped_verified', 'manual_research'}}
    matches = []
    for row in existing_rows:
        identity = tour_stop_identity(row)
        stop = current.get(identity)
        if (not stop or identity in curated or not row.get('id')
                or row.get('data_quality') != 'scraped_inferred'
                or row.get('scrape_script') != 'tour_stealth_scraper.py'
                or str(row.get('source_url') or '').rstrip('/') != source_url.rstrip('/')
                or row.get('event_number') is not None
                or str(row.get('stop_end_date') or '')[:10] != stop.get('end')):
            continue
        matches.append((row, stop))
    return matches


def refresh_stop_provenance(code: str, row: dict, stop: dict, source_url: str,
                            html_hash: str, scraped_at: str) -> bool:
    """CAS the observed source preimage and require exact persisted readback.

    A lost response remains unconfirmed. A later scrape rereads the durable
    preimage and refreshes the same ID, never inserts a duplicate or retries an
    unknown write blindly. Dates and public identity are deliberately omitted.
    """
    if not refreshable_stop_matches([row], [stop], source_url):
        return False
    proof = build_stop_row(code, stop, source_url, html_hash, scraped_at)
    patch = {key: proof[key] for key in (
        'scrape_url', 'scrape_html_hash', 'scrape_timestamp', 'scrape_script',
        'notes',
    )}
    return cas_stop_patch(code, row, patch)


def reactivate_stop_from_preimage(code: str, row: dict, stop: dict,
                                 source_url: str, html_hash: str,
                                 scraped_at: str) -> bool:
    """Restore only the still-owned stale preimage, never a concurrent edit."""
    if not reactivatable_stop_matches([row], [stop], source_url):
        return False
    return cas_stop_patch(code, row, build_stop_row(
        code, stop, source_url, html_hash, scraped_at,
    ))


def cas_stop_patch(code: str, row: dict, patch: dict) -> bool:
    """Guard public identity, ownership and provenance; confirm exact readback."""
    expected = {key: row.get(key) for key in (
        'id', 'stop_name', 'start_date', 'stop_start_date', 'stop_end_date', 'data_quality',
        'scrape_script', 'source_url', 'scrape_timestamp', 'scrape_html_hash',
        'event_number', 'notes', 'event_name', 'stop_venue', 'stop_city', 'stop_state',
    )}
    expected['tour_code'] = code
    filt = '&'.join(
        f'{key}=is.null' if value is None else
        f'{key}=eq.{urllib.parse.quote(str(value), safe="")}'
        for key, value in expected.items()
    )
    req = urllib.request.Request(
        f'{SUPABASE_URL}/rest/v1/tour_stop_events?{filt}',
        data=json.dumps(patch).encode(), method='PATCH', headers=SB_PATCH_HDRS,
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            returned = json.loads(response.read() or b'[]')
        if not isinstance(returned, list) or len(returned) != 1:
            return False
        actual = returned[0]
        if not isinstance(actual, dict) or str(actual.get('id')) != str(row['id']):
            return False
        if any(actual.get(key) != value for key, value in expected.items() if key not in patch):
            return False
        for key, value in patch.items():
            if key == 'scrape_timestamp':
                if datetime.fromisoformat(str(actual.get(key)).replace('Z', '+00:00')) != datetime.fromisoformat(value.replace('Z', '+00:00')):
                    return False
            elif actual.get(key) != value:
                return False
        return True
    except Exception as exc:
        log(f'  [CAS ERR] tour_stop_events: {type(exc).__name__}')
        return False


def verify_html(html: str) -> bool:
    if not html or len(html) < 1000:
        return False
    # Public event sites load reCAPTCHA for contact forms and signup widgets.
    # A script URL is not an access challenge. Qualify visible schedule text,
    # while keeping actual human-verification/interstitial responses rejected.
    visible = re.sub(r'<!--.*?-->|<(?:script|style|noscript)\b[^>]*>.*?</(?:script|style|noscript)>',
                     ' ', html, flags=re.I | re.S)
    low = normalize_stop_name(visible).lower()
    challenge_title = any(re.search(r'\b(?:captcha|access denied|attention required|'
                                    r'just a moment|security check)\b', normalize_stop_name(title), re.I)
                          for title in re.findall(r'<title\b[^>]*>(.*?)</title>', visible, re.I | re.S))
    if challenge_title or re.search(r'\b(?:access denied|just a moment|checking your browser|'
                 r'verify (?:that )?you are human|security verification|'
                 r'please complete (?:the )?captcha|enable javascript and cookies)\b', low):
        return False
    return sum(1 for k in ("poker", "tournament", "buy-in", "event", "schedule",
                           "main event") if k in low) >= 2


# ── Tour registry ─────────────────────────────────────────────────────────────
BUILTIN_TOURS = [
    ("WSOPC", "WSOP Circuit", "https://www.wsop.com/schedule/"),
    ("WSOP", "World Series of Poker", "https://www.wsop.com/schedule/"),
    ("WPT", "World Poker Tour", "https://www.worldpokertour.com/event/schedule"),
    ("WPTPRIME", "WPT Prime", "https://www.worldpokertour.com/event/schedule"),
    ("MSPT", "Mid-States Poker Tour", "https://msptpoker.com/"),
    ("RGPS", "RunGood Poker Series", "https://www.rungood.com/pages/events"),
    ("PGT", "PokerGO Tour", "https://www.pgt.com/schedule"),
    ("GCPT", "Gulf Coast Poker Tour", "https://gulfcoastpoker.net/schedule/"),
    ("LIPS", "Ladies International Poker Series", "https://lipstour.com/schedule/"),
    ("ROUGHRIDER", "Roughrider Poker Tour", "https://roughriderpokertour.com/upcoming-events/"),
    ("PAT", "PokerAtlas Tour", "https://pokeratlastour.com/schedule"),
    ("SEMINOLE", "Seminole Hard Rock Poker", "https://www.seminolehardrockpokeropen.com/"),
    ("VENETIAN", "Venetian DeepStack", "https://www.venetianlasvegas.com/resort/casino/poker/deepstack-extravaganza-poker-tournament.html"),
    ("BORGATA", "Borgata Poker Series", "https://borgata.mgmresorts.com/en/casino/poker.html"),
    ("WYNN", "Wynn Poker Series", "https://www.wynnlasvegas.com/casino/poker"),
    ("TCH", "Texas Card House Series", "https://trailblazer.texascardhouse.com/"),
    ("AUPT", "Ante Up Poker Tour", "https://anteupmagazine.com/where-to-play/tour/"),
    ("BPO", "Bar Poker Open", "https://barpokeropen.com/championship"),
    ("CLUBWPTG", "ClubWPT Gold Live Events", "https://www.worldpokertour.com/event/schedule"),
    ("CPT", "Celebrity Poker Tour", "https://celebritypokertour.com/"),
    ("EASTERNPT", "Eastern Poker Tour", "https://www.easternpokertour.com/_p/player/blog/id%3D1"),
    ("MONEYMAKER", "Moneymaker Tour", "https://moneymakerpt.com/full-schedule/"),
    ("PSOPEN", "PokerStars Open USA", "https://www.pokerstarslive.com/pokerstarsopen/"),
    ("WTP", "World Tavern Poker", "https://www.worldtavernpoker.com/"),
    ("LSPS", "Lone Star Poker Series", "https://www.lonestarpokerseries.com/"),
    ("CCPS", "Champions Club Poker Series", "https://www.championsclubtexas.com/"),
    ("PSPS", "Prime Social Poker Series", "https://www.primesocialtx.com/"),
    ("DPT", "Dakota Poker Tour", "https://www.pokeratlas.com/poker-tournaments"),
]


def select_schedule_url(code: str, url: str) -> str:
    """Repair only the observed retired registry values, never newer URLs."""
    obsolete = {'WPT': 'https://www.worldpokertour.com/schedule/',
                'WPTPRIME': 'https://www.worldpokertour.com/tours/',
                'CLUBWPTG': 'https://www.worldpokertour.com/article/everything-you-need-to-know-about-the-clubwpt-gold-5m-freeroll/'}
    if code == 'EASTERNPT' and url.rstrip('/') == 'https://www.easternpokertour.com':
        return 'https://www.easternpokertour.com/_p/player/blog/id%3D1'
    if url == obsolete.get(code):
        return 'https://www.worldpokertour.com/event/schedule'
    # wsop.com retired /tournaments/ and /circuit/; both now redirect to the
    # one schedule page the WSOP and WSOPC parsers read.
    if code in {'WSOP', 'WSOPC'} and url.rstrip('/') in {
            'https://www.wsop.com/tournaments', 'https://www.wsop.com/circuit'}:
        return 'https://www.wsop.com/schedule/'
    # A stored address moves only to a page its parser has been shown to read
    # (2026-12-24). #3993 moved three finished 2026 season pages to "evergreen"
    # addresses that nobody had read: RunGood's /pages/schedule is a 404, and the
    # Seminole and World Tavern home pages carry no schedule rows. On the first
    # run of a release with those moves (a508a1ca, 2026-12-24 14:57Z) Seminole
    # and World Tavern went from "between seasons" to errors and RunGood stayed
    # one. The stored addresses stay; a finished season on them is recognised by
    # season_ended_on_known_page, and a season page linked from it is read by
    # season_page_links. RunGood's next season is published on /pages/events in
    # a different layout (a table per month: Dates, Venue, Series / Schedule, no
    # location column). On 2026-12-24 that site answered a plain read of it with
    # a connection check, so no parser has been proven on the real page and the
    # address stays where it is.
    return url


def load_tours() -> list:
    rows = sb_get("tour_source_registry",
                  "?select=tour_code,tour_name,schedule_url,official_website,scrape_method"
                  "&is_active=eq.true")
    if rows is None:
        log("  [REGISTRY] tour_source_registry unreadable; refusing stale fallback sources")
        return []
    tours = []
    seen_codes = set()
    manual = []
    for r in rows or []:
        url = r.get("schedule_url") or r.get("official_website")
        code = str(r.get("tour_code") or "").strip().upper()
        if str(r.get("scrape_method") or "").strip().lower() == "manual":
            # The tour stays listed, but its official site publishes no
            # dated stop schedule this collector can certify (reason in the
            # registry notes). Scraping it would only fail every run.
            if code:
                manual.append(code)
            continue
        if code and url and code not in seen_codes:
            tours.append((code, r.get("tour_name") or code, select_schedule_url(code, url)))
            seen_codes.add(code)
    if manual:
        log(f"  [REGISTRY] {len(manual)} manual source(s) not scraped: {', '.join(sorted(manual))}")
    if rows and not tours:
        log("  [REGISTRY] every active registry source is manual; nothing to scrape")
        return []
    if tours:
        # The database registry is authoritative. Mixing its current URLs with
        # the builtin fallback used to scrape duplicate tour families under
        # different codes and retry retired URLs in the same run.
        return tours
    log("  [REGISTRY] tour_source_registry is confirmed empty - using builtin list")
    return list(BUILTIN_TOURS)


def write_heartbeat(**kw):
    hb = {"daemon": "tour-stealth-scraper", "pid": os.getpid(),
          **_runtime_identity(),
          "timestamp": datetime.now(timezone.utc).isoformat(), **kw}
    try:
        tmp = HEARTBEAT.with_suffix(f".{os.getpid()}.tmp")
        tmp.write_text(json.dumps(hb, indent=2))
        os.replace(tmp, HEARTBEAT)
    except OSError:
        pass


TOUR_RUNTIME_ALERT_SOURCE = "local.tour-scraper-runtime"
LAYOUT_DRIFT_CONSECUTIVE_ERRORS = 2
SERIES_KEYWORDS_RE = re.compile(
    r"\b(poker\s+open|deep\s*stack|championship|circuit|main\s+event|poker\s+series|poker\s+tour)\b",
    re.IGNORECASE,
)


def extract_pending_unlinked_cards(parser_notes: list) -> list:
    """Extract announced yearless/unlinked cards reported by tour parsers (e.g. Borgata Winter Poker Open)."""
    pending = []
    for note in parser_notes or []:
        text = str(note or "")
        low = text.lower()
        if ("yearless" in low or "no pdf" in low or "unlinked" in low
                or "not published yet" in low):
            pending.append(text[:160])
    return pending


def detect_layout_drift(valid_page: bool, stops: list, html: str, prior_error_count: int) -> bool:
    """Flag early layout drift when a valid poker page returns 0 stops on 2+ consecutive runs."""
    if not valid_page or stops:
        return False
    if int(prior_error_count or 0) + 1 < LAYOUT_DRIFT_CONSECUTIVE_ERRORS:
        return False
    return bool(SERIES_KEYWORDS_RE.search(html or ""))


def load_tour_health_map() -> dict:
    """Read current scrape_status, error_count, and scrape_selectors per tour_code."""
    rows = sb_get(
        "tour_source_registry",
        "?select=tour_code,scrape_status,error_count,scrape_selectors&is_active=eq.true",
    )
    out = {}
    for r in rows or []:
        code = str(r.get("tour_code") or "").strip().upper()
        if code:
            out[code] = {
                "scrape_status": str(r.get("scrape_status") or "").strip().lower(),
                "error_count": int(r.get("error_count") or 0),
                "scrape_selectors": r.get("scrape_selectors") if isinstance(r.get("scrape_selectors"), dict) else {},
            }
    return out


def sync_tour_source_alerts(
    code: str,
    status: str,
    prior_status: str,
    prior_error_count: int,
    layout_drift: bool,
    detail: dict,
    now_iso: str,
    *,
    selectors: dict = None,
    supabase_url: str = "",
    service_key: str = "",
    opener=None,
) -> list:
    """Emit firing or :resolved local-runtime operational alerts with episode-scoped keys.

    Episode-scoped keys prevent a historical :resolved row from Outage #1 from
    colliding with Outage #2 under the operational inbox's immutable
    ON CONFLICT (source, event_key) payload semantics.
    """
    url = supabase_url or SUPABASE_URL
    key = service_key or SUPABASE_KEY
    if not url or not key:
        return []
    import operational_alerts
    emitted = []
    existing_stale = str((selectors or {}).get("active_stale_event_key") or "").strip()
    existing_drift = str((selectors or {}).get("active_drift_event_key") or "").strip()
    if status == "error":
        stale_key = existing_stale or f"tour-source-stale:{code}:{now_iso}"
        payload = {"tour_code": code, "consecutive_errors": int(prior_error_count or 0) + 1, **dict(detail or {})}
        operational_alerts.record_local_runtime_alert(
            TOUR_RUNTIME_ALERT_SOURCE, stale_key, "DailyDigest.tour_sources_stale",
            "warning", payload, url, key, opener=opener,
        )
        emitted.append(("firing", stale_key))
        if selectors is not None:
            selectors["active_stale_event_key"] = stale_key
        if layout_drift:
            drift_key = existing_drift or f"tour-layout-drift:{code}:{now_iso}"
            operational_alerts.record_local_runtime_alert(
                TOUR_RUNTIME_ALERT_SOURCE, drift_key, "TourLayoutDriftSuspected",
                "warning", payload, url, key, opener=opener,
            )
            emitted.append(("firing", drift_key))
            if selectors is not None:
                selectors["active_drift_event_key"] = drift_key
    elif status in {"active", "pending"} and (
        existing_stale or existing_drift or prior_status == "error" or int(prior_error_count or 0) > 0
    ):
        payload = {"tour_code": code, "scrape_status": status, **dict(detail or {})}
        stale_key = existing_stale or f"tour-source-stale:{code}"
        operational_alerts.resolve_local_runtime_alert(
            TOUR_RUNTIME_ALERT_SOURCE, stale_key, "DailyDigest.tour_sources_stale",
            now_iso, payload, url, key, opener=opener,
        )
        emitted.append(("resolved", stale_key + ":resolved"))
        if selectors is not None:
            selectors.pop("active_stale_event_key", None)
        if existing_drift or int(prior_error_count or 0) >= LAYOUT_DRIFT_CONSECUTIVE_ERRORS:
            drift_key = existing_drift or f"tour-layout-drift:{code}"
            operational_alerts.resolve_local_runtime_alert(
                TOUR_RUNTIME_ALERT_SOURCE, drift_key, "TourLayoutDriftSuspected",
                now_iso, payload, url, key, opener=opener,
            )
            emitted.append(("resolved", drift_key + ":resolved"))
            if selectors is not None:
                selectors.pop("active_drift_event_key", None)
    return emitted


def update_tour_registry_diagnostics(
    code: str,
    error_count: int,
    last_error: str = None,
    scrape_selectors: dict = None,
) -> bool:
    """Persist non-blocking diagnostic telemetry (error_count, last_error, pending cards)."""
    filt = f"tour_code=eq.{urllib.parse.quote(code)}"
    body = {"error_count": int(error_count), "last_error": last_error}
    if scrape_selectors is not None:
        body["scrape_selectors"] = scrape_selectors
    return sb_patch("tour_source_registry", filt, body)


def update_tour_registry(code: str, checked_at: str, status: str,
                         events_count: int) -> bool:
    """Persist registry health without stamping success before it is proven."""
    filt = f"tour_code=eq.{urllib.parse.quote(code)}"
    if not sb_patch(
        "tour_source_registry", filt,
        {
            "last_checked_at": checked_at,
            "scrape_status": status,
            "events_count": events_count,
        },
    ):
        return False
    if status != "active":
        return True
    if sb_patch(
        "tour_source_registry", filt,
        {"last_successful_scrape": checked_at},
    ):
        return True

    # The response to the success timestamp write may have been lost after the
    # database applied it. Clear only this run's exact timestamp, then make the
    # registry status fail closed. These are compensating, non-destructive
    # updates; a prior known-good last_successful value is preserved.
    encoded_time = urllib.parse.quote(checked_at, safe="")
    sb_patch(
        "tour_source_registry",
        f"{filt}&last_successful_scrape=eq.{encoded_time}",
        {"last_successful_scrape": None, "scrape_status": "error"},
    )
    sb_patch(
        "tour_source_registry", filt, {"scrape_status": "error"},
    )
    return False


def persist_tour_stops(code: str, stops: list, source_url: str, hhash: str,
                       now_iso: str) -> tuple:
    """Write one source page's stops: (attempted, written, rejected, source_errors, write_errors)."""
    attempted = written = rejected = source_errors = write_errors = 0
    existing_rows = sb_get(
        "tour_stop_events",
        f"?select=id,stop_name,stop_start_date,stop_end_date,start_date,"
        f"data_quality,scrape_script,source_url,scrape_timestamp,"
        f"scrape_html_hash,event_number,notes,event_name,stop_venue,"
        f"stop_city,stop_state&tour_code=eq."
        f"{urllib.parse.quote(code)}",
    )
    if existing_rows is None:
        attempted = len(stops)
        rejected = len(stops)
        source_errors += 1
        write_errors += 1
        log("    identity read failed; refusing duplicate-prone writes")
    else:
        effective_source_url = source_url
        existing = {tour_stop_identity(row) for row in existing_rows}
        fresh = [s for s in stops if tour_stop_identity({
            "stop_name": s["stop_name"], "stop_start_date": s["start"],
        }) not in existing]
        reactivations = reactivatable_stop_matches(
            existing_rows, stops, effective_source_url,
        )
        refreshes = refreshable_stop_matches(
            existing_rows, stops, effective_source_url,
        )
        servable = {tour_stop_identity(row) for row in existing_rows
                    if row.get('data_quality') in {
                        'scraped_verified', 'scraped_inferred', 'manual_research',
                    }}
        restoring = {tour_stop_identity(row) for row, _stop in reactivations}
        blocked = sum(1 for stop in stops
                      if (identity := tour_stop_identity({
                          'stop_name': stop['stop_name'],
                          'stop_start_date': stop['start'],
                      })) in existing and identity not in servable
                      and identity not in restoring)
        if blocked:
            log(f"    {blocked} source identities have only unowned/unservable "
                "history; preserving those records and failing closed")
        # A curated (manual_research) row with the same dates is the
        # same stop under an editorial name; an inferred copy would
        # only show the stop twice.
        curated_spans = curated_stop_spans(existing_rows)
        corroborated = [s for s in fresh if (s['start'], s['end']) in curated_spans]
        if corroborated:
            fresh = [s for s in fresh if (s['start'], s['end']) not in curated_spans]
            log(f"    {len(corroborated)} stop(s) already curated under the same dates; "
                "not duplicated")
        rows = [
            build_stop_row(code, s, effective_source_url, hhash, now_iso)
            for s in fresh
        ]
        attempted = len(rows) + len(reactivations) + len(refreshes) + blocked
        written = sb_insert("tour_stop_events", rows)
        for stale_row, current_stop in reactivations:
            if reactivate_stop_from_preimage(
                code, stale_row, current_stop,
                effective_source_url, hhash, now_iso,
            ):
                written += 1
        for observed_row, current_stop in refreshes:
            if refresh_stop_provenance(
                code, observed_row, current_stop,
                effective_source_url, hhash, now_iso,
            ):
                written += 1
        rejected = attempted - written
        log(f"    {written}/{attempted} new, reactivated or refreshed row(s) confirmed "
            f"({len(stops) - len(fresh) - len(reactivations) - len(refreshes)} other exact "
            "name/date identities already present)")
        if rejected:
            source_errors += 1
            write_errors += 1
        else:
            retire_ids = retirable_stop_ids(
                existing_rows, stops, source_url,
            )
            if retire_ids:
                retire_set = set(retire_ids)
                retired = sum(cas_stop_patch(code, row, {"data_quality": "stale"})
                              for row in existing_rows
                              if str(row.get("id")) in retire_set)
                if retired == len(retire_ids):
                    log(
                        f"    retired {len(retire_ids)} inferred stop(s) "
                        "no longer present on the complete source page"
                    )
                else:
                    log(f"    {retired}/{len(retire_ids)} retirements confirmed; "
                        "changed owners preserved, no blind retry")
                    source_errors += 1
                    write_errors += 1
    return attempted, written, rejected, source_errors, write_errors


# ── Main ──────────────────────────────────────────────────────────────────────
def main():
    global CURRENT_SESSION
    ap = argparse.ArgumentParser(description="Stealth tour schedule scraper")
    ap.add_argument("--tour", default="", help="Single tour code (e.g. WSOPC)")
    ap.add_argument("--dry-run", action="store_true", help="No DB writes")
    args = ap.parse_args()

    if not SUPABASE_KEY:
        log("FATAL: SUPABASE_SERVICE_ROLE_KEY is missing; refusing an unverifiable run")
        raise SystemExit(2)

    tours = load_tours()
    prior_health = {} if args.dry_run else load_tour_health_map()
    if args.tour:
        tours = [t for t in tours if t[0] == args.tour.upper()]
    if not tours:
        log("FATAL: no matching active tour sources")
        raise SystemExit(2)
    log("=" * 70)
    log(f"TOUR STEALTH SCRAPER - {len(tours)} tours, Scrapling StealthySession + camoufox")
    log(f"  DB writes: {'DRY RUN' if args.dry_run else 'LIVE'}")
    log("=" * 70)

    session = create_session()
    total_stops = total_attempted = total_written = total_rejected = tours_ok = 0
    source_errors = 0
    # Database reads/writes this run could not complete (2026-11-20): the
    # runtime's own failures, unlike a tour site that failed to verify or parse.
    write_errors = 0
    write_heartbeat(
        status="running", run_status="progress", tours_done=0, stops_found=0,
        records_attempted=0, records_written=0, records_rejected=0, errors=0,
    )

    for i, (code, name, url) in enumerate(tours):
        tour_errors_before = source_errors
        if CURRENT_SESSION is not None and CURRENT_SESSION is not session:
            session = CURRENT_SESSION
        if i > 0 and i % 6 == 0:
            log(f"  Session recycle at tour #{i}")
            try:
                session.close()
            except Exception:
                pass
            session = create_session()

        log(f"[{i + 1}/{len(tours)}] {code} - {name}")
        log(f"    {url}")
        html, hhash, session, final_url = fetch_page(session, url)
        status = "error"
        found = attempted = written = rejected = 0
        now_iso = datetime.now(timezone.utc).isoformat()
        source_context_ok, source_context_reason = tour_page_identity(
            code, name, url, final_url, html,
        )
        valid_page = verify_html(html) and source_context_ok
        parser_notes: list = []
        stops = (extract_stops(html, final_url or url, tour_code=code, diagnostics=parser_notes)
                 if valid_page else [])
        wynn_pending = False
        if not stops and code in WYNN_CHAMPIONSHIPS:
            venue_html, _, session, venue_url = fetch_page(session, WYNN_POKER_PAGE)
            if venue_url.rstrip('/') == WYNN_POKER_PAGE and verify_html(venue_html):
                today_utc = datetime.now(timezone.utc).date()
                (venue_stops, pdf_url, schedule_hash), ended = verified_wynn_sources(code, venue_html, today_utc)
                if venue_stops:
                    stops, final_url, hhash = venue_stops, pdf_url, schedule_hash
                elif ended and unread_wpt_domestic_listing(code, html, ended):
                    parser_notes.append(f'{UNREAD_SCHEDULE}: unparsed domestic WPT listing')
                elif ended:
                    known = held_wynn_championship(code, ended, today_utc)
                    if known is None:
                        write_errors += 1
                    elif known:
                        wynn_pending = True
                        final_url = ended[1]
                        log(f"    {code}: schedule and independent host terms confirm the held stop ended "
                            f"{ended[0][0]['end']}. Awaiting new domestic dates.")
        batches = [(stops, final_url or url, hhash)] if stops else []
        if valid_page and code in SEASON_PAGE_CODES:
            for season_url in season_page_links(html, final_url or url):
                time.sleep(2)
                season_html, season_hash, session, season_final = fetch_page(session, season_url)
                same_tour, _reason = tour_page_identity(code, name, season_url, season_final, season_html)
                season_stops = (extract_stops(season_html, season_final, tour_code=code)
                                if same_tour and verify_html(season_html) else [])
                log(f"    season page {season_url}: {len(season_stops)} current stop(s)")
                if season_stops:
                    batches.append((season_stops, season_final, season_hash))
            stops = [stop for batch, _page, _hash in batches for stop in batch]
        if stops and not args.dry_run:
            add_venue_record_locations(code, stops)
        if valid_page or stops or wynn_pending:
            found = len(stops)
            total_stops += found
            log(f"    {found} stop candidate(s)")
            for note in parser_notes:
                if note.startswith(UNREAD_SCHEDULE):
                    log(f"    {note}")
            for stop in stops:
                log(
                    f"      candidate: {stop['stop_name']} | "
                    f"{stop['start']} to {stop['end']}"
                )
            dates_pending = wynn_pending or not stops and ante_up_finale_dates_pending(
                code, final_url or url, html, datetime.now(timezone.utc).date(),
            )
            if not dates_pending and not stops and not args.dry_run:
                today_utc = datetime.now(timezone.utc).date()
                page_stops = extract_stops(
                    html, final_url or url, date(today_utc.year - 1, 1, 1), code,
                ) if valid_page else []
                stored_rows = sb_get(
                    "tour_stop_events",
                    f"?select=stop_name,stop_start_date,stop_end_date,start_date,"
                    f"data_quality,source_url"
                    f"&tour_code=eq.{urllib.parse.quote(code)}",
                ) if page_stops else []
                if stored_rows is None:
                    write_errors += 1
                dates_pending = season_ended_on_known_page(
                    page_stops, stored_rows, final_url or url, today_utc,
                    code, parser_notes,
                )
                unread = ([note for note in parser_notes if note.startswith(UNREAD_SCHEDULE)]
                          + [f'{UNREAD_SCHEDULE}: {link}' for link in next_season_links(
                              html, final_url or url, page_stops)])
                if dates_pending and unread:
                    dates_pending = False
                    parser_notes[:] = unread
                if dates_pending:
                    log("    every stop on the source page has ended and is already held; "
                        "between seasons, next dates not yet published")
            if dates_pending:
                log("    Published dates have ended. New dates pending.")
            elif not stops:
                source_errors += 1
                log(
                    f"    ERROR: {code} parser returned 0 stops from a page that passed the "
                    f"identity check ({len(html or '')} bytes from {final_url or url}): "
                    f"{'; '.join(parser_notes[:8]) or 'no recognisable dated schedule rows'}"
                )
                log(
                    "    parser returned no source-owned stop rows; treating "
                    "this as an unresolved source, not a successful empty schedule"
                )
            elif not args.dry_run:
                for page_stops_now, page_url, page_hash in batches:
                    outcome = persist_tour_stops(code, page_stops_now, page_url, page_hash, now_iso)
                    attempted += outcome[0]
                    written += outcome[1]
                    rejected += outcome[2]
                    source_errors += outcome[3]
                    write_errors += outcome[4]
            total_attempted += attempted
            total_written += written
            total_rejected += rejected
            # Registry CHECK vocabulary is pending/active/stale/error/manual/defunct.
            # "complete"/"no_data" violated it (23514) and EVERY telemetry PATCH
            # failed silently since the registry was created -- which is why all
            # rows still said "pending" while stops were being written.
            status = "error" if (
                not found or rejected or source_errors > tour_errors_before
            ) else "active"
            if dates_pending:
                status = "pending"
            if status in {"active", "pending"}:
                tours_ok += 1
        else:
            source_errors += 1
            if html and not source_context_ok:
                log(
                    f"    verification failed ({source_context_reason}): "
                    f"{url} -> {final_url}"
                )
            else:
                log("    verification failed (empty/blocked/non-poker page)")

        if not args.dry_run:
            # tour_source_registry is the authoritative registry loaded above.
            # The older tour_scrape_registry contains a different 13-code seed
            # and silently matched no row for half of the active tour catalog.
            prior = prior_health.get(code, {})
            prior_status = prior.get("scrape_status", "")
            prior_err_cnt = int(prior.get("error_count", 0))
            pending_cards = extract_pending_unlinked_cards(parser_notes)
            layout_drift = detect_layout_drift(valid_page, stops, html, prior_err_cnt)
            next_err_cnt = 0 if status in {"active", "pending"} else prior_err_cnt + 1
            err_summary = None
            if status == "error":
                prefix = "layout_drift_suspected: " if layout_drift else ""
                err_summary = (prefix + source_error_reason(
                    valid_page, source_context_ok, source_context_reason, parser_notes))[:400]
            selectors = dict(prior.get("scrape_selectors") or {})
            if pending_cards:
                selectors["pending_unlinked_cards"] = pending_cards
                selectors["pending_unlinked_observed_at"] = now_iso
            elif "pending_unlinked_cards" in selectors:
                selectors.pop("pending_unlinked_cards", None)
                selectors.pop("pending_unlinked_observed_at", None)
            if not update_tour_registry(code, now_iso, status, found):
                source_errors += 1
                write_errors += 1
            else:
                try:
                    sync_tour_source_alerts(
                        code, status, prior_status, prior_err_cnt, layout_drift,
                        {"url": final_url or url, "events_count": found, "last_error": err_summary,
                         "pending_unlinked_cards": pending_cards},
                        now_iso,
                        selectors=selectors,
                    )
                except Exception as exc:
                    log(f"    [ALERT] runtime alert sync failed for {code}: {exc}")
                try:
                    prior_selectors = prior.get("scrape_selectors") or {}
                    selectors_changed = selectors != prior_selectors
                    if not update_tour_registry_diagnostics(
                        code, next_err_cnt, err_summary,
                        selectors if selectors_changed else None,
                    ):
                        log(f"    [DIAG] diagnostic registry patch returned false for {code}")
                except Exception as exc:
                    log(f"    [DIAG] diagnostic registry patch failed for {code}: {exc}")
        heartbeat_status = "degraded" if source_errors else "running"
        write_heartbeat(status=heartbeat_status, tours_done=i + 1, stops_found=total_stops,
                        records_attempted=total_attempted, records_written=total_written,
                        records_rejected=total_rejected, errors=source_errors,
                        run_status="progress")
        time.sleep(4)

    try:
        session.close()
    except Exception:
        pass
    final_status = "degraded" if (
        source_errors or total_rejected or tours_ok != len(tours)
    ) else "idle"
    final_run_status = (
        "success" if final_status == "idle"
        else "partial" if tours_ok > 0
        else "failed"
    )
    write_heartbeat(status=final_status, tours_done=len(tours), stops_found=total_stops,
                    records_attempted=total_attempted, records_written=total_written,
                    records_saved=total_written,
                    records_rejected=total_rejected, errors=source_errors,
                    run_status=final_run_status)
    if SUPABASE_KEY and not args.dry_run:
        try:
            failed_sites_count = max(0, int(source_errors - write_errors))
            reason_parts = []
            if failed_sites_count > 0:
                reason_parts.append(f"third_party_source_errors:{failed_sites_count}")
            if write_errors > 0:
                reason_parts.append(f"own_faults:{int(write_errors)}")
            tour_outcome = classify_persisted_run(
                attempted=max(0, int(total_attempted)),
                persisted=max(0, int(total_written)),
                rejected=max(0, int(total_rejected)),
                errors=max(0, int(write_errors)),
                valid_empty=(total_attempted == 0 and write_errors == 0 and tours_ok > 0),
                status_reason=";".join(reason_parts) or (
                    "tour_schedules_current_no_new_stops" if total_attempted == 0 and write_errors == 0 and tours_ok > 0 else None
                ),
            )
            metric_payload = {
                "source": "tour-scraper",
                "cycle_start": datetime.now(timezone.utc).isoformat(),
                "duration_seconds": 0,
                "venues_scraped": len(tours),
                "venues_with_data": tours_ok,
                **tour_outcome,
            }
            mreq = urllib.request.Request(
                f"{SUPABASE_URL}/rest/v1/scraper_metrics",
                data=json.dumps(metric_payload).encode(),
                method="POST",
                headers={**SB_HDRS, "Prefer": "return=minimal"},
            )
            with urllib.request.urlopen(mreq, timeout=10):
                pass
        except Exception as metric_err:
            log(f"  [METRICS WARN] tour-scraper metric write failed: {str(metric_err)[:120]}")
    log("=" * 70)
    log(f"DONE - {tours_ok}/{len(tours)} tours fetched, {total_stops} stops found, "
        f"{total_written}/{total_attempted} persisted rows confirmed, "
        f"{total_rejected} rejected, {source_errors} source/write errors")
    log("=" * 70)
    # Non-zero exit only for a failure of the run itself (run_exit_code). A tour
    # site that failed is that tour's 'error' row and this run's 'partial'.
    failed_sites = source_errors - write_errors
    if failed_sites:
        log(f"{failed_sites} tour site(s) failed to verify or parse; recorded per tour "
            "in tour_source_registry, not a runtime failure")
    if run_exit_code(tours_ok, total_rejected, write_errors):
        sys.exit(1)


if __name__ == "__main__":
    from supervised_runtime import watch_supervisor
    watch_supervisor()
    main()
