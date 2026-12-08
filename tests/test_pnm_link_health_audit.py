import unittest

from scripts.pnm_link_health_audit import (
    classify_http_status,
    summarize_directory_hygiene,
)


class TestPnmLinkHealthAudit(unittest.TestCase):
    def test_classify_http_status(self):
        self.assertEqual(classify_http_status(200, None), "ok")
        self.assertEqual(classify_http_status(301, None), "ok")
        self.assertEqual(classify_http_status(403, None), "bot_blocked")
        self.assertEqual(classify_http_status(429, None), "bot_blocked")
        self.assertEqual(classify_http_status(404, None), "dead")
        self.assertEqual(classify_http_status(502, None), "server_error")
        self.assertEqual(classify_http_status(None, "SSL: CERTIFICATE_VERIFY_FAILED"), "tls_error")
        self.assertEqual(classify_http_status(None, "timed out"), "timeout")

    def test_summarize_directory_hygiene(self):
        venues = [
            {
                "id": 1,
                "logo_url": "https://example.com/1.png",
                "hours_weekday": "Open 24/7",
                "games_offered": ["NLH"],
                "phone": "555-0100",
                "website": "https://example.com",
                "poker_tables": 20,
            },
            {
                "id": 2,
                "logo_url": "",
                "hours_weekday": "",
                "games_offered": [],
                "phone": None,
                "website": None,
                "poker_tables": None,
            },
        ]
        summary = summarize_directory_hygiene(venues)
        self.assertEqual(summary["total_venues"], 2)
        self.assertEqual(summary["missing_logo"], 1)
        self.assertEqual(summary["missing_hours"], 1)
        self.assertEqual(summary["missing_stakes"], 1)
        self.assertEqual(summary["missing_phone"], 1)
        self.assertEqual(summary["missing_website"], 1)
        self.assertEqual(summary["missing_tables"], 1)


if __name__ == "__main__":
    unittest.main()
