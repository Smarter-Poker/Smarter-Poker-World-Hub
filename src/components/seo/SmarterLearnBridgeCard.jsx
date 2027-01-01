/**
 * SmarterLearnBridgeCard (Phase 10B - Programmatic Learn & Game Conversion Bridge)
 * ================================================================================
 * Interactive study-guide save trigger + matched free tool launcher + deterministic
 * 4-link Internal Link Equity Mesh for all 11 /learn/* clusters and /games/[variant].
 *
 * House style: #SMARTERDESIGN (0px corners, electric blue/slate hardware chrome,
 * Title Case copy, zero em/en dashes, zero banned gold, zero static analytics).
 */
import { useState } from 'react';
import Link from 'next/link';
import { resolveLearnClusterConversionBridge } from '../../lib/seo/internalLinkMesh.mjs';
import { openQuickSignup } from './SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

const SAVED_SPOTS_KEY = 'sp_saved_spots_v1';

function hasStoredAuthSession() {
  if (typeof window === 'undefined') return false;
  try {
    const storage = window.localStorage;
    if (!storage) return false;
    const explicit = storage.getItem('smarter-poker-auth');
    if (explicit) {
      try {
        const parsed = JSON.parse(explicit);
        if (parsed && (parsed.access_token || parsed.user)) return true;
      } catch (_) {
        if (explicit.length > 10) return true;
      }
    }
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && /^sb-.*-auth-token$/.test(key)) {
        const raw = storage.getItem(key);
        if (raw && raw !== '{}' && raw !== 'null') return true;
      }
    }
  } catch (_) {
    return false;
  }
  return false;
}

export function persistLearnGuideSpot({ clusterType, slug, label, redirectPath }) {
  const cleanCluster = String(clusterType || 'learn').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const cleanSlug = String(slug || 'guide').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const cleanLabel = String(label || 'Poker Strategy Guide').trim();
  const cleanPath = String(redirectPath || `/learn/${cleanCluster}/${cleanSlug}`).trim();
  const entry = {
    id: `study-guide-${cleanCluster}-${cleanSlug}`,
    kind: 'study-guide',
    toolSlug: `learn-${cleanCluster}`,
    toolName: cleanLabel,
    label: cleanLabel,
    summaryText: `Saved Strategy Study Guide: ${cleanLabel} On Smarter.Poker.`,
    path: cleanPath,
    url: cleanPath,
    savedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(SAVED_SPOTS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(parsed) ? parsed : [];
      const next = [entry, ...list.filter((item) => item && item.id !== entry.id)].slice(0, 25);
      window.localStorage.setItem(SAVED_SPOTS_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('sp:saved-spots-updated', { detail: { count: next.length, entry } }));
    } catch (_) {
      /* ignore storage restrictions */
    }
  }
  return entry;
}

