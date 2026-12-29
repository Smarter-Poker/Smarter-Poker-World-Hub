#!/usr/bin/env python3
"""Regression tests for the conservative tour-stop scraper contract."""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()

import unittest
from datetime import date
import io
import json
import sys
from pathlib import Path
import types
from unittest import mock

import tour_stealth_scraper as scraper

# A test that drives main() with a placeholder key must not leave the real
# production URL in place: until December 10, 2026 these tests sent their
# registry PATCHes, scraper_metrics rows and operational alerts to production,
# where every one answered 401. Port 9 on loopback refuses at once, so the
# writes fail exactly as a refused write does, on this machine only.
OFFLINE_SUPABASE_URL = 'http://127.0.0.1:9'
# These legacy publishers are imported only to exercise their real parser and
# fail-disabled write guards. Their eager browser/client imports must not turn
# offline contracts into browser-package installation or credential access.
fetchers = types.ModuleType('scrapling.fetchers')
def forbidden_offline_transport(*_args, **_kwargs):
    raise AssertionError('offline parser contract attempted a browser transport')
fetchers.Fetcher = forbidden_offline_transport
fetchers.StealthySession = forbidden_offline_transport
fetchers.DynamicFetcher = forbidden_offline_transport
supabase_stub = types.ModuleType('supabase')
supabase_stub.create_client = lambda *_args, **_kwargs: None
dotenv_stub = types.ModuleType('dotenv')
dotenv_stub.load_dotenv = lambda *_args, **_kwargs: False
with mock.patch.dict(sys.modules, {'scrapling': types.ModuleType('scrapling'),
                                  'scrapling.fetchers': fetchers,
                                  'supabase': supabase_stub,
                                  'dotenv': dotenv_stub}):
    import scrape_tour_full_schedules as legacy_full
    import scrape_tour_native as legacy_native
    import scrape_tours_targeted as legacy_targeted


