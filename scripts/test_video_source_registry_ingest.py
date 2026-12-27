import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()
import importlib.util
import unittest
import unittest.mock
from pathlib import Path

SPEC = importlib.util.spec_from_file_location(
    'video_source_registry_ingest', Path(__file__).with_name('video_source_registry_ingest.py')
)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class RegistryIngestTests(unittest.TestCase):
    def test_duration_and_view_formatting(self):
        self.assertEqual(MODULE.duration_text('PT1H2M3S'), '1:02:03')
        self.assertEqual(MODULE.duration_text('PT45S'), '0:45')
        self.assertIsNone(MODULE.duration_text('bad'))
        self.assertEqual(MODULE.views_text(1200), '1K')

    def test_qualification_rejects_private_and_non_embeddable(self):
        source = {'id': 'source', 'name': 'Channel', 'ingest_topic': 'poker'}
        base = {
            'id': 'abc',
            'snippet': {'title': 'Hand', 'channelId': 'UC1', 'channelTitle': 'Channel',
                        'publishedAt': '2026-10-03T00:00:00Z',
                        'thumbnails': {'high': {'url': 'https://image'}}},
            'contentDetails': {'duration': 'PT45S'},
            'status': {'privacyStatus': 'private', 'embeddable': True},
        }
        row, reason = MODULE.RegistryIngestor.qualify(source, base)
        self.assertIsNone(row)
        self.assertEqual(reason, 'not_public')
        base['status'] = {'privacyStatus': 'public', 'embeddable': False}
        row, reason = MODULE.RegistryIngestor.qualify(source, base)
        self.assertIsNone(row)
        self.assertEqual(reason, 'not_embeddable')

    def test_qualification_keeps_made_for_kids_and_embed_lineage(self):
        source = {'id': 'source-uuid', 'name': 'NBA', 'ingest_topic': 'sports'}
        item = {
            'id': 'abc',
            'snippet': {'title': 'Highlight', 'channelId': 'UC1', 'channelTitle': 'NBA',
                        'publishedAt': '2026-10-03T00:00:00Z',
                        'thumbnails': {'high': {'url': 'https://image'}}},
            'contentDetails': {'duration': 'PT45S'},
            'status': {'privacyStatus': 'public', 'embeddable': True, 'madeForKids': True},
            'statistics': {'viewCount': '1250'},
        }
        row, reason = MODULE.RegistryIngestor.qualify(source, item)
        self.assertIsNone(reason)
        self.assertEqual(row['type'], 'sports')
        self.assertTrue(row['made_for_kids'])
        self.assertEqual(row['availability_source'], 'youtube_data_api_v3')
        self.assertTrue(row['embeddable'])

    def test_poker_sources_use_the_canonical_cash_library_type(self):
        source = {'id': 'source-uuid', 'name': 'Poker', 'ingest_topic': 'poker'}
        item = {
            'id': 'abcdefghijk',
            'snippet': {'title': 'Poker Hand', 'channelId': 'UC1', 'channelTitle': 'Poker',
                        'publishedAt': '2026-10-03T00:00:00Z',
                        'thumbnails': {'high': {'url': 'https://image'}}},
            'contentDetails': {'duration': 'PT45S'},
            'status': {'privacyStatus': 'public', 'embeddable': True},
        }
        row, reason = MODULE.RegistryIngestor.qualify(source, item)
        self.assertIsNone(reason)
        self.assertEqual(row['type'], 'cash')

    def test_creator_cursor_stops_before_old_items(self):
        ingestor = MODULE.RegistryIngestor(None, 'unused', dry_run=True)
        ingestor.resolve_channel = lambda source: {**source, 'provider_source_id': 'UC1', 'uploads_playlist_id': 'UU1'}
        ingestor.youtube = lambda resource, params: {'items': [
            {'contentDetails': {'videoId': 'new'}, 'snippet': {'publishedAt': '2026-10-03T00:00:00Z'}},
            {'contentDetails': {'videoId': 'old'}, 'snippet': {'publishedAt': '2026-10-01T00:00:00Z'}},
        ]}
        source = {'id': 'x', 'handle': '@x', 'max_candidates_per_run': 50,
                  'provider_cursor': {'video_id': 'old', 'published_at': '2026-10-01T00:00:00Z'}}
        ids, cursor = ingestor.creator_candidates(source)
        self.assertEqual(ids, ['new'])
        self.assertEqual(cursor['video_id'], 'new')


