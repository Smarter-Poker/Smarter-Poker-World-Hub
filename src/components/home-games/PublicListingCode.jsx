import { useEffect, useState } from 'react';

export default function PublicListingCode({ url, onReady }) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    let active = true;
    import('qrcode').then(qr => (qr.default || qr).toDataURL(url, { width: 224, margin: 4 }))
      .then(src => { if (active) setImage({ src, url }); })
      .catch(() => { if (active) setImage({url}); });
    return () => { active = false; };
  }, [url]);
  useEffect(() => { onReady?.(image?.src && image.url === url ? url : null); }, [image, url, onReady]);
  if (image?.url !== url) return <span role="status">Creating Code…</span>;
  return image.src ? <img src={image.src} alt="QR Code To Public Page" width={140} height={140}/>
    : <span>QR Unavailable. Use The Public Link.</span>;
}
