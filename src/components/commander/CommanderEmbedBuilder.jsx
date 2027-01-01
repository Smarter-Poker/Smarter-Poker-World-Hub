import React, { useState } from 'react';

const STATE_OPTIONS = [
  { code: 'NV', label: 'Nevada (Las Vegas / Reno)' },
  { code: 'TX', label: 'Texas (Social Clubs & Card Houses)' },
  { code: 'FL', label: 'Florida (Cardrooms & Casinos)' },
  { code: 'CA', label: 'California (Cardrooms)' },
  { code: 'MI', label: 'Michigan (Charity & Casinos)' },
  { code: 'IL', label: 'Illinois (Charity & Casinos)' },
  { code: 'PA', label: 'Pennsylvania (Casino Rooms)' },
  { code: 'NJ', label: 'New Jersey (Atlantic City)' },
  { code: 'OH', label: 'Ohio (Clubs & Casinos)' },
  { code: 'OK', label: 'Oklahoma (Tribal Casinos)' },
];

const LIVE_FLOOR_MODES = [
  { id: 'clock', label: '4K Blind Clock + Waitlist CTA' },
  { id: 'waitlist', label: 'Live Cash Waitlist Board' },
  { id: 'split', label: 'Split Clock & Waitlist Floor' },
];

export function sanitizeBuilderClockCode(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 24)
    .toUpperCase();
  return cleaned.length >= 2 ? cleaned : 'HG-LIVE01';
}

export function buildLiveFloorScriptSnippet({
  clockCode = 'HG-LIVE01',
  mode = 'clock',
  theme = 'dark',
} = {}) {
  const safeCode = sanitizeBuilderClockCode(clockCode);
  const safeMode = ['clock', 'waitlist', 'split'].includes(mode) ? mode : 'clock';
  const safeTheme = theme === 'light' ? 'light' : 'dark';
  return `<script async src="https://smarter.poker/embed/live-floor.js" data-clock="${safeCode}" data-mode="${safeMode}" data-theme="${safeTheme}"></script>`;
}

/**
 * Interactive Live Waitlist, 4K Blind Clock & Schedule Widget Generator
 * Lets poker room managers and tournament organizers copy either the 1-line
 * Shadow-DOM <script> Live Floor widget or a regional tournament schedule iframe.
 */
