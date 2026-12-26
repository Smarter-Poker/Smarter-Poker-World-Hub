#!/usr/bin/env python3
"""Phase 3 YouTube ingestion from the operator-owned content_sources registry.

Uses only supported YouTube Data API reads. Creator ingestion follows each
channel's uploads playlist incrementally; sports discovery uses the official
mostPopular chart contract. Third-party audiovisual bytes are never fetched.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
YOUTUBE_API = 'https://www.googleapis.com/youtube/v3'
SOURCE_COLUMNS = (
    'id,name,handle,provider_source_id,uploads_playlist_id,ingest_topic,'
    'ingestion_mode,lifecycle_status,is_active,cadence_minutes,'
    'max_candidates_per_run,expected_daily_candidates,provider_cursor,'
    'region_code,provider_category_id,last_checked_at,rights_status,playback_mode'
)


class QuotaStopped(RuntimeError):
    pass


# A SOURCE YOUTUBE SAYS DOES NOT EXIST IS QUARANTINED, NOT RETRIED (2026-10-15).
# Seven registered channels failed every daily run from 2026-10-03: three
# handles that resolve to no channel (youtube_channel_not_found) and four
# uploads playlists YouTube answers 404 for. The ingestor kept each one
# active, re-asked YouTube every run, recorded the same failure and exited 1,
# so Open Claw paged "/api/cron/video-library-scraper STILL FAILING" daily
# while every other source ingested normally. These answers are the provider
# saying the source is gone, not a transient fault: the source moves to the
# registry's existing 'quarantined' lifecycle (sources() reads only 'active')
# for an operator to correct or retire, and the run that found it is not a
# failed run. Transport errors, quota, 5xx and any other failure still fail
# the run exactly as before.
PERMANENT_SOURCE_ABSENCE = (
    'youtube_channel_not_found',
    'youtube_uploads_playlist_missing',
    'source_missing_channel_identity',
    'youtube_http_404',
)


def is_permanent_source_absence(failure: str | None) -> bool:
    return bool(failure) and any(failure.startswith(code) for code in PERMANENT_SOURCE_ABSENCE)


# A HEALTHY LIBRARY VIDEO NEVER EXPIRES (2026-12-26).
# The public gate hides a video whose check is older than 7 days. Only the Reels
# verifier renewed checks: one player page at a time, 750 a day, shared with the
# sports pool. That was sized for about 2,200 poker and slots videos. By December
# there were 5,942, each was reached about every 18 days, and 3,340 healthy ones
# were hidden. videos.list answers for 50 videos in one request, so this daily run
# renews every poker and slots video in about 120 of the 9,000 daily units. The
# strict verifier still runs and still owns every failure verdict.
LIBRARY_TYPES = ('cash', 'tournament', 'slots')
RENEW_AFTER = timedelta(days=4)
PUBLIC_MAX_AGE = timedelta(days=7)
VIEWER_REGION = 'US'


def playable_in_library(item: dict) -> bool:
    """YouTube says this video is public, embeddable, unrestricted and viewable here."""
    status = item.get('status') or {}
    details = item.get('contentDetails') or {}
    region = details.get('regionRestriction') or {}
    if status.get('privacyStatus') != 'public' or status.get('embeddable') is not True:
        return False
    if (details.get('contentRating') or {}).get('ytRating') == 'ytAgeRestricted':
        return False
    if VIEWER_REGION in (region.get('blocked') or []):
        return False
    return 'allowed' not in region or VIEWER_REGION in region['allowed']


# CREATOR CHAPTERS ARE READ, NEVER INVENTED (2026-11-27).
# A creator's own YouTube chapters live in the video description: lines that
# start with a timestamp, the first at 0:00, at least three, ascending, each at
# least ten seconds long. videos.list already returns snippet.description, so
# the chapters cost no extra quota. Only a list that meets YouTube's own rules
# is stored, each entry marked with CHAPTER_SOURCE, and the titles are kept as
# the creator wrote them. Nothing here ever writes a chapter that the creator
# did not publish: no list means an empty list.
CHAPTER_SOURCE = 'creator_description'
CHAPTER_MIN_COUNT = 3
CHAPTER_MIN_SECONDS = 10
CHAPTER_MAX_COUNT = 100
CHAPTER_TITLE_MAX = 160
_CHAPTER_LINE = re.compile(
    r'^[\s\-*•>]*[(\[]?'
    r'(?:(?P<h>\d{1,2}):(?P<hm>[0-5]\d)|(?P<m>\d{1,3})):(?P<s>[0-5]\d)'
    r'[)\]]?(?=\s|$|[-–—:|.)])'
    r'[\s\-–—:|.)]*(?P<title>.*)$'
)


def _chapter_line(line: str) -> tuple[int, str] | None:
    match = _CHAPTER_LINE.match(line)
    if not match:
        return None
    if match.group('h') is not None:
        seconds = int(match.group('h')) * 3600 + int(match.group('hm')) * 60 + int(match.group('s'))
    else:
        seconds = int(match.group('m')) * 60 + int(match.group('s'))
    return seconds, match.group('title').strip()


def parse_creator_chapters(description: str | None, duration_seconds: int | None = None) -> list[dict]:
    """The creator's chapter list from a YouTube description, or [].

    The list starts at the first line whose timestamp is 0:00 and runs through
    the timestamp lines that follow it (blank lines allowed). Any rule YouTube
    would refuse (fewer than three, not ascending, a chapter under ten
    seconds, an empty title, a start past the end) rejects the whole list.
    """
    if not isinstance(description, str) or not description.strip():
        return []
    lines = description.replace('\r\n', '\n').replace('\r', '\n').split('\n')
    start = None
    for index, line in enumerate(lines):
        parsed = _chapter_line(line)
        if parsed and parsed[0] == 0:
            start = index
            break
    if start is None:
        return []
    chapters: list[dict] = []
    for line in lines[start:]:
        if not line.strip():
            continue
        parsed = _chapter_line(line)
        if not parsed:
            break
        seconds, title = parsed
        if not title:
            return []
        if chapters and seconds - chapters[-1]['start_seconds'] < CHAPTER_MIN_SECONDS:
            return []
        chapters.append({'start_seconds': seconds, 'title': title[:CHAPTER_TITLE_MAX], 'source': CHAPTER_SOURCE})
        if len(chapters) > CHAPTER_MAX_COUNT:
            return []
    if len(chapters) < CHAPTER_MIN_COUNT:
        return []
    if duration_seconds and duration_seconds > 0 and \
            chapters[-1]['start_seconds'] > duration_seconds - CHAPTER_MIN_SECONDS:
        return []
    return chapters


def iso_duration_seconds(value: str | None) -> int | None:
    match = re.fullmatch(r'P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', value or '')
    if not match or not value or value in ('P', 'PT'):
        return None
    days, hours, minutes, seconds = (int(part or 0) for part in match.groups())
    return days * 86400 + hours * 3600 + minutes * 60 + seconds


def item_chapters(item: dict) -> list[dict]:
    snippet = item.get('snippet') or {}
    details = item.get('contentDetails') or {}
    return parse_creator_chapters(snippet.get('description'), iso_duration_seconds(details.get('duration')))


def load_env() -> None:
    env_file = Path(os.environ.get('SP_ENV_FILE') or REPO_ROOT / '.env.local')
    if not env_file.exists():
        return
    for raw in env_file.read_text().splitlines():
        line = raw.strip()
        if line and not line.startswith('#') and '=' in line:
            key, value = line.split('=', 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso_now() -> str:
    return utcnow().isoformat()


def parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        return None


def duration_text(value: str | None) -> str | None:
    match = re.fullmatch(r'PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', value or '')
    if not match:
        return None
    hours, minutes, seconds = (int(part or 0) for part in match.groups())
    return f'{hours}:{minutes:02d}:{seconds:02d}' if hours else f'{minutes}:{seconds:02d}'


def views_text(value: int) -> str:
    if value >= 1_000_000:
        return f'{value / 1_000_000:.1f}M'
    if value >= 1_000:
        return f'{value / 1_000:.0f}K'
    return str(value)


class RegistryIngestor:
    def __init__(self, supabase, api_key: str, dry_run: bool = False):
        self.supabase = supabase
        self.api_key = api_key
        self.dry_run = dry_run
        self.quota_units = 0

    def reserve_quota(self, units: int = 1) -> None:
        if self.dry_run:
            self.quota_units += units
            return
        result = self.supabase.rpc('fn_reserve_video_source_quota', {'p_units': units}).execute()
        if not result.data:
            raise QuotaStopped('daily YouTube quota budget exhausted')
        self.quota_units += units

    def youtube(self, resource: str, params: dict) -> dict:
        self.reserve_quota(1)
        query = urllib.parse.urlencode({**params, 'key': self.api_key})
        request = urllib.request.Request(
            f'{YOUTUBE_API}/{resource}?{query}',
            headers={'Accept': 'application/json', 'User-Agent': 'SmarterPoker-VideoRegistry/1.0'},
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                payload = json.loads(response.read().decode('utf-8'))
        except urllib.error.HTTPError as error:
            detail = error.read(1024).decode('utf-8', errors='replace')
            raise RuntimeError(f'youtube_http_{error.code}: {detail[:240]}') from error
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            raise RuntimeError(f'youtube_transport: {type(error).__name__}') from error
        if not isinstance(payload, dict):
            raise RuntimeError('youtube_malformed_payload')
        return payload

    def sources(self, only_source: str | None = None) -> list[dict]:
        query = (self.supabase.table('content_sources').select(SOURCE_COLUMNS)
                 .eq('kind', 'youtube_channel').eq('provider', 'youtube')
                 .eq('is_active', True).eq('lifecycle_status', 'active')
                 .in_('ingestion_mode', ['creator_uploads', 'sports_chart']))
        if only_source:
            query = query.eq('id', only_source)
        rows = query.order('last_checked_at', desc=False, nullsfirst=True).limit(500).execute().data or []
        now = utcnow()
        return [row for row in rows if only_source or not parse_time(row.get('last_checked_at'))
                or parse_time(row.get('last_checked_at')) + timedelta(minutes=row['cadence_minutes']) <= now]

    def resolve_channel(self, source: dict) -> dict:
        channel_id = source.get('provider_source_id')
        params = {'part': 'id,contentDetails,snippet', 'maxResults': 1}
        if channel_id and channel_id.startswith('UC'):
            params['id'] = channel_id
        else:
            handle = (source.get('handle') or '').lstrip('@')
            if not handle:
                raise RuntimeError('source_missing_channel_identity')
            params['forHandle'] = handle
        payload = self.youtube('channels', params)
        items = payload.get('items') or []
        if len(items) != 1:
            raise RuntimeError('youtube_channel_not_found')
        channel = items[0]
        playlist = (((channel.get('contentDetails') or {}).get('relatedPlaylists') or {}).get('uploads'))
        if not channel.get('id') or not playlist:
            raise RuntimeError('youtube_uploads_playlist_missing')
        resolved = {'provider_source_id': channel['id'], 'uploads_playlist_id': playlist}
        if not self.dry_run and (channel['id'] != channel_id or playlist != source.get('uploads_playlist_id')):
            self.supabase.table('content_sources').update({**resolved, 'updated_at': iso_now()}).eq('id', source['id']).execute()
        return {**source, **resolved}

    def creator_candidates(self, source: dict) -> tuple[list[str], dict]:
        source = self.resolve_channel(source)
        cursor = source.get('provider_cursor') or {}
        high_video = cursor.get('video_id')
        high_published = cursor.get('published_at')
        ids: list[str] = []
        newest = None
        page_token = None
        cap = min(int(source.get('max_candidates_per_run') or 50), 500)
        while len(ids) < cap:
            params = {
                'part': 'snippet,contentDetails', 'playlistId': source['uploads_playlist_id'],
                'maxResults': min(50, cap - len(ids)),
            }
            if page_token:
                params['pageToken'] = page_token
            payload = self.youtube('playlistItems', params)
            items = payload.get('items') or []
            stop = False
            for item in items:
                snippet = item.get('snippet') or {}
                video_id = ((item.get('contentDetails') or {}).get('videoId')
                            or (snippet.get('resourceId') or {}).get('videoId'))
                published = snippet.get('publishedAt') or (item.get('contentDetails') or {}).get('videoPublishedAt')
                if video_id == high_video or (high_published and published and published <= high_published):
                    stop = True
                    break
                if video_id:
                    ids.append(video_id)
                    if newest is None:
                        newest = {'video_id': video_id, 'published_at': published}
            page_token = payload.get('nextPageToken')
            if stop or not page_token or not items:
                break
        return ids, newest or cursor

    def sports_candidates(self, source: dict) -> tuple[list[str], dict]:
        retrieved = iso_now()
        payload = self.youtube('videos', {
            'part': 'id', 'chart': 'mostPopular',
            'videoCategoryId': source.get('provider_category_id') or '17',
            'regionCode': source.get('region_code') or 'US',
            'maxResults': min(int(source.get('max_candidates_per_run') or 50), 50),
        })
        ids = [item.get('id') for item in payload.get('items') or [] if item.get('id')]
        return ids, {
            'retrieved_at': retrieved,
            'region_code': source.get('region_code') or 'US',
            'category_id': source.get('provider_category_id') or '17',
            'video_ids': ids,
        }

    def metadata(self, ids: list[str]) -> list[dict]:
        rows = []
        for start in range(0, len(ids), 50):
            payload = self.youtube('videos', {
                'part': 'snippet,contentDetails,status,statistics',
                'id': ','.join(ids[start:start + 50]), 'maxResults': 50,
            })
            rows.extend(payload.get('items') or [])
        return rows

    @staticmethod
    def qualify(source: dict, item: dict) -> tuple[dict | None, str | None]:
        video_id = item.get('id')
        snippet = item.get('snippet') or {}
        status = item.get('status') or {}
        details = item.get('contentDetails') or {}
        if not video_id or not snippet.get('title') or not snippet.get('channelId'):
            return None, 'metadata_incomplete'
        if status.get('privacyStatus') != 'public':
            return None, 'not_public'
        if status.get('embeddable') is not True:
            return None, 'not_embeddable'
        thumbnails = snippet.get('thumbnails') or {}
        thumbnail = next((thumbnails[key].get('url') for key in ('maxres', 'standard', 'high', 'medium', 'default')
                          if thumbnails.get(key, {}).get('url')), None)
        if not thumbnail or not snippet.get('publishedAt'):
            return None, 'metadata_incomplete'
        topic = source.get('ingest_topic')
        video_type = 'slots' if topic == 'casino_slots' else ('sports' if topic == 'sports' else 'cash')
        view_count = int((item.get('statistics') or {}).get('viewCount') or 0)
        now = iso_now()
        return {
            'youtube_video_id': video_id,
            'source_id': source.get('id'),
            'source_name': snippet.get('channelTitle') or source['name'],
            'type': video_type,
            'title': snippet['title'][:500],
            'views_count': view_count,
            'views_text': views_text(view_count),
            'duration': duration_text(details.get('duration')),
            'thumbnail_url': thumbnail,
            'video_url': f'https://www.youtube.com/watch?v={video_id}',
            'published_at': snippet['publishedAt'],
            'scraped_at': now,
            'updated_at': now,
            'availability_status': 'verified',
            'embeddable': True,
            'availability_checked_at': now,
            'availability_failure_reason': None,
            'availability_source': 'youtube_data_api_v3',
            'made_for_kids': status.get('madeForKids'),
            'provider_channel_id': snippet['channelId'],
            'provider_retrieved_at': now,
        }, None

    def existing_ids(self, ids: list[str]) -> set[str]:
        existing = set()
        for start in range(0, len(ids), 100):
            result = (self.supabase.table('video_library_videos').select('youtube_video_id')
                      .in_('youtube_video_id', ids[start:start + 100]).execute())
            existing.update(row['youtube_video_id'] for row in result.data or [])
        return existing

    def record(self, source: dict, operation_id: str, status: str, counts: dict,
               cursor_before: dict, cursor_after: dict, failure_code: str | None) -> None:
        if self.dry_run:
            return
        self.supabase.rpc('fn_record_video_source_observation', {
            'p_operation_id': operation_id, 'p_source_id': source['id'], 'p_status': status,
            'p_candidates': counts['candidates'], 'p_qualified': counts['qualified'],
            'p_inserted': counts['inserted'], 'p_duplicates': counts['duplicates'],
            'p_rejected': counts['rejected'], 'p_quota_units': counts['quota_units'],
            'p_cursor_before': cursor_before, 'p_cursor_after': cursor_after,
            'p_failure_code': failure_code,
        }).execute()

    def process(self, source: dict) -> dict:
        operation_id = str(uuid.uuid4())
        cursor_before = source.get('provider_cursor') or {}
        quota_before = self.quota_units
        counts = {'candidates': 0, 'qualified': 0, 'inserted': 0, 'duplicates': 0,
                  'rejected': 0, 'quota_units': 0}
        cursor_after = cursor_before
        status, failure = 'failed', None
        chapters_stored, chapter_failure = 0, None
        try:
            if source['ingestion_mode'] == 'sports_chart':
                ids, cursor_after = self.sports_candidates(source)
            else:
                ids, cursor_after = self.creator_candidates(source)
            counts['candidates'] = len(ids)
            metadata = self.metadata(ids) if ids else []
            chapters_by_id = {item.get('id'): item_chapters(item) for item in metadata if item.get('id')}
            qualified = []
            for item in metadata:
                row, reason = self.qualify(source, item)
                if row:
                    qualified.append(row)
                else:
                    counts['rejected'] += 1
                    failure = failure or reason
            counts['qualified'] = len(qualified)
            existing = self.existing_ids([row['youtube_video_id'] for row in qualified]) if qualified else set()
            counts['duplicates'] = len(existing)
            new_rows = [row for row in qualified if row['youtube_video_id'] not in existing]
            inserted_count = len(new_rows)
            if new_rows and not self.dry_run:
                result = self.supabase.table('video_library_videos').upsert(
                    new_rows, on_conflict='youtube_video_id', ignore_duplicates=True
                ).execute()
                inserted_count = len(result.data or [])
                counts['duplicates'] += len(new_rows) - inserted_count
                for inserted in result.data or []:
                    video_id = inserted.get('id')
                    if not video_id:
                        raise RuntimeError('inserted_video_missing_id')
                    self.supabase.rpc('fn_enqueue_video_enrichment', {
                        'p_video_id': video_id, 'p_generation': 1,
                    }).execute()
                    chapters = chapters_by_id.get(inserted.get('youtube_video_id')) or []
                    if chapters:
                        # The enrichment record exists now: fn_enqueue_video_enrichment
                        # creates it. A chapter write never fails the ingestion.
                        try:
                            if self.store_chapters(video_id, chapters):
                                chapters_stored += 1
                        except Exception as error:
                            chapter_failure = f'chapters_store: {type(error).__name__}'
            counts['inserted'] = inserted_count
            status = 'succeeded' if counts['inserted'] else 'empty'
        except QuotaStopped as error:
            status, failure = 'quota_stopped', str(error)
            cursor_after = cursor_before
        except Exception as error:
            status, failure = 'failed', str(error)[:240]
            cursor_after = cursor_before
        counts['quota_units'] = self.quota_units - quota_before
        self.record(source, operation_id, status, counts, cursor_before, cursor_after, failure)
        if status == 'failed' and is_permanent_source_absence(failure):
            try:
                self.quarantine(source)
                status = 'quarantined'
            except Exception as error:  # the source stays active, so the run still fails
                failure = f'{failure} (quarantine refused: {type(error).__name__})'[:240]
        return {'operation_id': operation_id, 'source_id': source['id'], 'source_name': source['name'],
                'topic': source['ingest_topic'], 'status': status, **counts,
                'chapters_stored': chapters_stored, 'chapter_failure': chapter_failure,
                'failure_code': failure}

    def store_chapters(self, video_id: str, chapters: list[dict]) -> bool:
        """Write a validated creator chapter list to the video's enrichment record."""
        if not chapters or any(entry.get('source') != CHAPTER_SOURCE for entry in chapters):
            return False
        if self.dry_run:
            return True
        result = (self.supabase.table('video_enrichment_records')
                  .update({'chapters': chapters, 'updated_at': iso_now()})
                  .eq('video_id', video_id).execute())
        return bool(result.data)

    def backfill_chapters(self, max_videos: int) -> dict:
        """One-off: read creator chapters for videos already in the public catalog.

        Uses the same videos.list read and quota reservation as ingestion (one
        unit per 50 videos). Only a list that passes parse_creator_chapters is
        written; a video without one is left as it is. Safe to re-run.
        """
        quota_before = self.quota_units
        summary = {'mode': 'chapter_backfill', 'dry_run': self.dry_run, 'scanned': 0, 'fetched': 0,
                   'with_chapters': 0, 'stored': 0, 'missing_record': 0, 'status': 'succeeded',
                   'failure_code': None}
        ids: list[str] = []
        offset = 0
        while len(ids) < max_videos:
            page = (self.supabase.table('video_library_public_catalog').select('youtube_video_id')
                    .order('youtube_video_id').range(offset, offset + 999).execute()).data or []
            ids.extend(row['youtube_video_id'] for row in page if row.get('youtube_video_id'))
            if len(page) < 1000:
                break
            offset += 1000
        ids = list(dict.fromkeys(ids))[:max_videos]
        summary['scanned'] = len(ids)
        try:
            for start in range(0, len(ids), 50):
                batch = ids[start:start + 50]
                items = self.metadata(batch)
                summary['fetched'] += len(items)
                found = {item.get('id'): item_chapters(item) for item in items if item.get('id')}
                found = {video: chapters for video, chapters in found.items() if chapters}
                if not found:
                    continue
                summary['with_chapters'] += len(found)
                rows = (self.supabase.table('video_library_videos').select('id,youtube_video_id')
                        .in_('youtube_video_id', list(found)).execute()).data or []
                for row in rows:
                    if self.store_chapters(row['id'], found[row['youtube_video_id']]):
                        summary['stored'] += 1
                    else:
                        summary['missing_record'] += 1
        except QuotaStopped as error:
            summary['status'], summary['failure_code'] = 'quota_stopped', str(error)
        except Exception as error:
            summary['status'], summary['failure_code'] = 'failed', str(error)[:240]
        summary['quota_units'] = self.quota_units - quota_before
        return summary

    def library_rows_checked_before(self, cutoff: datetime) -> list[dict]:
        """Every poker and slots video whose last good check is older than cutoff."""
        rows: list[dict] = []
        after = ''
        while True:
            query = (self.supabase.table('video_library_videos').select('youtube_video_id')
                     .in_('type', list(LIBRARY_TYPES)).eq('availability_status', 'verified').eq('embeddable', True)
                     .in_('moderation_state', ['active', 'restored']).is_('taken_down_at', 'null')
                     .lt('availability_checked_at', cutoff.isoformat()))
            if after:
                query = query.gt('youtube_video_id', after)
            page = query.order('youtube_video_id').limit(1000).execute().data or []
            rows.extend(page)
            if len(page) < 1000:
                return rows
            after = page[-1]['youtube_video_id']

    def renew_library(self) -> dict:
        """Renew the check on every poker and slots video before the public gate hides it.

        Only a yes from YouTube is written. A video YouTube does not return, or no
        longer lets us play, is left alone: it expires on time and the strict
        verifier records why. An empty answer for a whole batch is a fault, not
        fifty deleted videos.
        """
        quota_before = self.quota_units
        summary = {'mode': 'library_renewal', 'due': 0, 'renewed': 0, 'not_playable': 0, 'expired': 0,
                   'status': 'succeeded', 'failure_code': None}
        not_playable: set[str] = set()
        try:
            due = [row['youtube_video_id'] for row in self.library_rows_checked_before(utcnow() - RENEW_AFTER)]
            summary['due'] = len(due)
            for start in range(0, len(due), 50):
                batch = due[start:start + 50]
                asked_at = iso_now()
                items = self.metadata(batch)
                if not items and len(batch) >= 5:
                    raise RuntimeError('youtube_empty_batch')
                playable = [item['id'] for item in items if item.get('id') in batch and playable_in_library(item)]
                not_playable.update(set(batch) - set(playable))
                if playable and not self.dry_run:
                    # Still verified and still older: a verdict written meanwhile wins.
                    result = (self.supabase.table('video_library_videos')
                              .update({'availability_checked_at': asked_at,
                                       'availability_source': 'youtube_data_api_v3'})
                              .in_('youtube_video_id', playable).eq('availability_status', 'verified')
                              .eq('embeddable', True).lt('availability_checked_at', asked_at).execute())
                    summary['renewed'] += len(result.data or [])
        except QuotaStopped as error:
            summary['status'], summary['failure_code'] = 'quota_stopped', str(error)
        except Exception as error:
            summary['status'], summary['failure_code'] = 'failed', str(error)[:240]
        summary['not_playable'] = len(not_playable)
        if not self.dry_run and summary['status'] != 'failed':
            # The library can outgrow any limit. What is measured is what players lost.
            try:
                hidden = {row['youtube_video_id'] for row in self.library_rows_checked_before(utcnow() - PUBLIC_MAX_AGE)}
                summary['expired'] = len(hidden - not_playable)
                if summary['expired']:
                    summary['status'] = 'failed'
                    summary['failure_code'] = summary['failure_code'] or 'healthy_library_videos_are_hidden'
            except Exception as error:
                summary['status'], summary['failure_code'] = 'failed', str(error)[:240]
        summary['quota_units'] = self.quota_units - quota_before
        return summary

    def quarantine(self, source: dict) -> None:
        """Move a source YouTube says does not exist out of the active registry.

        Guarded on lifecycle_status 'active' so an operator's own decision about
        the row (paused, retired) is never overwritten. The failed observation is
        already recorded by fn_record_video_source_observation above.
        """
        if self.dry_run:
            return
        (self.supabase.table('content_sources')
         .update({'lifecycle_status': 'quarantined', 'updated_at': iso_now()})
         .eq('id', source['id']).eq('lifecycle_status', 'active').execute())

    def run(self, source_id: str | None = None, max_sources: int = 500) -> dict:
        rows = self.sources(source_id)[:max_sources]
        results = []
        for source in rows:
            result = self.process(source)
            results.append(result)
            print(json.dumps(result, sort_keys=True), flush=True)
            if result['status'] == 'quota_stopped':
                break
        totals = {key: sum(row[key] for row in results) for key in
                  ('candidates', 'qualified', 'inserted', 'duplicates', 'rejected', 'quota_units')}
        return {'ran_at': iso_now(), 'dry_run': self.dry_run, 'sources_due': len(rows),
                'sources_processed': len(results), 'totals': totals, 'results': results}


