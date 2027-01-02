"""Dated tournament calendars that poker clubs publish on their own sites.

WHY (2026-12-30): twelve clubs were read every day and every read was logged as
a failure. The collector opened each club's page and looked for dates in the
HTML, but these clubs draw their calendar in the browser from a small public
feed (or on CardOpz, their booking system), so the page itself holds no dates.
Just Jacks had six dated tournaments published and Phoenix eighteen while our
pages said there was no schedule.

Pure parsing: no network and no database. ``read_club`` returns
``(events, complete, lists_none)``.

- ``events``: only dated, priced, public tournaments. Nothing is projected from
  a weekday or a recurring rule.
- ``complete``: every tournament the club lists was read, or is one we leave out
  on purpose (cancelled, private, past). Then, and only then, may an event we
  hold that the club no longer lists be retired: a cancelled tournament used to
  stay up for 14 days.
- ``lists_none``: the club's whole calendar answered and holds none. A short
  preview or a booking page never proves that.
"""

from __future__ import annotations

import html as html_lib
import json
import re
from datetime import date, timedelta

HORIZON_DAYS = 60

# id: name, city, state, website host, reader, feed address, page proof.
# Every address is written here. No address is ever taken from a page.
CLUBS = {
    2807: dict(name="The Reserve Poker Club", city="Toledo", state="OH", host="thereservepoker.com",
               zone="America/New_York", reader="cardopz", feed="https://thereserve.cardopz.com/",
               proof=("The Reserve", "5115 Glendale Ave, Toledo, OH 43614", "(419) 279-8830")),
    3717: dict(name="Suits Social Club", city="Brownsville", state="TX", host="suitssocialclub.app",
               zone="America/Chicago", reader="club_events",
               feed="https://suitssocialclub.app/api/club-events"),
    3720: dict(name="Just Jacks Social Club", city="Killeen", state="TX", host="justjackspoker.com",
               zone="America/Chicago", reader="event_list",
               feed="https://justjackspoker.com/api/events"),
    3733: dict(name="The Phoenix Poker Club", city="Massillon", state="OH", host="thephoenixpokerclub.com",
               zone="America/New_York", reader="cardopz", feed="https://thephoenix.cardopz.com/",
               proof=("The Phoenix Poker Club", "48 2nd Street SE, Massillon, OH 44646", "(330) 333-6767")),
    3734: dict(name="River Cities Royale Poker Club", city="South Point", state="OH", host="rivercitiesroyale.com",
               zone="America/New_York", reader="day_cells", feed="https://rivercitiesroyale.com/tournaments/",
               proof=("250 Township Rd 1013, South Point, OH 45680", "(681) 535-2350")),
    3735: dict(name="Ship It Poker Club", city="Sandusky", state="OH", host="shipitpokerclub.com",
               zone="America/New_York", reader="month_board",
               feed="https://shipitpokerclub.com/api/board?month={month}"),
    3739: dict(name="Lake Erie Poker Room", city="Elyria", state="OH", host="lakeeriepokerroom.com",
               zone="America/New_York", reader="cardopz", feed="https://lakeerie.cardopz.com/",
               proof=("Lake Erie Poker Room", "1573 West River Road N., Elyria, OH 44035", "(440) 535-2237")),
}

NOT_PUBLIC = re.compile(r"\bprivate\b|\bemployees?\b|\bstaff only\b|\binvitation only\b|\binvite only\b", re.I)
CALLED_OFF = re.compile(r"\bcancel(?:l?ed)?\b|\bpostponed\b|\brescheduled\b", re.I)
_CLOCK_12 = re.compile(r"(1[0-2]|[1-9]):([0-5]\d) ([AP]M)", re.I)
_CLOCK_24 = re.compile(r"([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?")


def club_for(venue: dict) -> dict | None:
    """The calendar for this exact, unclaimed directory row, or None."""
    club = CLUBS.get(venue.get("id"))
    if not club or any(venue.get(k) for k in ("is_claimed", "commander_enabled", "is_sandbox", "is_suppressed")):
        return None
    site = re.match(r"https?://(?:www\.)?([^/:?#]+)", str(venue.get("website") or "").lower())
    same = all(str(venue.get(k) or "").casefold() == club[k].casefold() for k in ("name", "city", "state"))
    return club if same and site and site[1] == club["host"] else None


def feed_urls(club: dict, today: date) -> list[str]:
    if "{month}" not in club["feed"]:
        return [club["feed"]]
    following = (today.replace(day=1) + timedelta(days=32)).replace(day=1)
    return [club["feed"].format(month=f"{month:%Y-%m}") for month in (today, following)]


def _copy(markup) -> str:
    return " ".join(html_lib.unescape(re.sub(r"<[^>]*>", " ", str(markup or ""))).split())


def _clock(value) -> str:
    """A feed's clock as '6:30 PM', or '' when it is not exactly a time."""
    text = str(value or "").strip()
    match = _CLOCK_12.fullmatch(text)
    if match:
        return f"{match[1]}:{match[2]} {match[3].upper()}"
    match = _CLOCK_24.fullmatch(text)
    if not match:
        return ""
    hour = int(match[1])
    return f"{hour % 12 or 12}:{match[2]} {'PM' if hour >= 12 else 'AM'}"


