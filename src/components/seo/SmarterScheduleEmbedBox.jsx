import React, { useState } from 'react';

export default function SmarterScheduleEmbedBox({
  embedUrl,
  embedPath,
  label,
  title,
  height = 460,
  iframeTitle,
  linkText,
  description,
  subtitle,
}) {
  const resolvedEmbedUrl =
    embedUrl ||
    (embedPath
      ? embedPath.startsWith('http')
        ? embedPath
        : `https://smarter.poker${embedPath.startsWith('/') ? embedPath : `/${embedPath}`}`
      : 'https://smarter.poker/embed/daily-tournaments?state=NV');
  const resolvedLabel = label || title || 'Embed This Live Schedule On Your Site';
  const resolvedIframeTitle = iframeTitle || linkText || 'Smarter.Poker Live Poker Schedule';
  const resolvedDescription =
    description ||
    subtitle ||
    'Paste This Zero-Cookie Iframe On Any Poker Room Website, Home Game Page, Or Blog To Show Live Verified Schedules Automatically.';
  const [copied, setCopied] = useState(false);
  const iframeCode = `<iframe src="${resolvedEmbedUrl}" width="100%" height="${height}" style="border:0;" loading="lazy" title="${resolvedIframeTitle}"></iframe>`;

  const handleCopy = async () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(iframeCode);
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      } catch (_) {
        /* non-fatal */
      }
    }
  };

  return (
    <section
      aria-label="Embed Live Schedule Widget"
      data-testid="smarter-schedule-embed-box"
      style={{
        background: '#0a1a2b',
        border: '1px solid rgba(56, 189, 248, 0.32)',
        borderRadius: 0,
        padding: '18px 20px',
        margin: '24px 0',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            Free Zero-Cookie Poker Room &amp; Blog Widget
          </div>
          <h2 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 800, color: '#f8fafc' }}>
            {resolvedLabel}
          </h2>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          data-testid="copy-schedule-embed-btn"
          style={{
            minHeight: 44,
            padding: '10px 14px',
            fontSize: 13,
            fontWeight: 800,
            cursor: 'pointer',
            background: '#00d4ff',
            color: '#06101f',
            border: 'none',
            borderRadius: 0,
          }}
        >
          {copied ? 'Embed Code Copied' : 'Copy Embed Code'}
        </button>
      </div>
      <p style={{ margin: '0 0 10px', fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.5 }}>
        {resolvedDescription}
      </p>
      <code
        style={{
          display: 'block',
          padding: '10px 12px',
          background: '#06101f',
          border: '1px solid rgba(148, 184, 224, 0.25)',
          color: '#7dd3fc',
          fontSize: 12,
          overflowX: 'auto',
          whiteSpace: 'nowrap',
        }}
      >
        {iframeCode}
      </code>
    </section>
  );
}