export default function CommanderEmbedBuilder() {
  const [activeTab, setActiveTab] = useState('live-floor-script');
  const [clockCodeInput, setClockCodeInput] = useState('HG-LIVE01');
  const [liveMode, setLiveMode] = useState('clock');
  const [liveTheme, setLiveTheme] = useState('dark');
  const [copiedScript, setCopiedScript] = useState(false);

  const [stateCode, setStateCode] = useState('TX');
  const [city, setCity] = useState('');
  const [under100, setUnder100] = useState(false);
  const [copied, setCopied] = useState(false);

  const safeClockCode = sanitizeBuilderClockCode(clockCodeInput);
  const liveFloorScriptSnippet = buildLiveFloorScriptSnippet({
    clockCode: safeClockCode,
    mode: liveMode,
    theme: liveTheme,
  });
  const liveClockEmbedUrl = `https://smarter.poker/embed/clock/${encodeURIComponent(safeClockCode)}?mode=${encodeURIComponent(liveMode)}&theme=${encodeURIComponent(liveTheme)}`;
  const liveJoinWaitlistUrl = `https://smarter.poker/table-scan/${encodeURIComponent(safeClockCode)}`;

  const params = new URLSearchParams();
  if (stateCode) params.set('state', stateCode);
  if (city.trim()) params.set('city', city.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''));
  if (under100) params.set('maxBuyIn', '100');

  const embedUrl = `https://smarter.poker/embed/daily-tournaments?${params.toString()}`;
  const snippet = `<iframe src="${embedUrl}" title="Live Poker Schedule Powered By Club Commander" width="100%" height="560" style="border:0;width:100%;" loading="lazy"></iframe>\n<p style="font-size:12px;margin-top:6px;">Live Poker Schedule Powered By <a href="https://smarter.poker/club-commander" rel="noopener">Club Commander By Smarter.Poker</a></p>`;

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(liveFloorScriptSnippet);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      setCopiedScript(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      aria-labelledby="commander-embed-builder-heading"
      data-testid="commander-embed-builder"
      style={{
        background: '#0a1a2b',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        borderRadius: 0,
        padding: 22,
        marginBottom: 24,
      }}
    >
      <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
        Interactive Live Floor &amp; Schedule Embed Generator
      </div>
      <h2 id="commander-embed-builder-heading" style={{ fontSize: 22, color: '#f8fafc', margin: '0 0 8px' }}>
        Build &amp; Preview Your Live Waitlist, 4K Blind Clock &amp; Schedule Widget
      </h2>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 16px' }}>
        Embed Your Live 4K Blind Clock And Mobile Waitlist Seat-Alert Button On Any External Room, Charity, Or League Website With One Isolated Shadow-DOM Script Tag.
      </p>

      <div
        role="tablist"
        aria-label="Select Embed Widget Type"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'live-floor-script'}
          data-testid="tab-live-floor-script"
          onClick={() => setActiveTab('live-floor-script')}
          style={{
            minHeight: 42,
            padding: '8px 16px',
            background: activeTab === 'live-floor-script' ? '#0ea5e9' : '#06101f',
            color: activeTab === 'live-floor-script' ? '#04101d' : '#cbd5e1',
            border: '1px solid rgba(56, 189, 248, 0.5)',
            borderRadius: 0,
            fontWeight: 900,
            fontSize: 13.5,
            cursor: 'pointer',
          }}
        >
          1-Line Live Waitlist &amp; 4K Clock Script
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'schedule-iframe'}
          data-testid="tab-schedule-iframe"
          onClick={() => setActiveTab('schedule-iframe')}
          style={{
            minHeight: 42,
            padding: '8px 16px',
            background: activeTab === 'schedule-iframe' ? '#00d4ff' : '#06101f',
            color: activeTab === 'schedule-iframe' ? '#04101d' : '#cbd5e1',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            borderRadius: 0,
            fontWeight: 800,
            fontSize: 13.5,
            cursor: 'pointer',
          }}
        >
          Regional Daily Schedule Iframe
        </button>
      </div>

      {activeTab === 'live-floor-script' ? (
        <div data-testid="commander-live-floor-script-builder">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 14, marginBottom: 16 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#A9BDD1' }}>
              <span>Table Or Floor Clock Code</span>
              <input
                type="text"
                data-testid="live-floor-code-input"
                value={clockCodeInput}
                onChange={(e) => setClockCodeInput(e.target.value)}
                placeholder="HG-LIVE01"
                style={{
                  minHeight: 44,
                  padding: '8px 12px',
                  background: '#06101f',
                  color: '#f8fafc',
                  border: '1px solid rgba(148,184,224,0.32)',
                  borderRadius: 0,
                  fontSize: 14,
                }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#A9BDD1' }}>
              <span>Widget Display Mode</span>
              <select
                data-testid="live-floor-mode-select"
                value={liveMode}
                onChange={(e) => setLiveMode(e.target.value)}
                style={{
                  minHeight: 44,
                  padding: '8px 12px',
                  background: '#06101f',
                  color: '#f8fafc',
                  border: '1px solid rgba(148,184,224,0.32)',
                  borderRadius: 0,
                  fontSize: 14,
                }}
              >
                {LIVE_FLOOR_MODES.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#A9BDD1' }}>
              <span>Color Theme</span>
              <select
                data-testid="live-floor-theme-select"
                value={liveTheme}
                onChange={(e) => setLiveTheme(e.target.value)}
                style={{
                  minHeight: 44,
                  padding: '8px 12px',
                  background: '#06101f',
                  color: '#f8fafc',
                  border: '1px solid rgba(148,184,224,0.32)',
                  borderRadius: 0,
                  fontSize: 14,
                }}
              >
                <option value="dark">Dark Smart TV Theme</option>
                <option value="light">Light Website Theme</option>
              </select>
            </label>
          </div>

          <div style={{ background: '#06101f', border: '1px solid rgba(56, 189, 248, 0.4)', borderRadius: 0, padding: 14, marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase' }}>
                1-Line Shadow-DOM External Website Script Tag
              </span>
              <button
                type="button"
                data-testid="copy-live-floor-script-btn"
                onClick={handleCopyScript}
                style={{
                  minHeight: 44,
                  padding: '8px 16px',
                  background: '#0ea5e9',
                  color: '#04101d',
                  border: 'none',
                  borderRadius: 0,
                  fontWeight: 900,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                {copiedScript ? 'Script Embed Copied' : 'Copy 1-Line Script Embed'}
              </button>
            </div>
            <pre
              data-testid="live-floor-script-snippet"
              style={{
                margin: 0,
                padding: 12,
                background: '#040b16',
                color: '#38bdf8',
                fontSize: 12.5,
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {liveFloorScriptSnippet}
            </pre>
          </div>

          <div style={{ border: '1px solid rgba(148,184,224,0.28)', borderRadius: 0, background: liveTheme === 'light' ? '#f8fafc' : '#040b16' }}>
            <div style={{ padding: '8px 12px', borderBottom: '1px solid rgba(148,184,224,0.2)', fontSize: 12, fontWeight: 700, color: liveTheme === 'light' ? '#0f172a' : '#A9BDD1' }}>
              {`Shadow-DOM Widget Preview (${liveClockEmbedUrl})`}
            </div>
            <iframe
              src={liveClockEmbedUrl}
              title={`Live 4K Clock Preview (${safeClockCode})`}
              style={{ width: '100%', height: 300, border: 0, display: 'block' }}
              loading="lazy"
            />
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '10px 14px',
                borderTop: '1px solid rgba(148,184,224,0.2)',
                background: liveTheme === 'light' ? '#ffffff' : '#06101f',
              }}
            >
              <a
                href={liveJoinWaitlistUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: 38,
                  padding: '0 14px',
                  background: '#0ea5e9',
                  color: '#04101d',
                  fontWeight: 900,
                  fontSize: 13,
                  textDecoration: 'none',
                }}
              >
                Join Waitlist / Get Seat Alert
              </a>
              <a
                href="https://smarter.poker/club-commander"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: liveTheme === 'light' ? '#0284c7' : '#38bdf8',
                  textDecoration: 'none',
                }}
              >
                Powered By Smarter.Poker
              </a>
            </div>
          </div>
        </div>
      ) : (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 14, marginBottom: 16 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#A9BDD1' }}>
              <span>Select State</span>
              <select
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                style={{
                  minHeight: 44,
                  padding: '8px 12px',
                  background: '#06101f',
                  color: '#f8fafc',
                  border: '1px solid rgba(148,184,224,0.32)',
                  borderRadius: 0,
                  fontSize: 14,
                }}
              >
                {STATE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>{opt.label}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#A9BDD1' }}>
              <span>Optional City Filter</span>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Example: Austin, Las Vegas, Miami"
                style={{
                  minHeight: 44,
                  padding: '8px 12px',
                  background: '#06101f',
                  color: '#f8fafc',
                  border: '1px solid rgba(148,184,224,0.32)',
                  borderRadius: 0,
                  fontSize: 14,
                }}
              />
            </label>

            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setUnder100((v) => !v)}
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '8px 14px',
                  background: under100 ? '#00d4ff' : '#06101f',
                  color: under100 ? '#04101d' : '#cbd5e1',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: 0,
                  fontWeight: 800,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                {under100 ? 'Filter Active: Under $100 Buy-Ins' : 'Filter: All Buy-In Levels'}
              </button>
            </div>
          </div>

          <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 14, marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#A9BDD1', textTransform: 'uppercase' }}>
                Ready-To-Paste Zero-Cookie HTML
              </span>
              <button
                type="button"
                onClick={handleCopy}
                style={{
                  minHeight: 44,
                  padding: '8px 16px',
                  background: '#00d4ff',
                  color: '#04101d',
                  border: 'none',
                  borderRadius: 0,
                  fontWeight: 800,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                {copied ? 'Embed Code Copied' : 'Copy HTML Embed Code'}
              </button>
            </div>
            <pre
              style={{
                margin: 0,
                padding: 12,
                background: '#040b16',
                color: '#38bdf8',
                fontSize: 12.5,
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {snippet}
            </pre>
          </div>

          <div style={{ border: '1px solid rgba(148,184,224,0.28)', borderRadius: 0, background: '#040b16' }}>
            <div style={{ padding: '8px 12px', borderBottom: '1px solid rgba(148,184,224,0.2)', fontSize: 12, fontWeight: 700, color: '#A9BDD1' }}>
              Live Widget Preview ({embedUrl})
            </div>
            <iframe
              src={embedUrl}
              title="Club Commander Live Schedule Widget Preview"
              style={{ width: '100%', height: 340, border: 0, display: 'block' }}
              loading="lazy"
            />
          </div>
        </div>
      )}
    </section>
  );
}