class TourStopExtractionTests(unittest.TestCase):
    def test_insert_groups_optional_fields_and_preserves_partial_acknowledgment(self):
        rows = [{'stop_name': 'First', 'venue': 'Actual Room'}, {'stop_name': 'Second'}]
        class Response:
            def __enter__(self): return self
            def __exit__(self, *_args): pass
            def read(self): return b'[{"id":"confirmed-first"}]'
        def write(request, **_kwargs):
            payload = json.loads(request.data)
            self.assertTrue(all(set(row) == set(payload[0]) for row in payload))
            if 'venue' not in payload[0]:
                raise OSError('second owned batch unavailable')
            return Response()
        with mock.patch.object(scraper.urllib.request, 'urlopen', side_effect=write) as transport:
            self.assertEqual(scraper.sb_insert('tour_stop_events', rows), 1)
            self.assertEqual(transport.call_count, 2)
        self.assertNotIn('venue', rows[1])

    def test_wynn_artwork_pdf_can_exceed_eight_mib_and_still_has_a_bound(self):
        size = 23785821  # Venue championship schedule downloaded 2026-11-14.
        url = 'https://cdn.wynnresorts.com/Poker/WPT/schedule.pdf'
        with mock.patch.object(scraper.shutil, 'which', return_value='/usr/bin/pdftotext'), \
             mock.patch.object(scraper.subprocess, 'run') as extract:
            extract.return_value.returncode = 0
            extract.return_value.stdout = b'official schedule'
            with mock.patch.object(scraper.urllib.request, 'urlopen',
                                   return_value=io.BytesIO(b'%PDF' + bytes(size - 4))):
                self.assertEqual(scraper.schedule_pdf_text(url, 'cdn.wynnresorts.com'), 'official schedule')
            with mock.patch.object(scraper, 'WYNN_PDF_MAX_BYTES', 128), \
                 mock.patch.object(scraper.urllib.request, 'urlopen', return_value=io.BytesIO(b'%PDF' + bytes(125))):
                self.assertEqual(scraper.schedule_pdf_text(url, 'cdn.wynnresorts.com'), '')
            self.assertEqual(extract.call_count, 1)

    def test_wynn_schedule_binds_both_dates_to_each_named_championship(self):
        url = 'https://cdn.wynnresorts.com/image/upload/v123/x/Poker/WPT/WPT_World_Championship_Schedule.pdf'
        page = f'<a href="{url}">View Schedule</a>'
        for code, name in scraper.WYNN_CHAMPIONSHIPS.items():
            schedule = (f'NOVEMBER 27 - DECEMBER 21, 2026\nDec. 5   9 a.m.   Other Game\n'
                        f'         11 a.m.   {name} Day 1A    $400\n'
                        f'Dec. 8   1 p.m.   {name} Final Table\n')
            with mock.patch.object(scraper, 'schedule_pdf_text', return_value=schedule):
                rows, source, digest = scraper.wynn_championship_schedule(code, page, date(2026, 11, 14))
                self.assertEqual((source, len(digest)), (url, 64))
                self.assertEqual([(r['start'], r['end']) for r in rows], [('2026-12-05', '2026-12-08')])
            for bad in (schedule.replace('Day 1A', 'Day 1B'), schedule.replace('Dec. 8', 'Nov. 8'),
                        schedule.replace(name, 'Satellite to ' + name)):
                with mock.patch.object(scraper, 'schedule_pdf_text', return_value=bad):
                    self.assertFalse(scraper.wynn_championship_schedule(code, page, date(2026, 11, 14))[0])

    def test_wpt_gold_requires_its_own_domestic_event_and_never_accepts_navigation(self):
        article = 'https://www.worldpokertour.com/article/everything-you-need-to-know-about-the-clubwpt-gold-5m-freeroll/'
        path = '/event/special-events-special-event-clubwpt-gold-super-gold-million-season-2026'
        page = (f'<tr><td><span>Dec</span><span>10</span><span>2026</span>'
                f'<a href="{path}">Special Event: ClubWPT Gold Super Gold Million</a>'
                f'<a href="{path}">Wynn Las Vegas</a><span>Las Vegas, NV, USA</span></td></tr>')
        url = 'https://www.worldpokertour.com/event/schedule'
        select = lambda target, content: scraper.extract_stops(content,target,date(2026,12,9),'CLUBWPTG')
        self.assertEqual(scraper.select_schedule_url('CLUBWPTG', article), url)
        self.assertEqual(scraper.select_schedule_url('CLUBWPTG', url+'/new'), url+'/new')
        self.assertTrue(scraper.tour_page_identity('CLUBWPTG', 'Gold', url, url, page)[0])
        self.assertFalse(scraper.tour_page_identity('CLUBWPTG', 'Gold', article, article, page)[0])
        self.assertEqual(select(url,page)[0]['start'],'2026-12-10')
        self.assertEqual(select(article,page),[])
        for bad in (page.replace('ClubWPT Gold Super Gold Million','WPT Prime Cambodia Championship'),
                    page.replace('Super Gold Million','Super Gold Million Online'),
                    page.replace('USA','Cambodia'),page.replace('clubwpt-gold','another-tour'),
                    page.replace('special-events','main-tour'), '<script>'+page+'</script>'):
            self.assertEqual(select(url,bad),[],bad)

    def test_host_terms_certify_only_dates_on_the_correct_championship_rules_page(self):
        prefix = 'https://cdn.wynnresorts.com/image/upload/v1/visitwynn_pdfs_files/Poker/WPT/WPT_World_Championship_'
        link = prefix + 'Structures.pdf'
        page = f'<a href="{link}">Structure</a>'
        prime = ('$1,100 WPT Prime Championship\n$5,000,000 GUARANTEE\nTERMS AND CONDITIONS\nDecember 5-12, 2026\n'
                 'Day 1A: Saturday, December 5, 2026 at 11 a.m.\nFinal Table: Saturday, December 12, 2026 at 2 p.m.\n')
        gold = ('$400 Super Gold Million\nTERMS AND CONDITIONS\n$3,000,000 Guaranteed\nDecember 10-14, 2026\n'
                'Day 1A: Thursday, December 10, 2026 at 10 a.m.\nFinal Table: Monday, December 14, 2026 at 2 p.m.\n'
                'Entry Fee: $400\nMystery Bounty Prize Pool\nFinal Table: 60 minutes per level')
        terms = prime+'\f'+gold
        with mock.patch.object(scraper,'schedule_pdf_text',return_value=terms):
            for code, dates in [('WPTPRIME',('2026-12-05','2026-12-12')),('CLUBWPTG',('2026-12-10','2026-12-14'))]:
                (rows,url,digest), proof = scraper.verified_wynn_sources(code,page,date(2026,12,1))
                self.assertEqual((rows[0]['start'],rows[0]['end']),dates)
                self.assertEqual((url,len(digest),proof),(link,64,None))
                self.assertEqual(scraper.verified_wynn_sources(code,page,date(2026,12,29)),(([],'',''),None))
            for bad in [page.replace('cdn.wynnresorts.com','foreign.test'), '<!--'+page+'-->', '<script>'+page+'</script>',
                        page + page.replace('v1/','v2/')]:
                self.assertEqual(scraper.verified_wynn_sources('WPTPRIME',bad,date(2026,12,1)),(([],'',''),None))
        for bad in (terms.replace('Monday','Friday'),terms.replace('Day 1A','Day 1B'),terms.replace('10-14','10-15'),
                    terms.replace('Mystery Bounty','Unknown'),terms+'\f'+gold,terms+'\ncancelled',prime):
            with mock.patch.object(scraper,'schedule_pdf_text',return_value=bad):
                self.assertFalse(scraper.wynn_championship_terms('CLUBWPTG',page,date(2026,12,1))[0])
        schedule = ('NOVEMBER 27 - DECEMBER 21, 2026\nDec. 5   11 a.m.   WPT Prime Championship Day 1A\n'
                    'Dec. 12   2 p.m.   WPT Prime Championship Final Table\n')
        official = page + f'<a href="{prefix}Schedule.pdf">Schedule</a>'
        today = date(2026,12,29)
        with mock.patch.object(scraper,'schedule_pdf_text',side_effect=[schedule,terms]):
            (rows,_,_), proof = scraper.verified_wynn_sources('WPTPRIME', official, today)
        self.assertEqual(rows,[])
        self.assertTrue(proof)
        held = scraper.build_stop_row('WPTPRIME',proof[0][0],proof[1],proof[2],'2026-12-26T12:00:00Z')
        with mock.patch.object(scraper,'sb_get',return_value=[held]):
            self.assertTrue(scraper.held_wynn_championship('WPTPRIME', proof, today))
        for records in ([],[dict(held,scrape_html_hash='f'*64)],[dict(held,stop_end_date='2026-12-13')],
                        [dict(held,data_quality='stale')],[dict(held,source_url='https://foreign.test')]):
            with mock.patch.object(scraper,'sb_get',return_value=records):
                self.assertFalse(scraper.held_wynn_championship('WPTPRIME', proof, today))
        for content, pdf in [(official, schedule.replace('Dec. 12','Dec. 13')),
                             (official+'<a href="/WPT-2027-schedule">Upcoming</a>',schedule)]:
            with mock.patch.object(scraper,'schedule_pdf_text',side_effect=[pdf,terms]):
                self.assertEqual(scraper.verified_wynn_sources('WPTPRIME',content,today),(([],'',''),None))

    def test_eastern_monthly_event_uses_its_own_announcement_date(self):
        url = scraper.select_schedule_url('EASTERNPT', 'https://www.easternpokertour.com/')
        news = ('THE 8th $10,000 MONTHLY EVENT FOR SEASON 36 has been scheduled for November 21, 2026. '
                'Last year we joined Bar Poker Open November 13 - 16, 2026!')
        rows = scraper.extract_stops(news, url, date(2026, 11, 14), 'EASTERNPT')
        self.assertEqual([(r['start'], r['end']) for r in rows], [('2026-11-21', '2026-11-21')])
        self.assertNotIn('Bar Poker', rows[0]['stop_name'])

    def test_wpt_obsolete_source_selection_preserves_newer_registry(self):
        rows = [{'tour_code': 'WPT', 'schedule_url': 'https://www.worldpokertour.com/schedule/'},
                {'tour_code': 'WPTPRIME', 'schedule_url': 'https://www.worldpokertour.com/tours/'}]
        with mock.patch.object(scraper, 'sb_get', return_value=rows):
            self.assertEqual([x[2] for x in scraper.load_tours()], ['https://www.worldpokertour.com/event/schedule'] * 2)
        for code in ('WPT', 'WPTPRIME', 'OTHER'):
            newer = 'https://www.worldpokertour.com/event/new-current-schedule'
            self.assertEqual(scraper.select_schedule_url(code, newer), newer)
        self.assertEqual(scraper.select_schedule_url('OTHER', rows[0]['schedule_url']), rows[0]['schedule_url'])

    def test_wpt_current_cards_separate_owned_us_point_dates(self):
        def card(family, country='USA', year='2026', host=''):
            url = host + '/event/' + family + '-wpt-championship-season-2026'
            return f'<tr><td><span>Oct</span><span>23</span><span>{year}</span><a href="{url}">WPT Championship</a><a href="{url}">Bay 101 Casino</a><span>San Jose, CA 95112, {country}</span></td></tr>'
        source = 'https://www.worldpokertour.com/event/schedule'
        page = card('main-tour') + card('prime') + card('special-events') + card('main-tour', 'Canada')
        for code in ('WPT', 'WPTPRIME'):
            stops = scraper.extract_stops(page, source, date(2026, 10, 10), code)
            self.assertEqual(len(stops), 1)
            self.assertEqual(stops[0]['start'], '2026-10-23')
            self.assertEqual(stops[0]['end'], stops[0]['start'])
            self.assertEqual(stops[0]['venue'], 'Bay 101 Casino')
            row = scraper.build_stop_row(code, stops[0], source, 'a' * 64, '2026-10-10T00:00:00Z')
            self.assertIn('point date only', row['notes'])
            self.assertNotIn('buy_in', row)
        for invalid in (card('main-tour', year=''), card('main-tour', year='2025'),
                        card('main-tour', host='https://foreign.test'), '<!--' + card('main-tour') + '-->',
                        '<script>' + card('main-tour') + '</script>', card('main-tour').replace('<span>23</span>', '<span>32</span>')):
            self.assertEqual(scraper.extract_stops(invalid, source, date(2026, 10, 10), 'WPT'), [])
        valid = card('main-tour')
        head, tail = valid.rsplit('href="/event/', 1)
        for malformed in (valid.replace('href="/event/', 'href="https://[invalid/', 1),
                          head + 'href="https://[invalid/' + tail):
            self.assertEqual(len(scraper.extract_stops(malformed + valid, source, date(2026, 10, 10), 'WPT')), 1)
        self.assertEqual(scraper.extract_stops(page, 'https://foreign.test/event/schedule', date(2026, 10, 10), 'WPT'), [])
        for code in ('WPT', 'WPTPRIME'):
            self.assertTrue(scraper.tour_page_identity(code, code, source, source, page)[0])
            self.assertFalse(scraper.tour_page_identity(code, code, source, 'https://foreign.test/event/schedule', page)[0])

    def test_generic_parser_does_not_publish_commented_out_schedule(self):
        page = '<h1>Official Poker Schedule</h1><!-- <h2>Archived Poker Championship</h2><p>October 20-30, 2026</p> -->'
        self.assertEqual(scraper.extract_stops(page, 'https://tour.test/schedule/', date(2026, 10, 10)), [])

    def test_rrpt_calendar_start_avoids_marketing_dates_and_unqualified_duration(self):
        url = 'https://roughriderpokertour.com/upcoming-events/'
        event = {'@type': 'Event', 'eventStatus': 'https://schema.org/EventScheduled',
                 'name': '&quot;RPT Minnesota Poker Return Part II&quot; - $10,000 Golden Tickets!',
                 'url': 'https://roughriderpokertour.com/events/minnesota-return/',
                 'startDate': '2026-10-15T09:30-5:00', 'endDate': '2026-10-18T23:41-5:00',
                 'location': [{'@type': 'Place', 'name': 'Jackpot Junction'}]}
        def page(entry):
            return '<h2>The Top 10 finishers receive Golden Tickets!</h2><p>November 19-22, 2026</p><script type="application/ld+json">' + json.dumps(entry) + '</script>'
        stops = scraper.extract_stops(page(event), url, date(2026, 10, 10), 'RRPT')
        self.assertEqual(stops, [{'stop_name': 'RPT Minnesota Poker Return Part II',
                                 'start': '2026-10-15', 'end': '2026-10-15',
                                 'source_scope': 'published event-calendar start', 'venue': 'Jackpot Junction'}])
        row = scraper.build_stop_row('RRPT', stops[0], url, 'a' * 64, '2026-10-10T00:00:00Z')
        self.assertIn('full festival duration and event pricing unqualified', row['notes'])
        self.assertNotIn('buy_in', row)
        self.assertEqual(scraper.extract_stops(page(dict(event, startDate='2026-11-5')), url, date(2026, 10, 10), 'RRPT')[0]['start'], '2026-11-05')
        for invalid in (dict(event, startDate='2026-02-30'), dict(event, startDate='November 5'),
                        dict(event, eventStatus='https://schema.org/EventCancelled'),
                        dict(event, name=None), dict(event, name={'title': 'Unknown'}),
                        dict(event, name=''), dict(event, url='https://[invalid/'),
                        dict(event, url='http://roughriderpokertour.com/events/minnesota/'),
                        dict(event, url='https://foreign.test/events/minnesota/'),
                        dict(event, url='https://roughriderpokertour.com/promotions/')):
            self.assertEqual(scraper.extract_stops(page(invalid), url, date(2026, 10, 10), 'RRPT'), [])
        self.assertEqual(scraper.extract_stops('<h2>The Road to Vegas Starts Here</h2><p>October 15-18, 2026</p>', url, date(2026, 10, 10), 'RRPT'), [])
        self.assertEqual(scraper.extract_stops('<!--' + page(event) + '-->', url, date(2026, 10, 10), 'RRPT'), [])
        self.assertEqual(scraper.extract_stops('<!--' + page(event) + '-->' + page(event), url, date(2026, 10, 10), 'RRPT'), stops)

    def test_verification_allows_form_captcha_script_but_refuses_interstitial(self):
        page = ('<title>Trailblazer Poker Tour</title>'
                '<script src="https://www.gstatic.com/recaptcha/releases/version/recaptcha__en.js"></script>'
                '<h1>Trailblazer Poker Tour</h1><p>Upcoming poker events and tournament schedule</p>'
                + '<p>Official venue schedule information</p>' * 40)
        self.assertTrue(scraper.verify_html(page))
        for challenge in ('<title>Just a moment...</title>',
                          '<title>CAPTCHA verification</title>',
                          '<title>Attention Required</title>',
                          '<h1>Access denied</h1>',
                          '<h1>Please complete the CAPTCHA</h1>',
                          '<h1>Verify you are human</h1>'):
            self.assertFalse(scraper.verify_html(challenge + page))
        self.assertFalse(scraper.verify_html('<script>poker tournament schedule</script>' * 60))

    def test_venetian_visible_series_paragraphs_not_cta_or_marketing_heading(self):
        page = '''<h2>DeepStack Extravaganza Poker Series</h2>
          <p><b>Current Series:<br /> </b>DeepStack Showdown (October)<br />
          September 28 – October 27, 2026<br />Nearly $1 Million guaranteed</p>
          <p><a href="/schedule.pdf">View Poker Tournament Schedule</a></p>
          <p><b>Next Series:<br /> </b>WPT Fall Festival<br />October 28 - November 15, 2026<br />Nearly $4 Million guaranteed</p>
          <p><b>Next Series:<br /> </b>DeepStack Extravaganza IV<br />November 16 – December 23, 2026</p>
          <p><b>Next Series:<br /> </b>DeepStack Extravaganza NYE<br />December 24, 2026 - January 10, 2027</p>
          <p><b>Next Series:<br /> </b>DeepStack Championship 2027<br />May-July TBD</p>'''
        stops = scraper.extract_stops(page, 'https://www.venetianlasvegas.com/resort/casino/poker/deepstack-extravaganza-poker-tournament.html', date(2026, 10, 10), 'VENETIAN')
        self.assertEqual([stop['stop_name'] for stop in stops], ['DeepStack Showdown (October)', 'WPT Fall Festival', 'DeepStack Extravaganza IV', 'DeepStack Extravaganza NYE'])
        self.assertEqual(stops[-1]['start'], '2026-12-24')
        self.assertEqual(stops[-1]['end'], '2027-01-10')
        self.assertEqual(scraper.extract_stops(page.replace('2026', '2024').replace('2027', '2025'), 'https://www.venetianlasvegas.com/schedule', date(2026, 10, 10), 'VENETIAN'), [])

    def test_rgps_dated_schedule_table_does_not_pair_navigation_or_prior_row(self):
        page = '''<h2>2023 RGPS Road Trip Past Events</h2><p>November 25 to December 1, 2026</p>
          <h2>2026 RunGood Poker Series Fall Schedule</h2><table><thead><tr><th>Dates</th><th>Venue</th><th>Location</th></tr></thead><tbody>
          <tr><td>October 12 to 18</td><td>Champions Club Texas</td><td>Houston, Texas</td></tr>
          <tr><td>October 20 to 25</td><td>Hard Rock Tulsa</td><td>Tulsa, Oklahoma</td></tr>
          <tr><td>November 27 to December 3</td><td><strong>Dream Factory Festival</strong> at Thunder Valley Casino Resort</td><td>Lincoln, California</td></tr>
          <tr><td>October 20 to 25</td><td>Hilton Aruba Casino</td><td>Aruba</td></tr>
          </tbody></table><footer>Copyright 2026</footer>'''
        url = 'https://www.rungood.com/blogs/tour-news-1/rungood-poker-series-announces-2026-fall-season-golden-expedition'
        stops = scraper.extract_stops(page, url, date(2026, 10, 10), 'RGPS')
        self.assertEqual(len(stops), 3)
        self.assertEqual(stops[0], {'stop_name': 'Champions Club Texas', 'start': '2026-10-12', 'end': '2026-10-18', 'venue': 'Champions Club Texas', 'city': 'Houston', 'state': 'TX'})
        self.assertEqual(stops[2]['end'], '2026-12-03')
        # Shopify's browser hydration inserts this source-owned wrapper. The
        # maintained StealthySession reads the hydrated page, not raw HTTP HTML.
        rendered = page.replace('</h2><table>', '</h2><div class="table-wrapper"><table>')
        self.assertEqual(scraper.extract_stops(rendered, url, date(2026, 10, 10), 'RGPS'), stops)
        self.assertEqual(scraper.extract_stops('<!--' + rendered + '-->', url, date(2026, 10, 10), 'RGPS'), [])
        self.assertEqual(scraper.extract_stops('<!--' + rendered + '-->' + rendered, url, date(2026, 10, 10), 'RGPS'), stops)
        self.assertEqual(scraper.extract_stops(page.replace('2026 RunGood', 'RunGood'), url, date(2026, 10, 10), 'RGPS'), [])

    def test_seminole_dated_rows_yield_only_source_owned_series_envelope(self):
        page = '''<h1 class="entry-title">2026 Rock &#8216;N&#8217; Roll Poker Open Schedule</h1>
          <table><thead><tr><th>Event</th><th>Date</th><th>Time</th><th>Buy-In</th><th>Tournament Description</th><th>Details</th></tr></thead><tbody>
          <tr><td>1</td><td>Tuesday, November 17, 2026</td><td>4PM</td><td>$300</td><td>Slater Scoops Quad Stack NLH - $100,000 GTD</td><td>Structure</td></tr>
          <tr><td>2A</td><td>Wednesday, November 18, 2026</td><td>10AM</td><td>$400</td><td>Deep Stack No Limit Hold'em Flight A</td><td>Structure</td></tr>
          <tr><td>79</td><td>Tuesday, December 1, 2026</td><td>12PM</td><td>$150</td><td>Satellite</td><td></td></tr>
          <tr><td>80</td><td>Tuesday, December 2, 2025</td><td>12PM</td><td>$150</td><td>Old Satellite</td><td></td></tr>
          </tbody></table>'''
        url = 'https://www.seminolehardrockpokeropen.com/2026-rock-n-roll-poker-open-schedule/'
        stops = scraper.extract_stops(page, url, date(2026, 10, 10), 'SHRPO')
        self.assertEqual(stops, [{'stop_name': '2026 Rock ‘N’ Roll Poker Open', 'start': '2026-11-17', 'end': '2026-12-01', 'source_scope': 'dated schedule envelope'}])
        # The actual maintained database/API family is SEMINOLE. SHRPO is only
        # its older source alias and must not strand the persisted code.
        self.assertEqual(scraper.extract_stops(page, url, date(2026, 10, 10), 'SEMINOLE'), stops)
        for code in ('SEMINOLE', 'SHRPO'):
            self.assertEqual(scraper.tour_page_identity(code, 'Seminole Hard Rock Poker Open',
                'https://www.seminolehardrockpokeropen.com/schedule/', url, page),
                (True, 'source_owned_seminole_schedule'))
        row = scraper.build_stop_row('SEMINOLE', stops[0], url, 'a' * 64, '2026-10-10T00:00:00Z')
        self.assertEqual(row['tour_code'], 'SEMINOLE')
        self.assertIn('schedule date envelope', row['notes'])
        self.assertNotIn('buy_in', row)
        self.assertNotIn('event_number', row)
        self.assertEqual(scraper.extract_stops(page.replace('2026', '2024'), url, date(2026, 10, 10), 'SHRPO'), [])

    def test_tch_source_owned_embedded_festival_spans_preserve_publication_truth(self):
        entries = [
            {'stop': 1.0, 'name': 'Stop 1 · Dallas & Las Colinas', 'venues': 'Dallas · Las Colinas', 'start_iso': '2026-08-25', 'end_iso': '2026-09-08', 'schedule_published': 1.0},
            {'stop': 2.0, 'name': 'Stop 2 · Dallas & Las Colinas', 'venues': 'Dallas · Las Colinas', 'start_iso': '2026-10-08', 'end_iso': '2026-10-19', 'guarantee': '$1,000,000 GTD', 'schedule_published': 1.0},
            {'stop': 3.0, 'name': 'Stop 3 · Spring', 'venues': 'Spring', 'start_iso': '2026-10-27', 'end_iso': '2026-11-09', 'schedule_published': 1.0},
            {'stop': 4.0, 'name': 'Stop 4 · Houston', 'venues': 'Houston', 'start_iso': '2026-12-26', 'end_iso': '2027-01-11', 'schedule_published': 0.0},
            {'stop': 5.0, 'name': 'Stop 5 · Austin', 'venues': 'Austin', 'start_iso': '2027-02-10', 'end_iso': '2027-02-22', 'schedule_published': 0.0},
        ]
        page = '<title>Home | Trailblazer Poker Tour</title><script type="application/json" class="ts-data">' + json.dumps(entries) + '</script>'
        url = 'https://trailblazer.texascardhouse.com/'
        self.assertEqual(scraper.tour_page_identity('TCH', 'Texas Card House Series', url, url, page), (True, 'source_owned_trailblazer_stops'))
        stops = scraper.extract_stops(page, url, date(2026, 10, 10), 'TCH')
        self.assertEqual(len(stops), 4)
        self.assertEqual(stops[0]['start'], '2026-10-08')
        self.assertEqual(stops[2]['start'], '2026-12-26')
        self.assertEqual(stops[2]['end'], '2027-01-11')
        self.assertFalse(stops[2]['schedule_published'])
        row = scraper.build_stop_row('TCH', stops[2], url, 'a' * 64, '2026-10-10T00:00:00Z')
        self.assertEqual(row['event_name'], 'Stop 4 · Houston')
        self.assertIn('individual schedule unpublished', row['notes'])
        for field in ('buy_in', 'event_number', 'stop_city', 'stop_state'):
            self.assertNotIn(field, row)

    def test_tch_rejects_invalid_spans_wrong_json_and_unqualified_year(self):
        good = {'stop': 2.0, 'name': 'Stop 2 · Spring', 'start_iso': '2026-10-27', 'end_iso': '2026-11-09'}
        invalid = [dict(good, start_iso=None), dict(good, start_iso='2026-02-30'),
                   dict(good, end_iso='2026-10-26'), dict(good, stop=3),
                   dict(good, start_iso='October 27'), dict(good, name='View Schedule')]
        url = 'https://trailblazer.texascardhouse.com/'
        page = '<script type="application/json" class="ts-data">' + json.dumps(invalid) + '</script><footer>2026</footer>'
        self.assertEqual(scraper.extract_stops(page, url, date(2026, 10, 10), 'TCH'), [])
        unrelated = '<script type="application/json" class="ev-data">' + json.dumps([good]) + '</script>'
        self.assertEqual(scraper.extract_stops(unrelated, url, date(2026, 10, 10), 'TCH'), [])
        forged = '<title>Trailblazer Poker Tour</title><script type="application/json" class="ts-data">' + json.dumps([good]) + '</script>'
        self.assertEqual(scraper.extract_stops(forged, 'https://foreign.test/', date(2026, 10, 10), 'TCH'), [])
        self.assertFalse(scraper.tour_page_identity('TCH', 'Texas Card House Series', 'https://foreign.test/', 'https://foreign.test/', forged)[0])

    def test_yearless_dates_are_not_guessed_or_rolled_forward(self):
        page = '<h2>WPT Championship</h2><p>Jan 1 - 10</p><footer>Copyright 2026</footer>'
        self.assertEqual(scraper.extract_stops(page, 'https://tour.test/schedule', date(2026, 10, 9)), [])
        self.assertIsNone(scraper._iso('Jan', 1, None))

    def test_explicit_schedule_year_keeps_expired_dates_expired(self):
        page = '<h1>2026 Schedule</h1><h2>WPT Championship</h2><p>Jan 1 - 10</p>'
        self.assertEqual(scraper.extract_stops(page, 'https://tour.test/schedule', date(2026, 10, 9)), [])

    def test_explicit_schedule_year_qualifies_current_range(self):
        page = '<h1>2026 Schedule</h1><h2>WPT Championship</h2><p>Oct 20 - 30</p>'
        self.assertEqual(scraper.extract_stops(page, 'https://tour.test/schedule', date(2026, 10, 9)),
                         [{'stop_name': 'WPT Championship', 'start': '2026-10-20', 'end': '2026-10-30'}])

    def test_key_loader_never_reads_environment_file(self):
        with mock.patch.dict(scraper.os.environ, {}, clear=True), mock.patch.object(scraper.Path, 'read_text') as read:
            self.assertIsNone(scraper._load_supabase_key())
            read.assert_not_called()

    def test_explicit_cross_year_range_uses_ending_year(self):
        page = '<h2>WPT Championship</h2><p>Dec 28 - Jan 4, 2027</p>'
        self.assertEqual(scraper.extract_stops(page, 'https://tour.test/schedule', date(2026, 10, 9)),
                         [{'stop_name': 'WPT Championship', 'start': '2026-12-28', 'end': '2027-01-04'}])

    def test_explicit_contradictory_end_year_is_not_repaired(self):
        page = '<h2>WPT Championship</h2><p>Dec 28 2026 - Jan 4 2025</p>'
        self.assertEqual(scraper.extract_stops(page, 'https://tour.test/schedule', date(2026, 10, 9)), [])
        page = '<h2>WPT Championship</h2><p>Dec 28 2026 - Jan 4</p>'
        self.assertEqual(scraper.extract_stops(page, 'https://tour.test/schedule', date(2026, 10, 9)),
                         [{'stop_name': 'WPT Championship', 'start': '2026-12-28', 'end': '2027-01-04'}])

    def test_stop_summary_does_not_invent_event_details(self):
        stop = {'stop_name': 'WPT Championship', 'start': '2026-12-28', 'end': '2027-01-04'}
        row = scraper.build_stop_row('WPT', stop, 'https://tour.test/schedule', 'a' * 64, '2026-10-09T22:00:00Z')
        self.assertEqual(row['event_name'], stop['stop_name'])
        self.assertEqual(row['data_quality'], 'scraped_inferred')
        self.assertNotIn('buy_in', row)
        self.assertNotIn('event_number', row)

    def test_current_wsop_circuit_cards_use_explicit_years_and_us_location(self):
        card = '<li data-competition-type="circuit"><p class="series-name">WSOP Circuit - Turning Stone</p><span class="date">Oct 15 2026 - Oct 26 2026</span><span class="location">Verona, NY, United States</span></li>'
        foreign = card.replace('Verona, NY, United States', 'Calgary, AB, Canada')
        stops = scraper.extract_stops(card + foreign, 'https://www.wsop.com/schedule/', date(2026, 10, 9), 'WSOPC')
        self.assertEqual(stops, [{'stop_name': 'WSOP Circuit - Turning Stone', 'start': '2026-10-15', 'end': '2026-10-26', 'venue': 'Turning Stone', 'city': 'Verona', 'state': 'NY'}])
        self.assertEqual(scraper.tour_page_identity('WSOPC', 'WSOP Circuit', 'https://www.wsop.com/schedule/', 'https://www.wsop.com/schedule/', card), (True, 'source_owned_circuit_cards'))

    def test_pgt_jsonld_requires_explicit_date_and_owned_organizer(self):
        event = {'@type': 'Event', 'name': "Poker Masters #1 - $10,500 No-Limit Hold'em", 'startDate': '2026-10-12T19:00:37Z', 'organizer': {'name': 'PokerGO Tour'}, 'location': {'name': 'PokerGO Studio, Las Vegas, Nevada'}}
        missing = dict(event, name='PGT Sprint'); missing.pop('startDate')
        foreign = dict(event, name='Foreign Event', organizer={'name': 'Other Tour'})
        page = '<script type="application/ld+json">' + json.dumps({'@type': 'ItemList', 'itemListElement': [{'item': event}, {'item': missing}, {'item': foreign}]}) + '</script><footer>2026</footer>'
        stops = scraper.extract_stops(page, 'https://www.pgt.com/schedule', date(2026, 10, 9), 'PGT')
        self.assertEqual(len(stops), 1)
        self.assertEqual(stops[0]['start'], '2026-10-12')
        row = scraper.build_stop_row('PGT', stops[0], 'https://www.pgt.com/schedule', 'a' * 64, '2026-10-09T22:00:00Z')
        self.assertIn('calendar point date only', row['notes'])
        self.assertNotIn('buy_in', row)

    def test_native_tour_writer_is_fail_disabled(self):
        event = {
            "tour_code": "MSPT",
            "event_number": 1,
            "event_name": "MSPT Main Event",
        }
        with mock.patch.object(legacy_native, "sb") as client:
            with self.assertRaisesRegex(RuntimeError, "retired native publisher"):
                legacy_native.seed_to_supabase(
                    [event], "MSPT", "00000000-0000-0000-0000-000000000001",
                )
        client.table.assert_not_called()

    def test_native_mspt_card_shift_and_guarantee_are_unpublishable(self):
        malformed = {
            "tour_code": "MSPT",
            "event_number": 511,
            "event_name": "MSPT Festival –",
            "stop_state": "Iowa MSPT Festival",
            "stop_start_date": None,
            "stop_end_date": None,
            "buy_in": 500000,
        }
        self.assertEqual(
            set(legacy_native.native_event_validation_errors(malformed, "MSPT")),
            {
                "missing_or_invalid_stop_start_date",
                "missing_or_invalid_stop_end_date",
                "invalid_stop_state",
                "invalid_buy_in",
            },
        )
        self.assertEqual(
            legacy_native.filter_publishable_native_events([malformed], "MSPT"),
            [],
        )

    def test_native_publisher_exits_before_fetch_without_dry_run(self):
        with mock.patch.object(sys, "argv", ["scrape_tour_native.py", "--tour", "MSPT"]), \
             mock.patch.object(legacy_native, "scrape_tour") as scrape:
            self.assertEqual(legacy_native.main(), 2)
        scrape.assert_not_called()

    def test_rejects_promotional_prize_copy_as_a_stop(self):
        page = """
          <section><h2>$50,000,000 GTD</h2>
          <p>Aug 23 - Sep 28, 2026</p></section>
          <section><h2>$100k Labor Day Giveaway</h2>
          <p>Sep 5 - 7, 2026</p></section>
        """
        self.assertEqual(
            scraper.extract_stops(page, "https://example.test/schedule", date(2026, 9, 6)),
            [],
        )

    def test_keeps_upcoming_stop_and_decodes_its_name(self):
        page = """
          <section><h2>Rivers Casino &amp; Resort Schenectady</h2>
          <p>Sep 18 - 28, 2026</p></section>
        """
        self.assertEqual(
            scraper.extract_stops(page, "https://example.test/schedule", date(2026, 9, 6)),
            [{
                "stop_name": "Rivers Casino & Resort Schenectady",
                "start": "2026-09-18",
                "end": "2026-09-28",
            }],
        )

    def test_ignores_dates_in_attributes_and_nearby_utility_ctas(self):
        page = """
          <section>
            <h2>WYNN SIGNATURE SERIES</h2>
            <h3 id="august-17-september-7">August 17-September 7, 2026</h3>
            <a href="/chip-counts"><span>CHIP COUNTS/REDRAWS</span></a>
            <img alt="Wynn Signature Series August 17-September 7, 2026">
          </section>
          <script>const hidden = "CHIP COUNTS/REDRAWS Aug 17-Sep 7, 2026";</script>
          <section>
            <h2>WYNN FALL CLASSIC</h2>
            <h3>September 28-October 25, 2026</h3>
          </section>
        """
        stops = scraper.extract_stops(
            page, "https://www.wynnlasvegas.com/casino/poker", date(2026, 9, 6)
        )
        self.assertEqual(
            stops,
            [
                {
                    "stop_name": "WYNN SIGNATURE SERIES",
                    "start": "2026-08-17",
                    "end": "2026-09-07",
                },
                {
                    "stop_name": "WYNN FALL CLASSIC",
                    "start": "2026-09-28",
                    "end": "2026-10-25",
                },
            ],
        )

    def test_filters_archived_ranges_but_keeps_recently_completed_stop(self):
        archived = "<h2>PokerStars Open Campione</h2><p>Jan 23 - Feb 1, 2026</p>"
        recent = "<h2>Wynn Signature Series</h2><p>Aug 25 - Sep 1, 2026</p>"
        self.assertEqual(
            scraper.extract_stops(archived, "https://example.test/schedule", date(2026, 9, 6)),
            [],
        )
        self.assertEqual(len(scraper.extract_stops(
            recent, "https://example.test/schedule", date(2026, 9, 6)
        )), 1)

    def test_recurring_stop_names_keep_distinct_start_dates(self):
        first = {"stop_name": "WPT Championship", "start": "2026-05-01", "end": "2026-05-10"}
        second = {"stop_name": "WPT Championship", "start": "2027-05-01", "end": "2027-05-10"}
        identities = {
            scraper.tour_stop_identity({
                "stop_name": stop["stop_name"], "stop_start_date": stop["start"],
            })
            for stop in (first, second)
        }
        self.assertEqual(len(identities), 2)

    def test_reconciliation_retires_only_same_source_future_inferred_rows(self):
        rows = [
            {
                "id": "retire-me",
                "stop_name": "Moved Classic",
                "stop_start_date": "2026-10-01",
                "stop_end_date": "2026-10-10",
                "data_quality": "scraped_inferred",
                "scrape_script": "tour_stealth_scraper.py",
                "source_url": "https://tour.test/schedule",
            },
            {
                "id": "keep-current",
                "stop_name": "Current Classic",
                "stop_start_date": "2026-11-01",
                "stop_end_date": "2026-11-10",
                "data_quality": "scraped_inferred",
                "scrape_script": "tour_stealth_scraper.py",
                "source_url": "https://tour.test/schedule",
            },
            {
                "id": "keep-curated",
                "stop_name": "Curated Stop",
                "stop_start_date": "2026-12-01",
                "stop_end_date": "2026-12-10",
                "data_quality": "manual_research",
                "scrape_script": "tour_stealth_scraper.py",
                "source_url": "https://tour.test/schedule",
            },
        ]
        current = [{
            "stop_name": "Current Classic",
            "start": "2026-11-01",
            "end": "2026-11-10",
        }]
        self.assertEqual(
            scraper.retirable_stop_ids(
                rows, current, "https://tour.test/schedule", date(2026, 9, 6)
            ),
            ["retire-me"],
        )

    def test_reappearing_stale_scraper_row_is_selected_for_exact_reactivation(self):
        current = [{
            "stop_name": "Returned Classic",
            "start": "2026-11-01",
            "end": "2026-11-10",
        }]
        rows = [{
            "id": "reactivate-me",
            "stop_name": "Returned Classic",
            "stop_start_date": "2026-11-01",
            "stop_end_date": "2026-11-10",
            "data_quality": "stale",
            "scrape_script": "tour_stealth_scraper.py",
            "source_url": "https://tour.test/schedule",
        }, {
            "id": "keep-curated-stale",
            "stop_name": "Returned Classic",
            "stop_start_date": "2026-11-01",
            "data_quality": "stale",
            "scrape_script": "manual_research.py",
            "source_url": "https://tour.test/schedule",
        }]
        matches = scraper.reactivatable_stop_matches(
            rows, current, "https://tour.test/schedule/",
        )
        self.assertEqual([row["id"] for row, _stop in matches], ["reactivate-me"])

    def test_curated_equivalent_blocks_duplicate_scraper_reactivation(self):
        current = [{
            "stop_name": "WYNN SIGNATURE SERIES",
            "start": "2026-08-17",
            "end": "2026-09-07",
        }]
        rows = [{
            "id": "quarantined-duplicate",
            "stop_name": "WYNN SIGNATURE SERIES",
            "stop_start_date": "2026-08-17",
            "stop_end_date": "2026-09-07",
            "data_quality": "stale",
            "scrape_script": "tour_stealth_scraper.py",
            "source_url": "https://www.wynnlasvegas.com/casino/poker",
        }, {
            "id": "curated-owner",
            "stop_name": "Wynn Signature Series (August 2026)",
            "stop_start_date": "2026-08-17",
            "stop_end_date": "2026-09-07",
            "data_quality": "manual_research",
            "scrape_script": None,
            "source_url": "https://www.wynnlasvegas.com/casino/poker",
        }]

        matches = scraper.reactivatable_stop_matches(
            rows, current, "https://www.wynnlasvegas.com/casino/poker",
        )

        self.assertEqual(matches, [])


