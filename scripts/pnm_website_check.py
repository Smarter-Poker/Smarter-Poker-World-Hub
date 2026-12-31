"""Check the websites saved on listed poker rooms, a seventh of them each day.

A club's site can be sold, parked or hacked after we link it. On 2026-12-30 one
listed club's site was sending players to a foreign gambling site and another was
for sale; only a one-time sweep found them. A link is removed only when the page
itself proves one of those two things on two separate reads. Anything else, a
site that is down or slow included, is left alone.
"""
import json
import re
import ssl
import time
import urllib.error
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
    r"\bdomain (?:is )?(?:for sale|parked)\b|\bhugedomains\b|\bthe domain [\w.-]+ is for sale\b", re.I)


def headline(page: str) -> str:
    """The page's title and descriptions, which is what it says it is."""
    text = str(page or "")
    parts = re.findall(r"<title[^>]*>(.*?)</title>", text, re.I | re.S)
    for tag in re.findall(r"<meta\b[^>]*>", text, re.I):
        if re.search(r"""(?:name|property)\s*=\s*["'](?:og:|twitter:)?(?:title|description)["']""", tag, re.I):
            parts += re.findall(r"""content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'""", tag, re.I)[0:1]
    return re.sub(r"\s+", " ", " ".join(" ".join(p) if isinstance(p, tuple) else p for p in parts)).strip()


def hazard(page: str) -> str | None:
    """'gambling_spam', 'for_sale' or None. Only the page's own claim counts."""
    said = headline(page)
    if len(set(m.group(0).lower() for m in FOREIGN_GAMBLING.finditer(said))) >= 1 and not re.search(r"\bpoker\b", said, re.I):
        return "gambling_spam"
    body = re.sub(r"(?is)<(script|style)\b.*?</\1>|<[^>]+>", " ", str(page or ""))
    # A sale notice is a short page about the address, not a line in a long one.
    if FOR_SALE.search(said) or (len(body.split()) < 400 and FOR_SALE.search(body)):
        return "for_sale"
    return None


def due(rows: list, today) -> list:
    return [r for r in rows if r.get("website") and int(r["id"]) % DAYS == today.toordinal() % DAYS]


def fetch(url: str) -> str:
    """The page, or '' for any failure. A failure is never a finding."""
    if not re.match(r"https?://", str(url or ""), re.I):
        return ""
    try:
        request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html"})
        with urllib.request.urlopen(request, timeout=12, context=ssl.create_default_context()) as response:
            if response.status != 200 or "html" not in response.headers.get("Content-Type", ""):
                return ""
            charset = response.headers.get_content_charset() or "utf-8"
            return response.read(MAX_BYTES).decode(charset, "ignore")
    except (urllib.error.URLError, OSError, ValueError, LookupError):
        return ""


def check(rows: list, today, remove, log, read=fetch, pause=time.sleep) -> dict:
    """Read today's share and remove a proven hazard. Returns the counts."""
    counts = {"due": 0, "read": 0, "removed": 0}
    for row in due(rows, today):
        counts["due"] += 1
        page = read(row["website"])
        counts["read"] += bool(page)
        found = hazard(page)
        if not found:
            continue
        pause(20)
        if hazard(read(row["website"])) != found:
            continue
        log(f"  [WEBSITE] {row['name']} ({row['id']}): {found} at {row['website']}")
        counts["removed"] += bool(remove(row, found))
    return counts


def removal(row: dict, found: str) -> dict:
    """The history row that lets a person see and undo the removal."""
    why = {"gambling_spam": "now shows foreign gambling content", "for_sale": "is parked or for sale"}[found]
    return {"venue_id": row["id"], "source_url": row["website"], "confidence": 0.95,
            "reason": f"Weekly website check: the saved website {why}, on two separate reads, so the link was removed.",
            "before_record": {"website": row["website"]}, "after_record": {"website": None, "finding": found}}


if __name__ == "__main__":
    raise SystemExit(json.dumps({"error": "run by tournament-schedule-daemon.py"}))
