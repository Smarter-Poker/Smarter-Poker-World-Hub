import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()
import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pnm_website_health_check as health
import pnm_live_canary as canary


class PnmWebsiteHealthCheckTests(unittest.TestCase):
    def test_classifies_http_statuses_and_parked_domains(self):
        self.assertEqual(health.classify_website_response("", None)["health"], "missing")
        self.assertEqual(health.classify_website_response("popspoker.com", None)["reason"], "invalid_scheme")
        self.assertEqual(health.classify_website_response("https://example.com", 200, body_snippet="<html>Poker Room</html>")["health"], "ok")
        self.assertEqual(health.classify_website_response("https://example.com", 403)["health"], "warning")
        self.assertEqual(health.classify_website_response("https://example.com", 404)["health"], "broken")
        self.assertEqual(health.classify_website_response("https://example.com", 500)["health"], "broken")
        self.assertEqual(
            health.classify_website_response("https://example.com", 200, body_snippet="This domain is for sale")["reason"],
            "parked_or_closed_copy",
        )
        self.assertEqual(
            health.classify_website_response("https://starspokerclubs.com", 200, body_snippet="539 ยูฟ่าเบท Get Cricket Id")["reason"],
            "hijacked_spam_domain",
        )
        self.assertEqual(
            health.classify_website_response("https://example.com", None, error="SSL: CERTIFICATE_VERIFY_FAILED")["reason"],
            "tls_error",
        )

    def test_audit_snapshot_websites_summarizes_counts(self):
        venues = [
            {"id": 1, "name": "Room A", "city": "Vegas", "state": "NV", "website": "https://ok.example"},
            {"id": 2, "name": "Room B", "city": "Austin", "state": "TX", "website": "https://dead.example"},
            {"id": 3, "name": "Room C", "city": "Miami", "state": "FL", "website": None},
        ]

        def fake_probe(url):
            if "dead" in url:
                return health.classify_website_response(url, 404)
            return health.classify_website_response(url, 200)

        report = health.audit_snapshot_websites(venues, probe_fn=fake_probe, max_workers=2)
        self.assertEqual(report["total_venues"], 3)
        self.assertEqual(report["checked_urls"], 2)
        self.assertEqual(report["missing_urls"], 1)
        self.assertEqual(report["ok_count"], 1)
        self.assertEqual(report["broken_count"], 1)
        self.assertEqual(report["broken"][0]["venue_id"], 2)


