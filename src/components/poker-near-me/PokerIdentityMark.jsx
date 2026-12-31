import React, { useState } from 'react';
import { safeImageUrl } from '../../lib/security/imageHosts.js';
import { roomLogo } from '../../lib/poker-near-me/roomLogo.mjs';

export default function PokerIdentityMark({
  src,
  name,
  size = 58,
  className = '',
  loading = 'lazy',
  priority = false,
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const safeSrc = safeImageUrl(roomLogo(src, size > 44 ? 256 : 128)) || '';
  const showImage = Boolean(safeSrc) && !imageFailed;

  if (!showImage) return null;
  return (
    <span
      className={`pnm-identity-mark ${className}`.trim()}
      data-media-state={showImage ? 'image' : 'fallback'}
      style={{ width: size, height: size, '--pnm-identity-size': `${size}px` }}
      aria-hidden="true"
    >
        <img
          src={safeSrc}
          alt=""
          width={size}
          height={size}
          loading={priority ? 'eager' : loading}
          fetchpriority={priority ? 'high' : undefined}
          decoding="async"
          onError={() => setImageFailed(true)}
        />
    </span>
  );
}
