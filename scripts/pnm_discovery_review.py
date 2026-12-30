"""Build a private, offline review dashboard. Pass the series candidates.sqlite3
and a new .html path on the evidence volume. Never serve this from public/.
"""
import argparse
import json
import os
import re
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from html import escape
from pathlib import Path

from scraper_data_truth import US_STATE_NAME_TO_CODE

DIRECTORY = Path(__file__).resolve().parents[1] / "data/poker-venue-directory-snapshot.json"


def key(value):
    return re.sub(r"[^a-z0-9]", "", (value or "").casefold())


def evidence(url):
    # No third-party scripts, tracking images or arbitrary URLs from scraped content.
    if not re.fullmatch(r"https://(?:www\.pokeratlas\.com/(?:poker-room|poker-tournament-series)/[a-z0-9-]+/?|chipguide\.themogh\.org/cg_chip2\.php\?id=[a-zA-Z0-9]+|pokeryeti\.com/rooms/[a-z0-9-]{2,180})", url or ""):
        return ""
    return f'<a rel="noreferrer noopener" target="_blank" href="{escape(url)}">Source ↗</a>'


def read_queue(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError("Expected a regular discovery database")
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        db.execute("BEGIN")
        pending = [dict(r) for r in db.execute(
            "SELECT kind,name,city,state,room_url,source_url,first_seen,last_seen FROM candidates "
            "WHERE status='pending' ORDER BY last_seen DESC, state, city, name")]
        checks = {(r["state"], r["source"]): dict(r) for r in db.execute("SELECT * FROM directory_checks")}
    return pending, checks


def health(row, now):
    if not row:
        return "Unscanned"
    try:
        checked = datetime.fromisoformat(row["last_attempt"])
        if checked > now or now - checked > timedelta(hours=48):
            return "Overdue"
        if not row["last_success"] or datetime.fromisoformat(row["last_success"]) < checked:
            return row.get("last_error") or "Unavailable"
    except (ValueError, TypeError, KeyError):
        return "Check timestamp"
    return "Read"


def render(pending, checks, rooms, now):
    catalog = {}
    for room in rooms:
        catalog.setdefault(tuple(key(room.get(k)) for k in ("name","city","state")), []).append(room)
    cards = []
    for item in pending:
        loc = tuple(key(item[k]) for k in ("name","city","state"))
        matches = catalog.get(loc, []) if item["kind"] == "venue" else []
        kind = "Compare" if matches else ("Tour" if item["kind"] == "tour" else "Venue")
        links = " ".join(f'<a href="https://smarter.poker/hub/venues/{int(r["id"])}" rel="noreferrer" target="_blank">Listed #{int(r["id"])} ↗</a>' for r in matches)
        src = evidence(item["room_url"]) or evidence(item["source_url"])
        cards.append(f'<article data-kind="{kind}"><small>{kind} · {escape(item["state"] or "")}</small>'
                     f'<h3>{escape(item["name"])}</h3>{escape(item["city"] or "")}'
                     f'<p>First {escape(item["first_seen"][:10])} · Last {escape(item["last_seen"][:10])}</p>'
                     f'{src or "Verify source manually"} {links}</article>')
    states = sorted(set(US_STATE_NAME_TO_CODE.values()))
    good = 0
    for state in states:
        lines = []
        count = 0
        for source, label in (("pokeratlas","PokerAtlas"),("chipguide","ChipGuide"),("pokeryeti","PokerYeti")):
            row = checks.get((state,source), {})
            if source == "pokeryeti" and not row:
                continue
            status = health(row, now)
            count += status == "Read"
            last = (row.get("last_success") or "")[:16].replace("T"," ") or "never"
            retry = (row.get("retry_after") or "")[:16].replace("T"," ")
            lines.append(f'<p>{label} · <b>{escape(status)}</b><br>Last read {escape(last)}'
                         + (f'<br>Retry after {escape(retry)}' if retry else "") + '</p>')
        good += bool(count)
        kind = ["Gap","Partial","Both","All three"][count]
        cards.append(f'<article data-kind="{kind}"><small>{kind}</small><h3>{state}</h3>{"".join(lines)}</article>')
    return TEMPLATE.replace("STAMP", now.strftime("%Y-%m-%d %H:%M UTC")).replace(
        "COUNTS", f'{len(pending)} pending · {good}/{len(states)} regions with a recent successful source').replace("CARDS", "".join(cards))


TEMPLATE = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Poker Near Me · Discovery review</title>
<style>
body{margin:auto;padding:4vw;max-width:1180px;color:#edf6ff;background:radial-gradient(ellipse at top left,#13345b,transparent 42rem),#050d18;font:16px/1.5 system-ui}
small,b,a{color:#78e2ff}small{letter-spacing:.14em;text-transform:uppercase}h1,h3{margin:.3em 0}p{color:#bfd1e6;font-size:14px}
nav{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:24px 0}
input,select{background:#10243a;color:white;padding:12px;border:1px solid #39658a;border-radius:12px;font:inherit;max-width:100%}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(275px,100%),1fr));gap:15px}
article{background:linear-gradient(140deg,#172d48,#081420);padding:20px;border:1px solid #284663;border-radius:17px;box-shadow:0 8px 16px #0004;overflow-wrap:anywhere}
[data-kind=Gap] small,[data-kind=Compare] small{color:#ffc878}a{display:inline-block;padding:10px 10px 10px 0}
</style><small>Smarter.Poker · Private snapshot · STAMP</small><h1>Discovery review</h1>
<strong>COUNTS</strong><p>Times in UTC. Coverage uses the latest attempt within 48 hours. A successful read can contain zero rooms.
Compare flags matching names and towns in the directory snapshot. Confirm addresses, eligibility and current operation before publishing.</p>
<nav><input type=search aria-label="Search" placeholder="Room, city, state or status"><select aria-label="Filter"><option value="">All entries</option>
<option>Venue</option><option>Tour</option><option>Compare</option><option>Gap</option><option>Partial</option><option>Both</option><option>All three</option></select><output></output></nav>
<main>CARDS</main><script>
const query=document.querySelector('input'),menu=document.querySelector('select');
function filter(){let n=0;for(const card of document.querySelectorAll('article')){
card.hidden=Boolean(menu.value && card.dataset.kind!==menu.value)||!card.textContent.toLowerCase().includes(query.value.trim().toLowerCase());
if(!card.hidden)n++}document.querySelector('output').textContent=n+' shown'}
query.oninput=menu.onchange=filter;filter()
</script></html>"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.suffix != ".html" or Path(__file__).resolve().parents[1] in args.output.resolve().parents:
        parser.error("Select a new .html file outside the checkout")
    page = render(*read_queue(args.database), json.loads(DIRECTORY.read_text())["venues"], datetime.now(timezone.utc))
    with os.fdopen(os.open(args.output, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w", encoding="utf-8") as out:
        out.write(page)
