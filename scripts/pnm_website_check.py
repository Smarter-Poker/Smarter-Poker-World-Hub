"""Check the websites saved on listed poker rooms, a seventh of them each day.

A club's site can be sold, parked or hacked after we link it. On 2026-12-30 one
listed club's site was sending players to a foreign gambling site and another was
for sale; only a one-time sweep found them. A link is removed only when the page
itself proves one of those two things on two separate reads. Anything else, a
site that is down or slow included, is left alone.

A club also moves to a new address and leaves a redirect behind. The collector
refuses a page on an address it was not given, so on 2026-12-31 the websites of
some forty rooms were refused every night. The saved link follows the move only
when the new page names the room and shows its own phone or street address, on two
separate reads.
"""
import json
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

DAYS = 7
MAX_BYTES = 400_000
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/130.0 Safari/537.36")

# Words of the title and description only: a news page may mention either.
FOREIGN_GAMBLING = re.compile(
    r"slot\s*(?:gacor|online|777|88)|judi\s*(?:online|slot|bola)|situs\s*(?:slot|judi|togel|toto)|"
    r"\btogel\b|\bbandar(?:q|\s*togel)|\brtp\s*slot|\bmaxwin\b|オンラインカジノ|バカラ|สล็อต|บาคาร่า|娱乐城|博彩", re.I)
FOR_SALE = re.compile(
    r"\bthis (?:premium )?domain(?: name)? (?:is|may be) for sale\b|\bbuy this domain\b|"
    r"\bis parked free\b|\baccount (?:has been )?suspended\b|\bdomain (?:is )?(?:for sale|parked)\b|\bhugedomains\b|\bthe domain [\w.-]+ is for sale\b", re.I)


def headline(page: str) -> str:
    """The page's title and descriptions, which is what it says it is."""
    text = str(page or "")
    parts = re.findall(r"<title[^>]*>(.*?)</title>", text, re.I | re.S)
    for tag in re.findall(r"<meta\b[^>]*>", text, re.I):
        if re.search(r"""(?:name|property)\s*=\s*["'](?:og:|twitter:)?(?:title|description)["']""", tag, re.I):
            parts += re.findall(r"""content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'""", tag, re.I)[0:1]
    return re.sub(r"\s+", " ", " ".join(" ".join(p) if isinstance(p, tuple) else p for p in parts)).strip()


# A lapsed club address bought by an online gambling review site keeps the club's
# name on the page, so only its title gives it away.
AFFILIATE = re.compile(
    r"\b(?:best|top|legal|real[- ]money)\b[^|]{0,30}\bonline (?:poker|casinos?|gambling|slots?)\b(?: (?:sites?|rooms?|casinos?|for\b|in\b)|s\b)", re.I)


# GoDaddy's parked page is an empty page that sends the browser to /lander.
PARKED_REDIRECT = re.compile(r"""location(?:\.href)?\s*=\s*["']/lander["']""")


def hazard(page: str) -> str | None:
    """'gambling_spam', 'gambling_affiliate', 'for_sale' or None. Only the page's own claim counts."""
    said = headline(page)
    if len(str(page or "")) < 2000 and PARKED_REDIRECT.search(str(page)):
        return "for_sale"
    if AFFILIATE.search(said):
        return "gambling_affiliate"
    if len(set(m.group(0).lower() for m in FOREIGN_GAMBLING.finditer(said))) >= 1 and not re.search(r"\bpoker\b", said, re.I):
        return "gambling_spam"
    body = re.sub(r"(?is)<(script|style)\b.*?</\1>|<[^>]+>", " ", str(page or ""))
    # A sale notice is a short page about the address, not a line in a long one.
    if FOR_SALE.search(said) or (len(body.split()) < 400 and FOR_SALE.search(body)):
        return "for_sale"
    return None


# A builder's or host's own address is a stopgap: the club's domain outlives it.
BORROWED_HOST = re.compile(
    r"(?:^|\.)(?:lovable\.app|vercel\.app|netlify\.app|pages\.dev|web\.app|github\.io|herokuapp\.com|"
    r"wixsite\.com|squarespace\.com|weebly\.com|godaddysites\.com|facebook\.com|instagram\.com|linktr\.ee)$", re.I)


