/**
 * SERVER SIDE IDENTITY FOR A TOUR PAGE (AEO phase 3, 2026-09-18).
 *
 * /hub/tours/[code] guarded its whole render with
 *
 *     if (!router.isReady) return null;
 *
 * router.isReady is false on the server for a statically optimised page, so
 * that branch is the one every crawler got. All 29 tour routes in the
 * sitemap answered 200 with 20,764 bytes of framework shell, no title, no
 * description, no canonical, no h1 and zero words of text.
 *
 * Everything here is plain JS with no JSX, no React and no JSON import, so
 * getServerSideProps and a law test running under plain node can both import
 * it. The bundled registry is read by the page, which is already a webpack
 * module, and handed in: a JSON import here would need an import attribute
 * that node and webpack spell differently.
 */

// The measuring is shared (AEO phase 3, 2026-09-18). This file carried its
// own copy of the budget and the suffix, which is the duplication that let
// four templates drift apart in the first place.
import { firstThatFits, BRAND_SUFFIX as SUFFIX } from './titleFit.js';
// The stop date reader the tour page already uses. It has no imports of its
// own, so plain node can load it through this module the same as webpack can.
import { parseStopDates } from '../../utils/tourGeoUtils.js';
import { DEFAULT_EVENT_IMAGE, deriveEventEndDate } from './eventSchemaHelpers.mjs';

export const TOUR_TYPE_LABELS = {
  major: 'Major Tour',
  circuit: 'Circuit',
  regional: 'Regional Tour',
  high_roller: 'High Roller Series',
  grassroots: 'Grassroots Tour',
  charity: 'Charity Series',
};

/**
 * The title, chosen so it survives a result rather than being cut. The
 * longest registry name is "Ladies International Poker Series" at 33
 * characters, which blows the budget with any suffix at all, so the
 * candidates step down instead of one template being forced to fit.
 */
export function tourTitle({ code, name }) {
  const safeCode = String(code || '').trim().toUpperCase();
  const label = (name || '').trim();
  return firstThatFits(label
    ? [
      `${label}: Stops And Schedule`,
      `${label} Poker Schedule`,
      label,
      `${safeCode} Poker Tour Schedule`,
      `${safeCode} Poker Tour`,
    ]
    : [`${safeCode} Poker Tour Schedule`, `${safeCode} Poker Tour`]);
}

export function tourDescription({ code, name, type }) {
  const safeCode = String(code || '').trim().toUpperCase();
  const label = (name || '').trim() || `The ${safeCode} Poker Tour`;
  const kind = TOUR_TYPE_LABELS[type] || 'Poker Tour';
  // Kept near 160 characters, which is roughly what a result will show. The
  // longest tour name in the registry is 33 characters.
  return `${label}, A ${kind} Tracked On Smarter.Poker: Every Stop, The Events At Each One, `
    + 'Buy Ins, Start Times, And Results As They Land. Free To Read.';
}

export function tourCanonical(code) {
  return `/hub/tours/${encodeURIComponent(String(code || '').trim().toUpperCase())}`;
}

/**
 * A tour is a recurring real world event series, so the page is described as
 * a CollectionPage over its stops rather than as an application.
 */
/**
 * A STOP IS AN EVENT, AND AN EVENT NEEDS A DATE AND A PLACE.
 *
 * The bundled registry writes a stop's dates as "May 26 - Jul 15", with the
 * year carried by the field name (stops_2026). parseStopDates in
 * src/utils/tourGeoUtils.js already reads exactly that, and the tour page
 * already uses it, so it is reused rather than written a second time.
 *
 * A stop whose dates do not parse, or which carries no location, produces
 * no node at all. An Event without a startDate or a location is worse than
 * no Event, and a guessed one is worse still: that rule was set when the
 * series pages got their schema and it holds here.
 */
export function tourStopSchema(stops, { tourName = 'Smarter.Poker', tourUrl = 'https://smarter.poker/hub/poker-tours' } = {}) {
  if (!Array.isArray(stops)) return [];
  const iso = (value) => (value instanceof Date && !Number.isNaN(value.getTime())
    ? value.toISOString().slice(0, 10)
    : null);
  const out = [];
  for (const stop of stops) {
    const place = String(stop?.location || '').trim();
    const name = String(stop?.name || '').trim();
    if (!place || !name) continue;
    let range = null;
    try {
      range = parseStopDates(stop?.dates);
    } catch {
      range = null;
    }
    const start = iso(range?.start);
    if (!start) continue;
    const end = deriveEventEndDate(start, iso(range?.end));
    const [city, region] = place.split(',').map((part) => part.trim());
    const venueName = String(stop?.venue || '').trim() || place;
    out.push({
      '@type': 'EventSeries',
      name,
      description: `${name} Poker Tour Stop Hosted At ${venueName} (${place}). View Dates And Series Details On Smarter.Poker.`,
      url: tourUrl,
      image: `https://smarter.poker/api/og/tool-card?tool=tours&title=${encodeURIComponent(name)}&statLabel=TOUR%20STOP`,
      startDate: start,
      ...(end ? { endDate: end } : {}),
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      organizer: {
        '@type': 'Organization',
        name: tourName || 'Smarter.Poker',
        url: tourUrl,
      },
      performer: {
        '@type': 'Organization',
        name: tourName || venueName || 'Smarter.Poker',
        url: tourUrl,
      },
      location: {
        '@type': 'Place',
        name: venueName,
        address: {
          '@type': 'PostalAddress',
          ...(city ? { addressLocality: city } : {}),
          ...(region ? { addressRegion: region } : {}),
          addressCountry: 'US',
        },
      },
    });
  }
  return out;
}