class TourSourceContractTests(unittest.TestCase):
    def test_retirement_cas_refuses_concurrent_manual_owner_and_event_details(self):
        row = self.owned_row()
        self.assertEqual(scraper.retirable_stop_ids(
            [dict(row, event_number=7)], [dict(self.current_stop(), stop_name='Other')],
            row['source_url'], date(2026, 10, 10)), [])
        current = dict(row, tour_code='WPT', data_quality='manual_research', notes='Curator edit')
        class Response:
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def read(self): return b'[]'
        def changed_owner(req, **_kwargs):
            params = scraper.urllib.parse.parse_qs(scraper.urllib.parse.urlsplit(req.full_url).query)
            self.assertEqual(params['data_quality'], ['eq.scraped_inferred'])
            self.assertNotEqual(params['data_quality'], ['eq.' + current['data_quality']])
            return Response()
        with mock.patch.object(scraper.urllib.request, 'urlopen', side_effect=changed_owner):
            self.assertFalse(scraper.cas_stop_patch('WPT', row, {'data_quality': 'stale'}))
        self.assertEqual(current['data_quality'], 'manual_research')
        self.assertEqual(current['notes'], 'Curator edit')

    def test_duplicate_stale_summaries_and_event_details_are_not_reactivated(self):
        row = dict(self.owned_row(), data_quality='stale')
        stop = self.current_stop()
        self.assertEqual(scraper.reactivatable_stop_matches(
            [row, dict(row, id='duplicate-stale-owner')], [stop], row['source_url']), [])
        self.assertEqual(scraper.reactivatable_stop_matches(
            [dict(row, event_number=7)], [stop], row['source_url']), [])

    def owned_row(self):
        return {'id': '00000000-0000-0000-0000-000000000001', 'stop_name': 'Current Classic',
                'stop_start_date': '2099-11-01', 'stop_end_date': '2099-11-10', 'start_date': '2099-11-01',
                'data_quality': 'scraped_inferred', 'scrape_script': 'tour_stealth_scraper.py',
                'source_url': 'https://tour.test/schedule', 'scrape_timestamp': '2026-09-07T00:00:00+00:00',
                'scrape_html_hash': 'b' * 64, 'event_number': None}

    def current_stop(self):
        return {'stop_name': 'Current Classic', 'start': '2099-11-01', 'end': '2099-11-10'}

    def test_refresh_selects_owned_inferred_only_and_preserves_curated_owner(self):
        row, stop = self.owned_row(), self.current_stop()
        self.assertEqual(scraper.refreshable_stop_matches([row], [stop], row['source_url']), [(row, stop)])
        for changed in ({'data_quality': 'manual_research'}, {'data_quality': 'scraped_verified'},
                        {'scrape_script': 'other.py'}, {'source_url': 'https://other.test/schedule'},
                        {'event_number': 1}, {'stop_end_date': '2099-11-11'}):
            self.assertEqual(scraper.refreshable_stop_matches([dict(row, **changed)], [stop], row['source_url']), [])
        curated = dict(row, id='curated-owner', data_quality='manual_research')
        self.assertEqual(scraper.refreshable_stop_matches([row, curated], [stop], row['source_url']), [])

    def test_refresh_cas_readback_retains_dates_and_is_duplicate_safe(self):
        row, stop, requests = self.owned_row(), self.current_stop(), []
        now = '2026-10-10T04:30:00Z'
        class Response:
            def __init__(self, value): self.value = value
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def read(self): return json.dumps(self.value).encode()
        def write(req, **_kwargs):
            requests.append(req)
            patch = json.loads(req.data)
            return Response([dict(row, tour_code='WPT', **patch)])
        with mock.patch.object(scraper.urllib.request, 'urlopen', side_effect=write):
            self.assertTrue(scraper.refresh_stop_provenance('WPT', row, stop, row['source_url'], 'a' * 64, now))
        params = scraper.urllib.parse.parse_qs(scraper.urllib.parse.urlsplit(requests[0].full_url).query)
        self.assertEqual(params['id'], ['eq.' + row['id']])
        self.assertEqual(params['scrape_timestamp'], ['eq.' + row['scrape_timestamp']])
        self.assertEqual(params['scrape_script'], ['eq.tour_stealth_scraper.py'])
        self.assertEqual(params['source_url'], ['eq.' + row['source_url']])
        self.assertEqual(params['data_quality'], ['eq.scraped_inferred'])
        self.assertEqual(params['event_number'], ['is.null'])
        patch = json.loads(requests[0].data)
        for key in ('stop_name', 'stop_start_date', 'stop_end_date', 'event_name', 'event_number', 'buy_in'):
            self.assertNotIn(key, patch)
        # A retry starts from a fresh durable preimage, updates the same ID and
        # never enters the insertion path.
        refreshed = dict(row, **patch)
        with mock.patch.object(scraper.urllib.request, 'urlopen', return_value=Response([])):
            self.assertFalse(scraper.refresh_stop_provenance('WPT', row, stop, row['source_url'], 'a' * 64, now))
        with mock.patch.object(scraper.urllib.request, 'urlopen', return_value=Response([dict(refreshed, tour_code='WPT')])):
            self.assertTrue(scraper.refresh_stop_provenance('WPT', refreshed, stop, row['source_url'], 'a' * 64, now))
        with mock.patch.object(scraper.urllib.request, 'urlopen', return_value=Response([dict(refreshed, id='wrong-id', tour_code='WPT')])):
            self.assertFalse(scraper.refresh_stop_provenance('WPT', row, stop, row['source_url'], 'a' * 64, now))

    def test_refresh_refuses_foreign_preimage_before_transport(self):
        row = dict(self.owned_row(), scrape_script='manual.py')
        with mock.patch.object(scraper.urllib.request, 'urlopen') as transport:
            self.assertFalse(scraper.refresh_stop_provenance('WPT', row, self.current_stop(), row['source_url'], 'a' * 64, '2026-10-10T00:00:00Z'))
        transport.assert_not_called()

    def test_reactivation_cas_preserves_foreign_or_concurrently_changed_owners(self):
        row = dict(self.owned_row(), data_quality='stale', notes='Original source note',
                   event_name='Current Classic', stop_venue='Original Venue')
        stop, requests = self.current_stop(), []
        now = '2026-10-10T04:30:00Z'
        class Response:
            def __init__(self, value): self.value = value
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def read(self): return json.dumps(self.value).encode()
        def write(req, **_kwargs):
            requests.append(req)
            return Response([dict(row, **json.loads(req.data))])
        with mock.patch.object(scraper.urllib.request, 'urlopen', side_effect=write):
            self.assertTrue(scraper.reactivate_stop_from_preimage('WPT', row, stop, row['source_url'], 'a' * 64, now))
        params = scraper.urllib.parse.parse_qs(scraper.urllib.parse.urlsplit(requests[0].full_url).query)
        for key in ('id', 'stop_name', 'start_date', 'stop_start_date', 'stop_end_date',
                    'data_quality', 'scrape_script', 'source_url', 'scrape_timestamp',
                    'scrape_html_hash', 'notes', 'event_name', 'stop_venue'):
            self.assertEqual(params[key], ['eq.' + str(row[key])], key)
        self.assertEqual(params['data_quality'], ['eq.stale'])
        with mock.patch.object(scraper.urllib.request, 'urlopen', return_value=Response([])):
            self.assertFalse(scraper.reactivate_stop_from_preimage('WPT', row, stop, row['source_url'], 'a' * 64, now))
        with mock.patch.object(scraper.urllib.request, 'urlopen') as transport:
            self.assertFalse(scraper.reactivate_stop_from_preimage('WPT', dict(row, scrape_script='manual.py'), stop, row['source_url'], 'a' * 64, now))
            self.assertFalse(scraper.reactivate_stop_from_preimage('WPT', dict(row, data_quality='manual_research'), stop, row['source_url'], 'a' * 64, now))
        transport.assert_not_called()

    def test_existing_current_rows_count_actual_refresh_confirmation_and_failure(self):
        session = mock.Mock()
        for succeeds in (True, False):
            heartbeats, registry_updates = [], []
            row = self.owned_row()
            rows = [dict(row, id=f'00000000-0000-0000-0000-{index:012d}', stop_name=f'Current Classic {index}') for index in range(1, 11)]
            stops = [dict(self.current_stop(), stop_name=value['stop_name']) for value in rows]
            with mock.patch.object(sys, 'argv', ['tour_stealth_scraper.py']), \
                 mock.patch.object(scraper, 'SUPABASE_KEY', 'offline-key'), \
                 mock.patch.object(scraper, 'SUPABASE_URL', OFFLINE_SUPABASE_URL), \
                 mock.patch.object(scraper, 'load_tours', return_value=[('WPT', 'World Poker Tour', row['source_url'])]), \
                 mock.patch.object(scraper, 'create_session', return_value=session), \
                 mock.patch.object(scraper, 'fetch_page', return_value=('poker schedule ' * 100, 'a' * 64, session, row['source_url'])), \
                 mock.patch.object(scraper, 'tour_page_identity', return_value=(True, 'source_owned')), \
                 mock.patch.object(scraper, 'extract_stops', return_value=stops), \
                 mock.patch.object(scraper, 'sb_get', return_value=rows), \
                 mock.patch.object(scraper, 'sb_insert', return_value=0) as insert, \
                 mock.patch.object(scraper, 'refresh_stop_provenance', return_value=succeeds) as refresh, \
                 mock.patch.object(scraper, 'update_tour_registry', side_effect=lambda *args: registry_updates.append(args) or True), \
                 mock.patch.object(scraper, 'write_heartbeat', side_effect=lambda **kw: heartbeats.append(kw)), \
                 mock.patch.object(scraper.time, 'sleep'):
                if succeeds:
                    scraper.main()
                else:
                    with self.assertRaises(SystemExit) as stopped:
                        scraper.main()
                    self.assertEqual(stopped.exception.code, 1)
            insert.assert_called_once_with('tour_stop_events', [])
            self.assertEqual(refresh.call_count, 10)
            self.assertEqual(heartbeats[-1]['records_attempted'], 10)
            self.assertEqual(heartbeats[-1]['records_written'], 10 * int(succeeds))
            self.assertEqual(heartbeats[-1]['records_rejected'], 10 * int(not succeeds))
            self.assertEqual(registry_updates[-1][2], 'active' if succeeds else 'error')

    def test_foreign_stale_identity_cannot_claim_a_servable_schedule(self):
        for writer in ('manual.py', 'tour_stealth_scraper.py'):
            self.assert_unservable_identity_fails_closed(writer)

    def assert_unservable_identity_fails_closed(self, writer):
        row = dict(self.owned_row(), data_quality='stale', scrape_script=writer)
        heartbeats, registry_updates = [], []
        session = mock.Mock()
        with mock.patch.object(sys, 'argv', ['tour_stealth_scraper.py']), \
             mock.patch.object(scraper, 'SUPABASE_KEY', 'offline-key'), \
             mock.patch.object(scraper, 'SUPABASE_URL', OFFLINE_SUPABASE_URL), \
             mock.patch.object(scraper, 'load_tours', return_value=[('WPT', 'World Poker Tour', row['source_url'])]), \
             mock.patch.object(scraper, 'create_session', return_value=session), \
             mock.patch.object(scraper, 'fetch_page', return_value=('poker schedule ' * 100, 'a' * 64, session, row['source_url'])), \
             mock.patch.object(scraper, 'tour_page_identity', return_value=(True, 'source_owned')), \
             mock.patch.object(scraper, 'extract_stops', return_value=[self.current_stop()]), \
             mock.patch.object(scraper, 'sb_get', return_value=[row]), \
             mock.patch.object(scraper, 'sb_insert', return_value=0) as insert, \
             mock.patch.object(scraper, 'sb_patch_exact_ids') as patch, \
             mock.patch.object(scraper, 'reactivate_stop_from_preimage', return_value=False) as reactivate, \
             mock.patch.object(scraper, 'update_tour_registry', side_effect=lambda *args: registry_updates.append(args) or True), \
             mock.patch.object(scraper, 'write_heartbeat', side_effect=lambda **kw: heartbeats.append(kw)), \
             mock.patch.object(scraper.time, 'sleep'):
            with self.assertRaises(SystemExit) as stopped:
                scraper.main()
            self.assertEqual(stopped.exception.code, 1)
        insert.assert_called_once_with('tour_stop_events', [])
        patch.assert_not_called()
        self.assertEqual(reactivate.call_count, int(writer == 'tour_stealth_scraper.py'))
        self.assertEqual(heartbeats[-1]['records_attempted'], 1)
        self.assertEqual(heartbeats[-1]['records_written'], 0)
        self.assertEqual(heartbeats[-1]['records_rejected'], 1)
        self.assertEqual(registry_updates[-1][2], 'error')

    def test_legacy_tour_publishers_are_fail_disabled(self):
        self.assertTrue(legacy_full.LEGACY_TOUR_WRITES_DISABLED)
        self.assertTrue(legacy_targeted.LEGACY_TOUR_WRITES_DISABLED)
        with mock.patch.object(legacy_full, "sb") as full_db:
            self.assertEqual(legacy_full.seed_to_supabase(
                [{"event_name": "Unsafe"}], "LIPS", "batch", False,
            ), 0)
        full_db.assert_not_called()
        with mock.patch.object(legacy_targeted, "sb") as targeted_db:
            self.assertEqual(legacy_targeted.seed_to_db(
                [{"event_name": "Unsafe"}], "LIPS", "batch", False,
            ), 0)
        targeted_db.assert_not_called()

    def test_legacy_parser_rejects_pokeratlas_tour_category_pages(self):
        page = b"""
          <html><head><title>CPPT Poker Tournaments</title></head>
          <body><h1>Card Player Poker Tour</h1>
          <div>$200 NLH Bounty South Point Casino</div></body></html>
        """
        self.assertFalse(legacy_full.source_page_matches_tour(
            page, "CPPT", "https://www.pokeratlas.com/poker-tournaments/cppt",
        ))
        self.assertEqual(legacy_full.parse_events_from_html(
            page, "CPPT", "https://www.pokeratlas.com/poker-tournaments/cppt", {},
        ), [])

    def test_legacy_parser_requires_source_owned_tour_identity(self):
        wrong = b"<title>World Poker Tour Schedule</title><h1>WPT Events</h1>"
        self.assertFalse(legacy_full.source_page_matches_tour(
            wrong, "WSOPC", "https://www.wsop.com/circuit/",
        ))
        valid = b"<title>WSOP Circuit Schedule</title><h1>WSOP Circuit</h1>"
        self.assertTrue(legacy_full.source_page_matches_tour(
            valid, "WSOPC", "https://www.wsop.com/circuit/",
        ))

    def test_registry_is_authoritative_without_builtin_top_up(self):
        rows = [{
            "tour_code": "WPT",
            "tour_name": "World Poker Tour",
            "schedule_url": "https://www.worldpokertour.com/event/new-owned-schedule",
            "official_website": None,
        }]
        with mock.patch.object(scraper, "sb_get", return_value=rows):
            self.assertEqual(scraper.load_tours(), [(
                "WPT", "World Poker Tour", "https://www.worldpokertour.com/event/new-owned-schedule",
            )])

    def test_unreadable_registry_fails_closed_without_stale_builtins(self):
        with mock.patch.object(scraper, "sb_get", return_value=None):
            self.assertEqual(scraper.load_tours(), [])

    def test_schedule_redirect_to_home_page_is_rejected(self):
        self.assertFalse(scraper.response_preserves_schedule_context(
            "https://tour.test/schedule/", "https://publisher.test/"
        ))
        self.assertTrue(scraper.response_preserves_schedule_context(
            "https://theborgata.com/casino/poker/tournaments",
            "https://borgata.mgmresorts.com/en/casino/poker.html",
        ))
        self.assertFalse(scraper.response_preserves_schedule_context(
            "https://tour.test/schedule/",
            "https://publisher.test/events/",
        ))
        self.assertFalse(scraper.response_preserves_schedule_context(
            "https://tour.test/schedule/",
            "https://tour.test/promotions/",
        ))

    def test_wsopc_request_rejects_generic_wpt_schedule_response(self):
        page = """
          <html><head><title>World Poker Tour Schedule</title>
          <link rel="canonical" href="https://www.wsop.com/tournaments/">
          </head><body><h1>WPT Tournament Schedule</h1>
          <section><h2>WPT Championship</h2>
          <p>September 18 - 28, 2099</p></section></body></html>
        """
        matched, reason = scraper.tour_page_identity(
            "WSOPC", "WSOP Circuit",
            "https://www.wsop.com/circuit/",
            "https://www.wsop.com/tournaments/",
            page,
        )
        self.assertFalse(matched)
        self.assertEqual(reason, "tour_identity_mismatch")

    def test_wsopc_generic_exact_route_still_requires_wsopc_identity(self):
        page = """
          <html><head><title>World Poker Tour Schedule</title>
          <link rel="canonical" href="https://www.wsop.com/tournaments/">
          </head><body><h1>WPT Tournament Schedule</h1>
          <section><h2>WPT Championship</h2>
          <p>September 18 - 28, 2099</p></section></body></html>
        """
        matched, reason = scraper.tour_page_identity(
            "WSOPC", "WSOP Circuit",
            "https://www.wsop.com/tournaments/",
            "https://www.wsop.com/tournaments/",
            page,
        )
        self.assertFalse(matched)
        self.assertEqual(reason, "tour_identity_mismatch")

    def test_cross_host_schedule_requires_source_owned_tour_identity(self):
        page = """
          <title>Borgata Poker Series Schedule</title>
          <h1>Borgata Poker Series</h1>
        """
        matched, reason = scraper.tour_page_identity(
            "BORGATA", "Borgata Poker Series",
            "https://www.theborgata.com/casino/poker/tournaments",
            "https://borgata.mgmresorts.com/en/casino/poker.html",
            page,
        )
        self.assertTrue(matched)
        self.assertEqual(reason, "source_owned_tour_code")

    def test_rows_are_inferred_and_have_exact_source_provenance(self):
        row = scraper.build_stop_row(
            "AUPT",
            {"stop_name": "Rivers Casino", "start": "2026-09-18", "end": "2026-09-28"},
            "https://anteupmagazine.com/where-to-play/tour/",
            "a" * 64,
            "2026-09-06T18:00:00+00:00",
        )
        self.assertEqual(row["data_quality"], "scraped_inferred")
        self.assertEqual(row["source_url"], row["scrape_url"])
        self.assertEqual(row["scrape_html_hash"], "a" * 64)

    def test_registry_patch_requires_one_confirmed_row(self):
        class Response:
            def __init__(self, rows):
                self.body = io.BytesIO(json.dumps(rows).encode())

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return self.body.read()

        with mock.patch.object(
            scraper.urllib.request, "urlopen", return_value=Response([{"tour_code": "AUPT"}]),
        ):
            self.assertTrue(scraper.sb_patch("tour_source_registry", "tour_code=eq.AUPT", {}))
        with mock.patch.object(
            scraper.urllib.request, "urlopen", return_value=Response([]),
        ):
            self.assertFalse(scraper.sb_patch("tour_source_registry", "tour_code=eq.MISSING", {}))

    def test_registry_success_timestamp_is_never_sent_with_initial_status_patch(self):
        calls = []

        def patch(_table, filt, payload):
            calls.append((filt, payload))
            return len(calls) == 1

        with mock.patch.object(scraper, "sb_patch", side_effect=patch):
            self.assertFalse(scraper.update_tour_registry(
                "WSOPC", "2099-09-01T12:00:00+00:00", "active", 3,
            ))
        self.assertEqual(calls[0][1]["scrape_status"], "active")
        self.assertNotIn("last_successful_scrape", calls[0][1])
        self.assertTrue(any(
            payload.get("scrape_status") == "error" for _filt, payload in calls[2:]
        ))

    def test_write_failure_keeps_registry_error_and_final_heartbeat_degraded(self):
        class Session:
            def close(self):
                pass

        page = (
            "<html><head><title>WSOP Circuit Schedule</title></head><body>"
            "<h1>WSOP Circuit Poker Tournament Schedule</h1>"
            '<li data-competition-type="circuit"><p class="series-name">WSOP Circuit - Turning Stone</p>'
            '<span class="date">September 18 2099 - September 28 2099</span>'
            '<span class="location">Verona, NY, United States</span></li>'
            + (" poker tournament schedule event " * 80) + "</body></html>"
        )
        session = Session()
        registry_updates = []
        heartbeats = []
        with mock.patch.object(sys, "argv", ["tour_stealth_scraper.py"]), \
             mock.patch.object(scraper, "SUPABASE_KEY", "offline-key"), \
             mock.patch.object(scraper, "SUPABASE_URL", OFFLINE_SUPABASE_URL), \
             mock.patch.object(
                 scraper, "load_tours", return_value=[(
                     "WSOPC", "WSOP Circuit", "https://www.wsop.com/circuit/",
                 )],
             ), \
             mock.patch.object(scraper, "create_session", return_value=session), \
             mock.patch.object(
                 scraper, "fetch_page", return_value=(
                     page, "a" * 64, session, "https://www.wsop.com/circuit/",
                 ),
             ), \
             mock.patch.object(scraper, "sb_get", return_value=[]), \
             mock.patch.object(scraper, "sb_insert", return_value=0), \
             mock.patch.object(
                 scraper, "update_tour_registry",
                 side_effect=lambda *args: registry_updates.append(args) or True,
             ), \
             mock.patch.object(
                 scraper, "write_heartbeat",
                 side_effect=lambda **kw: heartbeats.append(kw),
             ), \
             mock.patch.object(scraper.time, "sleep"):
            with self.assertRaises(SystemExit) as stopped:
                scraper.main()

        self.assertEqual(stopped.exception.code, 1)
        self.assertEqual(registry_updates[-1][2], "error")
        self.assertEqual(heartbeats[0]["status"], "running")
        self.assertEqual(heartbeats[0]["run_status"], "progress")
        self.assertEqual(heartbeats[-1]["status"], "degraded")
        self.assertEqual(heartbeats[-1]["run_status"], "failed")
        self.assertGreater(heartbeats[-1]["errors"], 0)


