import React, { useState } from 'react';
import { safeImageUrl } from '../../lib/security/imageHosts.js';
import { roomLogo } from '../../lib/poker-near-me/roomLogo.mjs';
import { venuePlateUrl } from './venuePlates';

export default function PokerIdentityMark({
  src,
  name,
  size = 58,
  className = '',
  loading = 'lazy',
  priority = false,
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [plateFailed, setPlateFailed] = useState(false);
  // A room we hold a reviewed plate for fills the whole frame with it: the margins are off
  // and the background is the one the logo reads on. Any other picture keeps its own shape.
  const room = /\/venue-logos\/(\d+)[-.]/.exec(String(src || ''))?.[1];
  const plateArt = room && !plateFailed ? venuePlateUrl(room) : null;
  const plate = plateArt ? `/_next/image?url=${encodeURIComponent(plateArt)}&w=${size > 44 ? 256 : 128}&q=75` : null;
  const safeSrc = safeImageUrl(plate || roomLogo(src, size > 44 ? 256 : 128)) || '';
  const width = Math.round(size * 1.6);
  const showImage = Boolean(safeSrc) && !imageFailed;

  if (!showImage) return null;
  return (
    <span
      className={`pnm-identity-mark ${className}`.trim()}
      data-media-state={showImage ? 'image' : 'fallback'}
      data-plate={plate ? 'true' : undefined}
      style={{ width, height: size, '--pnm-identity-size': `${size}px` }}
      aria-hidden="true"
    >
        <img
          src={safeSrc}
          alt=""
          width={width}
          height={size}
          loading={priority ? 'eager' : loading}
          fetchpriority={priority ? 'high' : undefined}
          decoding="async"
          onError={() => { if (plate) setPlateFailed(true); else setImageFailed(true); }}
        />
    </span>
  );
}