/**
 * The questions a tour page answers. tourSchema() publishes them as a FAQPage
 * and TourPageSummary renders them, from this one list, so the markup never
 * claims a question the page does not show (structured data audit, 2026-11-09).
 */
export function tourFaqs({ code, name, stops }) {
  const site = 'https://smarter.poker';
  const path = tourCanonical(code);
  const safeCode = String(code || '').trim().toUpperCase();
  const label = (name || '').trim() || `${safeCode} Poker Tour`;
  const stopCount = Array.isArray(stops) ? stops.length : 0;
  return [
    {
      question: `Where Can I Find The ${label} Schedule?`,
      answer: `The complete ${label} (${safeCode}) stop schedule, host casinos, buy-ins, and event dates are tracked on Smarter.Poker at ${site}${path}.`,
    },
    {
      question: `How Many Upcoming Stops Are Listed For ${label}?`,
      answer: stopCount > 0
        ? `Smarter.Poker currently lists ${stopCount} scheduled tour ${stopCount === 1 ? 'stop' : 'stops'} for ${label}.`
        : `Smarter.Poker tracks official stop announcements and series schedules for ${label} as they are released.`,
    },
  ];
}

export function tourSchema({ code, name, type, website, stops }) {
  const site = 'https://smarter.poker';
  const path = tourCanonical(code);
  const safeCode = String(code || '').trim().toUpperCase();
  const label = (name || '').trim() || `${safeCode} Poker Tour`;
  const trail = [
    ['Smarter.Poker', '/'],
    ['Hub', '/hub'],
    ['Poker Tours', '/hub/poker-tours'],
    [label, path],
  ];
  const stopNodes = tourStopSchema(stops, { tourName: label, tourUrl: `${site}${path}` });
  const nodes = [
    {
      '@type': 'CollectionPage',
      '@id': `${site}${path}#page`,
      url: `${site}${path}`,
      name: `${tourTitle({ code, name })}${SUFFIX}`,
      description: tourDescription({ code, name, type }),
      isPartOf: { '@id': `${site}/#website` },
      about: { '@id': `${site}${path}#tour` },
      breadcrumb: { '@id': `${site}${path}#breadcrumb` },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'p'],
      },
      ...(stopNodes.length ? { hasPart: stopNodes } : {}),
    },
    {
      '@type': 'SportsOrganization',
      '@id': `${site}${path}#tour`,
      name: label,
      alternateName: safeCode,
      description: tourDescription({ code, name, type }),
      sport: 'Poker',
      image: `${site}/api/og/tool-card?tool=tours&title=${encodeURIComponent(label)}&statLabel=POKER%20TOUR`,
      ...(website ? { url: website } : {}),
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${site}${path}#breadcrumb`,
      itemListElement: trail.map(([itemName, itemPath], i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: itemName,
        item: `${site}${itemPath}`,
      })),
    },
    {
      '@type': 'FAQPage',
      '@id': `${site}${path}#faq`,
      mainEntity: tourFaqs({ code, name, stops }).map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    },
  ];
  return nodes;
}

/**
 * Everything the page needs to describe itself before any data arrives.
 * `name` may be null: the registry ships 25 tours and the sitemap carries
 * more than that, because Supabase holds some the bundle does not.
 */
export function tourSeo(code, registryEntry, dbName, dbType) {
  const safeCode = String(code || '').trim().toUpperCase();
  const reg = registryEntry || null;
  const name = (dbName || reg?.tour_name || '').trim() || null;
  const type = dbType || reg?.tour_type || null;
  return {
    code: safeCode,
    name,
    type,
    website: reg?.official_website || null,
    title: tourTitle({ code: safeCode, name }),
    description: tourDescription({ code: safeCode, name, type }),
    canonical: tourCanonical(safeCode),
  };
}

/**
 * THE ONE URL FOR A TOUR (AEO phase 3, 2026-09-18).
 *
 * A tour can be held under two codes. ROUGHRIDER is in the bundled registry
 * and RRPT is a database row, and they are the same tour: same name, same
 * official website. Both were listed and both declared themselves canonical,
 * so the two pages competed.
 *
 * The sitemap now offers only the registry code. This is the other half:
 * the page served under the second code points its canonical at the first,
 * so whatever authority the duplicate has earned is handed over rather than
 * split. The registry is bundled, so this needs no network and cannot fail.
 *
 * `registryTours` is the tours map out of data/tour-source-registry.json,
 * passed in because this module does not import JSON (see the note above).
 */
/**
 * The registry code that names the same tour, or null when the registry does
 * not know this tour at all. Matched on the name, and on the official website
 * when both carry one, because a name alone can repeat.
 */
export function registryCodeForTour({ code, name, website }, registryTours) {
  const safeCode = String(code || '').trim().toUpperCase();
  const tours = registryTours || {};
  if (tours[safeCode]) return null; // this IS the registry entry

  const key = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const wantedName = key(name);
  const wantedSite = key(website).replace(/\/+$/, '');
  if (!wantedName) return null;

  for (const [registryCode, tour] of Object.entries(tours)) {
    if (tour?.is_active === false) continue;
    if (key(tour?.tour_name) !== wantedName) continue;
    const site = key(tour?.official_website).replace(/\/+$/, '');
    // A matching name is the signal; a conflicting website overrules it.
    if (wantedSite && site && wantedSite !== site) continue;
    return String(tour?.tour_code || registryCode).trim().toUpperCase();
  }
  return null;
}