class OfficialSourceParserTests(unittest.TestCase):
    """Yearless official schedules are used only when the source certifies the year."""

    TODAY = date(2026, 10, 17)

    @staticmethod
    def mspt_page(rows):
        cells = ''.join(
            f'<li class="date"><div class="date_in"><span>{a}</span><span class="xdash">-</span> '
            f'<span>{b}</span></div></li><li class="schedule_event clearfix"><div class="schedule_cnt">'
            f'<h4>{venue} <span><span class="dash">– </span>{place}</span></h4>'
            f'<h6>{name} <span class="dash">– </span><strong>$300,000 Guarantee</strong></h6></div></li>'
            for a, b, venue, place, name in rows)
        return (f'<title></title><div class="event_list"><a>UPCOMING EVENTS </a></div>'
                f'<div class="event_schedule"><ul>{cells}</ul></div><p>MSPT Championship</p>')

    def test_mspt_years_follow_the_upcoming_list_and_agree_with_printed_years(self):
        page = self.mspt_page([
            ('Oct 13', 'Oct 18', 'FireKeepers Casino', 'Battle Creek, Michigan', 'Main Event 329 - SPADE POKER CHAMPIONSHIP'),
            ('Dec 28', 'Jan 3', 'Running Aces', 'Columbus, Minnesota', 'Winter Classic'),
            ('Feb 2', 'Feb 7', 'Talking Stick Resort', 'Scottsdale, Arizona', '2027 Diamond Poker Championship'),
            ('Jun 1', 'Jul 18', 'The Venetian', 'Las Vegas, Nevada', '2027 Heart Poker Championship - Dates TBD'),
        ])
        stops = scraper.extract_stops(page, 'https://msptpoker.com/', self.TODAY, tour_code='MSPT')
        self.assertEqual([(s['stop_name'], s['start'], s['end']) for s in stops], [
            ('Main Event 329 - SPADE POKER CHAMPIONSHIP', '2026-10-13', '2026-10-18'),
            ('Winter Classic', '2026-12-28', '2027-01-03'),
            ('2027 Diamond Poker Championship', '2027-02-02', '2027-02-07'),
        ])
        self.assertEqual((stops[0]['venue'], stops[0]['city'], stops[0]['state']), ('FireKeepers Casino', 'Battle Creek', 'MI'))
        self.assertTrue(scraper.tour_page_identity('MSPT', 'Mid-States Poker Tour', 'https://msptpoker.com/', 'https://msptpoker.com/', page)[0])
        self.assertFalse(scraper.tour_page_identity('MSPT', 'Mid-States Poker Tour', 'https://foreign.test/', 'https://foreign.test/', page)[0])

    def test_mspt_printed_year_that_contradicts_the_chronology_fails_closed(self):
        page = self.mspt_page([
            ('Oct 13', 'Oct 18', 'FireKeepers Casino', 'Battle Creek, Michigan', 'Spade Championship'),
            ('Feb 2', 'Feb 7', 'Talking Stick Resort', 'Scottsdale, Arizona', '2026 Diamond Poker Championship'),
        ])
        self.assertEqual(scraper.extract_stops(page, 'https://msptpoker.com/', self.TODAY, tour_code='MSPT'), [])

    def test_weekday_certifies_exactly_one_nearby_year(self):
        self.assertEqual(scraper.weekday_certified_year('Nov', 4, 'WED', self.TODAY), 2026)
        self.assertEqual(scraper.weekday_certified_year('November', 4, 'Tuesday', self.TODAY), 2025)
        self.assertIsNone(scraper.weekday_certified_year('Nov', 4, 'FRI', self.TODAY))
        self.assertIsNone(scraper.weekday_certified_year('Nov', 4, 'someday', self.TODAY))

    @staticmethod
    def lips_item(when, name='WPFLW - Palace Poker', venue='Palace Poker', kind='/ LIPS Tournament'):
        return (f'<div class="ep-event-list-item ep-border"><div class="ep-box-title"><div class="ep-text-small">{kind} </div>'
                f'<a class="ep-fs-5" href="https://lipstour.com/events/?event=1"> {name} </a></div>'
                f'<div class="ep-mb-2">{venue} </div><div class="ep-box-list-desc">Details</div>'
                f'<div class="ep-event-list-view-action"><span class="ep-fw-bold">{when}</span></div></div>')

    def test_lips_listing_year_comes_from_the_printed_weekday(self):
        page = ('<title>SCHEDULE – Ladies International Poker Series</title>'
                + self.lips_item('Fri, 16 Oct <span> - 18 Oct</span>')
                + self.lips_item('Thu, 16 Oct', name='Last Year Event', venue='Old Room')
                + self.lips_item('Fri, 16 Oct', name='WPFLW - Bluffers ONLINE', venue='LIPS ONLINE')
                + self.lips_item('Sat, 17 Oct', name='Cash Game Night', kind='/ Social'))
        url = 'https://lipstour.com/schedule/'
        stops = scraper.extract_stops(page, url, self.TODAY, tour_code='LIPS')
        self.assertEqual([(s['stop_name'], s['start'], s['end'], s['venue']) for s in stops],
                         [('WPFLW - Palace Poker', '2026-10-16', '2026-10-18', 'Palace Poker')])
        self.assertEqual(scraper.tour_page_identity('LIPS', 'LIPS Tour (Ladies International Poker Series)', url, url, page),
                         (True, 'source_owned_lips_schedule'))

    BORGATA = ('<div data-testid="showcase-item-0"><a aria-label="View details for Fall Poker Open" '
               'href="https://assets.contentstack.io/v3/assets/x/y/fall-open.pdf">img</a>'
               '<h3 data-testid="showcase-item-title">Fall Poker Open</h3>'
               '<p data-testid="showcase-item-subtitle">November 4 - 17</p></div>')

    def test_borgata_year_is_certified_by_every_weekday_in_its_schedule_pdf(self):
        url = 'https://borgata.mgmresorts.com/en/casino/poker.html'
        with mock.patch.object(scraper, 'schedule_pdf_text', return_value='1 WED NOV 4 11:15 AM\n SUN NOV 8 12:00 PM') as pdf:
            stops = scraper.extract_stops(self.BORGATA, url, self.TODAY, tour_code='BORGATA')
        pdf.assert_called_once_with('https://assets.contentstack.io/v3/assets/x/y/fall-open.pdf')
        self.assertEqual([(s['stop_name'], s['start'], s['end']) for s in stops], [('Fall Poker Open', '2026-11-04', '2026-11-17')])
        for text in ('', 'WED NOV 4\nTUE NOV 8', 'SUN NOV 8'):
            with mock.patch.object(scraper, 'schedule_pdf_text', return_value=text):
                self.assertEqual(scraper.extract_stops(self.BORGATA, url, self.TODAY, tour_code='BORGATA'), [], text)
        self.assertEqual(scraper.schedule_pdf_text('https://foreign.test/fall-open.pdf'), '')
        self.assertEqual(scraper.schedule_pdf_text('http://assets.contentstack.io/fall-open.pdf'), '')

    def test_wynn_series_year_must_be_stated_by_the_source(self):
        card = ('<h3>WYNN FALL CLASSIC</h3><div data-testid="ml-rich-text"><h3 id="r">September 28–October 25</h3>'
                '<p>{copy}</p></div>')
        url = 'https://www.wynnlasvegas.com/casino/poker'
        labelled = '<div aria-live="polite">Wynn Fall Classic 2026</div>' + card.format(copy='Four weeks of poker.')
        stops = scraper.extract_stops(labelled, url, self.TODAY, tour_code='WYNN')
        self.assertEqual([(s['stop_name'], s['start'], s['end']) for s in stops], [('WYNN FALL CLASSIC', '2026-09-28', '2026-10-25')])
        self.assertEqual(len(scraper.extract_stops(card.format(copy='New for 2026, more events.'), url, self.TODAY, tour_code='WYNN')), 1)
        self.assertEqual(scraper.extract_stops(card.format(copy='Four weeks of poker.'), url, self.TODAY, tour_code='WYNN'), [])
        self.assertEqual(scraper.extract_stops(card.format(copy='Since 2025, now 2026.'), url, self.TODAY, tour_code='WYNN'), [])

    def test_ante_up_season_statement_supplies_the_only_year(self):
        body = ('<p>The 2026 Ante Up Poker Tour is rolling.</p><p>We head to <strong>Sycuan Casino Resort</strong> '
                'in San Diego.</p><p>From <strong>October 16-25</strong>, we partner with the SoCal Classic.</p>')
        url = 'https://anteupmagazine.com/where-to-play/tour/'
        stops = scraper.extract_stops(body, url, self.TODAY, tour_code='AUPT')
        self.assertEqual([(s['stop_name'], s['start'], s['end']) for s in stops], [('Sycuan Casino Resort', '2026-10-16', '2026-10-25')])
        self.assertEqual(scraper.extract_stops(body.replace('The 2026', 'The tour'), url, self.TODAY, tour_code='AUPT'), [])
        self.assertEqual(scraper.extract_stops(body + '<p>The 2027 Ante Up Poker Tour</p>', url, self.TODAY, tour_code='AUPT'), [])

    def test_ante_up_requires_a_dated_past_schedule_and_its_pending_finale(self):
        url = 'https://anteupmagazine.com/where-to-play/tour/'
        page = ('<p>The 2026 Ante Up Poker Tour.</p><strong>Sycuan Casino Resort</strong>'
                '<p>From <strong>October 16-25</strong>, we partner with the SoCal Classic.</p>'
                '<h2>The Grand Finale</h2><p>We’ll close out the 2026 season with the '
                'Ante Up Poker Championship. While the final dates are still being confirmed, stay tuned.</p>')
        at = date(2026, 11, 14)
        self.assertTrue(scraper.ante_up_finale_dates_pending('AUPT', url, page, at))
        for other in (page.replace('October 16-25', 'December 16-25'),
                      page.replace('October 16-25', 'TBD'), page.replace('being confirmed', 'announced'),
                      '<!--' + page + '-->'):
            self.assertFalse(scraper.ante_up_finale_dates_pending('AUPT', url, other, at))
        self.assertFalse(scraper.ante_up_finale_dates_pending('AUPT', url, page, date(2027, 1, 1)))

    def test_bar_poker_open_championship_and_wtp_open_need_matching_years(self):
        bpo = ('<title>Bar Poker Open - 2026 Atlantic City Championship</title><h1>ATLANTIC CITY<br>NEW JERSEY</h1>'
               '<p class="x">November 13-16, {year}</p>')
        url = 'https://atlantic-city.barpokeropen.com/?tab=theOpen'
        stops = scraper.extract_stops(bpo.format(year=2026), url, self.TODAY, tour_code='BPO')
        self.assertEqual([(s['stop_name'], s['start'], s['end'], s['city'], s['state']) for s in stops],
                         [('Bar Poker Open 2026 Atlantic City Championship', '2026-11-13', '2026-11-16', 'Atlantic City', 'NJ')])
        self.assertEqual(scraper.extract_stops(bpo.format(year=2025), url, self.TODAY, tour_code='BPO'), [])
        wtp = ('<title>World Tavern Poker OPEN 2026 | WTP Info Website</title><p>OPEN is coming this '
               '<b>{when}</b> at <b>The Orleans Casino in Las Vegas</b>. Join us.</p>')
        url = 'https://www.worldtavernpoker.info/open-2026'
        stops = scraper.extract_stops(wtp.format(when='Oct 31-Nov 5, 2026'), url, self.TODAY, tour_code='WTP')
        self.assertEqual([(s['stop_name'], s['start'], s['end'], s['venue']) for s in stops],
                         [('World Tavern Poker OPEN 2026', '2026-10-31', '2026-11-05', 'The Orleans Casino')])
        self.assertEqual(scraper.extract_stops(wtp.format(when='Oct 31-Nov 5, 2025'), url, self.TODAY, tour_code='WTP'), [])

    def test_manual_registry_sources_stay_listed_but_are_not_scraped(self):
        rows = [{'tour_code': 'MSPT', 'tour_name': 'Mid-States Poker Tour', 'schedule_url': 'https://msptpoker.com/', 'scrape_method': 'puppeteer'},
                {'tour_code': 'TPO', 'tour_name': 'Texas Poker Open', 'schedule_url': 'https://tpo.test/', 'scrape_method': 'manual'}]
        with mock.patch.object(scraper, 'sb_get', return_value=rows) as read:
            self.assertEqual(scraper.load_tours(), [('MSPT', 'Mid-States Poker Tour', 'https://msptpoker.com/')])
        self.assertIn('scrape_method', read.call_args[0][1])
        with mock.patch.object(scraper, 'sb_get', return_value=rows[1:]):
            self.assertEqual(scraper.load_tours(), [])

    def test_curated_row_with_the_same_dates_is_not_duplicated(self):
        session = mock.Mock()
        source = 'https://msptpoker.com/'
        curated = {'id': '00000000-0000-0000-0000-000000000009', 'stop_name': 'MSPT Spade Poker Championship (Main Event #328)',
                   'stop_start_date': '2099-10-13', 'stop_end_date': '2099-10-18', 'start_date': '2099-10-13',
                   'data_quality': 'manual_research', 'scrape_script': None, 'source_url': source}
        stops = [{'stop_name': 'Main Event 329 - SPADE POKER CHAMPIONSHIP', 'start': '2099-10-13', 'end': '2099-10-18'},
                 {'stop_name': 'Main Event 330 - MSPT Festival', 'start': '2099-10-28', 'end': '2099-11-01'}]
        with mock.patch.object(sys, 'argv', ['tour_stealth_scraper.py']), \
             mock.patch.object(scraper, 'SUPABASE_KEY', 'offline-key'), \
             mock.patch.object(scraper, 'SUPABASE_URL', OFFLINE_SUPABASE_URL), \
             mock.patch.object(scraper, 'load_tours', return_value=[('MSPT', 'Mid-States Poker Tour', source)]), \
             mock.patch.object(scraper, 'create_session', return_value=session), \
             mock.patch.object(scraper, 'fetch_page', return_value=('poker schedule ' * 100, 'a' * 64, session, source)), \
             mock.patch.object(scraper, 'tour_page_identity', return_value=(True, 'source_owned')), \
             mock.patch.object(scraper, 'extract_stops', return_value=stops), \
             mock.patch.object(scraper, 'sb_get', return_value=[curated]), \
             mock.patch.object(scraper, 'sb_insert', side_effect=lambda _table, rows: len(rows)) as insert, \
             mock.patch.object(scraper, 'update_tour_registry', return_value=True), \
             mock.patch.object(scraper, 'write_heartbeat'), \
             mock.patch.object(scraper.time, 'sleep'):
            scraper.main()
        self.assertEqual([row['stop_name'] for row in insert.call_args[0][1]], ['Main Event 330 - MSPT Festival'])