class FakeQuery:
    def __init__(self, log):
        self.log = log

    def update(self, values):
        self.log.append(('update', values))
        return self

    def eq(self, column, value):
        self.log.append(('eq', column, value))
        return self

    def execute(self):
        self.log.append(('execute',))
        return self


class FakeSupabase:
    def __init__(self):
        self.log = []
        self.rpcs = []

    def table(self, name):
        self.log.append(('table', name))
        return FakeQuery(self.log)

    def rpc(self, name, params):
        self.rpcs.append((name, params))
        return FakeQuery(self.log)


class PermanentSourceAbsenceTests(unittest.TestCase):
    """2026-10-03 to 2026-10-14: seven vanished channels made every daily run exit 1."""

    def source(self):
        return {'id': 'source-uuid', 'name': 'Gone', 'ingest_topic': 'sports', 'handle': '@gone',
                'ingestion_mode': 'creator_uploads', 'provider_cursor': {}, 'max_candidates_per_run': 50}

    def ingestor_raising(self, error):
        db = FakeSupabase()
        ingestor = MODULE.RegistryIngestor(db, 'unused')

        def boom(source):
            raise error
        ingestor.creator_candidates = boom
        return ingestor, db

    def test_a_channel_youtube_cannot_find_is_quarantined_and_the_run_does_not_fail(self):
        ingestor, db = self.ingestor_raising(RuntimeError('youtube_channel_not_found'))
        result = ingestor.process(self.source())
        self.assertEqual(result['status'], 'quarantined')
        self.assertEqual(db.rpcs[0][1]['p_status'], 'failed')
        self.assertEqual(db.rpcs[0][1]['p_failure_code'], 'youtube_channel_not_found')
        self.assertIn(('update', {'lifecycle_status': 'quarantined', 'updated_at': unittest.mock.ANY}), db.log)
        self.assertIn(('eq', 'lifecycle_status', 'active'), db.log)
        self.assertEqual(MODULE.run_exit_code({'results': [result]}), 0)

    def test_an_uploads_playlist_youtube_answers_404_for_is_quarantined(self):
        ingestor, db = self.ingestor_raising(RuntimeError('youtube_http_404: {"error": {"code": 404}}'))
        result = ingestor.process(self.source())
        self.assertEqual(result['status'], 'quarantined')
        self.assertEqual(MODULE.run_exit_code({'results': [result]}), 0)

    def test_a_transient_failure_still_fails_the_run_and_quarantines_nothing(self):
        for error in (RuntimeError('youtube_transport: URLError'), RuntimeError('youtube_http_503: busy'),
                      RuntimeError('youtube_http_403: quotaExceeded'), RuntimeError('Server disconnected')):
            ingestor, db = self.ingestor_raising(error)
            result = ingestor.process(self.source())
            self.assertEqual(result['status'], 'failed', error)
            self.assertNotIn(('table', 'content_sources'), db.log, error)
            self.assertEqual(MODULE.run_exit_code({'results': [result]}), 1, error)

    def test_one_vanished_source_beside_a_real_failure_still_fails_the_run(self):
        self.assertEqual(MODULE.run_exit_code({'results': [{'status': 'quarantined'}, {'status': 'failed'}]}), 1)
        self.assertEqual(MODULE.run_exit_code({'results': [{'status': 'quarantined'}, {'status': 'succeeded'}]}), 0)

    def test_a_refused_quarantine_leaves_the_run_failed(self):
        ingestor, db = self.ingestor_raising(RuntimeError('youtube_channel_not_found'))

        def refuse(source):
            raise RuntimeError('permission denied')
        ingestor.quarantine = refuse
        result = ingestor.process(self.source())
        self.assertEqual(result['status'], 'failed')
        self.assertEqual(MODULE.run_exit_code({'results': [result]}), 1)

    def test_a_dry_run_quarantines_nothing(self):
        ingestor = MODULE.RegistryIngestor(FakeSupabase(), 'unused', dry_run=True)
        ingestor.quarantine(self.source())
        self.assertEqual(ingestor.supabase.log, [])


