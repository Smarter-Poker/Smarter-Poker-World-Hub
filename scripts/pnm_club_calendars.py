"""Dated tournament calendars that poker clubs publish on their own sites.

WHY (2026-12-30): twelve clubs were read every day and every read was logged as
a failure. The collector opened each club's page and looked for dates in the
HTML, but these clubs draw their calendar in the browser from a small public
feed (or on CardOpz, their booking system), so the page itself holds no dates.
Just Jacks had six dated tournaments published and Phoenix eighteen while our
pages said there was no schedule.

Pure parsing: no network and no database. Each reader returns
``(events, complete)``. ``events`` holds only dated, priced, public
tournaments. ``complete`` is True only when the club's own feed answered for
its whole calendar, so an empty list means "the club lists none", never "we
could not tell". Nothing is projected from a weekday or a recurring rule.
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
    3717: dict(name="Suits Social Club", city="Brownsville", state="TX", host="suitssocialclub.app",
               zone="America/Chicago", reader="club_events",
               feed="https://suitssocialclub.app/api/club-events"),
    3720: dict(name="Just Jacks Social Club", city="Killeen", state="TX", host="justjackspoker.com",
               zone="America/Chicago", reader="event_list",
               feed="https://justjackspoker.com/api/events"),
    3733: dict(name="The Phoenix Poker Club", city="Massillon", state="OH", host="thephoenixpokerclub.com",
               zone="America/New_York", reader="cardopz", feed="https://thephoenix.cardopz.com/",
               proof=("The Phoenix Poker Club", "48 2nd Street SE, Massillon, OH 44646", "(330) 333-6767")),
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


def _event(day, clock, price, title, description, today, **extra) -> dict | None:
    try:
        when = date.fromisoformat(str(day or ""))
    except ValueError:
        return None
    title, description = _copy(title), _copy(description)
    start, cost = _clock(clock), _dollars(price)
    if (not today <= when <= today + timedelta(days=HORIZON_DAYS) or not start or not cost or not title
            or CALLED_OFF.search(title) or NOT_PUBLIC.search(f"{title} {description}")):
        return None
    return dict(day=when, clock=start, buy_in=cost, title=title, **{**_details(description), **extra})


def _json(body: str):
    try:
        return json.loads(body)
    except (TypeError, ValueError):
        return None


def read_event_list(bodies: list[str], today: date, club: dict) -> tuple[list[dict], bool]:
    """Just Jacks: the next few dated events. Never proof of an empty calendar."""
    feed = _json(bodies[0])
    items = feed.get("events") if isinstance(feed, dict) else None
    out = []
    for item in items if isinstance(items, list) else []:
        if isinstance(item, dict) and item.get("cancelled") is False:
            out.append(_event(item.get("startDate"), item.get("startTime"), item.get("buyIn"),
                              item.get("title"), item.get("description"), today))
    return [e for e in out if e], False


def read_club_events(bodies: list[str], today: date, club: dict) -> tuple[list[dict], bool]:
    """Suits: every upcoming event, with ``connected`` saying the feed is live."""
    feed = _json(bodies[0])
    if not isinstance(feed, dict) or feed.get("connected") is not True or not isinstance(feed.get("events"), list):
        return [], False
    listed = [e for e in feed["events"] if not isinstance(e, dict) or e.get("event_type") == "tournament"]
    out = []
    for item in listed:
        if not isinstance(item, dict):
            continue
        text = _copy(f"{item.get('title') or ''} {item.get('description') or ''}")
        price = re.findall(r"\$(\d{1,5})\s*buy[- ]?in\b|\bbuy[- ]?in\s*:?\s*\$(\d{1,5})\b", text, re.I)
        amount = item.get("buy_in") or ("".join(price[0]) if len(price) == 1 else None)
        out.append(_event(item.get("event_date"), item.get("start_time"), amount,
                          item.get("title"), item.get("description"), today))
    # A tournament we could not read is not an empty calendar.
    return [e for e in out if e], not listed


def read_month_board(bodies: list[str], today: date, club: dict) -> tuple[list[dict], bool]:
    """Ship It: one answer per calendar month, this month and next."""
    out, complete = [], True
    for body in bodies:
        feed = _json(body)
        if not isinstance(feed, dict) or feed.get("demo") is not False or not isinstance(feed.get("events"), list):
            complete = False
            continue
        for item in feed["events"]:
            if not isinstance(item, dict):
                complete = False
                continue
            if item.get("type") != "Tournament":
                continue
            guarantee = _dollars(item.get("guarantee"))
            event = _event(item.get("date"), item.get("time"), item.get("buyin"), item.get("title"),
                           item.get("description"), today, **({"guaranteed": guarantee} if guarantee else {}))
            if event:
                out.append(event)
            elif (str(item.get("date") or "") >= today.isoformat()
                  and not NOT_PUBLIC.search(f"{item.get('title')} {item.get('description')}")):
                complete = False
    return out, complete


def read_cardopz(bodies: list[str], today: date, club: dict) -> tuple[list[dict], bool]:
    """A club's public CardOpz page: day groups, each with its own dated header."""
    page = bodies[0] or ""
    text = _copy(re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", page, flags=re.I | re.S))
    if any(part not in text for part in club["proof"]):
        return [], False
    days = [today + timedelta(days=i) for i in range(HORIZON_DAYS + 1)]
    labels = {f"{('Today', 'Tomorrow')[i] if i < 2 else format(day, '%A')}, {day:%b} {day.day}": day
              for i, day in enumerate(days)}
    out, anchored = [], False
    for group in re.split(r'<div class="ll-day-group(?: collapse tournament-collapse)?\s*">', page)[1:]:
        day = labels.get(_copy(group.partition("<ul")[0]))
        # The page's own Today or Tomorrow must agree with the calendar first.
        anchored = anchored or (day is not None and (day - today).days <= 1)
        if day is None or not anchored:
            continue
        for card in re.findall(r'<li class="ll-schedule-card(?: collapse tournament-collapse)?\s*">(.*?)</li>', group, re.S):
            name = re.search(r'class="ll-schedule-card__name">([^<>]+)</div>', card)
            clock = re.search(r'class="ll-schedule-card__time">([^<>]+)</span>', card)
            fee = re.search(r"<strong>\$([\d,]+)</strong> Buy-in</span>", card)
            stack = re.search(r"<strong>([\d,]+)</strong> starting chips</span>", card)
            if "ll-live-tag--upcoming" not in card or CALLED_OFF.search(card) or not (name and clock and fee):
                continue
            chips = int(stack[1].replace(",", "")) if stack else 0
            out.append(_event(day.isoformat(), _copy(clock[1]), fee[1], name[1], "", today,
                              **({"starting_stack": chips} if chips else {})))
    return [e for e in out if e], False


READERS = {"event_list": read_event_list, "club_events": read_club_events,
           "month_board": read_month_board, "cardopz": read_cardopz}


def read_club(club: dict, bodies: list[str], today: date) -> tuple[list[dict], bool]:
    if not bodies or any(not body for body in bodies):
        return [], False
    return READERS[club["reader"]](bodies, today, club)
