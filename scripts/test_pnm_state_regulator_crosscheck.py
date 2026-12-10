#!/usr/bin/env python3
"""Unit tests for scripts/pnm_state_regulator_crosscheck.py."""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pnm_state_regulator_crosscheck as reg


SAMPLE_CGCC_HTML = """
<table>
  <tr><th>License Number</th><th>Name</th><th>License Status</th><th>No of Tables</th><th>Expiration Date</th><th>Address</th></tr>
  <tr><td>GEGE-001361</td><td>500 Club Casino</td><td>Active</td><td>21</td><td>01/31/2027</td><td>771 W. Shaw Ave</td></tr>
  <tr><td>GEGE-001359</td><td>Ace &amp; Vine</td><td>Active with Conditions</td><td>11</td><td>05/31/2028</td><td>505 Lincoln Ave</td></tr>
  <tr><td>GEGE-001297</td><td>Parkwest Casino Sonoma</td><td>Active - Not Operating (Conditions)</td><td>12</td><td>12/31/2027</td><td>5151 Montero Way</td></tr>
</table>
"""

SAMPLE_OAG_HTML = """
<table>
  <tr><th>Card Rooms</th><th>Rules</th><th>Activity</th><th>County</th><th>Region</th></tr>
  <tr><td>500 Club Casino</td><td>Games</td><td>Gaming Activities</td><td>Fresno</td><td>Central Valley</td></tr>
  <tr><td>Bruce&#39;s Bar and Casino</td><td>Games</td><td>No Gaming Activities</td><td>Riverside</td><td>Inland Empire</td></tr>
</table>
"""


class StateRegulatorCrossCheckTests(unittest.TestCase):
    def test_parses_cgcc_active_and_not_operating_rows(self):
        rows = reg.parse_cgcc_active_gege_html(SAMPLE_CGCC_HTML)
        self.assertEqual(len(rows), 3)
        by_name = {r["name"]: r for r in rows}
        self.assertTrue(by_name["500 Club Casino"]["operating"])
        self.assertTrue(by_name["Ace & Vine"]["operating"])
        self.assertFalse(by_name["Parkwest Casino Sonoma"]["operating"])

    def test_parses_oag_cardroomlist_and_flags_no_gaming_activities(self):
        rows = reg.parse_ca_oag_cardroomlist_html(SAMPLE_OAG_HTML)
        self.assertEqual(len(rows), 2)
        self.assertTrue(rows[0]["operating"])
        self.assertEqual(rows[1]["name"], "Bruce's Bar and Casino")
        self.assertFalse(rows[1]["operating"])

    def test_audit_flags_non_operating_listed_room_and_keeps_active_clean(self):
        cgcc = reg.parse_cgcc_active_gege_html(SAMPLE_CGCC_HTML)
        venues = [
            {"id": 2861, "name": "500 Club Casino", "city": "Clovis", "state": "CA", "venue_type": "casino"},
            {"id": 9999, "name": "Parkwest Casino Sonoma", "city": "Petaluma", "state": "CA", "venue_type": "casino"},
            {"id": 1823, "name": "Graton Resort & Casino", "city": "Rohnert Park", "state": "CA", "venue_type": "casino"},
            {"id": 1828, "name": "Lodge Poker Club", "city": "Round Rock", "state": "TX", "venue_type": "poker_club"},
        ]
        result = reg.audit_venues_against_regulator(venues, cgcc, "CA")
        self.assertEqual(result["listed_rooms"], 3)
        self.assertEqual(result["operating_matches"], 1)
        self.assertEqual(len(result["flagged_non_operating"]), 1)
        self.assertEqual(result["flagged_non_operating"][0]["id"], 9999)
        self.assertEqual(result["unmatched_count"], 1)
        self.assertEqual(result["unmatched"][0]["id"], 1823)

    def test_single_word_regulator_entry_does_not_false_match_multi_word_casino(self):
        cgcc = [{
            "regulator": "CA_CGCC",
            "state": "CA",
            "license_number": "GEGE-0001",
            "name": "The River Card Room",
            "status": "Active - Not Operating (Conditions)",
            "operating": False,
        }]
        venues = [
            {"id": 2864, "name": "Bear River Casino", "city": "Loleta", "state": "CA", "venue_type": "casino"},
            {"id": 2226, "name": "Win-River Casino", "city": "Redding", "state": "CA", "venue_type": "casino"},
        ]
        result = reg.audit_venues_against_regulator(venues, cgcc, "CA")
        self.assertEqual(result["flagged_non_operating"], [])
        self.assertEqual(result["unmatched_count"], 2)

    def test_active_license_beats_historical_non_operating_license(self):
        rows = [
            {
                "regulator": "CA_CGCC",
                "state": "CA",
                "license_number": "GEGE-OLD",
                "name": "Commerce Casino",
                "status": "Active - Not Operating",
                "operating": False,
            },
            {
                "regulator": "CA_CGCC",
                "state": "CA",
                "license_number": "GEGE-NEW",
                "name": "Commerce Casino",
                "status": "Active",
                "operating": True,
            },
        ]
        venues = [{"id": 1824, "name": "Commerce Casino", "city": "Commerce", "state": "CA", "venue_type": "card_room"}]
        result = reg.audit_venues_against_regulator(venues, rows, "CA", regulator="CA_CGCC")
        self.assertEqual(result["regulator"], "CA_CGCC")
        self.assertEqual(result["operating_matches"], 1)
        self.assertEqual(result["flagged_non_operating"], [])

    def test_multistate_adapter_registry_and_csv_table_parsers(self):
        defaults = reg.select_adapters()
        self.assertEqual({a["regulator"] for a in defaults}, {"CA_CGCC", "CA_OAG"})
        fl_adapters = reg.select_adapters(states=["FL"])
        self.assertEqual([a["regulator"] for a in fl_adapters], ["FL_DBPR"])
        self.assertGreaterEqual(len(reg.REGULATOR_ADAPTERS), 12)

        html_sample = """
        <table>
          <tr><th>Facility</th><th>City</th><th>Status</th></tr>
          <tr><td>bestbet Jacksonville</td><td>Jacksonville</td><td>Active</td></tr>
          <tr><td>Closed Kennel Club</td><td>Tampa</td><td>License Surrendered</td></tr>
        </table>
        """
        parsed = reg.parse_generic_regulator_table_html(html_sample, state="FL", regulator="FL_DBPR", name_col=0, status_col=2)
        self.assertEqual(len(parsed), 2)
        self.assertTrue(parsed[0]["operating"])
        self.assertFalse(parsed[1]["operating"])

        csv_sample = "Facility,License #,Status\nBellagio,NV-001,Active\nTropicana,NV-002,Closed\n"
        csv_rows = reg.parse_csv_regulator_roster(csv_sample, state="NV", regulator="NV_NGCB")
        self.assertEqual(len(csv_rows), 2)
        self.assertTrue(csv_rows[0]["operating"])
        self.assertFalse(csv_rows[1]["operating"])


if __name__ == "__main__":
    unittest.main()
