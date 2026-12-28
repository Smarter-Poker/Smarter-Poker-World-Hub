import { useEffect, useState } from 'react';
import { publicPosterUrl } from '../../lib/home-games/publicPoster.mjs';
import PromotionKit from './PromotionKit';

export default function PublicListingCode({ url, onReady, promotionGroupId }) {
  const [image, setImage] = useState(null);
  const valid = !!url && publicPosterUrl(url) === url;
  useEffect(() => {
    if (!valid) return;
    let active = true;
    import('qrcode').then(qr => (qr.default || qr).toDataURL(url, { width: 224, margin: 4 }))
      .then(src => { if (active) setImage({ src, url }); })
      .catch(() => { if (active) setImage({url}); });
    return () => { active = false; };
  }, [url, valid]);
  useEffect(() => { onReady?.(valid && image?.src && image.url === url ? url : null); }, [image, url, onReady, valid]);
  if (!valid) return <span role="alert">A Public Home Games URL Is Required.</span>;
  const code = image?.url !== url ? <span role="status">Creating Code…</span>
    : image.src ? <img src={image.src} alt="QR Code To Public Page" width={140} height={140}/>
    : <span>QR Unavailable. Use The Public Link.</span>;
  if (!promotionGroupId) return code;
  return <div className="flex flex-col items-center gap-3 w-full min-w-0">
    <div className="flex flex-col items-center gap-2 bg-white p-3 rounded-lg max-w-full text-[#0D192E]">
      {code}
      {image?.url===url && image.src && <span className="text-xs font-bold tracking-wide">Scan To View</span>}
    </div>
    <PromotionKit key={JSON.stringify([url,promotionGroupId])} url={url} groupId={promotionGroupId}/>
  </div>;
}
