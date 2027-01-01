/**
 * 1-Tap "Add To Calendar (.ics)" Subscription & Event Download Control (`P6-15`)
 *
 * Connects World Hub player views (`/hub/commander/venue/[id]`, `/hub/commander/venues/[id]`,
 * `/hub/commander/leagues`, `/hub/commander/tournament-hub`) to the RFC 5545
 * `/api/commander/public/calendar-feed` endpoint with both:
 *   - Direct HTTPS `.ics` file download (`Download .ics Calendar`)
 *   - Live `webcal://` calendar subscription + 1-tap feed URL copy (`Subscribe Calendar`)
 *
 * Strictly `+0` new `pages/` files, `>= 44px` touch targets, House Title Case,
 * zero prohibited hues, and zero en/em-dashes.
 */
import { useState, useMemo } from 'react';
import { Calendar, CalendarPlus, Copy, CheckCircle } from 'lucide-react';
import { usePlayerLocale } from '../../lib/commander/usePlayerLocale';

const DEFAULT_ORIGIN = 'https://smarter.poker';

export function buildCalendarFeedUrls({
  venueId = null,
  tournamentId = null,
  leagueId = null,
  origin = '',
} = {}) {
  const params = new URLSearchParams();
  if (tournamentId && String(tournamentId).trim()) {
    params.set('tournament_id', String(tournamentId).trim());
  } else if (leagueId && String(leagueId).trim()) {
    params.set('league_id', String(leagueId).trim());
  } else if (venueId !== null && venueId !== undefined && String(venueId).trim()) {
    params.set('venue_id', String(venueId).trim());
  } else {
    return null;
  }

  const resolvedOrigin = String(
    origin
    || (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : DEFAULT_ORIGIN)
  )
    .trim()
    .replace(/\/+$/, '');

  const basePath = `/api/commander/public/calendar-feed?${params.toString()}`;
  const subParams = new URLSearchParams(params);
  subParams.set('subscribe', '1');
  const subPath = `/api/commander/public/calendar-feed?${subParams.toString()}`;
  const httpsFeedUrl = `${resolvedOrigin}${subPath}`;
  const hostAndPath = httpsFeedUrl.replace(/^https?:\/\//i, '');
  const webcalUrl = `webcal://${hostAndPath}`;

  return {
    downloadUrl: basePath,
    httpsFeedUrl,
    webcalUrl,
  };
}

export default function CalendarSubscribeButton({
  venueId = null,
  tournamentId = null,
  leagueId = null,
  label = '',
  compact = false,
}) {
  const { t } = usePlayerLocale();
  const tr = (key, fallback) => {
    const res = typeof t === 'function' ? t(key) : '';
    return res && res !== key ? res : fallback;
  };
  const resolvedHeading = label || tr('calendar_feed_title', 'Live Event Calendar (.ICS)');
  const [copied, setCopied] = useState(false);

  const urls = useMemo(
    () => buildCalendarFeedUrls({ venueId, tournamentId, leagueId }),
    [venueId, tournamentId, leagueId]
  );

  if (!urls) return null;

  const handleCopyFeed = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(urls.httpsFeedUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      setCopied(false);
    }
  };

  if (compact) {
    return (
      <div
        data-testid="calendar-subscribe-control"
        className="flex flex-wrap items-center gap-2"
      >
        <a
          href={urls.downloadUrl}
          download
          data-testid="calendar-download-ics-btn"
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1054AE] hover:bg-[#2563EB] border border-[#F2F7FF]/30 text-xs font-bold text-[#F2F7FF] inline-flex items-center gap-2 transition-colors"
        >
          <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{tr('calendar_download_ics', 'Download .ICS Calendar')}</span>
        </a>
        <a
          href={urls.webcalUrl}
          data-testid="calendar-subscribe-webcal-btn"
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0A192F] hover:bg-[#132240] border border-[#445E77] hover:border-[#1054AE] text-xs font-bold text-[#F2F7FF] inline-flex items-center gap-2 transition-colors"
        >
          <CalendarPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{tr('calendar_subscribe_webcal', 'Subscribe Calendar')}</span>
        </a>
      </div>
    );
  }

  return (
    <section
      aria-label={resolvedHeading}
      data-testid="calendar-subscribe-control"
      className="cmd-panel p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <CalendarPlus className="w-5 h-5 text-[#F2F7FF] shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[#F2F7FF]">{resolvedHeading}</h3>
        </div>
        <span className="text-xs text-[#9FB3C8]">Apple, Google &amp; Outlook (.ICS)</span>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <a
          href={urls.downloadUrl}
          download
          data-testid="calendar-download-ics-btn"
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#2563EB] border border-[#F2F7FF]/30 text-xs font-bold text-[#F2F7FF] inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{tr('calendar_download_ics', 'Download .ICS Calendar')}</span>
        </a>

        <a
          href={urls.webcalUrl}
          data-testid="calendar-subscribe-webcal-btn"
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132240] border border-[#445E77] hover:border-[#1054AE] text-xs font-bold text-[#F2F7FF] inline-flex items-center justify-center gap-2 transition-colors"
        >
          <CalendarPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{tr('calendar_subscribe_webcal', 'Subscribe Calendar')}</span>
        </a>

        <button
          type="button"
          data-testid="calendar-copy-feed-btn"
          onClick={handleCopyFeed}
          className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132240] border border-[#445E77] text-xs font-bold text-[#BDD0E2] inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          {copied ? (
            <>
              <CheckCircle className="w-4 h-4 text-[#5B9DFF] shrink-0" aria-hidden="true" />
              <span className="text-[#5B9DFF]">{tr('calendar_copied_url', 'Feed URL Copied')}</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{tr('calendar_copy_url', 'Copy Feed URL')}</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
