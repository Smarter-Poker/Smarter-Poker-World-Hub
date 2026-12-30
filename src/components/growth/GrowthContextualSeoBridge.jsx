/**
 * GrowthContextualSeoBridge
 * ============================================================================
 * #SMARTERDESIGN Contextual Lead-Capture & 1-Field Inline Micro-Capture Bridge
 * Across 133 High-Intent SEO Pages:
 *  - kind="tool": All 52 /tools/* Calculators (via ToolPageShell)
 *  - kind="state": All 51 /poker-rooms/states/[state] US State & DC Guides
 *  - kind="rule": All 30 /rules/[slug] Official TDA & RROP Floor Rules
 *
 * House Rules:
 *  - 100% CSS Module styling (#081121 dark navy, 1px steel rim, #38bdf8 ice-blue,
 *    #1d4ed8 cobalt primary CTA, #f8fafc white, #cbd5e1 silver)
 *  - Zero inline style objects, zero banned hues, Title Case copy, zero em/en dashes
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import styles from './GrowthContextualSeoBridge.module.css';

const CHARITY_TOOL_SLUGS = new Set([
  'payout-calculator',
  'bounty-calculator',
  'mystery-bounty-tracker',
  'satellite-calculator',
  'late-reg-calculator',
  'poker-tax-calculator',
]);

const HOME_HOST_TOOL_SLUGS = new Set([
  'blind-structure-calculator',
  'chop-calculator',
  'home-game-kit',
  'home-game-director',
  'tournament-clock',
  'shot-clock',
  'icm-calculator',
  'bubble-factor-calculator',
  'm-ratio-calculator',
  'side-pot-calculator',
  'who-wins-calculator',
  'mixed-game-placards',
  'rake-calculator',
  'straddle-calculator',
  'session-planner',
  'table-selection-calculator',
  'poker-trip-planner',
]);

const ONLINE_PLAYER_TOOL_SLUGS = new Set([
  'poker-odds-calculator',
  'pot-odds-calculator',
  'outs-calculator',
  'plo-outs-calculator',
  'plo-bet-calculator',
  'multiway-all-in-calculator',
  'bluff-catching-calculator',
  'board-texture-analyzer',
  'geometric-bet-calculator',
  'spr-calculator',
  'multi-street-ev-calculator',
  '3bet-calculator',
  'iso-calculator',
  'push-fold-calculator',
  'heads-up-push-fold-calculator',
  'blind-vs-blind-calculator',
  'preflop-ranges',
  'bankroll-calculator',
  'variance-calculator',
  'winrate-confidence-calculator',
  'poker-winrate-calculator',
  'staking-calculator',
  'shot-taking-calculator',
  'promo-ev-calculator',
  'mtt-grind-planner',
  'hand-converter',
  'format-quiz',
  'poker-iq-test',
  'warmup-cooldown-routine',
]);

export function buildInternalBridgeHref(rawHref, surfaceSlug = 'calculator') {
  const cleanSurface = String(surfaceSlug || 'calculator')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'calculator';
  const raw = String(rawHref || '/start/hub').trim();
  const qIdx = raw.indexOf('?');
  const pathname = qIdx === -1 ? raw : raw.slice(0, qIdx);
  const existingSearch = qIdx === -1 ? '' : raw.slice(qIdx + 1);
  const params = new URLSearchParams(existingSearch);
  params.set('utm_source', 'world_hub_internal');
  params.set('utm_medium', 'tool_bridge');
  params.set('utm_campaign', cleanSurface);
  return `${pathname}?${params.toString()}`;
}

export function resolveContextualToolBridgeMeta(slug, title) {
  const cleanSlug = String(slug || '').trim().toLowerCase();
  const cleanTitle = String(title || 'Poker Calculator').trim();

  if (CHARITY_TOOL_SLUGS.has(cleanSlug)) {
    return {
      vertical: 'charities',
      roleType: 'charity_organizer',
      eyebrow: 'No-Cost Tournament, Charity & Home Game Organizer Kit',
      headline: `Save Your ${cleanTitle} Setup With A Live TV Blind Clock & Donor QR Table-Tent`,
      subcopy:
        'Send Your Configured Payouts, Bounty Numbers, And Printable QR Seat Check-In Card Straight To Your Inbox Or Phone With Zero Login Required.',
    };
  }

  if (HOME_HOST_TOOL_SLUGS.has(cleanSlug)) {
    return {
      vertical: 'home_games',
      roleType: 'host',
      eyebrow: 'No-Cost Home Game, Bar League & Tournament Host Kit',
      headline: `Turn This ${cleanTitle} Preset Into A Live TV Blind Clock & Printable QR Table-Tent`,
      subcopy:
        'Lock In Your Exact Stacks, Levels, Or Deal Numbers And Unlock Your Synchronized Smart-TV Display And Mobile Player Seat Check-In Link Instantly.',
    };
  }

  if (ONLINE_PLAYER_TOOL_SLUGS.has(cleanSlug)) {
    return {
      vertical: 'online_players',
      roleType: 'online_player',
      eyebrow: 'Saved Study Preset & Private Table Host Kit',
      headline: `Save This Exact ${cleanTitle} Spot + Unlock Your Live TV Clock & Private Table Kit`,
      subcopy:
        'Email Or Text Yourself A Permanent Link To These Exact Parameters Plus A Ready-To-Run Home Game TV Clock And Printable QR Table-Tent.',
    };
  }

  return {
    vertical: 'home_games',
    roleType: 'host',
    eyebrow: 'No-Cost Live Poker Host & Calculator Preset Kit',
    headline: `Save Your ${cleanTitle} Preset + Launch A Live TV Blind Clock & QR Table-Tent`,
    subcopy:
      'Keep Your Current Calculator Parameters Saved And Unlock An Instant Smart-TV Blind Timer And Mobile QR Player Check-In Code.',
  };
}

function collectCalculatorQueryPayload(routerQuery, extraMeta = {}) {
  const payload = { ...extraMeta };
  const merged = {};

  if (routerQuery && typeof routerQuery === 'object') {
    for (const [k, v] of Object.entries(routerQuery)) {
      if (v === undefined || v === null || k === 'embed') continue;
      merged[k] = Array.isArray(v) ? v.join(',') : String(v);
    }
  }

  if (typeof window !== 'undefined' && window.location && window.location.search) {
    try {
      const sp = new URLSearchParams(window.location.search);
      for (const [k, v] of sp.entries()) {
        if (k === 'embed') continue;
        merged[k] = v;
      }
    } catch {
      /* ignore malformed query strings */
    }
  }

  const keys = Object.keys(merged).slice(0, 32);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const val = String(merged[key] || '').trim().slice(0, 160);
    if (val) payload[key] = val;
  }

  return payload;
}