class TourSourceRegistryMigrationTests(unittest.TestCase):
    """The registry repair pauses only unschedulable sources and keeps every tour listed."""

    def migration(self):
        import glob, os
        root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'supabase', 'migrations')
        paths = glob.glob(os.path.join(root, '*_every_active_tour_source_is_parsed_or_manual.sql'))
        self.assertEqual(len(paths), 1, paths)
        with open(paths[0], encoding='utf-8') as handle:
            return handle.read()

    def test_manual_sources_keep_their_listing_and_their_stop_rows(self):
        sql = self.migration()
        code = '\n'.join(line for line in sql.splitlines() if not line.strip().startswith('--'))
        for tour in ('NAPT', 'CPPT', 'LODGE', 'TPO', 'FPN'):
            self.assertRegex(code, r"\('%s', '(?:defunct|manual)', 'Collector paused 2026-10-17: " % tour)
        self.assertIn("SET scrape_method = 'manual'", code)
        self.assertNotRegex(code, r'(?i)\bis_active\s*=\s*false|\bdelete\b|tour_stop_events')
        self.assertIn('expected 5 sources marked manual', code)
        self.assertIn('expected 4 schedule URLs corrected', code)
        self.assertIn('a target source stopped being listed', code)
        for url in ('https://msptpoker.com/', 'https://borgata.mgmresorts.com/en/casino/poker.html',
                    'https://barpokeropen.com/championship', 'https://www.worldtavernpoker.info/open-2026'):
            self.assertIn(f"'{url}'", code)