def host(url: str) -> str:
    try:
        name = (urllib.parse.urlsplit(str(url or "")).hostname or "").lower()
    except ValueError:
        return ""
    return name[4:] if name.startswith("www.") else name


def shows_contact(row: dict, page: str) -> bool:
    """The page carries this room's own phone number or street address."""
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", str(page or ""))).lower()
    phone = re.sub(r"\D", "", str(row.get("phone") or ""))[-10:]
    if len(phone) == 10 and re.search(r"(?<!\d)" + r"\D{0,3}".join((phone[:3], phone[3:6], phone[6:])) + r"(?!\d)", text):
        return True
    street = re.match(r"\s*(\d+[\w-]*)\s+(?:[nsew]\.?\s+)?([a-z0-9]{3,})", str(row.get("address") or ""), re.I)
    return bool(street and re.search(
        r"(?<!\w)" + re.escape(street[1].lower()) + r"\s+(?:[a-z]+\.?\s+)?" + re.escape(street[2].lower()) + r"\b", text))


def moved(row: dict, page: str, final: str, names_room) -> str | None:
    """The room's new address, or None. The new page has to be this room's."""
    new = host(final)
    if not page or not new or new == host(row["website"]) or BORROWED_HOST.search(new):
        return None
    if not shows_contact(row, page) or not names_room(row, page):
        return None
    parts = urllib.parse.urlsplit(final)
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))


def due(rows: list, today) -> list:
    return [r for r in rows if r.get("website") and int(r["id"]) % DAYS == today.toordinal() % DAYS]


def fetch(url: str) -> tuple[str, str]:
    """The page and the address it came from, or ('', '') for any failure."""
    if not re.match(r"https?://", str(url or ""), re.I):
        return "", ""
    try:
        request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html"})
        with urllib.request.urlopen(request, timeout=12, context=ssl.create_default_context()) as response:
            if response.status != 200 or "html" not in response.headers.get("Content-Type", ""):
                return "", ""
            charset = response.headers.get_content_charset() or "utf-8"
            return response.read(MAX_BYTES).decode(charset, "ignore"), response.url
    except (urllib.error.URLError, OSError, ValueError, LookupError):
        return "", ""


def check(rows: list, today, save, names_room, log, read=fetch, pause=time.sleep) -> dict:
    """Read today's share; unlink a proven hazard, follow a proven move."""
    counts = {"due": 0, "read": 0, "removed": 0, "moved": 0}

    def finding(row):
        page, final = read(row["website"])
        counts["read"] += bool(page)
        found = hazard(page)
        return ("removed", found) if found else ("moved", moved(row, page, final, names_room))

    for row in due(rows, today):
        counts["due"] += 1
        first = finding(row)
        if not first[1]:
            continue
        pause(20)
        counts["read"] -= 1  # the second read is of the same site
        if finding(row) != first:
            continue
        kind, value = first
        log(f"  [WEBSITE] {row['name']} ({row['id']}): {kind} {value}, was {row['website']}")
        counts[kind] += bool(save(row, history(row, kind, value)))
    return counts


def history(row: dict, kind: str, value: str) -> dict:
    """The history row that lets a person see and undo the change."""
    if kind == "moved":
        why = "redirects to this address, whose page names the room and shows its phone or street address"
        after = {"website": value}
    else:
        why = {"gambling_spam": "now shows foreign gambling content",
               "gambling_affiliate": "is now an online gambling review site", "for_sale": "is parked, suspended or for sale"}[value]
        after = {"website": None, "finding": value}
    return {"venue_id": row["id"], "source_url": value if kind == "moved" else row["website"], "confidence": 0.95,
            "reason": f"Weekly website check: the saved website {why}, on two separate reads.",
            "before_record": {"website": row["website"]}, "after_record": after}


if __name__ == "__main__":
    raise SystemExit(json.dumps({"error": "run by tournament-schedule-daemon.py"}))
