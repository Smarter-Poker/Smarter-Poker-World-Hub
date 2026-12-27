import React, { useState } from 'react';
import { safeImageUrl } from '../../lib/security/imageHosts.js';

export default function PokerIdentityMark({
  src,
  name,
  size = 58,
  className = '',
  loading = 'lazy',
  priority = false,
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const safeSrc = safeImageUrl(src) || '';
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
