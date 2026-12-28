import sharp from 'sharp';
import { createClient } from '../../../src/lib/supabaseServerClient';
import {
  requireServiceRoleKey,
  sendServiceKeyMissing,
} from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { requireEmailVerifiedFor } from '../../../src/lib/emailVerifiedGate';
import { setPrivateCommerceResponse } from '../../../src/lib/store/privateCommerceResponse';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { signatureArt } from '../../../src/lib/store/signatureArt.mjs';
import {
  isDesign,
  isEngraving,
  signatureDesigns,
  validSignatureOrder,
  validSignatureCatalog,
  confirmedSignatureOrder,
} from '../../../src/lib/store/signatureShop.mjs';

async function thumbnails(owned, engraving) {
  const pairs = await Promise.all(
    Object.keys(signatureDesigns).map(async (sku) => {
      const art = signatureArt(sku, owned[sku]?.engraving || engraving, 240);
      const bytes = await sharp(Buffer.from(art)).webp({ quality: 88 }).toBuffer();
      return [sku, 'data:image/webp;base64,' + bytes.toString('base64')];
    })
  );
  return Object.fromEntries(pairs);
}

export default async function handler(req, res) {
  setPrivateCommerceResponse(res);
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).end();
  const write = req.method === 'POST';
  if (!applyRateLimit(req, res, write ? LIMITS.write : LIMITS.read)) return;
  if (!req.headers.authorization?.startsWith('Bearer ')) return res.status(401).end();
  const unknown = () => res.status(503).json({ error: 'Signature Shop Unavailable. Try Again.' });
  try {
    const service = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      requireServiceRoleKey('store/signature-shop')
    );
    const { user, error } = await getServerUserWithFallback(req, service);
    if (error || !user?.id) return res.status(401).end();
    const { art, preview } = req.query;
    if (!write && preview !== undefined) {
      if (!isEngraving(preview)) return res.status(400).end();
      return res.status(200).json({ account: user.id, previews: await thumbnails({}, preview) });
    }
    if (write) {
      if (!validSignatureOrder(req.body) || req.body.account !== user.id)
        return res.status(400).end();
      const gate = await requireEmailVerifiedFor(service, user);
      if (!gate.ok) return res.status(gate.status).json(gate.body);
    }
    const { data, error: failure } = await service.rpc('fn_signature_shop', {
      p_account: user.id,
      p_request: write ? req.body.requestId : null,
      p_cart: write ? req.body.cart : null,
      p_engraving: write ? req.body.engraving : null,
    });
    if (failure) return unknown();
    if (write && data?.refusal)
      return res.status(409).json({ success: false, refusal: data.refusal });
    if (!validSignatureCatalog(data, user.id)) return unknown();
    if (write && !confirmedSignatureOrder(data, user.id, req.body)) return unknown();
    if (!write && art !== undefined) {
      if (!isDesign(art) || !data.owned[art]) return res.status(403).end();
      const png = await sharp(Buffer.from(signatureArt(art, data.owned[art].engraving, 1200)))
        .png()
        .toBuffer();
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', 'attachment; filename="smarter-' + art + '.png"');
      return res.status(200).send(png);
    }
    return res.status(200).json({ ...data, previews: await thumbnails(data.owned, 'SP') });
  } catch (error) {
    if (!sendServiceKeyMissing(res, error)) return unknown();
  }
}