class ARunReportsTheRuntimeNotEachSiteTests(unittest.TestCase):
    """Incident 747a7b32 (2026-11-20): 20 of 21 tours fetched, WTP's ended season
    parsed as empty, and the collector exited 1 as a critical runtime failure."""

    TODAY = date(2026, 11, 20)
    URL = 'https://www.worldtavernpoker.info/open-2026'

    def ended_stop(self):
        return {'stop_name': 'World Tavern Poker OPEN 2026', 'start': '2026-10-31', 'end': '2026-11-05'}

    def stored_row(self, **changed):
        row = {'stop_name': 'World Tavern Poker OPEN 2026', 'stop_start_date': '2026-10-31',
               'start_date': '2026-10-31', 'source_url': self.URL}
        row.update(changed)
        return row

    def test_a_known_page_whose_stops_all_ended_is_between_seasons(self):
        self.assertTrue(scraper.season_ended_on_known_page(
            [self.ended_stop()], [self.stored_row()], self.URL, self.TODAY))
        self.assertTrue(scraper.season_ended_on_known_page(
            [self.ended_stop()], [self.stored_row()], self.URL + '/', self.TODAY))

    def test_anything_short_of_that_proof_stays_a_source_error(self):
        f = scraper.season_ended_on_known_page
        self.assertFalse(f([], [self.stored_row()], self.URL, self.TODAY))
        self.assertFalse(f([self.ended_stop()], None, self.URL, self.TODAY))
        self.assertFalse(f([self.ended_stop()], [], self.URL, self.TODAY))
        self.assertFalse(f([self.ended_stop()], [self.stored_row(source_url='https://other.test/x')],
                           self.URL, self.TODAY))
        self.assertFalse(f([dict(self.ended_stop(), stop_name='A New Event')], [self.stored_row()],
                           self.URL, self.TODAY))
        # Still inside the 14-day window: not ended for this purpose.
        self.assertFalse(f([self.ended_stop()], [self.stored_row()], self.URL, date(2026, 11, 10)))
        self.assertFalse(f([dict(self.ended_stop(), end='not-a-date')], [self.stored_row()],
                           self.URL, self.TODAY))

    def test_the_exit_code_is_the_runtime(self):
        self.assertEqual(scraper.run_exit_code(20, 0, 0), 0)
        self.assertEqual(scraper.run_exit_code(0, 0, 0), 1)
        self.assertEqual(scraper.run_exit_code(20, 1, 0), 1)
        self.assertEqual(scraper.run_exit_code(20, 0, 1), 1)

    def run_tours(self, tours, fetch, stops_for, sb_get_rows):
        session, heartbeats, registry = mock.Mock(), [], []
        with mock.patch.object(sys, 'argv', ['tour_stealth_scraper.py']), \
             mock.patch.object(scraper, 'SUPABASE_KEY', 'offline-key'), \
             mock.patch.object(scraper, 'SUPABASE_URL', OFFLINE_SUPABASE_URL), \
             mock.patch.object(scraper, 'load_tours', return_value=tours), \
             mock.patch.object(scraper, 'create_session', return_value=session), \
             mock.patch.object(scraper, 'fetch_page', side_effect=lambda _session, u: (fetch(u)[0], 'a' * 64, session, u)), \
             mock.patch.object(scraper, 'tour_page_identity', side_effect=lambda code, name, url, final, html: (bool(html), 'source_owned')), \
             mock.patch.object(scraper, 'verify_html', side_effect=lambda html: bool(html)), \
             mock.patch.object(scraper, 'extract_stops', side_effect=stops_for), \
             mock.patch.object(scraper, 'sb_get', return_value=sb_get_rows), \
             mock.patch.object(scraper, 'sb_insert', side_effect=lambda table, rows: len(rows)), \
             mock.patch.object(scraper, 'update_tour_registry', side_effect=lambda *a: registry.append(a) or True), \
             mock.patch.object(scraper, 'write_heartbeat', side_effect=lambda **kw: heartbeats.append(kw)), \
             mock.patch.object(scraper.time, 'sleep'):
            scraper.main()
        return heartbeats, {a[0]: a[2] for a in registry}

    def test_one_failing_site_is_that_tours_error_not_a_crash(self):
        tours = [('GOOD', 'Good Tour', 'https://good.test/s'), ('BAD', 'Bad Tour', 'https://bad.test/s')]
        future = {'stop_name': 'Future Classic', 'start': '2099-01-01', 'end': '2099-01-05'}
        heartbeats, status = self.run_tours(
            tours,
            fetch=lambda u: ('poker ' * 100 if 'good' in u else '',),
            stops_for=lambda html, url, *a, **k: [future] if 'good' in url else [],
            sb_get_rows=[],
        )  # no SystemExit
        self.assertEqual(status, {'GOOD': 'active', 'BAD': 'error'})
        self.assertEqual(heartbeats[-1]['run_status'], 'partial')

    def test_ended_championship_requires_held_evidence_and_never_publishes_a_fresh_stop(self):
        url = 'https://www.worldpokertour.com/event/schedule'
        tours = [('WPTPRIME', 'WPT Prime', url)]
        pdf = 'https://cdn.wynnresorts.com/image/upload/v1/visitwynn_pdfs_files/Poker/WPT/WPT_World_Championship_Schedule.pdf'
        stop = {'stop_name':'WPT Prime Championship','start':'2026-12-05','end':'2026-12-12',
                'venue':'Wynn Las Vegas','city':'Las Vegas','state':'NV'}
        held = scraper.build_stop_row('WPTPRIME',stop,pdf,'a'*64,'2026-12-11T10:00:00Z')
        proof = ([stop],pdf,'a'*64)
        for records, primary, expected in (
                ([held], '', 'pending'), ([], '', 'error'),
                ([held], '<li>USA <a href="/event/prime-wpt-new-stop-season-2027">New Stop</a></li>', 'error')):
            with self.subTest(expected=expected), mock.patch.object(scraper, 'datetime', wraps=scraper.datetime) as dt, \
                    mock.patch.object(scraper,'verified_wynn_sources',return_value=(([],'',''),proof)), \
                    mock.patch.object(scraper,'persist_tour_stops') as write, mock.patch.object(sys,'exit') as exit_call:
                dt.now.return_value = scraper.datetime(2026,12,29,12,tzinfo=scraper.timezone.utc)
                heartbeats, status = self.run_tours(tours,
                    fetch=lambda u: ('poker schedule' if u==scraper.WYNN_POKER_PAGE else primary,),
                    stops_for=lambda *a,**kw: [],sb_get_rows=records)
                self.assertEqual(status,{'WPTPRIME':expected})
                self.assertEqual(heartbeats[-1]['run_status'],'success' if expected=='pending' else 'failed')
                self.assertEqual(exit_call.called,expected=='error')
                write.assert_not_called()

    def test_an_ended_season_on_its_known_page_is_pending_and_the_run_succeeds(self):
        tours = [('WTP', 'World Tavern Poker', self.URL)]
        def stops_for(html, url, today=None, code=None, *a, **k):
            # The recency-windowed read is empty; the season read finds the ended stop.
            return [self.ended_stop()] if today and today.year < 2026 else []
        with mock.patch.object(scraper, 'datetime', wraps=scraper.datetime) as dt:
            dt.now.return_value = scraper.datetime(2026, 11, 20, 18, 54, tzinfo=scraper.timezone.utc)
            heartbeats, status = self.run_tours(
                tours, fetch=lambda u: ('poker ' * 100,), stops_for=stops_for,
                sb_get_rows=[self.stored_row()],
            )
        self.assertEqual(status, {'WTP': 'pending'})
        self.assertEqual(heartbeats[-1]['run_status'], 'success')



class ASeasonReadLateIsStillKnownToHaveEndedTests(unittest.TestCase):
    """Alerts 458753 and 458792 (2026-12-18): RunGood's fall season ended on
    Dec 3. The collector first read its page on Oct 10, so the August and
    September stops were held only as curated rows for the same dates, and the
    finished season was reported as a broken page for "exact_route"."""

    TODAY = date(2026, 12, 21)
    OLD = ('https://www.rungood.com/blogs/tour-news-1/'
           'rungood-poker-series-announces-2026-fall-season-golden-expedition')
    PAGE = '''<h2>2026 RunGood Poker Series Fall Schedule</h2><table><thead><tr><th>Dates</th><th>Venue</th><th>Location</th></tr></thead><tbody>
      <tr><td>August 18 to 23</td><td>Caesars Southern Indiana</td><td>Elizabeth, Indiana</td></tr>
      <tr><td>September 15 to 20</td><td>Downstream Casino</td><td>Joplin, Missouri</td></tr>
      <tr><td>November 17 to 22</td><td>Jamul Casino</td><td>Jamul, California</td></tr>
      <tr><td>November 27 to December 3</td><td>Dream Factory Festival at Thunder Valley Casino Resort</td><td>Lincoln, California</td></tr>
      </tbody></table>'''

    def row(self, name, start, end, quality='scraped_inferred', url=OLD):
        return {'stop_name': name, 'stop_start_date': start, 'start_date': start,
                'stop_end_date': end, 'data_quality': quality, 'source_url': url}

    def held(self):
        return [
            self.row('RGPS Golden Expedition Southern Indiana', '2026-08-18', '2026-08-23',
                     'manual_research', 'https://www.pokernews.com/news/2026/08/x.htm'),
            self.row('RGPS Golden Expedition Joplin', '2026-09-15', '2026-09-20', 'manual_research'),
            self.row('Jamul Casino', '2026-11-17', '2026-11-22'),
            self.row('Dream Factory Festival at Thunder Valley Casino Resort',
                     '2026-11-27', '2026-12-03'),
        ]

    def ended(self, rows, url=OLD, page=None, notes=None):
        stops = scraper.extract_stops(page or self.PAGE, url, date(2025, 1, 1), 'RGPS')
        self.assertEqual(len(stops), 4)
        return scraper.season_ended_on_known_page(stops, rows, url, self.TODAY, 'RGPS', notes)

    def test_stops_that_ended_before_the_first_read_are_known_by_their_curated_dates(self):
        self.assertEqual(scraper.extract_stops(self.PAGE, self.OLD, self.TODAY, 'RGPS'), [])
        self.assertTrue(self.ended(self.held()))

    def test_rows_belong_to_the_address_they_were_read_from(self):
        self.assertTrue(self.ended(self.held(), url=self.OLD))
        self.assertFalse(self.ended(
            [dict(r, source_url='https://other.test/x') for r in self.held()], url=self.OLD))

    def test_a_stored_address_is_not_moved_to_a_page_nobody_has_read(self):
        """2026-12-24: the first run of the release that moved these three
        addresses fetched a 404 for RunGood and two home pages with no schedule
        rows, and turned two "between seasons" sources into errors."""
        stored = {
            'RGPS': self.OLD,
            'SEMINOLE': 'https://www.seminolehardrockpokeropen.com/2026-rock-n-roll-poker-open-schedule/',
            'SHRPO': 'https://www.seminolehardrockpokeropen.com/2026-rock-n-roll-poker-open-schedule/',
            'WTP': 'https://www.worldtavernpoker.info/open-2026',
        }
        for code, url in stored.items():
            with self.subTest(tour_code=code):
                self.assertEqual(scraper.select_schedule_url(code, url), url)
        with mock.patch.object(scraper, 'sb_get', return_value=[
                {'tour_code': code, 'schedule_url': url} for code, url in stored.items()]):
            self.assertEqual({code: url for code, _name, url in scraper.load_tours()
                              if code in stored}, stored)
        # The address that was never read is nowhere in the collector.
        with open(scraper.__file__, encoding='utf-8') as handle:
            source = handle.read()
        self.assertNotIn('rungood.com/pages/schedule', source)

    def test_an_unknown_or_uncurated_stop_keeps_the_error_and_is_named(self):
        notes = []
        self.assertFalse(self.ended(self.held()[1:], notes=notes))
        self.assertEqual(notes, ['1 ended stop(s) on the page are not held: '
                                 'Caesars Southern Indiana 2026-08-18'])
        # Same dates are proof only when a person curated the row.
        self.assertFalse(self.ended([dict(r, data_quality='stale') for r in self.held()]))
        # Curated dates alone never prove the page: one stop must be held from it.
        self.assertFalse(self.ended([dict(r, stop_name='Other', data_quality='manual_research')
                                     for r in self.held()]))

    def test_the_collector_records_the_finished_season_as_pending_not_an_error(self):
        registry, session = [], mock.Mock()
        with mock.patch.object(sys, 'argv', ['tour_stealth_scraper.py']), \
             mock.patch.object(scraper, 'SUPABASE_KEY', 'offline-key'), \
             mock.patch.object(scraper, 'SUPABASE_URL', OFFLINE_SUPABASE_URL), \
             mock.patch.object(scraper, 'load_tours', return_value=[('RGPS', 'RunGood', self.OLD)]), \
             mock.patch.object(scraper, 'load_tour_health_map', return_value={}), \
             mock.patch.object(scraper, 'create_session', return_value=session), \
             mock.patch.object(scraper, 'fetch_page', return_value=(self.PAGE, 'a' * 64, session, self.OLD)), \
             mock.patch.object(scraper, 'verify_html', return_value=True), \
             mock.patch.object(scraper, 'sb_get', side_effect=lambda _t, query: [
                 {k: r[k] for k in query.split('select=')[1].split('&')[0].split(',')} for r in self.held()]), \
             mock.patch.object(scraper, 'update_tour_registry', side_effect=lambda *a: registry.append(a) or True), \
             mock.patch.object(scraper, 'update_tour_registry_diagnostics', return_value=True), \
             mock.patch.object(scraper, 'sync_tour_source_alerts', return_value=[]), \
             mock.patch.object(scraper, 'write_heartbeat'), \
             mock.patch.object(scraper.time, 'sleep'), \
             mock.patch.object(scraper, 'datetime', wraps=scraper.datetime) as dt:
            dt.now.return_value = scraper.datetime(2026, 12, 21, 19, 55, tzinfo=scraper.timezone.utc)
            scraper.main()
        self.assertEqual([(a[0], a[2]) for a in registry], [('RGPS', 'pending')])

    def test_an_error_never_quotes_the_reason_a_page_was_accepted(self):
        f = scraper.source_error_reason
        self.assertEqual(f(True, True, 'exact_route', []), '0 stops extracted from a verified page')
        self.assertEqual(f(False, True, 'exact_route', []), 'empty, blocked or non-poker page')
        self.assertEqual(f(False, False, 'schedule_context_mismatch', []), 'schedule_context_mismatch')
        self.assertEqual(f(True, True, 'exact_route', ['no table', 'x']), 'no table; x')


