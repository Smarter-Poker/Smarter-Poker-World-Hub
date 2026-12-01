/**
 * Google Search Console Event Structured Data Completeness Helpers
 * ================================================================
 * Ensures every Schema.org Event, SportsEvent, and EventSeries node across
 * Smarter.Poker carries all required AND recommended Google Rich Results fields
 * so GSC reports zero Events structured data warnings:
 *   - endDate (>= startDate, deterministic ISO 8601)
 *   - description (factual, non-empty)
 *   - image (absolute https:// URL)
 *   - organizer (Organization or Person)
 *   - performer (Organization / PerformingGroup / Person)
 *   - eventStatus & eventAttendanceMode
 *   - offers.validFrom (whenever offers is present)
 */

export const SITE_ORIGIN = 'https://smarter.poker';
export const DEFAULT_EVENT_IMAGE = `${SITE_ORIGIN}/images/og-default.png`;

const ISO_DATE_PREFIX_RE = /^(\d{4}-\d{2}-\d{2})/;
const ISO_DATETIME_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?$/;

export function deriveEventEndDate(startDate, explicitEndDate = null) {
  const start = String(startDate || '').trim();
  const explicit = String(explicitEndDate || '').trim();
  if (explicit && ISO_DATE_PREFIX_RE.test(explicit)) {
    if (!start || explicit >= start) return explicit;
  }
  if (!start) return undefined;

  const dtMatch = ISO_DATETIME_RE.exec(start);
  if (dtMatch) {
    const [, datePart, hourStr, minStr, secStr, tzPart] = dtMatch;
    const startHour = Number.parseInt(hourStr, 10);
    const startMin = Number.parseInt(minStr, 10);
    const totalMins = startHour * 60 + startMin + 240; // Standard 4-hour poker tournament window
    const clampedMins = Math.min(23 * 60 + 59, totalMins);
    const endHour = String(Math.floor(clampedMins / 60)).padStart(2, '0');
    const endMin = String(clampedMins % 60).padStart(2, '0');
    const secSuffix = secStr !== undefined ? `:${secStr}` : ':00';
    return `${datePart}T${endHour}:${endMin}${secSuffix}${tzPart || ''}`;
  }

  const dateMatch = ISO_DATE_PREFIX_RE.exec(start);
  if (dateMatch) {
    return dateMatch[1];
  }
  return start;
}

export function deriveOfferValidFrom(startDate, explicitValidFrom = null) {
  const explicit = String(explicitValidFrom || '').trim();
  if (explicit && ISO_DATE_PREFIX_RE.test(explicit)) {
    return explicit;
  }
  const start = String(startDate || '').trim();
  const dtMatch = ISO_DATETIME_RE.exec(start);
  if (dtMatch) {
    const [, datePart, , , , tzPart] = dtMatch;
    return `${datePart}T00:00:00${tzPart || ''}`;
  }
  const dateMatch = ISO_DATE_PREFIX_RE.exec(start);
  if (dateMatch) {
    return dateMatch[1];
  }
  return '2026-01-01';
}

export function isEventSchemaType(rawType) {
  const list = Array.isArray(rawType) ? rawType : [rawType];
  return list.some(
    (t) => t === 'Event' || t === 'SportsEvent' || t === 'EventSeries'
  );
}

