"""Offline checks for the private discovery queue."""
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network
offline_test_network.install()

import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from pnm_discovery_review import evidence, health, read_queue, render


class ReviewTest(unittest.TestCase):
    def test_unknown_blocked_old_and_recovered(self):
        now = datetime.now(timezone.utc)
        stamp = now.isoformat()
        old = (now - timedelta(days=4)).isoformat()
        self.assertEqual(health({},now),"Unscanned")
        self.assertEqual(health(dict(last_attempt=stamp,last_success=old,last_error="login_required"),now),"login_required")
        self.assertEqual(health(dict(last_attempt=old,last_success=old),now),"Overdue")
        self.assertEqual(health(dict(last_attempt=stamp,last_success=stamp),now),"Read")
        checks = {("TX",source):dict(last_attempt=stamp,last_success=stamp)
                  for source in ("pokeratlas","chipguide","pokeryeti")}
        page = render([],checks,[],now)
        self.assertIn("All three</small><h3>TX",page)
        self.assertIn("PokerYeti · <b>Read",page)
        self.assertIn("Source",evidence("https://pokeryeti.com/rooms/club-tx"))
        self.assertFalse(evidence("https://pokeryeti.com/rooms/club-tx?redirect=evil"))
        self.assertFalse(evidence("https://pokeryeti.com.invalid/rooms/club-tx"))

    def test_isolated_queue(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/"review.db"
            db = sqlite3.connect(path)
            db.executescript("""
                CREATE TABLE directory_checks(state,source);
                CREATE TABLE candidates(kind,name,city,state,room_url,source_url,first_seen,last_seen,status);
                INSERT INTO candidates VALUES('venue','<script>alert(1)</script>','Elgin','IL',NULL,'javascript:bad','','','pending'),
                    ('venue','retired','Elgin','IL',NULL,NULL,'','','dismissed');
            """)
            db.close()
            before = path.read_bytes()
            rows, checks = read_queue(path)
            self.assertEqual(len(rows),1)
            doc = render(rows,checks,[dict(rows[0],id=19,state="TX")],datetime.now(timezone.utc))
            for token in ("<script>alert","javascript:bad","retired","Listed #19"):
                self.assertNotIn(token,doc)
            self.assertEqual(before,path.read_bytes())
            self.assertIn("Source",evidence("https://www.pokeratlas.com/poker-room/abc"))
            self.assertFalse(evidence("https://www.pokeratlas.com.evil/poker-room/abc"))
