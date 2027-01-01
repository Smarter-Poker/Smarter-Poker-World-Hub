import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, CheckCircle2, Crosshair, Crown, Shield, Trophy } from 'lucide-react';

/**
 * Verified Club Commander League Trophy Case for Public Player Profiles.
 *
 * Reads GET /api/profile/league-trophies?user_id=<uuid> (zero-PII, non-financial
 * public trophies & active race badges) and links directly to
 * `/hub/commander/leagues/[id]`.
 */

export const LEAGUE_TROPHIES_ENDPOINT = '/api/profile/league-trophies';

const CARD_STYLE = {
  background: 'linear-gradient(180deg, #0D192E 0%, #0A1628 100%)',
  borderRadius: '12px',
  padding: '18px',
  color: '#F2F7FF',
  marginBottom: '16px',
  border: '1px solid rgba(134, 218, 255, 0.28)',
  boxShadow: '0 8px 28px rgba(4, 13, 24, 0.65), inset 0 1px 0 rgba(242, 247, 255, 0.08)',
};

const STAT_TILE = {
  background: '#0A1628',
  border: '1px solid rgba(68, 94, 119, 0.72)',
  borderRadius: '10px',
  padding: '10px 8px',
  textAlign: 'center',
};

const ROW_CARD = {
  display: 'block',
  padding: '12px 14px',
  borderRadius: '10px',
  border: '1px solid rgba(68, 94, 119, 0.72)',
  background: 'rgba(13, 25, 46, 0.88)',
  textDecoration: 'none',
  color: '#F2F7FF',
};

const BADGE_THEMES = Object.freeze({
  'Season Champion': {
    Icon: Crown,
    bg: 'rgba(91, 157, 255, 0.16)',
    border: 'rgba(91, 157, 255, 0.5)',
    color: '#5B9DFF',
  },
  'Clinched Finalist': {
    Icon: CheckCircle2,
    bg: 'rgba(34, 211, 238, 0.16)',
    border: 'rgba(34, 211, 238, 0.45)',
    color: '#22D3EE',
  },
  'Top 3 Podium': {
    Icon: Award,
    bg: 'rgba(16, 84, 174, 0.34)',
    border: 'rgba(134, 218, 255, 0.45)',
    color: '#86DAFF',
  },
  'Bounty Leader': {
    Icon: Crosshair,
    bg: 'rgba(25, 129, 236, 0.22)',
    border: 'rgba(134, 218, 255, 0.4)',
    color: '#86DAFF',
  },
  'Iron Man': {
    Icon: Shield,
    bg: 'rgba(13, 25, 46, 0.95)',
    border: 'rgba(189, 208, 226, 0.42)',
    color: '#BDD0E2',
  },
});

export async function loadLeagueTrophies(userId, fetchImpl = typeof fetch === 'function' ? fetch : null) {
  if (!userId || typeof fetchImpl !== 'function') return { status: 'hidden', data: null };
  try {
    const res = await fetchImpl(`${LEAGUE_TROPHIES_ENDPOINT}?user_id=${encodeURIComponent(userId)}`);
    if (!res || !res.ok) return { status: 'hidden', data: null };
    const body = await res.json();
    if (body && body.success && Array.isArray(body.trophies)) {
      return {
        status: 'ready',
        data: {
          trophies: body.trophies,
          summary: body.summary || {
            titles: body.trophies.reduce((s, t) => s + (Number(t?.titles) || 0), 0),
            podiums: body.trophies.filter((t) => Number(t?.rank) >= 1 && Number(t?.rank) <= 3).length,
            active_races: body.trophies.length,
            total_badges: body.trophies.reduce((s, t) => s + (Array.isArray(t?.badges) ? t.badges.length : 0), 0),
          },
        },
      };
    }
  } catch {
    // Unreachable or 503 hides cleanly.
  }
  return { status: 'hidden', data: null };
}