def main() -> int:
    parser = argparse.ArgumentParser(description='Registry-driven YouTube Video Library ingestion')
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--source-id')
    parser.add_argument('--max-sources', type=int, default=500)
    parser.add_argument('--preflight-only', action='store_true')
    parser.add_argument('--renew-library-only', action='store_true',
                        help='Renew the poker and slots checks, then exit without ingesting')
    parser.add_argument('--backfill-chapters', type=int, default=0,
                        help='One-off: read creator chapters for up to N catalog videos, then exit')
    args = parser.parse_args()
    load_env()
    url = (os.environ.get('NEXT_PUBLIC_SUPABASE_URL') or '').strip()
    service_key = (os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or '').strip()
    youtube_key = (os.environ.get('YOUTUBE_DATA_API_KEY') or os.environ.get('YOUTUBE_API_KEY') or '').strip()
    if not url or not service_key or not youtube_key:
        print('Missing required Supabase or YouTube Data API configuration', file=sys.stderr)
        return 2
    from supabase import create_client
    db = create_client(url, service_key)
    required = db.table('content_sources').select(SOURCE_COLUMNS).limit(1).execute()
    if required.data is None:
        print('Source registry preflight failed', file=sys.stderr)
        return 2
    if args.preflight_only:
        print(json.dumps({'ok': True, 'mode': 'registry-youtube-data-api-v3'}))
        return 0
    ingestor = RegistryIngestor(db, youtube_key, dry_run=args.dry_run)
    if args.backfill_chapters:
        summary = ingestor.backfill_chapters(max(1, min(args.backfill_chapters, 10000)))
        print(json.dumps(summary, sort_keys=True))
        return 0 if summary['status'] == 'succeeded' else 1
    # First, so that a long ingest can never use the time or the quota it needs.
    renewal = {'status': 'succeeded'} if args.source_id else ingestor.renew_library()
    print(json.dumps(renewal, sort_keys=True), flush=True)
    if args.renew_library_only:
        return 0 if renewal['status'] == 'succeeded' else 1
    summary = ingestor.run(args.source_id, max(1, min(args.max_sources, 500)))
    print(json.dumps(summary, sort_keys=True))
    return max(run_exit_code(summary), 0 if renewal['status'] == 'succeeded' else 1)


def run_exit_code(summary: dict) -> int:
    """1 when any source failed this run. A quarantined source is not a failure:
    the provider answered that it does not exist and the registry now says so."""
    return 1 if any(row['status'] == 'failed' for row in summary['results']) else 0


if __name__ == '__main__':
    raise SystemExit(main())