def _dollars(value) -> int:
    """A whole-dollar price above zero, or 0. '$30-$50' is not one price."""
    if isinstance(value, bool):
        return 0
    match = re.fullmatch(r"\$?(\d{1,3}(?:,\d{3})+|\d{1,5})(?:\.0+)?", str("" if value is None else value).strip())
    return int(match[1].replace(",", "")) if match else 0


def _details(text: str) -> dict:
    """Facts the club states in words. Nothing is inferred."""
    out = {}
    stack = re.search(r"\b(\d{1,3})K Starting Stack\b", text, re.I)
    level = re.search(r"\b(\d{1,2}) Min(?:ute)? Levels\b", text, re.I)
    late = re.search(r"\b((?:1[0-2]|[1-9]):[0-5]\d [AP]M) Late Reg(?:istration)? Ends\b", text, re.I)
    if stack:
        out["starting_stack"] = int(stack[1]) * 1000
    if level:
        out["level_duration_minutes"] = int(level[1])
    if late:
        out["late_reg"] = f"Until {late[1].upper()}"
    return out


class Unreadable(ValueError):
    """The club lists a public tournament here and we could not read it."""


def _event(day, clock, price, title, description, today, **extra) -> dict | None:
    """The event; None when it is left out on purpose; Unreadable otherwise."""
    title, description = _copy(title), _copy(description)
    if CALLED_OFF.search(title) or NOT_PUBLIC.search(f"{title} {description}"):
        return None
    try:
        when = date.fromisoformat(str(day or ""))
    except ValueError:
        raise Unreadable("date") from None
    if not today <= when <= today + timedelta(days=HORIZON_DAYS):
        return None
    start, cost = _clock(clock), _dollars(price)
    if not start or not cost or not title:
        raise Unreadable("time, price or name")
    return dict(day=when, clock=start, buy_in=cost, title=title, **{**_details(description), **extra})


def _collect(reads) -> tuple[list[dict], bool]:
    """Run each deferred read: the events found, and whether all were read."""
    events, complete = [], True
    for read in reads:
        try:
            event = read()
        except (Unreadable, AttributeError, TypeError):
            complete = False
            continue
        if event:
            events.append(event)
    return events, complete


def _json(body: str):
    try:
        return json.loads(body)
    except (TypeError, ValueError):
        return None


def read_event_list(bodies: list[str], today: date, club: dict) -> tuple[list[dict], bool]:
    """Just Jacks: the next few dated events."""
    feed = _json(bodies[0])
    if not isinstance(feed, dict) or not isinstance(feed.get("events"), list):
        return [], False

    def one(item):
        if item.get("cancelled") is True:
            return None
        if item.get("cancelled") is not False:
            raise Unreadable("cancelled flag")
        return _event(item.get("startDate"), item.get("startTime"), item.get("buyIn"),
                      item.get("title"), item.get("description"), today)
    return _collect(lambda item=item: one(item) for item in feed["events"])


def read_club_events(bodies: list[str], today: date, club: dict) -> tuple[list[dict], bool]:
    """Suits: every upcoming event, with ``connected`` saying the feed is live."""
    feed = _json(bodies[0])
    if not isinstance(feed, dict) or feed.get("connected") is not True or not isinstance(feed.get("events"), list):
        return [], False

    def one(item):
        if item["event_type"] != "tournament":
            return None
        text = _copy(f"{item.get('title') or ''} {item.get('description') or ''}")
        price = re.findall(r"\$(\d{1,5})\s*buy[- ]?in\b|\bbuy[- ]?in\s*:?\s*\$(\d{1,5})\b", text, re.I)
        amount = item.get("buy_in") or ("".join(price[0]) if len(price) == 1 else None)
        return _event(item.get("event_date"), item.get("start_time"), amount,
                      item.get("title"), item.get("description"), today)
    return _collect(lambda item=item: one(item) for item in feed["events"])


def read_month_board(bodies: list[str], today: date, club: dict) -> tuple[list[dict], bool]:
    """Ship It: one answer per calendar month, this month and next."""
    feeds = [_json(body) for body in bodies]
    if any(not isinstance(feed, dict) or feed.get("demo") is not False or not isinstance(feed.get("events"), list)
           for feed in feeds):
        return [], False

    def one(item):
        if item["type"] != "Tournament":
            return None
        guarantee = _dollars(item.get("guarantee"))
        return _event(item.get("date"), item.get("time"), item.get("buyin"), item.get("title"),
                      item.get("description"), today, **({"guaranteed": guarantee} if guarantee else {}))
    return _collect(lambda item=item: one(item) for feed in feeds for item in feed["events"])


