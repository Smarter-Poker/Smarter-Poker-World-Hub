import { useId } from 'react';

// The owner's exact approved artwork is the source. SVG viewports select its
// illustrations without rescaling one axis or baking UI text into controls.
// Metallic chrome frames render as pure vector SVG rims so adjacent sprite
// pixels can never bleed into top or bottom card edges.
export const APPROVED_LANDING_SPRITE = '/images/personal-assistant/approved-layout-sprite.webp';
const CARDS = '/images/personal-assistant/approved-card-edit-sprite.webp';
export const REVIEW_PLAY_ART = '/images/personal-assistant/review-my-play-art.webp';
export const MY_LEAKS_ART = '/images/personal-assistant/my-leaks-art.webp';

const STANDALONE_ART = {
  review: { href: REVIEW_PLAY_ART, width: 960, height: 540 },
  leaks: { href: MY_LEAKS_ART, width: 960, height: 540 },
};

const ART = {
  review: [0, 0, 960, 540],
  sandbox: [89, 490, 507, 164],
  leaks: [0, 0, 960, 540],
  log: [137, 797, 153, 113],
  coaching: [666, 792, 123, 119],
  settings: [955, 155, 35, 35],
  target: [604, 330, 34, 34],
  check: [940, 708, 38, 38],
};

export function ApprovedIllustration({ kind, className, label }) {
  const clipId = useId();
  const [x, y, width, height] = ART[kind];
  const standalone = STANDALONE_ART[kind];
  const href = standalone ? standalone.href : (kind === 'sandbox' ? CARDS : APPROVED_LANDING_SPRITE);
  const imgWidth = standalone ? standalone.width : 1249;
  const imgHeight = standalone ? standalone.height : 1061;
  return (
    <svg
      className={className}
      viewBox={`${x} ${y} ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      data-approved-illustration={kind}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={x} y={y} width={width} height={height} />
        </clipPath>
      </defs>
      <image
        href={href}
        width={imgWidth}
        height={imgHeight}
        clipPath={`url(#${clipId})`}
      />
    </svg>
  );
}

const CHROME_SPECS = {
  review: { rx: 21, rim: 4.5, accent: '#23dcff' },
  sandbox: { rx: 21, rim: 4.5, accent: '#23dcff' },
  leaks: { rx: 21, rim: 4.5, accent: '#23dcff' },
  title: { hex: true, rim: 3.5, accent: '#2be0ff' },
  settings: { rx: 23, rim: 3.5, accent: '#23dcff' },
  primaryButton: { rx: 16, rim: 4, accent: '#56e2ff' },
  secondaryButton: { rx: 16, rim: 4, accent: '#35dcff' },
};

export function ApprovedChrome({ kind, className }) {
  const uid = useId().replace(/:/g, '');
  const spec = CHROME_SPECS[kind] || CHROME_SPECS.review;

  if (spec.hex) {
    return (
      <span className={className} aria-hidden="true" data-approved-chrome={kind}>
        <svg
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
          viewBox="0 0 430 54"
          preserveAspectRatio="none"
          focusable="false"
        >
          <defs>
            <linearGradient id={`rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#9faab0" />
              <stop offset="16%" stopColor="#ffffff" />
              <stop offset="34%" stopColor="#465057" />
              <stop offset="52%" stopColor="#eef6fa" />
              <stop offset="72%" stopColor="#353e45" />
              <stop offset="88%" stopColor="#f5fbff" />
              <stop offset="100%" stopColor="#7a858c" />
            </linearGradient>
            <linearGradient id={`glow-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="transparent" />
              <stop offset="32%" stopColor="transparent" />
              <stop offset="50%" stopColor={spec.accent} stopOpacity="0.92" />
              <stop offset="68%" stopColor="transparent" />
              <stop offset="100%" stopColor="transparent" />
            </linearGradient>
          </defs>
          <polygon
            points="26,2.5 404,2.5 426.5,27 404,51.5 26,51.5 3.5,27"
            fill="none"
            stroke={`url(#rim-${uid})`}
            strokeWidth="4.2"
            strokeLinejoin="round"
          />
          <polygon
            points="28,5.5 402,5.5 421.5,27 402,48.5 28,48.5 8.5,27"
            fill="none"
            stroke="#101519"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <line x1="120" y1="2.5" x2="310" y2="2.5" stroke={`url(#glow-${uid})`} strokeWidth="2.5" />
          <line x1="120" y1="51.5" x2="310" y2="51.5" stroke={`url(#glow-${uid})`} strokeWidth="2.5" />
        </svg>
      </span>
    );
  }

  return (
    <span
      className={className}
      aria-hidden="true"
      data-approved-chrome={kind}
      style={{
        borderRadius: spec.rx,
        boxShadow: [
          `inset 0 0 0 ${spec.rim}px rgba(196, 210, 220, 0.85)`,
          `inset 0 0 0 ${spec.rim + 1.5}px rgba(10, 14, 18, 0.96)`,
          `inset 0 1px 0 0 rgba(255, 255, 255, 0.95)`,
          `inset 0 -1px 0 0 rgba(220, 236, 246, 0.72)`,
          `inset 0 ${spec.rim}px 10px -4px rgba(35, 220, 255, 0.32)`,
          `inset 0 -${spec.rim}px 10px -4px rgba(35, 220, 255, 0.28)`,
        ].join(', '),
      }}
    >
      <span
        style={{
          position: 'absolute',
          left: '16%',
          right: '16%',
          top: 0,
          height: 2,
          borderRadius: 999,
          background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.9), ${spec.accent}, rgba(255,255,255,0.9), transparent)`,
          opacity: 0.85,
        }}
      />
      <span
        style={{
          position: 'absolute',
          left: '18%',
          right: '18%',
          bottom: 0,
          height: 2,
          borderRadius: 999,
          background: `linear-gradient(90deg, transparent, ${spec.accent}, rgba(255,255,255,0.85), ${spec.accent}, transparent)`,
          opacity: 0.78,
        }}
      />
    </span>
  );
}

export function ApprovedTitleLight({ className }) {
  return (
    <span
      className={className}
      aria-hidden="true"
      style={{
        pointerEvents: 'none',
        background: 'radial-gradient(ellipse at 50% 50%, rgba(19, 220, 255, 0.28) 0%, rgba(19, 220, 255, 0.08) 48%, transparent 74%)',
      }}
    />
  );
}