class LibraryTable:
    """video_library_videos with the filters the renewal uses, in memory."""

    def __init__(self, db):
        self.db, self.tests, self.values, self.cap = db, [], None, None

    def select(self, _columns):
        return self

    def update(self, values):
        self.values = values
        return self

    def eq(self, c, v):
        self.tests.append(lambda r: r[c] == v)
        return self

    def in_(self, c, v):
        self.tests.append(lambda r: r[c] in v)
        return self

    def is_(self, c, _null):
        self.tests.append(lambda r: r[c] is None)
        return self

    def lt(self, c, v):
        self.tests.append(lambda r: r[c] < v)
        return self

    def gt(self, c, v):
        self.tests.append(lambda r: r[c] > v)
        return self

    def order(self, _c):
        return self

    def limit(self, n):
        self.cap = n
        return self

    def execute(self):
        rows = sorted((r for r in self.db.rows if all(t(r) for t in self.tests)), key=lambda r: r['youtube_video_id'])
        if self.values is None:
            rows = [dict(r) for r in rows[:self.cap]]
        else:
            self.db.writes.append(len(rows))
            for r in rows:
                r.update(self.values)
        return unittest.mock.Mock(data=rows)


class LibraryRenewalTests(unittest.TestCase):
    """2026-12-26: 3,340 healthy poker and slots videos were hidden because their check had aged out."""

    def library(self, count, days, **over):
        checked = (MODULE.utcnow() - MODULE.timedelta(days=days)).isoformat()
        return [{'youtube_video_id': f'vid{days:02d}{i:06d}', 'type': 'cash', 'availability_status': 'verified',
                 'embeddable': True, 'moderation_state': 'active', 'taken_down_at': None,
                 'availability_checked_at': checked, 'availability_source': 'youtube_embed_verifier', **over}
                for i in range(count)]

    def run_with(self, rows, answer=None, budget=9000):
        db = unittest.mock.Mock(rows=rows, writes=[])
        db.table = lambda name: LibraryTable(db)
        ingestor = MODULE.RegistryIngestor(db, 'unused')
        self.asked = []

        def youtube(resource, params):
            if ingestor.quota_units >= budget:
                raise MODULE.QuotaStopped('daily YouTube quota budget exhausted')
            ingestor.quota_units += 1
            ids = params['id'].split(',')
            self.asked.extend(ids)
            return {'items': answer(ids) if answer else [self.good(i) for i in ids]}
        ingestor.youtube = youtube
        return ingestor.renew_library(), db

    def good(self, video_id, status=None, details=None):
        return {'id': video_id, 'status': {'privacyStatus': 'public', 'embeddable': True, **(status or {})},
                'contentDetails': details or {}}

    def visible(self, db):
        cutoff = (MODULE.utcnow() - MODULE.timedelta(days=7)).isoformat()
        return sum(r['availability_status'] == 'verified' and r['availability_checked_at'] >= cutoff for r in db.rows)

    def test_the_whole_december_library_comes_back_in_one_run(self):
        rows = self.library(3340, 12) + self.library(1500, 5) + self.library(1102, 1)
        summary, db = self.run_with(rows)
        self.assertEqual((summary['status'], summary['renewed'], summary['expired']), ('succeeded', 4840, 0))
        self.assertEqual(self.visible(db), 5942)
        self.assertLessEqual(summary['quota_units'], 97)
        self.assertLessEqual(max(db.writes), 50)

    def test_five_times_that_library_still_fits_one_day(self):
        summary, db = self.run_with(self.library(30000, 9))
        self.assertEqual((summary['status'], summary['quota_units']), ('succeeded', 600))
        self.assertEqual(self.visible(db), 30000)

    def test_only_a_yes_from_youtube_is_written(self):
        rows = self.library(9, 8)
        ids = [r['youtube_video_id'] for r in rows]
        answers = {ids[0]: self.good(ids[0]), ids[1]: self.good(ids[1], {'privacyStatus': 'private'}),
                   ids[2]: self.good(ids[2], {'embeddable': False}),
                   ids[3]: self.good(ids[3], details={'contentRating': {'ytRating': 'ytAgeRestricted'}}),
                   ids[4]: self.good(ids[4], details={'regionRestriction': {'blocked': ['US']}}),
                   ids[5]: self.good(ids[5], details={'regionRestriction': {'allowed': ['DE']}}),
                   ids[6]: self.good(ids[6], details={'regionRestriction': {'allowed': ['US', 'DE']}}),
                   ids[7]: self.good(ids[7], details={'regionRestriction': {'blocked': ['DE']}})}
        summary, db = self.run_with(rows, lambda asked: [answers[i] for i in asked if i in answers])
        self.assertEqual(self.visible(db), 3)
        self.assertEqual((summary['renewed'], summary['not_playable'], summary['expired'], summary['status']), (3, 6, 0, 'succeeded'))
        self.assertTrue(all(r['availability_status'] == 'verified' for r in db.rows), 'no failure verdict is written here')

    def test_sports_failed_and_moderated_rows_are_never_touched(self):
        rows = (self.library(1, 8, type='sports') + self.library(1, 9, availability_status='error')
                + self.library(1, 10, moderation_state='removed') + self.library(1, 11, taken_down_at='2026-12-01'))
        summary, db = self.run_with(rows)
        self.assertEqual((summary['due'], self.asked, db.writes), (0, [], []))

    def test_a_verdict_written_while_youtube_answers_is_not_overwritten(self):
        rows = self.library(6, 8)

        def answer(ids):
            rows[0]['availability_status'] = 'unavailable'
            return [self.good(i) for i in ids]
        summary, _db = self.run_with(rows, answer)
        self.assertEqual((summary['renewed'], rows[0]['availability_status']), (5, 'unavailable'))

    def test_an_empty_answer_or_an_outage_renews_nothing_and_fails_the_run(self):
        summary, db = self.run_with(self.library(60, 5), lambda ids: [])
        self.assertEqual((summary['status'], summary['failure_code'], db.writes), ('failed', 'youtube_empty_batch', []))

        def down(ids):
            raise RuntimeError('youtube_transport: URLError')
        summary, _db = self.run_with(self.library(60, 5), down)
        self.assertEqual(summary['status'], 'failed')

    def test_a_run_that_leaves_healthy_videos_hidden_fails(self):
        summary, _db = self.run_with(self.library(200, 8), budget=2)
        self.assertEqual((summary['status'], summary['expired']), ('failed', 100))

    def test_the_daily_job_renews_first_and_its_failure_fails_the_job(self):
        source = Path(MODULE.__file__).read_text()
        main = source[source.index('def main()'):]
        self.assertLess(main.index('ingestor.renew_library()'), main.index('ingestor.run('))
        self.assertIn("return max(run_exit_code(summary), 0 if renewal['status'] == 'succeeded' else 1)", main)
        self.assertLess(MODULE.RENEW_AFTER, MODULE.PUBLIC_MAX_AGE - MODULE.timedelta(days=1), 'two daily runs may fail')


if __name__ == '__main__':
    unittest.main()