def read_cardopz(bodies: list[str], today: date, club: dict) -> tuple[list[dict], bool]:
    """A club's public CardOpz page: day groups, each with its own dated header."""
    page = bodies[0] or ""
    text = _copy(re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", page, flags=re.I | re.S))
    if any(part not in text for part in club["proof"]):
        return [], False
    days = [today + timedelta(days=i) for i in range(HORIZON_DAYS + 1)]
    labels = {f"{('Today', 'Tomorrow')[i] if i < 2 else format(day, '%A')}, {day:%b} {day.day}": day
              for i, day in enumerate(days)}
    groups = []
    for group in re.split(r'<div class="ll-day-group(?: collapse tournament-collapse)?\s*">', page)[1:]:
        groups.append((labels.get(_copy(group.partition("<ul")[0])), re.findall(
            r'<li class="ll-schedule-card(?: collapse tournament-collapse)?\s*">(.*?)</li>', group, re.S)))
    # The page's own Today or Tomorrow must agree with the calendar first.
    if not groups or groups[0][0] is None or (groups[0][0] - today).days > 1:
        return [], False

    def one(day, card):
        if CALLED_OFF.search(card):
            return None
        tag = re.search(r'class="ll-live-tag[^"]*">([^<]*)</span>', card)
        if "ll-live-tag--upcoming" not in card and not (tag and _copy(tag[1]).startswith("Running")):
            return None  # finished
        name = re.search(r'class="ll-schedule-card__name">([^<>]+)</div>', card)
        clock = re.search(r'class="ll-schedule-card__time">([^<>]+)</span>', card)
        fee = re.search(r"<strong>\$([\d,]+)</strong> Buy-in</span>", card)
        stack = re.search(r"<strong>([\d,]+)</strong> starting chips</span>", card)
        if day is None or not (name and clock and fee):
            raise Unreadable("card")
        chips = int(stack[1].replace(",", "")) if stack else 0
        return _event(day.isoformat(), _copy(clock[1]), fee[1], name[1], "", today,
                      **({"starting_stack": chips} if chips else {}))
    cards = [(day, card) for day, found in groups for card in found]
    events, complete = _collect(lambda c=c: one(*c) for c in cards)
    return events, complete and len(cards) == page.count('class="ll-schedule-card__name"')


def read_day_cells(bodies: list[str], today: date, club: dict) -> tuple[list[dict], bool]:
    """River Cities Royale: one dated cell a day. A night with no price in its cell names the
    weekly night it is (week.2), and the page says that night's price once."""
    page = bodies[0] or ""
    text = _copy(re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", page, flags=re.I | re.S))
    if any(part not in text for part in club["proof"]):
        return [], False
    nights: dict[str, set] = {}
    for night, blurb in re.findall(r'data-w="(week\.\d)\.blurb">([^<]*)<', page):
        price = re.match(r"\$([\d,]+) for \d+K chips\b", _copy(blurb))
        nights.setdefault(night, set()).add(price[1] if price else "")
    cells = [head.groups() + (part[head.end():],) for part in re.split(r'(?=<div class="cd[ "])', page)
             if (head := re.match(r'<div class="cd([^"]*)" data-d="(\d{4}-\d\d-\d\d)"[^>]*>', part))]

    def one(kind, day, cell):
        if "past" in kind.split() or "off" in kind.split():
            return None
        name = re.search(r'<span class="ev"([^>]*)>([^<]+)</span>', cell)
        clock = re.search(r'<span class="tm"[^>]*>([^<]+)</span>', cell)
        if not name or not clock:
            raise Unreadable("cell")
        title, notes = _copy(name[2]), _copy(" ".join(re.findall(r'<span class="cs">(.*?)</span>', cell)))
        if re.match(r"\$\d+/\$\d+ ", title) or "freeroll" in title.lower():
            return None  # a cash night, or one entered on league points
        price = re.search(r"\$([\d,]+) / \d+K\b", notes)
        night = re.search(r'data-w="(week\.\d)\.name"', name[1])
        usual = nights.get(night[1], set()) if night else set()
        cost = price[1] if price else next(iter(usual)) if len(usual) == 1 else ""
        prize = re.search(r"\$([\d,]+) GTD\b", f"{title} {notes}")
        return _event(day, _copy(clock[1]).partition(" \u00b7 ")[0], cost, title, "", today,
                      **({"guaranteed": _dollars(prize[1])} if prize else {}))
    events, complete = _collect(lambda c=c: one(*c) for c in cells)
    return events, complete and bool(cells) and len(cells) == page.count(' data-d="')


READERS = {"day_cells": read_day_cells, "event_list": read_event_list, "club_events": read_club_events,
           "month_board": read_month_board, "cardopz": read_cardopz}
# Readers whose feed is the club's whole calendar, so no events means none.
WHOLE_CALENDAR = frozenset({"club_events", "month_board"})


def read_club(club: dict, bodies: list[str], today: date) -> tuple[list[dict], bool, bool]:
    if not bodies or any(not body for body in bodies):
        return [], False, False
    events, complete = READERS[club["reader"]](bodies, today, club)
    return events, complete, bool(complete and not events and club["reader"] in WHOLE_CALENDAR)
