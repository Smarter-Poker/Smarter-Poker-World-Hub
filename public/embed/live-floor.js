/**
 * Smarter.Poker Live Waitlist & 4K Blind Clock External Website Widget
 * Zero-dependency, XSS-escaped Shadow-DOM embed script.
 *
 * Usage:
 * <script async src="https://smarter.poker/embed/live-floor.js" data-clock="CODE" data-mode="clock" data-theme="dark"></script>
 */
(function (global) {
  'use strict';

  var ORIGIN = 'https://smarter.poker';
  var DEFAULT_CODE = 'HG-LIVE01';
  var VALID_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,23}$/;

  function escapeHtml(raw) {
    return String(raw == null ? '' : raw)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeClockCode(raw) {
    if (typeof raw !== 'string') return DEFAULT_CODE;
    var trimmed = raw.trim();
    if (!trimmed || /[<>"'`\\/\u0000-\u001f]/.test(trimmed)) {
      return DEFAULT_CODE;
    }
    if (!VALID_CODE_RE.test(trimmed)) {
      return DEFAULT_CODE;
    }
    return trimmed.toUpperCase();
  }

  function sanitizeMode(raw) {
    var clean = String(raw == null ? '' : raw).trim().toLowerCase();
    if (clean === 'waitlist' || clean === 'split' || clean === 'clock') {
      return clean;
    }
    return 'clock';
  }

  function sanitizeTheme(raw) {
    var clean = String(raw == null ? '' : raw).trim().toLowerCase();
    return clean === 'light' ? 'light' : 'dark';
  }

  function sanitizeHeight(raw) {
    var n = Number(raw);
    if (!Number.isFinite(n)) return 460;
    return Math.max(320, Math.min(960, Math.round(n)));
  }

  function sanitizeTitle(raw, code) {
    if (typeof raw !== 'string') {
      return 'Live Floor Clock & Waitlist (' + code + ')';
    }
    var clean = raw
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    return clean || 'Live Floor Clock & Waitlist (' + code + ')';
  }

  function buildEmbedModel(attrs) {
    var opts = attrs && typeof attrs === 'object' ? attrs : {};
    var code = sanitizeClockCode(opts.clock || opts.clockCode);
    var mode = sanitizeMode(opts.mode);
    var theme = sanitizeTheme(opts.theme);
    var height = sanitizeHeight(opts.height);
    var title = sanitizeTitle(opts.title, code);
    var encodedCode = encodeURIComponent(code);

    var iframeUrl =
      ORIGIN +
      '/embed/clock/' +
      encodedCode +
      '?mode=' +
      encodeURIComponent(mode) +
      '&theme=' +
      encodeURIComponent(theme);
    var joinWaitlistUrl =
      ORIGIN +
      '/table-scan/' +
      encodedCode +
      '?utm_source=external_live_floor_widget&utm_medium=embed';
    var attributionUrl =
      ORIGIN +
      '/club-commander?utm_source=external_live_floor_widget&utm_medium=embed';

    return {
      code: code,
      mode: mode,
      theme: theme,
      height: height,
      title: title,
      escapedTitle: escapeHtml(title),
      iframeUrl: iframeUrl,
      joinWaitlistUrl: joinWaitlistUrl,
      attributionUrl: attributionUrl,
    };
  }

  function buildWidgetStyles(theme) {
    var isLight = theme === 'light';
    var bg = isLight ? '#f8fafc' : '#060d1a';
    var panelBg = isLight ? '#ffffff' : '#081526';
    var border = isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(56, 189, 248, 0.38)';
    var textPrimary = isLight ? '#0f172a' : '#f8fafc';
    var textMuted = isLight ? '#475569' : '#94a3b8';
    var linkColor = isLight ? '#0284c7' : '#38bdf8';

    return [
      ':host { display: block; width: 100%; max-width: 100%; box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }',
      '.sp-lf-card { background: ' + bg + '; border: 1.5px solid ' + border + '; border-radius: 14px; overflow: hidden; box-sizing: border-box; }',
      '.sp-lf-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; background: ' + panelBg + '; border-bottom: 1px solid ' + border + '; }',
      '.sp-lf-badge { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 800; color: ' + textPrimary + '; letter-spacing: 0.02em; }',
      '.sp-lf-dot { width: 8px; height: 8px; border-radius: 999px; background: #38bdf8; display: inline-block; }',
      '.sp-lf-frame { display: block; width: 100%; border: 0; background: ' + bg + '; }',
      '.sp-lf-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; background: ' + panelBg + '; border-top: 1px solid ' + border + '; }',
      '.sp-lf-cta { display: inline-flex; align-items: center; justify-content: center; min-height: 38px; padding: 0 14px; border-radius: 9px; background: #0ea5e9; color: #04101d; font-size: 13px; font-weight: 900; text-decoration: none; }',
      '.sp-lf-attr { font-size: 12px; font-weight: 700; color: ' + textMuted + '; text-decoration: none; }',
      '.sp-lf-attr strong { color: ' + linkColor + '; font-weight: 800; }',
    ].join('\n');
  }

  function mountScriptTag(scriptEl, doc) {
    var targetDoc = doc || (typeof document !== 'undefined' ? document : null);
    if (!scriptEl || !targetDoc) return null;
    if (scriptEl.getAttribute('data-sp-mounted') === '1') return null;
    scriptEl.setAttribute('data-sp-mounted', '1');

    var model = buildEmbedModel({
      clock: scriptEl.getAttribute('data-clock') || scriptEl.getAttribute('data-clock-code'),
      mode: scriptEl.getAttribute('data-mode'),
      theme: scriptEl.getAttribute('data-theme'),
      height: scriptEl.getAttribute('data-height'),
      title: scriptEl.getAttribute('data-title'),
    });

    var host = targetDoc.createElement('div');
    host.setAttribute('class', 'smarter-poker-live-floor-widget');
    host.setAttribute('data-clock', model.code);
    host.setAttribute('data-mode', model.mode);
    host.setAttribute('data-theme', model.theme);

    var root =
      typeof host.attachShadow === 'function'
        ? host.attachShadow({ mode: 'open' })
        : host;

    var styleEl = targetDoc.createElement('style');
    styleEl.textContent = buildWidgetStyles(model.theme);

    var card = targetDoc.createElement('div');
    card.setAttribute('class', 'sp-lf-card');

    var header = targetDoc.createElement('div');
    header.setAttribute('class', 'sp-lf-header');

    var badge = targetDoc.createElement('span');
    badge.setAttribute('class', 'sp-lf-badge');

    var dot = targetDoc.createElement('span');
    dot.setAttribute('class', 'sp-lf-dot');
    dot.setAttribute('aria-hidden', 'true');

    var titleText = targetDoc.createElement('span');
    titleText.textContent = model.title;

    badge.appendChild(dot);
    badge.appendChild(titleText);
    header.appendChild(badge);

    var iframe = targetDoc.createElement('iframe');
    iframe.setAttribute('class', 'sp-lf-frame');
    iframe.setAttribute('src', model.iframeUrl);
    iframe.setAttribute('title', model.title);
    iframe.setAttribute('height', String(model.height));
    iframe.setAttribute('loading', 'lazy');
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
    iframe.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');

    var footer = targetDoc.createElement('div');
    footer.setAttribute('class', 'sp-lf-footer');

    var joinBtn = targetDoc.createElement('a');
    joinBtn.setAttribute('class', 'sp-lf-cta');
    joinBtn.setAttribute('href', model.joinWaitlistUrl);
    joinBtn.setAttribute('target', '_blank');
    joinBtn.setAttribute('rel', 'noopener noreferrer');
    joinBtn.textContent = 'Join Waitlist / Get Seat Alert';

    var attrLink = targetDoc.createElement('a');
    attrLink.setAttribute('class', 'sp-lf-attr');
    attrLink.setAttribute('href', model.attributionUrl);
    attrLink.setAttribute('target', '_blank');
    attrLink.setAttribute('rel', 'noopener noreferrer');
    attrLink.textContent = 'Powered By ';
    var attrStrong = targetDoc.createElement('strong');
    attrStrong.textContent = 'Smarter.Poker';
    attrLink.appendChild(attrStrong);

    footer.appendChild(joinBtn);
    footer.appendChild(attrLink);

    card.appendChild(header);
    card.appendChild(iframe);
    card.appendChild(footer);

    root.appendChild(styleEl);
    root.appendChild(card);

    if (scriptEl.parentNode && typeof scriptEl.parentNode.insertBefore === 'function') {
      scriptEl.parentNode.insertBefore(host, scriptEl.nextSibling);
    }

    return { host: host, shadowRoot: root, model: model };
  }

  function initAll(doc) {
    var targetDoc = doc || (typeof document !== 'undefined' ? document : null);
    if (!targetDoc || typeof targetDoc.querySelectorAll !== 'function') return [];
    var scripts = targetDoc.querySelectorAll('script[src*="/embed/live-floor.js"]');
    var mounted = [];
    for (var i = 0; i < scripts.length; i += 1) {
      var res = mountScriptTag(scripts[i], targetDoc);
      if (res) mounted.push(res);
    }
    return mounted;
  }

  var api = {
    escapeHtml: escapeHtml,
    sanitizeClockCode: sanitizeClockCode,
    sanitizeMode: sanitizeMode,
    sanitizeTheme: sanitizeTheme,
    buildEmbedModel: buildEmbedModel,
    mountScriptTag: mountScriptTag,
    initAll: initAll,
  };

  if (global) {
    global.SmarterPokerLiveFloorEmbed = api;
  }

  if (typeof document !== 'undefined') {
    if (document.currentScript && String(document.currentScript.src || '').indexOf('/embed/live-floor.js') !== -1) {
      mountScriptTag(document.currentScript, document);
    }
    if (document.readyState === 'loading' && typeof document.addEventListener === 'function') {
      document.addEventListener('DOMContentLoaded', function () {
        initAll(document);
      });
    } else {
      initAll(document);
    }
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
