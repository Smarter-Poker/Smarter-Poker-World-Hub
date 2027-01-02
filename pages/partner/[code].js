import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const PARTNER_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,46}[A-Za-z0-9]$/;
const SIGNUP_PORTAL_CODES = new Set(['JOIN', 'APPLY', 'PARTNERS']);

function escapeIlikePattern(raw) {
  return String(raw || '').replace(/([\\%_])/g, '\\$1');
}

function humanizePartnerCode(rawCode) {
  const stripped = String(rawCode || '')
    .replace(/^(?:DEALER|CREATOR|CV|VN|PARTNER)[-_]+/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!stripped) return 'Certified Event Partner';
  return stripped
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function inferPartnerKind(codeUpper) {
  if (codeUpper.startsWith('DEALER-')) return 'dealer';
  if (codeUpper.startsWith('CREATOR-') || codeUpper.startsWith('CR-')) return 'creator';
  return 'vendor';
}

const PartnerPortalClient = dynamic(
  () => import('../../src/components/growth/clients/PartnerPortalClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '28px', fontWeight: 900, margin: 0 }}>
            Partner-Branded Live Tournament Clocks &amp; Gala Kits
          </h1>
        </div>
      </main>
    ),
  }
);

export async function getServerSideProps({ req, res, params, query }) {
  const rawParam = String(params?.code || '').trim();
  if (!PARTNER_CODE_RE.test(rawParam) || pokerLeadEngine.isSyntheticGrowthRecord({ tableCode: rawParam })) {
    return { notFound: true };
  }

  const codeUpper = rawParam.toUpperCase();
  const isSignupPortal = SIGNUP_PORTAL_CODES.has(codeUpper);
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
  const canonicalUrl = `https://smarter.poker/partner/${encodeURIComponent(codeUpper)}`;

  let partnerName = isSignupPortal
    ? 'Certified Tournament Director & Dealer Network'
    : humanizePartnerCode(rawParam);
  let partnerKind = isSignupPortal ? 'dealer' : inferPartnerKind(codeUpper);
  let partnerCity = '';
  let partnerState = '';

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasKey = Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!isSignupPortal && supabaseUrl && hasKey) {
    try {
      const adm = createClient(supabaseUrl);
      const escapedCode = escapeIlikePattern(codeUpper);
      const escapedOrg = escapeIlikePattern(rawParam.replace(/[-_]+/g, ' '));
      const [ambRes, leadRes] = await Promise.all([
        adm
          .from('growth_dealer_ambassadors')
          .select('dealer_code, display_name, home_city, home_state')
          .ilike('dealer_code', escapedCode)
          .limit(1),
        adm
          .from('growth_captured_leads')
          .select('table_code, vertical, role_type, organization_name, display_name, city, state')
          .or('vertical.eq.casino_vendors,role_type.eq.creator_partner')
          .or(`table_code.ilike.${escapedCode},organization_name.ilike.${escapedOrg}`)
          .order('updated_at', { ascending: false })
          .limit(1),
      ]);
      const amb = !ambRes.error && Array.isArray(ambRes.data) ? ambRes.data[0] : null;
      const lead = !leadRes.error && Array.isArray(leadRes.data) ? leadRes.data[0] : null;
      if (amb && !pokerLeadEngine.isSyntheticGrowthRecord(amb)) {
        partnerName = String(amb.display_name || partnerName).trim();
        partnerCity = String(amb.home_city || '').trim();
        partnerState = String(amb.home_state || '').trim().toUpperCase();
        partnerKind = String(amb.dealer_code || codeUpper).toUpperCase().startsWith('CREATOR-') ? 'creator' : 'dealer';
      } else if (lead && !pokerLeadEngine.isSyntheticGrowthRecord(lead)) {
        partnerName = String(lead.organization_name || lead.display_name || partnerName).trim();
        partnerCity = String(lead.city || '').trim();
        partnerState = String(lead.state || '').trim().toUpperCase();
        partnerKind =
          lead.role_type === 'creator_partner' || lead.vertical === 'creators'
            ? 'creator'
            : 'vendor';
      }
    } catch {
      /* graceful fallback to humanized partner code */
    }
  }

  if (wantsMd && res) {
    const md = [
      `# Live Tournament Clocks & Gala Kits Powered By ${partnerName} x Smarter.Poker`,
      '',
      `Canonical URL: ${canonicalUrl}`,
      '',
      `- **Partner Code**: ${codeUpper}`,
      `- **Charity Fundraiser Gala Kit**: https://smarter.poker/start/charity-poker?partner=${encodeURIComponent(codeUpper)}&cobrand=${encodeURIComponent(partnerName)}`,
      `- **Campus & Corporate Night Kit**: https://smarter.poker/start/campus-league?partner=${encodeURIComponent(codeUpper)}&cobrand=${encodeURIComponent(partnerName)}`,
      `- **Bar & Tavern League Kit**: https://smarter.poker/start/bar-league?partner=${encodeURIComponent(codeUpper)}&cobrand=${encodeURIComponent(partnerName)}`,
      `- **Private Home Game Clock**: https://smarter.poker/start/home-game?partner=${encodeURIComponent(codeUpper)}&cobrand=${encodeURIComponent(partnerName)}`,
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${canonicalUrl}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
  }

  return {
    props: { partnerCode: codeUpper, partnerName, partnerKind, partnerCity, partnerState },
  };
}

export default function PartnerPortalPage(props) {
  const { partnerCode = 'PARTNER', partnerName = 'Certified Event Partner' } = props;
  const canonicalUrl = `https://smarter.poker/partner/${encodeURIComponent(partnerCode)}`;
  const desc = `Launch Co-Branded Smart-TV Tournament Clocks, Charity Gala Sponsor Pages, And Printed QR Table Tents Powered By ${partnerName} x Smarter.Poker.`;

  return (
    <>
      <Head>
        <title>Partner Event Portal | Smarter.Poker</title>
        <meta name="description" content={desc} />
        <meta name="robots" content="noindex, follow" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={canonicalUrl} />
        <link rel="alternate" type="text/markdown" href={`${canonicalUrl}?format=md`} />
      </Head>
      <PartnerPortalClient {...props} />
    </>
  );
}