# Trimmed from https://www.wsop.com/schedule/ as served on 2026-11-30 (images
# and framework attributes removed). /tournaments/ and /circuit/ redirect here.
# Each date is wrapped in <time datetime>, which is why WSOP and WSOPC read 0
# stops on 2026-11-26 and 2026-11-29.
WSOP_SCHEDULE_2026_11_30 = (
    '<html><head><title>WSOP Tournament Schedule | Upcoming WSOP Events | WSOP.com</title></head><body>'
    '<h1>WSOP Tournament Schedule</h1><section><h2 class="blind">2026</h2><ul class="series-list">'
    '<li data-competition-type="circuit"><article class="series-card"><a href="/tournaments/wsop-circuit-casino-sanremo/" class="content-wrap has-background"><div class="info"><div><div class="tags"><em class="_badge light" data-competition-type="circuit">CIRCUIT</em><em class="tag light">Online Tickets</em></div><h4 class="series-name">WSOP Circuit - Casino Sanremo</h4><div class="details"><span class="date"><time datetime="2026-11-20">Nov 20 2026</time> - <time datetime="2026-11-30">Nov 30 2026</time></span><div class="venue"><span>Casino Sanremo</span><span class="location"><div class="country-flag" desktopflagsize="18px"></div> Sanremo, Italy</span></div></div></div></div></a></article></li>'
    '<li data-competition-type="circuit"><article class="series-card"><a href="/tournaments/wsop-circuit-harrah-s-cherokee-november-2026/" class="content-wrap has-background"><div class="info"><div><div class="tags"><em class="_badge light" data-competition-type="circuit">CIRCUIT</em><em class="tag light">Online Tickets</em><em class="tag light">ClubGG Qualifiers</em></div><h4 class="series-name">WSOP Circuit - Harrah&#39;s Cherokee</h4><div class="details"><span class="date"><time datetime="2026-11-26">Nov 26 2026</time> - <time datetime="2026-12-07">Dec 07 2026</time></span><div class="venue"><span>Harrah&#39;s Cherokee</span><span class="location"><div class="country-flag" desktopflagsize="18px"></div> Cherokee, NC, United States</span></div></div></div></div></a></article></li>'
    '<li data-competition-type="bracelets"><article class="series-card"><a href="/tournaments/2026-wsop-paradise/" class="content-wrap has-background"><div class="info"><div><div class="tags"><em class="_badge light" data-competition-type="bracelets">BRACELETS</em><em class="tag light">Online Tickets</em><em class="tag light">GGPoker Qualifiers</em><em class="tag light">YouTube Stream</em></div><h4 class="series-name">2026 WSOP Paradise</h4><div class="details"><span class="date"><time datetime="2026-12-02">Dec 02 2026</time> - <time datetime="2026-12-17">Dec 17 2026</time></span><div class="venue"><span>Baha Mar Resort</span><span class="location"><div class="country-flag" desktopflagsize="18px"></div> Nassau, Bahamas</span></div></div></div></div></a></article></li>'
    '</ul></section></body></html>'
)


class WsopScheduleCardTests(unittest.TestCase):
    TODAY = date(2026, 11, 29)
    URL = 'https://www.wsop.com/schedule/'

    def test_wsop_reads_every_current_series_card_from_its_time_elements(self):
        notes = []
        stops = scraper.extract_stops(WSOP_SCHEDULE_2026_11_30, self.URL, self.TODAY, 'WSOP',
                                      diagnostics=notes)
        self.assertEqual(
            [(s['stop_name'], s['start'], s['end']) for s in stops],
            [('WSOP Circuit - Casino Sanremo', '2026-11-20', '2026-11-30'),
             ("WSOP Circuit - Harrah's Cherokee", '2026-11-26', '2026-12-07'),
             ('2026 WSOP Paradise', '2026-12-02', '2026-12-17')],
        )
        self.assertEqual((stops[1]['venue'], stops[1]['city'], stops[1]['state']),
                         ("Harrah's Cherokee", 'Cherokee', 'NC'))
        self.assertNotIn('state', stops[2])          # Nassau, Bahamas is not a US state
        self.assertEqual(notes, [])

    def test_wsopc_keeps_only_us_circuit_cards(self):
        stops = scraper.extract_stops(WSOP_SCHEDULE_2026_11_30, self.URL, self.TODAY, 'WSOPC')
        self.assertEqual(stops, [{
            'stop_name': "WSOP Circuit - Harrah's Cherokee", 'start': '2026-11-26', 'end': '2026-12-07',
            'venue': "Harrah's Cherokee", 'city': 'Cherokee', 'state': 'NC',
        }])
        self.assertEqual(
            scraper.tour_page_identity('WSOPC', 'WSOP Circuit', self.URL, self.URL, WSOP_SCHEDULE_2026_11_30),
            (True, 'source_owned_circuit_cards'),
        )

    def test_a_changed_wsop_page_says_why_it_produced_nothing(self):
        notes = []
        self.assertEqual(scraper.extract_stops('<html><body><h1>WSOP</h1></body></html>', self.URL,
                                               self.TODAY, 'WSOP', diagnostics=notes), [])
        self.assertTrue(notes and 'no WSOP series cards' in notes[0], notes)

    def test_retired_wsop_routes_resolve_to_the_schedule_page(self):
        for code, url in (('WSOP', 'https://www.wsop.com/tournaments/'),
                          ('WSOPC', 'https://www.wsop.com/circuit/')):
            self.assertEqual(scraper.select_schedule_url(code, url), self.URL)
        self.assertEqual({url for code, _name, url in scraper.BUILTIN_TOURS if code in {'WSOP', 'WSOPC'}},
                         {self.URL})

    def test_zero_stops_from_a_valid_page_is_a_logged_error(self):
        class Session:
            def close(self):
                pass

        page = WSOP_SCHEDULE_2026_11_30.replace('<time datetime="', '<time data-x="')
        page = page.replace('Nov 20 2026', '').replace('Nov 26 2026', '').replace('Dec 02 2026', '')
        session = Session()
        lines, registry_updates = [], []
        with mock.patch.object(sys, "argv", ["tour_stealth_scraper.py"]), \
             mock.patch.object(scraper, "SUPABASE_KEY", "offline-key"), \
             mock.patch.object(scraper, "SUPABASE_URL", OFFLINE_SUPABASE_URL), \
             mock.patch.object(scraper, "load_tours", return_value=[("WSOP", "World Series of Poker", self.URL)]), \
             mock.patch.object(scraper, "create_session", return_value=session), \
             mock.patch.object(scraper, "fetch_page", return_value=(page, "a" * 64, session, self.URL)), \
             mock.patch.object(scraper, "verify_html", return_value=True), \
             mock.patch.object(scraper, "sb_get", return_value=[]), \
             mock.patch.object(scraper, "update_tour_registry",
                               side_effect=lambda *args: registry_updates.append(args) or True), \
             mock.patch.object(scraper, "write_heartbeat"), \
             mock.patch.object(scraper, "log", side_effect=lambda msg: lines.append(str(msg))), \
             mock.patch.object(scraper.time, "sleep"):
            with self.assertRaises(SystemExit) as stopped:
                scraper.main()
        self.assertNotEqual(stopped.exception.code, 0)
        errors = [line for line in lines if "ERROR: WSOP parser returned 0 stops" in line]
        self.assertEqual(len(errors), 1, lines)
        self.assertIn("no readable date", errors[0])
        self.assertEqual(registry_updates[-1][2], "error")

    def test_borgata_zero_stops_carries_the_reason(self):
        url = 'https://borgata.mgmresorts.com/en/casino/poker.html'
        card = ('<div data-testid="showcase-item-0"><a aria-label="View details for December Deep Stack" '
                'href="https://assets.contentstack.io/v3/assets/x/y/deep-stack.pdf">img</a>'
                '<h3 data-testid="showcase-item-title">December Deep Stack</h3>'
                '<p data-testid="showcase-item-subtitle">December 1 - 21</p></div>')
        notes = []
        with mock.patch.object(scraper, 'schedule_pdf_text', return_value=''):
            self.assertEqual(scraper.extract_stops(card, url, self.TODAY, 'BORGATA', diagnostics=notes), [])
        self.assertEqual(len(notes), 1)
        self.assertIn('December Deep Stack: schedule PDF unreadable', notes[0])
        notes = []
        self.assertEqual(scraper.extract_stops('<main>poker</main>', url, self.TODAY, 'BORGATA',
                                               diagnostics=notes), [])
        self.assertIn('no Borgata showcase cards', notes[0])

    def test_wave3_tour_hardening_2027_and_borgata_attr_order_and_reversed_dates(self):
        # 2027 Seminole & RGPS seasonal schedules match without hardcoded 2026 names
        self.assertEqual(
            scraper.seminole_schedule_title("<h1>2027 Lucky Hearts Poker Open Schedule</h1>"),
            "2027 Lucky Hearts Poker Open Schedule",
        )
        # Reversed same-month date typo does not wrap into a 350-day range or crash on leap year
        bad_html = "<h2>2026 Schedule</h2><h3>Bad Typo Open</h3><p>Oct 20 - Oct 5</p>"
        self.assertEqual(scraper.extract_stops(bad_html, "https://example.org/schedule", self.TODAY), [])
        # Borgata card with href before aria-label still matches
        url = 'https://borgata.mgmresorts.com/en/casino/poker.html'
        card = ('<div data-testid="showcase-item-0"><a href="https://assets.contentstack.io/v3/assets/x/y/winter.pdf" '
                'aria-label="View details for Winter Poker Open">img</a>'
                '<h3 data-testid="showcase-item-title">Winter Poker Open</h3>'
                '<p data-testid="showcase-item-subtitle">January 5 - 18</p></div>')
        notes = []
        with mock.patch.object(scraper, 'schedule_pdf_text', return_value=''):
            scraper.extract_stops(card, url, self.TODAY, 'BORGATA', diagnostics=notes)
        self.assertTrue(any('Winter Poker Open: schedule PDF unreadable' in n for n in notes), notes)

    def test_borgata_single_two_column_series_weekday_certified_and_unlinked_showcase_not_guessed(self):
        """Regression for 2026-11-24..12-02 BORGATA 8-day scrape_status='error':
        Borgata moved December Deep Stack Week into a SingleTwoColumn block with
        a Contentstack PDF using 'Mon, Dec 7' punctuation while leaving the
        upcoming Winter Poker Open showcase card without a PDF link yet.
        """
        url = 'https://borgata.mgmresorts.com/en/casino/poker.html'
        today = date(2026, 12, 2)
        page = (
            '<div><h2 data-testid="typography">Bad Beat Jackpot</h2>'
            '<p>Progressive jackpot.</p>'
            '<a data-testid="single-two-column-primary-cta" '
            'href="https://static.mgmresorts.com/bad-beat-rules.pdf">View Rules</a></div>'
            '<div><h2 data-testid="typography">SATURDAY SERIES</h2>'
            '<p>April 4 | June 6 | August 8 | October 10 | December 12</p>'
            '<a data-testid="single-two-column-primary-cta" '
            'href="https://assets.contentstack.io/v3/assets/x/y/sat.pdf">View Structure</a></div>'
            '<div><h2 data-testid="typography"> December Deep Stack Week</h2>'
            '<div data-testid="markdown-container"><p>$750 Deep Stack: December 7-9<br>'
            '$1,500 Deep Stack: December 10-12</p></div>'
            '<a data-testid="single-two-column-primary-cta" '
            'href="https://assets.contentstack.io/v3/assets/x/y/deepstack_combine.pdf">View Structures</a></div>'
            '<div data-testid="showcase"><div data-testid="showcase-item-0">'
            '<h3 data-testid="showcase-item-title">Winter Poker Open</h3>'
            '<p data-testid="showcase-item-subtitle">January 5 - 21</p></div>'
            '<div data-testid="showcase-item-1">'
            '<h3 data-testid="showcase-item-title">Frequently Asked Questions</h3></div></div>'
        )
        pdf_text = (
            'Day 1A: Mon, Dec 7 @ 11:15 AM | Day 1B: Tue, Dec 8 @ 11:15 AM | Day 2: Wed, Dec 9\n'
            'Day 1A: Thu, Dec 10 @ 11:15 AM | Day 1B: Fri, Dec 11 @ 11:15 AM | Day 2: Sat, Dec 12\n'
        )
        notes = []
        with mock.patch.object(scraper, 'schedule_pdf_text', return_value=pdf_text) as mock_pdf:
            stops = scraper.extract_stops(page, url, today, 'BORGATA', diagnostics=notes)
        self.assertEqual(
            stops,
            [{
                'stop_name': 'December Deep Stack Week',
                'start': '2026-12-07',
                'end': '2026-12-12',
                'source_scope': 'weekday-certified schedule',
            }],
        )
        # Only December Deep Stack Week had multi-day ranges; Bad Beat & Saturday Series were skipped.
        mock_pdf.assert_called_once_with('https://assets.contentstack.io/v3/assets/x/y/deepstack_combine.pdf')
        # Yearless Winter Poker Open without a PDF link is NEVER guessed and names why.
        self.assertTrue(any('Winter Poker Open: schedule PDF link not published yet' in n for n in notes), notes)

    def test_borgata_single_two_column_rejects_conflicting_years_and_missing_boundary_dates(self):
        url = 'https://borgata.mgmresorts.com/en/casino/poker.html'
        today = date(2026, 12, 2)
        block = (
            '<div><h2 data-testid="typography">December Deep Stack Week</h2>'
            '<p>$750 Deep Stack: December 7-9<br>$1,500 Deep Stack: December 10-12</p>'
            '<a href="https://assets.contentstack.io/v3/assets/x/y/deepstack.pdf" '
            'data-testid="single-two-column-primary-cta">View Structures</a></div>'
        )
        # Conflicting weekday years (Mon Dec 7 = 2026, Tue Dec 7 = 2027) must fail closed
        notes = []
        with mock.patch.object(scraper, 'schedule_pdf_text', return_value='Mon, Dec 7\nTue, Dec 7\nSat, Dec 12'):
            self.assertEqual(scraper.extract_stops(block, url, today, 'BORGATA', diagnostics=notes), [])
        self.assertTrue(any('certify no single year' in n for n in notes), notes)
        # Missing end day in PDF must fail closed
        notes = []
        with mock.patch.object(scraper, 'schedule_pdf_text', return_value='Mon, Dec 7\nTue, Dec 8\nWed, Dec 9'):
            self.assertEqual(scraper.extract_stops(block, url, today, 'BORGATA', diagnostics=notes), [])
        self.assertTrue(any('does not list start/end dates' in n for n in notes), notes)


