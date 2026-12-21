/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  REUSABLE CALCULATOR PRESET PILLS & SHARE BAR (src/components/tools/CalculatorShareAndPresets.js)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Provides 1-click real-world preset pills, shareable scenario permalink copy,
 * formatted Reddit/Discord markdown summary copy, Cmd+K Universal Search link,
 * plus v2 interactive capabilities:
 *   1. Pin / Save Spot To My Favorites (localStorage sp_saved_spots_v1 + Export JSON)
 *   2. Compare Spot A Vs. Spot B (sessionStorage sp_baseline_spot_${toolSlug})
 *   3. Print / Save PDF Card + Show QR Cheat-Card Preview (/api/seo/qr?path=...)
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import { safeCopyToClipboard } from '../../lib/clipboard';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { openQuickSignup } from '../seo/SmarterQuickSignupSheet';
import SmarterScheduleAlertBar from '../seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../seo/SmarterScheduleEmbedBox';

const SLUGS_WITH_CUSTOM_ALERT_BAR = new Set([
  'icm-calculator',
  'outs-calculator',
  'variance-calculator',
  'pot-odds-calculator',
  'rake-calculator',
]);

const SLUGS_WITH_CUSTOM_EMBED_BOX = new Set([
  'outs-calculator',
  'variance-calculator',
  'pot-odds-calculator',
]);

const SAVED_SPOTS_STORAGE_KEY = 'sp_saved_spots_v1';

function hasLocalAuthSession() {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem('smarter-poker-auth');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.access_token || parsed.user)) return true;
    }
  } catch (_) {
    return false;
  }
  return false;
}

function notifyToolEngaged(toolSlug) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('sp:seo-tool-engaged', { detail: { toolSlug } }));
  } catch (_) {
    /* non-blocking */
  }
}