export default function SmarterLearnBridgeCard({
  clusterType,
  slug,
  label,
  redirectPath,
}) {
  const [savedNotice, setSavedNotice] = useState(false);
  const bridge = resolveLearnClusterConversionBridge(clusterType, slug, label);
  const safePath = String(redirectPath || `/learn/${bridge.clusterType}/${bridge.slug || ''}`).replace(/\/+$/, '') || '/learn';

  const handleSaveStudyGuide = () => {
    persistLearnGuideSpot({
      clusterType: bridge.clusterType,
      slug: bridge.slug,
      label: bridge.label,
      redirectPath: safePath,
    });
    trackSeoFunnelEvent('seo_concept_bridge_click', {
      cluster: bridge.clusterType,
      slug: bridge.slug,
      action: 'save-guide',
    });
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(
          new CustomEvent('sp:peak-utility-pwa', {
            detail: { unlockKey: 'learn-bridge-save', source: `learn-${bridge.clusterType}` },
          })
        );
      } catch (_) {
        /* ignore */
      }
    }

    if (hasStoredAuthSession()) {
      setSavedNotice(true);
      return;
    }

    openQuickSignup({
      unlockKey: 'learn-bridge-save',
      source: `learn-${bridge.clusterType}`,
      redirectPath: safePath,
      eyebrow: bridge.primaryTool.eyebrow,
      title: `Save ${bridge.label} & Practice Free`,
      subtitle: 'Create Your Free Smarter.Poker Account To Save This Study Guide To Cloud, Launch Matched Solvers & Claim A 500 Free Diamonds On Phone Verify.',
      benefits: [
        `Cloud-Synced Study Deck & Saved Notes For ${bridge.label}`,
        'Instant Access To 50 Free Poker Calculators & 13x13 GTO Matrices',
        '107 Interactive GTO Training Games + 500 Free Diamonds On Phone Verify',
      ],
    });
  };

  return (
    <section
      aria-label={`Interactive Tools And Study Links For ${bridge.label}`}
      data-testid="learn-bridge-card"
      style={{
        marginTop: 28,
        marginBottom: 24,
        background: 'linear-gradient(135deg, #0d1f33 0%, #071324 100%)',
        border: '1px solid #2b4663',
        borderRadius: 0,
        padding: '20px',
        display: 'grid',
        gap: 16,
      }}
    >
      <div style={{ display: 'grid', gap: 6 }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
            color: '#38bdf8',
          }}
        >
          {bridge.primaryTool.eyebrow}
        </span>
        <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#ffffff', lineHeight: 1.25 }}>
          Turn {bridge.label} Into Live Table Edge
        </h2>
        <p style={{ margin: 0, fontSize: 14, color: '#cbd5e1', lineHeight: 1.55 }}>
          {bridge.primaryTool.description}
        </p>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <Link
          href={bridge.primaryTool.href}
          data-testid="learn-bridge-tool-cta"
          onClick={() =>
            trackSeoFunnelEvent('seo_concept_bridge_click', {
              cluster: bridge.clusterType,
              slug: bridge.slug,
              action: 'launch-tool',
              target: bridge.primaryTool.href,
            })
          }
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            padding: '10px 16px',
            background: '#2563eb',
            border: '1px solid #38bdf8',
            borderRadius: 0,
            color: '#ffffff',
            fontSize: 13.5,
            fontWeight: 800,
            lineHeight: 1.25,
            textDecoration: 'none',
            textAlign: 'center',
            whiteSpace: 'normal',
            maxWidth: '100%',
            boxSizing: 'border-box',
          }}
        >
          {bridge.primaryTool.label}
        </Link>

        <button
          type="button"
          data-testid="learn-bridge-save-btn"
          onClick={handleSaveStudyGuide}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            padding: '10px 16px',
            background: savedNotice ? '#15283d' : '#0b1120',
            border: savedNotice ? '1px solid #f4f8ff' : '1px solid #38bdf8',
            borderRadius: 0,
            color: savedNotice ? '#7dd3fc' : '#38bdf8',
            fontSize: 13.5,
            fontWeight: 700,
            lineHeight: 1.25,
            textAlign: 'center',
            whiteSpace: 'normal',
            maxWidth: '100%',
            boxSizing: 'border-box',
            cursor: 'pointer',
          }}
        >
          {savedNotice ? 'Saved To Study Deck' : 'Save Guide To Cloud Free'}
        </button>

        {bridge.academyCourse && (
          <Link
            href={bridge.academyCourse.href}
            data-testid="learn-bridge-academy-cta"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 44,
              padding: '10px 16px',
              background: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(125, 211, 252, 0.45)',
              borderRadius: 0,
              color: '#bae6fd',
              fontSize: 13.5,
              fontWeight: 700,
              lineHeight: 1.25,
              textAlign: 'center',
              textDecoration: 'none',
              whiteSpace: 'normal',
              maxWidth: '100%',
              boxSizing: 'border-box',
            }}
          >
            {bridge.academyCourse.label}
          </Link>
        )}
      </div>

      <div
        data-testid="learn-bridge-mesh"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 10,
          paddingTop: 12,
          borderTop: '1px solid rgba(148, 184, 224, 0.18)',
        }}
      >
        {bridge.mesh.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={() =>
              trackSeoFunnelEvent('seo_concept_bridge_click', {
                cluster: bridge.clusterType,
                slug: bridge.slug,
                action: 'mesh-link',
                target: item.href,
              })
            }
            style={{
              display: 'grid',
              gap: 4,
              padding: '12px 14px',
              background: '#081220',
              border: '1px solid rgba(148, 184, 224, 0.22)',
              borderRadius: 0,
              textDecoration: 'none',
            }}
          >
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: '#38bdf8',
              }}
            >
              {item.eyebrow}
            </span>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: '#f8fafc', lineHeight: 1.3 }}>
              {item.label}
            </span>
            <span style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.45 }}>
              {item.description}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