class TourHardeningAndAll21RegistryTests(unittest.TestCase):
    ALL_21_SCRAPED_CODES = (
        'AUPT', 'BORGATA', 'BPO', 'CLUBWPTG', 'EASTERNPT', 'LIPS', 'MONEYMAKER',
        'MSPT', 'PGT', 'PSOPEN', 'RGPS', 'RRPT', 'SEMINOLE', 'TCH', 'VENETIAN',
        'WPT', 'WPTPRIME', 'WSOP', 'WSOPC', 'WTP', 'WYNN',
    )

    def test_early_layout_drift_requires_two_consecutive_zero_stop_runs_with_series_keywords(self):
        html = '<html><body><h2>Winter Poker Open Championship</h2><p>Schedule coming soon</p></body></html>'
        self.assertFalse(scraper.detect_layout_drift(True, [], html, prior_error_count=0))
        self.assertTrue(scraper.detect_layout_drift(True, [], html, prior_error_count=1))
        self.assertFalse(scraper.detect_layout_drift(False, [], html, prior_error_count=3))
        self.assertFalse(scraper.detect_layout_drift(True, [{'stop_name': 'X'}], html, prior_error_count=3))
        self.assertFalse(scraper.detect_layout_drift(True, [], '<html><body>404 Not Found</body></html>', prior_error_count=3))

    def test_pending_unlinked_cards_captures_borgata_winter_open_without_guessing(self):
        notes = ['Winter Poker Open: schedule PDF link not published yet', 'other diagnostic']
        pending = scraper.extract_pending_unlinked_cards(notes)
        self.assertEqual(pending, ['Winter Poker Open: schedule PDF link not published yet'])

    def test_sync_tour_source_alerts_emits_episode_scoped_firing_and_resolved_twins_without_recurrence_collision(self):
        sent = []
        def fake_opener(req, timeout=15):
            sent.append(json.loads(req.data.decode()))
            class Resp:
                def __enter__(self): return self
                def __exit__(self, *a): return False
                def read(self): return b'77'
            return Resp()

        selectors = {}
        # Outage 1, first failure -> opens episode 1 stale key
        ep1_first = scraper.sync_tour_source_alerts(
            'BORGATA', 'error', 'active', 0, False,
            {'url': 'https://borgata.mgmresorts.com/en/casino/poker.html', 'events_count': 0},
            '2026-12-02T21:00:00+00:00',
            selectors=selectors,
            supabase_url='https://example.supabase.co', service_key='x' * 40, opener=fake_opener,
        )
        self.assertEqual(ep1_first, [('firing', 'tour-source-stale:BORGATA:2026-12-02T21:00:00+00:00')])
        self.assertEqual(selectors['active_stale_event_key'], 'tour-source-stale:BORGATA:2026-12-02T21:00:00+00:00')

        # Outage 1, second failure (layout drift) -> reuses episode 1 stale key + opens drift key
        ep1_second = scraper.sync_tour_source_alerts(
            'BORGATA', 'error', 'error', 1, True,
            {'url': 'https://borgata.mgmresorts.com/en/casino/poker.html', 'events_count': 0},
            '2026-12-02T22:00:00+00:00',
            selectors=selectors,
            supabase_url='https://example.supabase.co', service_key='x' * 40, opener=fake_opener,
        )
        self.assertEqual(ep1_second, [
            ('firing', 'tour-source-stale:BORGATA:2026-12-02T21:00:00+00:00'),
            ('firing', 'tour-layout-drift:BORGATA:2026-12-02T22:00:00+00:00'),
        ])
        self.assertEqual(sent[0]['p_source'], 'local.tour-scraper-runtime')
        self.assertEqual(sent[0]['p_alertname'], 'DailyDigest.tour_sources_stale')
        self.assertEqual(sent[2]['p_alertname'], 'TourLayoutDriftSuspected')

        # Recovery 1 -> resolves exact episode 1 keys and clears them from selectors
        resolved = scraper.sync_tour_source_alerts(
            'BORGATA', 'active', 'error', 2, False,
            {'url': 'https://borgata.mgmresorts.com/en/casino/poker.html', 'events_count': 1},
            '2026-12-02T23:00:00+00:00',
            selectors=selectors,
            supabase_url='https://example.supabase.co', service_key='x' * 40, opener=fake_opener,
        )
        self.assertEqual(resolved, [
            ('resolved', 'tour-source-stale:BORGATA:2026-12-02T21:00:00+00:00:resolved'),
            ('resolved', 'tour-layout-drift:BORGATA:2026-12-02T22:00:00+00:00:resolved'),
        ])
        self.assertNotIn('active_stale_event_key', selectors)
        self.assertNotIn('active_drift_event_key', selectors)
        self.assertEqual(sent[3]['p_status'], 'resolved')
        self.assertEqual(sent[3]['p_payload']['resolves'], 'tour-source-stale:BORGATA:2026-12-02T21:00:00+00:00')
        self.assertEqual(sent[3]['p_payload']['resolved_at'], '2026-12-02T23:00:00+00:00')
        self.assertEqual(sent[4]['p_payload']['resolves'], 'tour-layout-drift:BORGATA:2026-12-02T22:00:00+00:00')

        # Outage 2 a week later -> MUST get a distinct episode key (never collides with Outage 1's :resolved row)
        ep2 = scraper.sync_tour_source_alerts(
            'BORGATA', 'error', 'active', 0, False,
            {'url': 'https://borgata.mgmresorts.com/en/casino/poker.html', 'events_count': 0},
            '2026-12-10T10:00:00+00:00',
            selectors=selectors,
            supabase_url='https://example.supabase.co', service_key='x' * 40, opener=fake_opener,
        )
        self.assertEqual(ep2, [('firing', 'tour-source-stale:BORGATA:2026-12-10T10:00:00+00:00')])
        self.assertNotEqual(ep2[0][1], ep1_first[0][1])

    def test_all_21_scraped_tour_codes_dispatch_safely_and_parse_weekday_commas(self):
        today = date(2026, 12, 2)
        self.assertEqual(len(self.ALL_21_SCRAPED_CODES), 21)
        for code in self.ALL_21_SCRAPED_CODES:
            with self.subTest(tour_code=code):
                url = f'https://example.test/{code.lower()}/schedule'
                repaired = scraper.select_schedule_url(code, url)
                self.assertTrue(repaired.startswith('https://'))
                notes = []
                # Generic empty/benign fixture must never raise for any of the 21 codes.
                out = scraper.extract_stops('<html><body><p>Poker schedule</p></body></html>', repaired, today, code, diagnostics=notes)
                self.assertIsInstance(out, list)
        # Shared weekday-certified parser accepts both punctuated and plain weekdays.
        self.assertEqual(scraper.weekday_certified_year('Dec', 7, 'Mon', today), 2026)
        self.assertEqual(scraper.weekday_certified_year('Dec', 12, 'Sat', today), 2026)


TOUR_FIXTURES = Path(__file__).resolve().parent / 'fixtures' / 'tour-collector'


def tour_fixture(name):
    return (TOUR_FIXTURES / name).read_text(encoding='utf-8')


class APublishedNextSeasonIsReadTests(unittest.TestCase):
    """2026-12-24: Seminole and Ante Up were recorded as "between seasons" while
    their own sites already published the next stops. The pages below are as
    served that day; the .ocr.txt files are tesseract's reading of the two
    schedule pictures Ante Up links."""

    TODAY = date(2026, 12, 24)
    SITE = 'https://www.seminolehardrockpokeropen.com/'
    STORED = SITE + '2026-rock-n-roll-poker-open-schedule/'
    NEXT = SITE + '2027-poker-showdown-schedule/'
    ANTE_UP = 'https://anteupmagazine.com/where-to-play/tour/'
    CHAMPIONSHIP = {'stop_name': 'Ante Up Poker Championship', 'start': '2026-12-24', 'end': '2026-12-30',
                    'venue': 'Venetian Las Vegas', 'source_scope': 'weekday-certified schedule picture'}
    BESTBET = {'stop_name': 'Ante Up Poker Tour bestbet Jacksonville', 'start': '2027-01-27',
               'end': '2027-02-07', 'venue': 'bestbet Jacksonville',
               'source_scope': 'weekday-certified schedule picture'}

    def picture(self, url, host):
        self.assertEqual(host, 'anteupmagazine.com')
        return tour_fixture('ante-up-championship-venetian.ocr.txt' if 'Venetian' in url
                            else 'ante-up-bestbet-jacksonville.ocr.txt')

    def test_seminole_2027_table_is_read_under_its_renamed_columns(self):
        page = tour_fixture('seminole-2027-poker-showdown.html')
        self.assertEqual(scraper.extract_stops(page, self.NEXT, self.TODAY, 'SEMINOLE'), [{
            'stop_name': '2027 Poker Showdown', 'start': '2027-01-12', 'end': '2027-01-26',
            'source_scope': 'dated schedule envelope', 'venue': 'Seminole Hard Rock Hollywood'}])
        self.assertEqual(scraper.extract_stops(
            page.replace('Total Buy-in', 'Prize Amount'), self.NEXT, self.TODAY, 'SEMINOLE'), [])

    def test_the_stored_season_page_names_the_other_season_pages(self):
        links = scraper.season_page_links(tour_fixture('seminole-2026-rock-n-roll.html'), self.STORED)
        self.assertEqual(links[0], self.NEXT)
        self.assertNotIn(self.STORED, links)
        self.assertTrue(all(link.startswith(self.SITE) for link in links))
        self.assertEqual(scraper.season_page_links(
            '<a href="https://evil.test/2027-poker-open-schedule/">x</a>'
            '<a href="/2025-poker-open-schedule/">x</a><a href="/2027-poker-room-rates/">x</a>',
            self.STORED), [])

    def run_main(self, tour, pages, stored):
        inserted, registry, session = [], [], mock.Mock()
        def get(table, query):
            if table == 'poker_venues':
                return [row for row in [
                    {'name': 'Seminole Hard Rock Hollywood', 'city': 'Hollywood', 'state': 'FL'},
                    {'name': 'bestbet Jacksonville', 'city': 'Jacksonville', 'state': 'FL'},
                ] if scraper.urllib.parse.quote(row['name']) in query]
            return stored
        with mock.patch.object(sys, 'argv', ['tour_stealth_scraper.py']), \
             mock.patch.object(scraper, 'SUPABASE_KEY', 'offline-key'), \
             mock.patch.object(scraper, 'SUPABASE_URL', OFFLINE_SUPABASE_URL), \
             mock.patch.object(scraper, 'load_tours', return_value=[tour]), \
             mock.patch.object(scraper, 'load_tour_health_map', return_value={}), \
             mock.patch.object(scraper, 'create_session', return_value=session), \
             mock.patch.object(scraper, 'fetch_page', side_effect=lambda _s, u, **_k: (
                 pages.get(u, ''), 'a' * 64, session, u if u in pages else '')), \
             mock.patch.object(scraper, 'schedule_image_text', side_effect=self.picture), \
             mock.patch.object(scraper, 'sb_get', side_effect=get), \
             mock.patch.object(scraper, 'sb_insert', side_effect=lambda _t, rows: inserted.extend(rows) or len(rows)), \
             mock.patch.object(scraper, 'update_tour_registry', side_effect=lambda *a: registry.append(a) or True), \
             mock.patch.object(scraper, 'update_tour_registry_diagnostics',
                               side_effect=lambda *a: registry.append(a) or True), \
             mock.patch.object(scraper, 'sync_tour_source_alerts', return_value=[]), \
             mock.patch.object(scraper, 'write_heartbeat'), \
             mock.patch.object(scraper.time, 'sleep'), \
             mock.patch.object(scraper, 'datetime', wraps=scraper.datetime) as dt:
            dt.now.return_value = scraper.datetime(2026, 12, 24, 22, 0, tzinfo=scraper.timezone.utc)
            try:
                scraper.main()
            except SystemExit as stopped:
                # The only tour of this run failed; run_exit_code reports that.
                self.assertEqual((stopped.code, registry[0][2]), (1, 'error'))
        return inserted, registry

    def held(self):
        return [{'id': 'r1', 'stop_name': '2026 Rock ‘N’ Roll Poker Open', 'stop_start_date': '2026-11-17',
                 'start_date': '2026-11-17', 'stop_end_date': '2026-12-01',
                 'data_quality': 'scraped_inferred', 'source_url': self.STORED}]

    def test_the_collector_stores_the_next_seminole_series_from_its_own_page(self):
        inserted, registry = self.run_main(
            ('SEMINOLE', 'Seminole Hard Rock Poker', self.STORED),
            {self.STORED: tour_fixture('seminole-2026-rock-n-roll.html'),
             self.NEXT: tour_fixture('seminole-2027-poker-showdown.html')}, self.held())
        self.assertEqual([(r['stop_name'], r['source_url'], r['stop_venue'], r['stop_city'], r['stop_state'])
                          for r in inserted],
                         [('2027 Poker Showdown', self.NEXT, 'Seminole Hard Rock Hollywood', 'Hollywood', 'FL')])
        self.assertIn('City and state from our venue record', inserted[0]['notes'])
        self.assertEqual(registry[0][2:], ('active', 1))

    def test_a_published_next_season_that_cannot_be_read_is_an_error_not_a_pause(self):
        _rows, registry = self.run_main(
            ('SEMINOLE', 'Seminole Hard Rock Poker', self.STORED),
            {self.STORED: tour_fixture('seminole-2026-rock-n-roll.html')}, self.held())
        self.assertEqual(registry[0][2], 'error')
        self.assertIn(f'published schedule not read: {self.NEXT}', registry[1][2])
        # With no later schedule linked, the finished season is still a pause.
        old = tour_fixture('seminole-2026-rock-n-roll.html').replace('2027', '2026')
        _rows, registry = self.run_main(
            ('SEMINOLE', 'Seminole Hard Rock Poker', self.STORED), {self.STORED: old}, self.held())
        self.assertEqual(registry[0][2], 'pending')

    def test_ante_up_reads_the_two_stops_it_publishes_as_pictures(self):
        with mock.patch.object(scraper, 'schedule_image_text', side_effect=self.picture):
            stops = scraper.extract_stops(tour_fixture('ante-up-tour.html'), self.ANTE_UP, self.TODAY, 'AUPT')
        self.assertEqual(stops, [self.CHAMPIONSHIP, self.BESTBET])

    def test_a_venue_without_one_exact_record_is_stored_without_a_city(self):
        inserted, registry = self.run_main(
            ('AUPT', 'Ante Up Poker Tour', self.ANTE_UP),
            {self.ANTE_UP: tour_fixture('ante-up-tour.html')}, [])
        self.assertEqual({r['stop_venue']: (r.get('stop_city'), r.get('stop_state')) for r in inserted},
                         {'Venetian Las Vegas': (None, None), 'bestbet Jacksonville': ('Jacksonville', 'FL')})
        self.assertEqual(registry[0][2:], ('active', 2))

    def test_an_unreadable_picture_is_named_and_never_guessed(self):
        notes = []
        with mock.patch.object(scraper, 'schedule_image_text', return_value=''):
            self.assertEqual(scraper.extract_stops(
                tour_fixture('ante-up-tour.html'), self.ANTE_UP, self.TODAY, 'AUPT', diagnostics=notes), [])
        self.assertEqual(len(notes), 2)
        self.assertTrue(all(note.startswith(scraper.UNREAD_SCHEDULE) for note in notes), notes)

    def test_a_misread_picture_yields_nothing(self):
        text = tour_fixture('ante-up-championship-venetian.ocr.txt')
        f = scraper.ocr_certified_span
        self.assertEqual(f(text, self.TODAY), (date(2026, 12, 24), date(2026, 12, 30)))
        self.assertIsNone(f(text.replace('DECEMBER 27', 'DECEMBER 21'), self.TODAY))
        self.assertIsNone(f(text + '\nJANUARY 19\n', self.TODAY))
        self.assertIsNone(f('Thu Dec 24\nFri Dec 25', self.TODAY))
        self.assertIsNone(f('Thu Dec 24\nFri Dec 25\nSat Jan 2', self.TODAY))
        self.assertIsNone(f('', self.TODAY))

    def test_only_a_picture_on_the_sources_own_host_is_fetched(self):
        with mock.patch.object(scraper.urllib.request, 'urlopen') as opened:
            for url in ('http://anteupmagazine.com/a.jpg', 'https://evil.test/a.jpg', 'https://anteupmagazine.com/a.pdf'):
                self.assertEqual(scraper.schedule_image_text(url, 'anteupmagazine.com'), '')
        opened.assert_not_called()

    def test_world_tavern_has_no_later_schedule_and_stays_between_seasons(self):
        self.assertEqual(scraper.next_season_links(
            '<a href="https://www.worldtavernpoker.info/open-2026">OPEN 2026</a>'
            '<a href="https://worldtavernpoker.com/seasonschedules.aspx">Season Schedule 2027</a>',
            'https://www.worldtavernpoker.info/open-2026', [{'end': '2026-11-05'}]), [])


if __name__ == "__main__":
    unittest.main()
