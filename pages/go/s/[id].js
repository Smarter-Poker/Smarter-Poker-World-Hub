/**
 * Sponsor Tracked Link — /go/s/<placement id>
 *
 * The call to action and the QR code on a sold magazine page (p. 2, 47 or 48)
 * point here, never straight at the sponsor. This counts one click on the
 * placement (fn_magazine_sponsor_click, service role only) and sends the
 * reader on with a 302 to the sponsor's https link.
 *
 * Only an APPROVED placement redirects: an id that is not a uuid, a draft, a
 * withdrawn placement or an unknown id is a 404. The destination always comes
 * from the approved row in the database, never from the request, so this is
 * not an open redirect. Pinned by __tests__/magazine-sponsors.law.test.mjs.
 */
import { isSponsorUuid, resolveSponsorClick } from '../../../src/lib/magazine/sponsorPlacements.mjs';

export async function getServerSideProps({ params, res }) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const id = String(params?.id || '').toLowerCase();
    if (!isSponsorUuid(id)) return { notFound: true };

    let target = null;
    try {
        const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
        const sb = createClient();
        target = await resolveSponsorClick(id, (fn, args) => sb.rpc(fn, args));
    } catch {
        target = null;
    }
    if (!target) return { notFound: true };
    return { redirect: { destination: target, statusCode: 302 } };
}

export default function SponsorLinkRedirect() {
    return null;
}