export default function CalculatorShareAndPresets({
  toolTitle,
  toolName,
  toolPath,
  toolSlug,
  summaryText = '',
  presets = [],
  onSelectPreset,
  onApplyPreset,
  activePresetId,
  accentColor = '#25c8ff',
}) {
  const resolvedToolName = toolName || toolTitle || 'Smarter.Poker Calculator';
  const resolvedToolSlug =
    toolSlug ||
    (typeof toolPath === 'string' && toolPath.startsWith('/tools/')
      ? toolPath.replace(/^\/tools\//, '').replace(/\/$/, '')
      : 'poker-tool');
  const resolvedToolPath = toolPath || (toolSlug ? `/tools/${toolSlug}` : '/tools');
  const presetHandler = onSelectPreset || onApplyPreset;

  const [copying, setCopying] = useState(false);
  const [manualCopy, setManualCopy] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const [pinnedFeedback, setPinnedFeedback] = useState(false);
  const [savedSpots, setSavedSpots] = useState([]);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [baselineSpotA, setBaselineSpotA] = useState(null);
  const [showQrCard, setShowQrCard] = useState(false);
  const [currentPath, setCurrentPath] = useState(resolvedToolPath);
  const [isSignedIn, setIsSignedIn] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsSignedIn(hasLocalAuthSession());
    setCurrentPath(`${window.location.pathname || resolvedToolPath}${window.location.search || ''}`);
    try {
      const rawSaved = window.localStorage.getItem(SAVED_SPOTS_STORAGE_KEY);
      if (rawSaved) {
        const parsed = JSON.parse(rawSaved);
        if (Array.isArray(parsed)) setSavedSpots(parsed);
      }
    } catch (_err) {
      // Ignore storage access errors
    }

    try {
      const baselineKey = `sp_baseline_spot_${resolvedToolSlug}`;
      const rawBaseline = window.sessionStorage.getItem(baselineKey);
      if (rawBaseline) {
        const parsedBaseline = JSON.parse(rawBaseline);
        if (parsedBaseline && parsedBaseline.summaryText) {
          setBaselineSpotA(parsedBaseline);
        }
      }
    } catch (_err) {
      // Ignore sessionStorage errors
    }

    const handleUrlChange = () => {
      setCurrentPath(`${window.location.pathname || resolvedToolPath}${window.location.search || ''}`);
    };
    window.addEventListener('smarterpoker:urlchange', handleUrlChange);
    return () => window.removeEventListener('smarterpoker:urlchange', handleUrlChange);
  }, [resolvedToolPath, resolvedToolSlug]);

  const [storageNotice, setStorageNotice] = useState('');
  const copyText = async (text) => {
    setCopying(true);
    setCopiedLink(false);
    setCopiedMarkdown(false);
    const copied = await safeCopyToClipboard(text);
    setManualCopy(copied ? '' : text);
    setCopying(false);
    return copied;
  };

  const handleCopyScenarioLink = async () => {
    const shareUrl = window.location.href || `https://smarter.poker${resolvedToolPath}`;
    if (!(await copyText(shareUrl))) return;
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleCopyMarkdown = async () => {
    const shareUrl = window.location.href || `https://smarter.poker${resolvedToolPath}`;
    const mdSnippet = [
      `**${resolvedToolName} - Smarter.Poker Scenario Summary**`,
      summaryText ? `> ${summaryText}` : '',
      `Interactive Solver Link: ${shareUrl}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    if (!(await copyText(mdSnippet))) return;
    setCopiedMarkdown(true);
    setTimeout(() => setCopiedMarkdown(false), 2500);
  };

  const handlePinSpotToFavorites = () => {
    if (typeof window === 'undefined') return;
    const spotUrl = `${window.location.pathname || resolvedToolPath}${window.location.search || ''}`;
    const newEntry = {
      id: `spot_${Date.now()}`,
      toolSlug: resolvedToolSlug,
      toolName: resolvedToolName,
      summaryText: summaryText || resolvedToolName,
      url: spotUrl,
      savedAt: new Date().toISOString(),
    };
    const nextList = [newEntry, ...savedSpots.filter((s) => s.url !== spotUrl)].slice(0, 50);
    if (!persistSpots(nextList)) return;
    setPinnedFeedback(true);
    notifyToolEngaged(resolvedToolSlug);
    setTimeout(() => setPinnedFeedback(false), 2000);
  };

  const persistSpots = (nextList) => {
    try {
      if (nextList.length) window.localStorage.setItem(SAVED_SPOTS_STORAGE_KEY, JSON.stringify(nextList));
      else window.localStorage.removeItem(SAVED_SPOTS_STORAGE_KEY);
      setSavedSpots(nextList);
      setStorageNotice('');
      return true;
    } catch {
      setPinnedFeedback(false);
      setStorageNotice('Could not update saved spots. Check your browser storage and try again.');
      return false;
    }
  };

  const handleDeleteSavedSpot = (spotId) => persistSpots(savedSpots.filter((s) => s.id !== spotId));
  const handleClearSavedSpots = () => persistSpots([]);

  const handleExportSavedSpotsJson = async () => {
    if (typeof window === 'undefined') return;
    const payload = JSON.stringify(savedSpots, null, 2);
    try {
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'smarter-poker-saved-spots.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (_err) {
      const copied = await copyText(payload);
      setStorageNotice(copied ? 'Download unavailable. Saved spots copied.' : 'Download unavailable. Copy your saved spots manually.');
    }
  };

  const handlePinBaselineSpotA = () => {
    const queryStr = typeof window !== 'undefined' ? window.location.search || '' : '';
    const snap = {
      summaryText: summaryText || 'Pinned Baseline Configuration',
      query: queryStr,
      pinnedAt: new Date().toISOString(),
    };
    setBaselineSpotA(snap);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(`sp_baseline_spot_${resolvedToolSlug}`, JSON.stringify(snap));
      } catch (_err) {
        // Ignore storage errors
      }
    }
  };

  const handleClearBaselineSpotA = () => {
    setBaselineSpotA(null);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(`sp_baseline_spot_${resolvedToolSlug}`);
      } catch (_err) {
        // Ignore storage errors
      }
    }
  };

  const handlePrintPdfCard = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  // #SMARTERDESIGN (docs/SMARTERDESIGN.md): one steel-rim panel, console
  // buttons (.sd-button), cobalt for the selected preset (aria-pressed) and
  // for the main action (.sd-primary). The .smarterdesign scope travels with
  // the component so its tokens apply on any page that renders it. Classes:
  // styles/tools-smarterdesign.css. accentColor is accepted for older callers
  // and no longer paints anything: the palette is the standard's.
  void accentColor;
  return (
    <div className="smarterdesign sd-panel sd-calc-share" data-calc-share="">
      <style
        dangerouslySetInnerHTML={{
          __html: '@media print { body { background: #fff !important; color: #000 !important; } }',
        }}
      />

      {Array.isArray(presets) && presets.length > 0 && (
        <div role="group" aria-labelledby={`${resolvedToolSlug}-presets-label`}>
          <p id={`${resolvedToolSlug}-presets-label`} className="sd-calc-share-label">
            Load Real-World Scenario Preset
          </p>
          <div className="sd-calc-presets">
            {presets.map((preset) => {
              const isActive = Boolean(activePresetId && activePresetId === preset.id);
              return (
                <button
                  key={preset.id || preset.label}
                  type="button"
                  className="sd-button"
                  aria-pressed={isActive}
                  onClick={() => {
                    notifyToolEngaged(resolvedToolSlug);
                    if (presetHandler) presetHandler(preset);
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Side-By-Side Comparison Bar when Baseline Spot A is pinned */}
      {baselineSpotA && (
        <div className="sd-calc-subpanel" aria-label="Compare Spot A Vs. Spot B" role="region">
          <div className="sd-calc-subpanel-head">
            <span className="sd-calc-subpanel-title">Compare Spot A Vs. Spot B</span>
            <button type="button" className="sd-button" onClick={handleClearBaselineSpotA}>
              Clear Baseline
            </button>
          </div>
          <div className="sd-calc-compare">
            <div className="sd-metric">
              <div className="sd-metric-label">Baseline Spot A</div>
              <div>{baselineSpotA.summaryText}</div>
            </div>
            <div className="sd-metric">
              <div className="sd-metric-label">Current Spot B</div>
              <div>{summaryText || 'Adjust Controls Above To Compare Against Baseline Spot A'}</div>
            </div>
          </div>
        </div>
      )}

      <div className="sd-calc-share-row">
        <div className="sd-calc-share-buttons">
          <button
            type="button"
            className="sd-button sd-primary"
            data-state={copiedLink ? 'done' : undefined}
            disabled={copying}
            onClick={handleCopyScenarioLink}
          >
            {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
          </button>

          <button
            type="button"
            className="sd-button"
            data-state={copiedMarkdown ? 'done' : undefined}
            disabled={copying}
            onClick={handleCopyMarkdown}
          >
            {copiedMarkdown ? 'Copied Markdown Summary!' : 'Copy Reddit / Discord Markdown'}
          </button>

          <button
            type="button"
            className="sd-button"
            data-state={pinnedFeedback ? 'done' : undefined}
            onClick={handlePinSpotToFavorites}
          >
            {pinnedFeedback ? 'Pinned To Favorites!' : 'Pin Spot To Favorites'}
          </button>

          <button
            type="button"
            className="sd-button"
            aria-pressed={showSavedDrawer}
            aria-expanded={showSavedDrawer}
            onClick={() => setShowSavedDrawer((prev) => !prev)}
          >
            {`My Saved Spots (${savedSpots.length})`}
          </button>

          <button
            type="button"
            className="sd-button"
            aria-pressed={Boolean(baselineSpotA)}
            onClick={handlePinBaselineSpotA}
          >
            Pin As Baseline Spot A
          </button>

          <button type="button" className="sd-button" onClick={handlePrintPdfCard}>
            Print / Save PDF Card
          </button>

          <button
            type="button"
            className="sd-button"
            aria-pressed={showQrCard}
            aria-expanded={showQrCard}
            onClick={() => setShowQrCard((prev) => !prev)}
          >
            Show QR Cheat-Card
          </button>

          {!isSignedIn && (
            <button
              type="button"
              className="sd-button"
              data-testid="calculator-cloud-save-cta"
              onClick={() =>
                openQuickSignup({
                  unlockKey: `tool-${resolvedToolSlug}`,
                  eyebrow: 'Free Cloud Workspace',
                  title: `Save Your ${resolvedToolName} Scenarios Free`,
                  subtitle:
                    summaryText ||
                    'Create Your Free Smarter.Poker Account To Sync Saved Scenarios, Export CSVs & Train 107 GTO Games.',
                  redirectPath: currentPath || resolvedToolPath,
                  source: `calc-toolbar-${resolvedToolSlug}`,
                })
              }
            >
              Save To Free Cloud Account
            </button>
          )}
        </div>

        <Link href="/search" className="sd-button">
          Open In Universal Search (Cmd+K)
        </Link>
      </div>

      {manualCopy && (
        <label role="status" className="sd-tool-field">
          Copy Manually
          <textarea className="sd-field w-full" rows={3} readOnly value={manualCopy} onFocus={(e) => e.target.select()} />
        </label>
      )}

      {storageNotice && <p role="status">{storageNotice}</p>}

      {/* Inline Saved Spots Drawer */}
      {showSavedDrawer && (
        <div className="sd-calc-subpanel" role="region" aria-label="Pinned Favorite Spots">
          <div className="sd-calc-subpanel-head">
            <span className="sd-calc-subpanel-title">Pinned Favorite Spots ({savedSpots.length})</span>
            <div className="sd-tool-actions">
              <button type="button" className="sd-button" onClick={handleExportSavedSpotsJson}>
                Export JSON
              </button>
              <button type="button" className="sd-button" onClick={handleClearSavedSpots}>
                Clear Saved
              </button>
            </div>
          </div>

          {savedSpots.length === 0 ? (
            <p className="sd-calc-empty">
              No Pinned Spots Yet. Click Pin Spot To Favorites Above To Bookmark Any Solved Scenario Across Sessions.
            </p>
          ) : (
            <div className="sd-calc-spot-list">
              {savedSpots.map((spot) => (
                <div key={spot.id} className="sd-calc-spot">
                  <div>
                    <a href={spot.url}>{spot.toolName}</a>
                    <p>{spot.summaryText}</p>
                  </div>
                  <button
                    type="button"
                    className="sd-button"
                    aria-label={`Delete Saved Spot ${spot.toolName}`}
                    onClick={() => handleDeleteSavedSpot(spot.id)}
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Toggleable QR Cheat-Card Preview */}
      {showQrCard && (
        <div className="sd-calc-subpanel sd-calc-qr" role="region" aria-label="Printable Spot Cheat-Card">
          <div className="sd-calc-qr-copy">
            <p className="sd-calc-subpanel-title">Smarter.Poker Printable Spot Cheat-Card</p>
            <p className="sd-calc-qr-title">{resolvedToolName}</p>
            <p className="sd-metric-note">
              {summaryText || 'Interactive GTO Solver & Quantitative Poker Reference Card'}
            </p>
            <p className="sd-calc-qr-url">{`https://smarter.poker${currentPath}`}</p>
          </div>
          <div className="sd-calc-qr-code">
            <img
              src={'/api/seo/qr?path=' + encodeURIComponent(currentPath)}
              alt="Spot QR Code"
              width={88}
              height={88}
            />
          </div>
        </div>
      )}
      {/* Phase 36: Universal CRO conversion bar + zero-cookie embed backlink flywheel across all calculators */}
      {!SLUGS_WITH_CUSTOM_ALERT_BAR.has(resolvedToolSlug) && (
        <div>
          <SmarterScheduleAlertBar
            variant="tool"
            label={resolvedToolName}
            redirectPath={resolvedToolPath}
          />
        </div>
      )}
      {!SLUGS_WITH_CUSTOM_EMBED_BOX.has(resolvedToolSlug) && (
        <SmarterScheduleEmbedBox
          embedUrl={`https://smarter.poker${resolvedToolPath}?embed=1`}
          label={`Embed ${resolvedToolName} Free On Your Site`}
          iframeTitle={`Smarter.Poker ${resolvedToolName}`}
          description="Paste This Zero-Cookie Iframe On Any Poker Blog, Discord Wiki, Or Study Group Page To Embed This Live Calculator Free."
        />
      )}
    </div>
  );
}