const DEFAULT_ROLE_BY_VERTICAL = Object.freeze({
  poker_clubs: 'club_manager',
  bar_leagues: 'bar_league_director',
  creators: 'creator_partner',
  online_players: 'online_player',
  charities: 'charity_organizer',
  home_games: 'host',
  casino_vendors: 'vendor_partner',
  college_corporate: 'campus_organizer',
});

export default function GrowthContextualSeoBridge({
  kind = 'tool',
  slug = '',
  title = '',
  stateCode = '',
  stateName = '',
  stateSlug = '',
  ruleSlug = '',
  ruleTitle = '',
  vertical: verticalOverride = '',
  roleType: roleTypeOverride = '',
  utmSource: utmSourceOverride = '',
  utmMedium: utmMediumOverride = '',
  utmCampaign: utmCampaignOverride = '',
}) {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());

  const [contactValue, setContactValue] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');
  const [capturedCode, setCapturedCode] = useState('');

  useEffect(() => {
    mountedAtRef.current = Date.now();
  }, [kind, slug, stateCode, ruleSlug]);

  const safeStateCode = String(stateCode || '').trim().toUpperCase();
  const safeStateName = String(stateName || safeStateCode || 'Your State').trim();
  const safeStateSlug = String(stateSlug || safeStateCode.toLowerCase() || '').trim().toLowerCase();
  const safeRuleSlug = String(ruleSlug || '').trim().toLowerCase();
  const safeRuleTitle = String(ruleTitle || 'Official Floor Rule').trim();

  const cleanVerticalOverride = String(verticalOverride || '').trim().toLowerCase();
  const cleanRoleTypeOverride = String(roleTypeOverride || '').trim().toLowerCase();
  const cleanUtmSourceOverride = String(utmSourceOverride || '').trim();
  const cleanUtmMediumOverride = String(utmMediumOverride || '').trim();
  const cleanUtmCampaignOverride = String(utmCampaignOverride || '').trim();

  const bridgeConfig = useMemo(() => {
    const applyOverrides = (base) => {
      const resolvedVertical = cleanVerticalOverride || base.vertical;
      const resolvedRoleType =
        cleanRoleTypeOverride ||
        (cleanVerticalOverride ? DEFAULT_ROLE_BY_VERTICAL[cleanVerticalOverride] || base.roleType : base.roleType);
      return {
        ...base,
        vertical: resolvedVertical,
        roleType: resolvedRoleType,
        utmSource: cleanUtmSourceOverride || base.utmSource,
        utmMedium: cleanUtmMediumOverride || 'inline_micro_capture',
        utmCampaign: cleanUtmCampaignOverride || base.surfaceSlug,
        utmContent: cleanUtmCampaignOverride || base.utmContent,
      };
    };

    if (kind === 'state') {
      const encodedCode = encodeURIComponent(safeStateCode);
      const encodedSlug = encodeURIComponent(safeStateSlug);
      const surfaceSlug = `state_${safeStateSlug || safeStateCode.toLowerCase() || 'guide'}`;
      return applyOverrides({
        vertical: 'charities',
        roleType: 'charity_organizer',
        surfaceSlug,
        utmSource: 'seo_state_guide',
        utmContent: safeStateSlug || safeStateCode.toLowerCase() || 'state_guide',
        fallbackPath: safeStateSlug ? `/poker-rooms/states/${safeStateSlug}` : '/poker-rooms/states',
        eyebrow: `${safeStateName} (${safeStateCode}) Charity, League & Club Organizer Suite`,
        headline: `Running A Charity Fundraiser, Pub Poker League, Or Club Room In ${safeStateName}?`,
        subcopy: `Access The No-Cost ${safeStateName} Charitable Poker Guide, Public Event Directory, Table Sponsor Calculator, And Smart-TV Tournament Clock In Seconds.`,
        formLabel: `Send Me The ${safeStateName} Organizer & TV Clock Kit`,
        submitLabel: `Unlock ${safeStateCode || 'Live'} Organizer Kit`,
        secondaryLinks: [
          {
            href: buildInternalBridgeHref(`/guides/charity-poker-by-state/${encodedSlug}`, surfaceSlug),
            label: `${safeStateName} Charity Poker Rules Guide`,
          },
          {
            href: buildInternalBridgeHref(`/charity?state=${encodedCode}`, surfaceSlug),
            label: `Browse ${safeStateName} Public Charity & Bar Events`,
          },
          {
            href: buildInternalBridgeHref(`/start/charity-poker?state=${encodedCode}`, surfaceSlug),
            label: `Plan A ${safeStateName} Charity Poker Night`,
          },
          {
            href: buildInternalBridgeHref(`/start/poker-club?state=${encodedCode}`, surfaceSlug),
            label: `Claim Or Launch A ${safeStateName} Poker Club`,
          },
        ],
      });
    }

    if (kind === 'rule') {
      const encodedRule = encodeURIComponent(safeRuleSlug || 'floor-rule');
      const surfaceSlug = `rule_${safeRuleSlug || 'floor_rule'}`;
      return applyOverrides({
        vertical: 'home_games',
        roleType: 'host',
        surfaceSlug,
        utmSource: 'seo_tda_rule',
        utmContent: safeRuleSlug || 'tda_rule',
        fallbackPath: safeRuleSlug ? `/rules/${safeRuleSlug}` : '/rules',
        eyebrow: 'Official Table Enforcement & Live Tournament Director Kit',
        headline: 'Enforce Official Floor Rules With A Live TV Blind Clock & QR Seat Check-In',
        subcopy: `Run Clean, Dispute-Free Tables For ${safeRuleTitle} Using Printable QR Table-Tents, TDA Rule Reference Placards, And A Synchronized Smart-TV Blind Timer.`,
        formLabel: 'Send Me The QR Table-Tent, TDA Placard & Live TV Clock Kit',
        submitLabel: 'Get Table-Tent & TV Clock',
        secondaryLinks: [
          {
            href: buildInternalBridgeHref(`/start/home-game?utm_content=${encodedRule}`, surfaceSlug),
            label: 'Launch Home Game TV Clock & QR Kit',
          },
          {
            href: buildInternalBridgeHref(`/start/bar-league?utm_content=${encodedRule}`, surfaceSlug),
            label: 'Run A Pub Or Bar Poker League',
          },
          {
            href: buildInternalBridgeHref('/templates/charity-poker-blind-structure', surfaceSlug),
            label: 'Printable 3.5-Hour Blind Structure Sheet',
          },
        ],
      });
    }

    const toolMeta = resolveContextualToolBridgeMeta(slug, title);
    const surfaceSlug = String(slug || 'calculator').trim().toLowerCase() || 'calculator';
    return applyOverrides({
      vertical: toolMeta.vertical,
      roleType: toolMeta.roleType,
      surfaceSlug,
      utmSource: 'seo_tool_bridge',
      utmContent: surfaceSlug,
      fallbackPath: slug ? `/tools/${slug}` : '/tools',
      eyebrow: toolMeta.eyebrow,
      headline: toolMeta.headline,
      subcopy: toolMeta.subcopy,
      formLabel: 'Email Or Text Me This Exact Preset + Live TV Clock & QR Table-Tent',
      submitLabel: 'Send My Preset & TV Clock',
      secondaryLinks: [
        { href: buildInternalBridgeHref('/start/home-game', surfaceSlug), label: 'Home Game TV Clock & Chip Kit' },
        { href: buildInternalBridgeHref('/start/charity-poker', surfaceSlug), label: 'Charity Fundraiser & Sponsor Planner' },
        { href: buildInternalBridgeHref('/start/bar-league', surfaceSlug), label: 'Bar & Pub Poker League Suite' },
      ],
    });
  }, [
    kind,
    slug,
    title,
    safeStateCode,
    safeStateName,
    safeStateSlug,
    safeRuleSlug,
    safeRuleTitle,
    cleanVerticalOverride,
    cleanRoleTypeOverride,
    cleanUtmSourceOverride,
    cleanUtmMediumOverride,
    cleanUtmCampaignOverride,
  ]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = String(contactValue || '').trim();
    if (!trimmed) {
      setErrorMsg('Enter Your Email Address Or Mobile Phone Number To Receive Your Instant Link.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    setEmailSuggestion('');

    const isEmail = trimmed.includes('@');
    const elapsedMs = Math.max(1500, Date.now() - mountedAtRef.current);
    const landingPath = String(router?.asPath || bridgeConfig.fallbackPath).slice(0, 200);

    const extraMeta =
      kind === 'state'
        ? { bridgeKind: 'state', stateCode: safeStateCode, stateSlug: safeStateSlug }
        : kind === 'rule'
          ? { bridgeKind: 'rule', ruleSlug: safeRuleSlug, ruleTitle: safeRuleTitle }
          : { bridgeKind: 'tool', toolSlug: String(slug || '').trim().toLowerCase() };

    const calculatorPayload = collectCalculatorQueryPayload(router?.query, extraMeta);

    try {
      const resp = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vertical: bridgeConfig.vertical,
          roleType: bridgeConfig.roleType,
          ...(isEmail ? { email: trimmed } : { phone: trimmed, smsOptIn: true }),
          ...(safeStateCode ? { state: safeStateCode } : {}),
          utmSource: bridgeConfig.utmSource,
          utmMedium: bridgeConfig.utmMedium,
          utmCampaign: bridgeConfig.utmCampaign,
          utmContent: bridgeConfig.utmContent,
          utm_source: bridgeConfig.utmSource,
          utm_medium: bridgeConfig.utmMedium,
          utm_campaign: bridgeConfig.utmCampaign,
          utm_content: bridgeConfig.utmContent,
          landingPath,
          calculatorPayload,
          toolConfig: calculatorPayload,
          website_url: honeypot,
          elapsedMs,
        }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok || !data?.tableCode) {
        if (data?.suggestion) {
          setEmailSuggestion(String(data.suggestion));
        }
        setErrorMsg(data?.error || 'Could Not Save Your Preset Right Now. Please Check Your Contact And Try Again.');
        setSubmitting(false);
        return;
      }

      setCapturedCode(String(data.tableCode));
      setSubmitting(false);
    } catch {
      setErrorMsg('Network Connection Interrupted. Please Try Sending Your Preset Again.');
      setSubmitting(false);
    }
  };

  const inputId = `growth-seo-bridge-contact-${kind}-${slug || safeStateSlug || safeRuleSlug || 'default'}`;

  return (
    <section
      className={styles.panel}
      aria-label={bridgeConfig.eyebrow}
      data-testid={`growth-contextual-seo-bridge-${kind}`}
    >
      <div className={styles.headerBlock}>
        <span className={styles.eyebrow}>{bridgeConfig.eyebrow}</span>
        <h2 className={styles.headline}>{bridgeConfig.headline}</h2>
        <p className={styles.subcopy}>{bridgeConfig.subcopy}</p>
      </div>

      {!capturedCode ? (
        <form className={styles.captureBox} onSubmit={handleSubmit} noValidate>
          <label htmlFor={inputId} className={styles.formLabel}>
            {bridgeConfig.formLabel}
          </label>
          <div className={styles.honeypotWrap} aria-hidden="true">
            <label htmlFor={`${inputId}-hp`}>Leave This Field Blank</label>
            <input
              id={`${inputId}-hp`}
              type="text"
              name="website_url"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(ev) => setHoneypot(ev.target.value)}
            />
          </div>
          <div className={styles.formRow}>
            <input
              id={inputId}
              type="text"
              inputMode="email"
              autoComplete="email"
              className={styles.contactInput}
              placeholder="Enter Email Or Mobile Number (e.g. host@club.org or 512-555-0199)"
              value={contactValue}
              onChange={(ev) => setContactValue(ev.target.value)}
              disabled={submitting}
            />
            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={submitting}
              data-testid="growth-seo-bridge-submit"
            >
              {submitting ? 'Unlocking Live Kit...' : bridgeConfig.submitLabel}
            </button>
          </div>
          {errorMsg && (
            <p className={styles.errorBanner} role="alert">
              {errorMsg}
              {emailSuggestion && (
                <button
                  type="button"
                  className={styles.suggestionBtn}
                  onClick={() => {
                    setContactValue(emailSuggestion);
                    setEmailSuggestion('');
                    setErrorMsg('');
                  }}
                >
                  Use {emailSuggestion}
                </button>
              )}
            </p>
          )}
          <p className={styles.helperNote}>
            Instant No-Cost Access. Zero Password Required. Unsubscribe Or Reply STOP Anytime.
          </p>
        </form>
      ) : (
        <div className={styles.unlockedBox} role="status" data-testid="growth-seo-bridge-unlocked">
          <p className={styles.unlockedHeading}>
            Preset Saved! Your Live Table Code Is{' '}
            <span className={styles.unlockedCode}>{capturedCode}</span>
          </p>
          <div className={styles.unlockedActions}>
            <Link
              href={buildInternalBridgeHref(`/tv/${encodeURIComponent(capturedCode)}`, bridgeConfig.surfaceSlug)}
              className={styles.unlockedPrimaryLink}
            >
              Open Live TV Blind Clock
            </Link>
            <Link
              href={buildInternalBridgeHref(`/table-tent/${encodeURIComponent(capturedCode)}`, bridgeConfig.surfaceSlug)}
              className={styles.unlockedSecondaryLink}
            >
              Print QR Table-Tent Sheet
            </Link>
            <Link
              href={buildInternalBridgeHref(`/table-scan/${encodeURIComponent(capturedCode)}`, bridgeConfig.surfaceSlug)}
              className={styles.unlockedSecondaryLink}
            >
              Open Player QR Seat Check-In
            </Link>
          </div>
        </div>
      )}

      <div className={styles.navLinksRow}>
        {bridgeConfig.secondaryLinks.map((item) => (
          <Link key={item.href} href={item.href} className={styles.navLinkChip}>
            {item.label}
          </Link>
        ))}
      </div>
    </section>
  );
}