class PnmLiveCanaryTests(unittest.TestCase):
    def test_evaluate_canary_passes_on_healthy_responses_and_fails_on_leaks(self):
        good_venues = [
            {"id": i, "slug": f"room-{i}", "timezone": "America/Chicago", "latitude": 30.0, "longitude": -97.0, "website": "https://example.com", "logo_url": f"https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/{i}.png"}
            for i in range(520)
        ]

        def make_fetcher(leak_scraped=False, degrade_daily=False, drop_nv=False, leak_retired=False):
            def _fetch(url):
                if url.endswith("/api/health"):
                    return 200, {}, {"status": "ok", "commitSha": "abc123", "checks": {"db": {"status": "ok"}}}
                if url.endswith("snapshot.json"):
                    venues_list = list(good_venues)
                    if leak_retired:
                        venues_list.append({"id": 1996, "slug": "the-felt-society-louisville", "timezone": "America/New_York", "latitude": 38.0, "longitude": -85.0, "website": "https://example.com", "logo_url": "https://example.com/1996.png"})
                    return 200, {}, {"venues": venues_list}
                if "/api/poker/venues?id=" in url:
                    data = {"id": 1828, "name": "Lodge", "schedule_freshness": {"status": "current"}}
                    if leak_scraped:
                        data["schedule_last_scraped_at"] = "2026-12-02T00:00:00Z"
                    return 200, {}, {"success": True, "data": data}
                if "/api/poker/venues?search=LAS" in url:
                    return 200, {"etag": 'W/"v-las"'}, {"success": True, "data": [{"id": 1828, "name": "Bellagio", "city": "Las Vegas", "state": "NV"}]}
                if "/api/poker/venues?limit=1000&compact=1" in url:
                    return 200, {"etag": 'W/"v-compact"'}, {"success": True, "data": [{"id": i, "name": f"Room {i}"} for i in range(520)]}
                if "/api/poker/events-calendar" in url:
                    return 200, {"etag": 'W/"ec-compact"'}, {"success": True, "events": [{"event_name": "Daily NLH"}], "meta": {"degraded": False}}
                if url.endswith("/poker-series/guides"):
                    return 200, {"content-type": "text/html"}, "<!doctype html><html><title>Poker Series Guides</title></html>"
                if "/api/og/passport-card" in url:
                    return 200, {"content-type": "image/png"}, b"\x89PNG"
                if "/api/og/compare-card" in url:
                    return 200, {"content-type": "image/png"}, b"\x89PNG"
                if "/api/og/plan-card" in url:
                    return 200, {"content-type": "image/png"}, b"\x89PNG"
                if "/api/og/venue-card" in url:
                    return 200, {"content-type": "image/png"}, b"\x89PNG"
                if "/api/poker/zip?zip=" in url:
                    return 200, {}, {"lat": 41.71, "lng": -87.75, "label": "60453", "state": "IL", "source": "zip"}
                if "/api/poker/tours" in url:
                    return 200, {}, {"success": True, "data": [{"tour_code": f"T{i}", "tour_name": f"Tour {i}", "upcoming_series_total": 3} for i in range(25)]}
                if "/api/poker/calendar-feed" in url:
                    return 200, {"content-type": "text/calendar; charset=utf-8"}, "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n"
                if "/api/poker/venues?state=NV&compact=1" in url:
                    return 200, {"etag": 'W/"v-nv"'}, {"success": True, "data": [{"id": i, "name": f"NV Room {i}", "state": "NV"} for i in range(15)]}
                if "/hub/poker-near-me/compare?format=md" in url:
                    return 200, {"content-type": "text/markdown; charset=utf-8"}, "# Compare US Poker Rooms Side By Side\n"
                if "/api/poker/checkins" in url:
                    return 200, {}, {"success": True, "checkins": [{"id": 1, "user_name": "Alice"}]}
                if "/api/poker/follow" in url:
                    return 401, {}, {"success": False}
                if "/api/poker/daily-tournaments" in url:
                    return 200, {"cache-control": "public, s-maxage=120", "etag": 'W/"dt-test"'}, {
                        "tournaments": [
                            {"id": i, "start_time": "7:00 PM" if i % 2 == 0 else "11:00 AM", "timezone": "America/Los_Angeles"}
                            for i in range(200)
                        ],
                        "stateCounts": {"NV": 0 if drop_nv else 45, "TX": 40, "FL": 50, "CA": 35},
                        "meta": {"degraded": degrade_daily},
                    }
                if "/api/poker/series" in url:
                    return 200, {}, {"data": [{"series_name": f"Series {i}"} for i in range(80)]}
                if "/api/poker/live-tables" in url:
                    if "game=PLO" in url:
                        return 200, {}, {"venues": [{"venue_id": i + 1, "games": [{"game": "1/2 PLO", "canonical": {"family": "PLO"}}]} for i in range(5)]}
                    return 200, {}, {"venues": [{"venue_id": i + 1, "slug": f"v-{i}"} for i in range(100)]}
                if "/api/poker/scraper-health" in url:
                    return 200, {}, {"status": "healthy", "checked_at": "2026-12-02T00:00:00Z", "scrapers": {"pokeratlas": {"status": "healthy", "minutes_ago": 5}}}
                return 404, {}, {}
            return _fetch

        ok_report = canary.evaluate_canary_checks(fetch_fn=make_fetcher())
        self.assertTrue(ok_report["ok"])
        self.assertEqual(ok_report["failed"], 0)

        leak_report = canary.evaluate_canary_checks(fetch_fn=make_fetcher(leak_scraped=True))
        self.assertFalse(leak_report["ok"])

        degraded_report = canary.evaluate_canary_checks(fetch_fn=make_fetcher(degrade_daily=True))
        self.assertFalse(degraded_report["ok"])

        drop_report = canary.evaluate_canary_checks(fetch_fn=make_fetcher(drop_nv=True))
        self.assertFalse(drop_report["ok"])

        retired_report = canary.evaluate_canary_checks(fetch_fn=make_fetcher(leak_retired=True))
        self.assertFalse(retired_report["ok"])

    def test_statistical_scraper_drift_guard_catches_drops_and_null_buyins(self):
        import pnm_scraper_drift_guard as drift

        clean = drift.evaluate_tournament_drift(
            {"NV": 100, "TX": 85},
            {"NV": 108, "TX": 89},
            [{"buy_in": "$100"}, {"buy_in": "$1,200"}, {"buy_in": 150}],
            min_baseline_for_drop=0,
            current_linked_live_venues=400,
            baseline_linked_live_venues=410,
        )
        self.assertTrue(clean["ok"])

        broken = drift.evaluate_tournament_drift(
            {"NV": 40, "TX": 85},
            {"NV": 108, "TX": 89},
            [{"buy_in": None}, {"buy_in": "TBD"}, {"buy_in": float("nan")}, "bad-row", {"buy_in": 100}],
            current_linked_live_venues=200,
            baseline_linked_live_venues=410,
        )
        self.assertFalse(broken["ok"])
        kinds = {a["kind"] for a in broken["anomalies"]}
        self.assertIn("state_count_drop", kinds)
        self.assertIn("null_buyin_spike", kinds)
        self.assertIn("live_venues_drop", kinds)

    def test_live_canary_fails_closed_on_missing_ct_or_empty_plo(self):
        def bad_fetch(url):
            if "/api/og/compare-card" in url or "/api/og/passport-card" in url:
                return 200, {}, ""
            if "/api/poker/live-tables?game=PLO" in url:
                return 200, {}, {"venues": []}
            return 500, {}, {}

        report = canary.evaluate_canary_checks(fetch_fn=bad_fetch)
        by_name = {c["name"]: c["ok"] for c in report["checks"]}
        self.assertFalse(by_name["compare_og_card"])
        self.assertFalse(by_name["passport_og_card"])
        self.assertFalse(by_name["live_tables_plo_filter"])


if __name__ == "__main__":
    unittest.main()
