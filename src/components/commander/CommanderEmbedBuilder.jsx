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

/**
 * Interactive Club Commander Live Widget Preview & Copy-Code Generator
 * Lets poker room managers preview their zero-cookie iframe and copy
 * ready-to-paste HTML backlink code in one click.
 */
export default function CommanderEmbedBuilder() {
  const [stateCode, setStateCode] = useState('TX');
  const [city, setCity] = useState('');
  const [under100, setUnder100] = useState(false);
  const [copied, setCopied] = useState(false);

  const params = new URLSearchParams();
  if (stateCode) params.set('state', stateCode);
  if (city.trim()) params.set('city', city.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''));
  if (under100) params.set('maxBuyIn', '100');

  const embedUrl = `https://smarter.poker/embed/daily-tournaments?${params.toString()}`;
  const snippet = `<iframe src="${embedUrl}" title="Live Poker Schedule Powered By Club Commander" width="100%" height="560" style="border:0;width:100%;" loading="lazy"></iframe>\n<p style="font-size:12px;margin-top:6px;">Live Poker Schedule Powered By <a href="https://smarter.poker/club-commander" rel="noopener">Club Commander By Smarter.Poker</a></p>`;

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
      style={{
        background: '#0a1a2b',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        borderRadius: 0,
        padding: 22,
        marginBottom: 24,
      }}
    >
      <div style={{ fontSize: 11.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
        Interactive Backlink Embed Generator
      </div>
      <h2 id="commander-embed-builder-heading" style={{ fontSize: 22, color: '#f8fafc', margin: '0 0 8px' }}>
        Build &amp; Preview Your Free Poker Room Website Widget
      </h2>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 16px' }}>
        Select Your State And Optional City To Generate A Zero-Cookie Live Tournament &amp; Schedule Iframe For Your Poker Room Website.
      </p>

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
            placeholder="e.g. Austin, Las Vegas, Miami"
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
    </section>
  );
}