function resolveAbsoluteImage(rawImage, fallback = DEFAULT_EVENT_IMAGE) {
  if (Array.isArray(rawImage)) {
    const first = rawImage.find((item) => typeof item === 'string' && item.trim());
    if (first) return resolveAbsoluteImage(first, fallback);
  }
  if (rawImage && typeof rawImage === 'object' && typeof rawImage.url === 'string') {
    return resolveAbsoluteImage(rawImage.url, fallback);
  }
  const str = String(rawImage || '').trim();
  if (!str) return fallback;
  if (/^https?:\/\//i.test(str)) return str;
  if (str.startsWith('/')) return `${SITE_ORIGIN}${str}`;
  return fallback;
}

function buildFallbackDescription(node) {
  const name = String(node?.name || 'Poker Tournament').trim();
  const placeName = String(node?.location?.name || '').trim();
  const locality = String(node?.location?.address?.addressLocality || '').trim();
  const region = String(node?.location?.address?.addressRegion || '').trim();
  const cityState = [locality, region].filter(Boolean).join(', ');
  const where = placeName
    ? `${placeName}${cityState && !placeName.toLowerCase().includes(locality.toLowerCase()) ? ` (${cityState})` : ''}`
    : cityState;
  const rawPrice = node?.offers && !Array.isArray(node.offers) ? node.offers.price : null;
  const priceNum = Number(rawPrice);
  const buyInText = Number.isFinite(priceNum) && priceNum > 0
    ? ` ($${priceNum.toLocaleString('en-US')} Buy-In)`
    : (rawPrice === 0 || rawPrice === '0' ? ' (Free Entry)' : '');
  if (where) {
    return `${name}${buyInText} Hosted At ${where}. View Schedule, Buy-In Details, And Live Info On Smarter.Poker.`;
  }
  return `${name}${buyInText} Live Poker Tournament Schedule And Details On Smarter.Poker.`;
}

function enrichOffer(offer, startDate, fallbackUrl) {
  if (!offer || typeof offer !== 'object') return offer;
  if (Array.isArray(offer)) {
    return offer.map((item) => enrichOffer(item, startDate, fallbackUrl));
  }
  return {
    '@type': 'Offer',
    ...offer,
    priceCurrency: offer.priceCurrency || 'USD',
    availability: offer.availability || 'https://schema.org/InStock',
    url: offer.url || fallbackUrl || SITE_ORIGIN,
    validFrom: deriveOfferValidFrom(startDate, offer.validFrom),
  };
}

/**
 * Recursively enrich any Schema.org Event, SportsEvent, or EventSeries node
 * (including nested subEvent, event, and ItemList itemListElement[].item nodes)
 * so all Google Search Console Events fields are present and valid.
 */
export function normalizeEventStructuredData(node, defaults = {}) {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) {
    return node.map((item) => normalizeEventStructuredData(item, defaults));
  }

  const next = { ...node };
  const isEvent = isEventSchemaType(next['@type']);

  if (isEvent && next.startDate) {
    const defaultUrl = defaults.defaultUrl || next.url || SITE_ORIGIN;
    const defaultImage = resolveAbsoluteImage(
      next.image || defaults.defaultImage,
      DEFAULT_EVENT_IMAGE
    );
    const placeName = String(next.location?.name || '').trim();
    const organizerName = String(
      next.organizer?.name || defaults.defaultOrganizerName || placeName || 'Smarter.Poker'
    ).trim();

    if (!next.endDate) {
      const derivedEnd = deriveEventEndDate(next.startDate);
      if (derivedEnd) next.endDate = derivedEnd;
    }
    if (!next.description || !String(next.description).trim()) {
      next.description = buildFallbackDescription(next);
    }
    if (!next.image) {
      next.image = defaultImage;
    } else if (typeof next.image === 'string') {
      next.image = resolveAbsoluteImage(next.image, defaultImage);
    }
    if (!next.eventStatus) {
      next.eventStatus = 'https://schema.org/EventScheduled';
    }
    if (!next.eventAttendanceMode) {
      const isVirtual = next.location?.['@type'] === 'VirtualLocation';
      next.eventAttendanceMode = isVirtual
        ? 'https://schema.org/OnlineEventAttendanceMode'
        : 'https://schema.org/OfflineEventAttendanceMode';
    }
    if (!next.organizer) {
      next.organizer = {
        '@type': 'Organization',
        name: organizerName,
        url: defaultUrl,
      };
    }
    if (!next.performer) {
      next.performer = {
        '@type': 'Organization',
        name: placeName || organizerName || 'Smarter.Poker',
        ...(defaultUrl ? { url: defaultUrl } : {}),
      };
    }
    if (next.offers) {
      next.offers = enrichOffer(next.offers, next.startDate, defaultUrl);
    }
  }

  const childDefaults = {
    defaultUrl: next.url || defaults.defaultUrl || SITE_ORIGIN,
    defaultImage: resolveAbsoluteImage(next.image || defaults.defaultImage, DEFAULT_EVENT_IMAGE),
    defaultOrganizerName: next.organizer?.name || defaults.defaultOrganizerName,
  };

  if (Array.isArray(next.subEvent)) {
    next.subEvent = next.subEvent.map((sub) => normalizeEventStructuredData(sub, childDefaults));
  } else if (next.subEvent && typeof next.subEvent === 'object') {
    next.subEvent = normalizeEventStructuredData(next.subEvent, childDefaults);
  }

  if (Array.isArray(next.event)) {
    next.event = next.event.map((ev) => normalizeEventStructuredData(ev, childDefaults));
  } else if (next.event && typeof next.event === 'object') {
    next.event = normalizeEventStructuredData(next.event, childDefaults);
  }

  if (next.mainEntity && typeof next.mainEntity === 'object') {
    next.mainEntity = normalizeEventStructuredData(next.mainEntity, childDefaults);
  }

  if (Array.isArray(next.itemListElement)) {
    next.itemListElement = next.itemListElement.map((el) => {
      if (el && typeof el === 'object' && el.item && typeof el.item === 'object') {
        return {
          ...el,
          item: normalizeEventStructuredData(el.item, childDefaults),
        };
      }
      return el;
    });
  }

  return next;
}
