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

  // #SMARTERDESIGN: steel-rim panel, console button, ink code well, in its own
  // .smarterdesign scope (classes in styles/tools-smarterdesign.css). The two
  // inline values are the square corner and the 44px touch target this box
  // has always promised (__tests__ pin both).
  return (
    <section
      aria-label="Embed Live Schedule Widget"
      data-testid="smarter-schedule-embed-box"
      className="smarterdesign sd-panel sd-embed-box"
      style={{ borderRadius: 0 }}
    >
      <div className="sd-embed-box-head">
        <div>
          <div className="sd-embed-box-eyebrow">
            Free Zero-Cookie Poker Room &amp; Blog Widget
          </div>
          <h2 className="sd-section-title sd-embed-box-title">
            {resolvedLabel}
          </h2>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          data-testid="copy-schedule-embed-btn"
          className="sd-button"
          data-state={copied ? 'done' : undefined}
          style={{ minHeight: 44 }}
        >
          {copied ? 'Embed Code Copied' : 'Copy Embed Code'}
        </button>
      </div>
      <p className="sd-embed-box-desc">
        {resolvedDescription}
      </p>
      <code className="sd-embed-box-code">
        {iframeCode}
      </code>
    </section>
  );
}