function BadgeChip({ label }) {
  const theme = BADGE_THEMES[label] || BADGE_THEMES['Top 3 Podium'];
  const Icon = theme.Icon || Award;
  return (
    <span
      data-testid="league-trophy-badge"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '3px 9px',
        borderRadius: '999px',
        background: theme.bg,
        border: `1px solid ${theme.border}`,
        color: theme.color,
        fontSize: '12px',
        fontWeight: 800,
      }}
    >
      <Icon size={12} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export default function LeagueTrophyCase({ userId, isOwnProfile = false, initialData = null }) {
  const hasInitial = Boolean(initialData && Array.isArray(initialData.trophies));
  const [status, setStatus] = useState(hasInitial ? 'ready' : 'loading');
  const [payload, setPayload] = useState(hasInitial ? initialData : null);

  useEffect(() => {
    if (hasInitial) return undefined;
    if (!userId) {
      setStatus('hidden');
      return undefined;
    }
    let cancelled = false;
    setStatus('loading');
    setPayload(null);
    loadLeagueTrophies(userId).then((next) => {
      if (cancelled) return;
      setPayload(next.data);
      setStatus(next.status);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, hasInitial]);

  if (status === 'hidden' || status === 'loading') return null;

  const trophies = Array.isArray(payload?.trophies) ? payload.trophies : [];
  if (trophies.length === 0 && !isOwnProfile) return null;

  const summary = payload?.summary || {
    titles: trophies.reduce((s, t) => s + (Number(t?.titles) || 0), 0),
    podiums: trophies.filter((t) => Number(t?.rank) >= 1 && Number(t?.rank) <= 3).length,
    active_races: trophies.length,
  };

  return (
    <section
      data-testid="league-trophy-case"
      aria-label="Club Commander League Trophies"
      style={CARD_STYLE}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              background: 'rgba(16, 84, 174, 0.34)',
              border: '1px solid rgba(134, 218, 255, 0.42)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#86DAFF',
            }}
          >
            <Trophy size={16} aria-hidden="true" />
          </span>
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#F2F7FF' }}>
              Club Commander League Trophies
            </h3>
            <p style={{ margin: 0, fontSize: '12px', color: '#BDD0E2' }}>
              Verified Season Titles &amp; Active Race Badges
            </p>
          </div>
        </div>
        <Link
          href="/hub/commander/leagues"
          style={{
            fontSize: '12px',
            fontWeight: 700,
            color: '#86DAFF',
            textDecoration: 'none',
          }}
        >
          All Leagues
        </Link>
      </div>

      {trophies.length === 0 ? (
        <div
          style={{
            padding: '14px',
            borderRadius: '10px',
            background: '#0A1628',
            border: '1px solid rgba(68, 94, 119, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <span style={{ fontSize: '13px', color: '#BDD0E2' }}>
            Compete In Club Commander Leagues To Earn Verified Season Trophies And Podium Badges.
          </span>
          <Link
            href="/hub/commander/leagues"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '44px',
              padding: '0 14px',
              borderRadius: '8px',
              background: 'linear-gradient(180deg, #1981EC 0%, #1054AE 55%, #07377E 100%)',
              border: '1px solid rgba(134, 218, 255, 0.45)',
              color: '#F2F7FF',
              fontSize: '12px',
              fontWeight: 800,
              textDecoration: 'none',
            }}
          >
            Browse Leagues
          </Link>
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: '10px',
              marginBottom: '14px',
            }}
          >
            <div style={STAT_TILE}>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#5B9DFF', fontVariantNumeric: 'tabular-nums' }}>
                {Number(summary.titles || 0).toLocaleString('en-US')}
              </div>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#BDD0E2', marginTop: '2px' }}>
                Season Titles
              </div>
            </div>
            <div style={STAT_TILE}>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#86DAFF', fontVariantNumeric: 'tabular-nums' }}>
                {Number(summary.podiums || 0).toLocaleString('en-US')}
              </div>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#BDD0E2', marginTop: '2px' }}>
                Top 3 Podiums
              </div>
            </div>
            <div style={STAT_TILE}>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#F2F7FF', fontVariantNumeric: 'tabular-nums' }}>
                {Number(summary.active_races || trophies.length).toLocaleString('en-US')}
              </div>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#BDD0E2', marginTop: '2px' }}>
                Leagues Played
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {trophies.map((entry) => {
              const leagueId = String(entry.league_id || '');
              const href = `/hub/commander/leagues/${encodeURIComponent(leagueId)}`;
              const badges = Array.isArray(entry.badges) ? entry.badges : [];
              const rankNum = Number(entry.rank);
              const rankText = Number.isFinite(rankNum) && rankNum > 0 ? `#${rankNum}` : 'Active';
              const pointsNum = Number(entry.points) || 0;

              return (
                <Link
                  key={leagueId}
                  href={href}
                  data-testid="league-trophy-entry"
                  style={ROW_CARD}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: '10px',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: 800, color: '#F2F7FF' }}>
                        {entry.league_name}
                      </div>
                      {entry.season && (
                        <div style={{ fontSize: '12px', color: '#BDD0E2', marginTop: '2px' }}>
                          {entry.season}
                        </div>
                      )}
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          background: rankNum === 1 ? 'rgba(34, 211, 238, 0.2)' : 'rgba(16, 84, 174, 0.28)',
                          border: '1px solid rgba(134, 218, 255, 0.42)',
                          color: '#86DAFF',
                          fontSize: '12px',
                          fontWeight: 800,
                        }}
                      >
                        Rank {rankText}
                      </span>
                      <div style={{ fontSize: '12px', fontWeight: 700, color: '#F2F7FF', marginTop: '4px' }}>
                        {pointsNum.toLocaleString('en-US')} Pts
                      </div>
                    </div>
                  </div>

                  {(badges.length > 0 || entry.qualified) && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '6px',
                        marginTop: '10px',
                      }}
                    >
                      {badges.map((badgeLabel) => (
                        <BadgeChip key={badgeLabel} label={badgeLabel} />
                      ))}
                      {entry.qualified && !entry.clinched && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            background: 'rgba(34, 211, 238, 0.12)',
                            border: '1px solid rgba(34, 211, 238, 0.35)',
                            color: '#22D3EE',
                            fontSize: '12px',
                            fontWeight: 700,
                          }}
                        >
                          Qualified
                        </span>
                      )}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
