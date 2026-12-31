import { scopedMapRows } from '../../lib/poker-near-me/mapViewport.mjs';
import { mapPoint, toLeafletLatLng } from '../../lib/poker-near-me/mapPoint.mjs';
import { useState, useEffect, useRef, useId, useMemo, useCallback } from 'react';
import { radiusToZoom } from './pnm-utils';
import {
  addPokerMapLayers,
  createPokerMapSession,
  createPokerMarkerLayer,
  POKER_MAP_DETAIL_ZOOM,
  loadPokerMapRuntime,
  resetPokerMapRuntime,
  settleFullScreenMap,
} from '../../lib/poker-near-me/mapRuntime';
import { appendPokerMapBounds, isVenueWithinPokerMapBounds, pokerMapBoundsFromLeaflet } from '../../lib/poker-near-me/mapBounds';
import { capturePokerNearMeEvent } from '../../lib/poker-near-me/activity';
import { isVenueMapEligible, summarizeVenueIntegrity } from '../../lib/poker-near-me/venueIntegrity';
import MapCoverageReadout from './MapCoverageReadout';
import MapSurfaceFrame from './MapSurfaceFrame';
import { PokerNearMePanelShell } from './PokerNearMeConsole';
import {
  attachPokerClusterPicker,
  attachPokerPopupViewportGuard,
  buildPokerTourPopupHtml,
  buildPokerUserLocationPopupHtml,
  buildPokerVenuePopupHtml,
  createPokerClusterIcon,
  createPokerPopupClickHandler,
  createPokerTourIcon,
  createPokerUserLocationIcon,
  createPokerVenueContentSignature,
  createPokerVenueGeographySignature,
  createPokerVenueIcon,
  isPokerTourStop,
  syncPokerMapKeyboardTargets,
} from './mapPresentation';

/**
 * VenueMapPanel — Leaflet map rendering for Poker Near Me venues.
 * 
 * NOW uses logo-based venue pins (Google Maps-style) matching VenueMap.jsx.
 * Each venue shows its logo in a circular pin with the name underneath.
 * Logo labels appear at street level to prevent clutter with many venues.
 */

// ─── Custom CSS for logo pins ───
const LOGO_PIN_CSS = `
/* ═══ LEAFLET CONTAINER — Enable map dragging on touch + mouse ═══ */
.leaflet-container {
  touch-action: none !important;
  -ms-touch-action: none !important;
  cursor: grab !important;
}
.leaflet-container:active {
  cursor: grabbing !important;
}
.leaflet-container.leaflet-touch-drag {
  touch-action: none !important;
}
/* Ensure map panes don't block interaction */
.leaflet-map-pane,
.leaflet-tile-pane {
  touch-action: none !important;
}
/* Venue labels are painted by poker-near-me-console-map.css. */
/* Hide labels at low zoom — managed via JS class toggle */
.vmp-labels-hidden .vmp-pin-label {
  display: none !important;
}
/* ═══ VENUE PIN — Remove Leaflet default white border from divIcons ═══ */
.vmp-venue-marker {
  background: transparent !important;
  border: none !important;
}
/* ═══ CLUSTER ICON OVERRIDES ═══ */
.vmp-cluster-icon {
  background: transparent !important;
  border: none !important;
}
.marker-cluster-small, .marker-cluster-medium, .marker-cluster-large {
  background: transparent !important;
}
.marker-cluster div {
  background: transparent !important;
}
`;

export default function VenueMapPanel({ venues = [], userLocation: requestedUserLocation, onVenueSelect, radiusMiles, enableViewportSearch = false, viewportState }) {
  // A state-only location has no coordinates: it filters the list, it is never a pin.
  const userLocation = mapPoint(requestedUserLocation);
  const [viewportVenues, setViewportVenues] = useState(null);
  const activeVenues = useMemo(() => scopedMapRows(viewportVenues || venues, userLocation, radiusMiles), [viewportVenues, venues, userLocation, radiusMiles]);
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const mapSessionRef = useRef(null);
  const markersLayerRef = useRef(null);
  const userMarkerRef = useRef(null);
  const keyboardSyncFrameRef = useRef(0);
  const keyboardObserverRef = useRef(null);
  const mountedRef = useRef(true);
  const leafletRef = useRef(null);
  const onVenueSelectRef = useRef(onVenueSelect);
  const popupClickHandlerRef = useRef(null);
  const popupGuardDetachRef = useRef(null);
  const activeVenuesRef = useRef(activeVenues);
  const baseVenuesRef = useRef(venues);
  const viewportAbortRef = useRef(null);
  const viewportBoundsRef = useRef(null);
  const loadStartedAtRef = useRef(Date.now());
  const telemetrySentRef = useRef(false);
  activeVenuesRef.current = activeVenues;
  baseVenuesRef.current = venues;
  // Signature of the rendered venue set — lets us skip a full marker rebuild + fitBounds
  // when the parent re-renders with a new array holding the same venues.
  const renderedSignatureRef = useRef(null);
  // Geography-only signature — gates fitBounds independently of pin/popup content refreshes
  const fittedGeoSignatureRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [tileStatus, setTileStatus] = useState('loading');
  const [mapLoadAttempt, setMapLoadAttempt] = useState(0);
  const [clusteringAvailable, setClusteringAvailable] = useState(false);
  const [viewportCount, setViewportCount] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(userLocation ? 10 : 5);
  const [mapLoadMs, setMapLoadMs] = useState(null);
  const [areaSearchAvailable, setAreaSearchAvailable] = useState(false);
  const [areaSearchBusy, setAreaSearchBusy] = useState(false);
  const [areaSearchError, setAreaSearchError] = useState('');
  const mapInstructionsId = `pnm-panel-map-instructions-${useId().replace(/:/g, '')}`;
  const integritySummary = useMemo(() => summarizeVenueIntegrity(activeVenues), [activeVenues]);
  const mappedVenueCount = integritySummary.mapped;
  const baseGeoSignature = venues
    .map(v => `${v.id || v.name || ''}:${v.latitude ?? v.lat ?? ''},${v.longitude ?? v.lng ?? ''}`)
    .sort()
    .join('|');

  const scheduleKeyboardTargetSync = useCallback(() => {
    if (typeof window === 'undefined' || keyboardSyncFrameRef.current) return;
    keyboardSyncFrameRef.current = window.requestAnimationFrame(() => {
      keyboardSyncFrameRef.current = 0;
      syncPokerMapKeyboardTargets(mapRef.current);
    });
  }, []);

  const areaMovedRef = useRef(false);
  const handleMapLayoutChange = useCallback((expanded) => {
    mapInstanceRef.current?.invalidateSize?.({ pan: false });
    if (expanded) {
      const points = activeVenuesRef.current.filter(isVenueMapEligible)
        .map((venue) => toLeafletLatLng(venue.latitude ?? venue.lat, venue.longitude ?? venue.lng))
        .filter(Boolean);
      settleFullScreenMap(mapInstanceRef.current, points, { moved: areaMovedRef.current });
    }
    scheduleKeyboardTargetSync();
  }, [scheduleKeyboardTargetSync]);

  useEffect(() => {
    viewportAbortRef.current?.abort();
    viewportAbortRef.current = null;
    setViewportVenues(null);
    setAreaSearchAvailable(false);
    setAreaSearchBusy(false);
    setAreaSearchError('');
  }, [baseGeoSignature, viewportState, radiusMiles, userLocation]);

  // Keep callback ref current without triggering marker re-render
  useEffect(() => { onVenueSelectRef.current = onVenueSelect; }, [onVenueSelect]);

  // Inject custom CSS once
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (document.querySelector('#vmp-logo-pin-css')) return;
    const style = document.createElement('style');
    style.id = 'vmp-logo-pin-css';
    style.textContent = LOGO_PIN_CSS;
    document.head.appendChild(style);
  }, []);

  // Phase 1: Initialize the map ONCE
  useEffect(() => {
    mountedRef.current = true;
    setMapError('');

    if (mapInstanceRef.current) return;
    if (!mapRef.current) return;

    const loadLeaflet = async () => {
      const runtime = await loadPokerMapRuntime();
      const { L } = runtime;

      if (!mountedRef.current || !mapRef.current) return;

      leafletRef.current = L;
      setClusteringAvailable(runtime.clusteringAvailable);

      const initialUserCoords = userLocation ? toLeafletLatLng(userLocation.lat, userLocation.lng) : null;
      const center = initialUserCoords || [36.1699, -115.1398]; // Default: Las Vegas

      const session = createPokerMapSession({
        L,
        container: mapRef.current,
        onTileStatus: ({ status }) => { if (mountedRef.current) setTileStatus(status); },
        mapOptions: {
          center,
          zoom: initialUserCoords ? 10 : 5,
          dragging: true,
          tap: true,
          touchZoom: true,
          scrollWheelZoom: true,
          doubleClickZoom: true,
          boxZoom: true,
        },
      });
      const { map } = session;
      mapSessionRef.current = session;

      popupGuardDetachRef.current?.();
      popupGuardDetachRef.current = attachPokerPopupViewportGuard(map);
      map.on('moveend zoomend resize', scheduleKeyboardTargetSync);
      keyboardObserverRef.current?.disconnect();
      keyboardObserverRef.current = new MutationObserver(scheduleKeyboardTargetSync);
      keyboardObserverRef.current.observe(mapRef.current, { childList: true, subtree: true });
      scheduleKeyboardTargetSync();

      // Create a density-aware cluster group. The shared runtime falls back to
      // a plain layer if the optional clustering plugin cannot initialize.
      markersLayerRef.current = createPokerMarkerLayer({
        L,
        map,
        clusteringAvailable: runtime.clusteringAvailable,
        zoomToBoundsOnClick: false,
        iconCreateFunction: (cluster) => createPokerClusterIcon(L, cluster, { variant: 'compact' }),
      }).layer;
      const detachClusterPicker = attachPokerClusterPicker({
        L,
        map,
        clusterGroup: markersLayerRef.current,
        variant: 'compact',
      });
      const prevDetach = popupGuardDetachRef.current;
      popupGuardDetachRef.current = () => {
        detachClusterPicker();
        prevDetach?.();
      };

      // ═══ LABEL VISIBILITY BASED ON ZOOM ═══
      function updateLabelVisibility() {
        const zoom = map.getZoom();
        const container = mapRef.current;
        if (!container) return;
        if (zoom >= POKER_MAP_DETAIL_ZOOM) {
          container.classList.remove('vmp-labels-hidden');
        } else {
          container.classList.add('vmp-labels-hidden');
        }
      }
      map.on('zoomend', updateLabelVisibility);
      updateLabelVisibility();

      function updateCoverage() {
        const bounds = map.getBounds();
        viewportBoundsRef.current = pokerMapBoundsFromLeaflet(bounds);
        const inFrame = activeVenuesRef.current.filter((venue) => {
          if (!isVenueMapEligible(venue)) return false;
          const coords = toLeafletLatLng(venue?.latitude ?? venue?.lat, venue?.longitude ?? venue?.lng);
          return Boolean(coords) && bounds.contains(coords);
        }).length;
        setViewportCount(inFrame);
        setZoomLevel(map.getZoom());
      }
      map.on('moveend', updateCoverage);
      map.on('zoomend', updateCoverage);
      map.on('dragend', () => {
        areaMovedRef.current = true;
        updateCoverage();
        if (enableViewportSearch) setAreaSearchAvailable(true);
      });
      updateCoverage();

      mapInstanceRef.current = map;
      setMapReady(true);

      // ═══ CLICK DELEGATION for popup buttons ═══
      popupClickHandlerRef.current = createPokerPopupClickHandler();
      const container = mapRef.current;
      if (container) container.addEventListener('click', popupClickHandlerRef.current);
    };

    loadLeaflet().catch(err => {
      console.warn('Failed to load map:', err);
      if (mountedRef.current) setMapError('The map engine could not be loaded. Venue lists remain available.');
    });

    return () => {
      mountedRef.current = false;
      viewportAbortRef.current?.abort();
      const container = mapRef.current;
      if (container && popupClickHandlerRef.current) container.removeEventListener('click', popupClickHandlerRef.current);
      popupGuardDetachRef.current?.();
      popupGuardDetachRef.current = null;
      keyboardObserverRef.current?.disconnect();
      keyboardObserverRef.current = null;
      if (keyboardSyncFrameRef.current) window.cancelAnimationFrame(keyboardSyncFrameRef.current);
      keyboardSyncFrameRef.current = 0;
      mapSessionRef.current?.destroy();
      mapSessionRef.current = null;
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      leafletRef.current = null;
    };
  }, [mapLoadAttempt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Phase 2: Update markers whenever venues change — now with logo pins
  // `mapReady` is a dependency because Leaflet loads via async dynamic import: without it,
  // venues already present when init finishes would never be drawn.
  useEffect(() => {
    if (!mapReady) return;
    const L = leafletRef.current;
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!L || !map || !layer) return;

    const validVenues = activeVenues.filter(isVenueMapEligible);

    // Parents recompute the venues array inline on every render, so identity changes alone
    // must not rebuild markers or re-fit bounds — that would yank the viewport out from
    // under a user who is panning/zooming. Compare a stable content signature instead.
    // BUG FIX: the signature used to track only id + coordinates, so a venue going live,
    // a tour stop flipping to is_running, a logo landing after enrichment or a table count
    // changing left the pin and popup stale until something moved. Every field the pins
    // and popups render is part of the signature now.
    // The GEOGRAPHY signature still gates fitBounds on its own, so refreshing pin content
    // (a room going live, a logo landing) never yanks the viewport of a user who is panning.
    const geoSignature = createPokerVenueGeographySignature(validVenues, { userLocation, radiusMiles });
    const signature = createPokerVenueContentSignature(validVenues, { userLocation, radiusMiles });
    if (signature === renderedSignatureRef.current) return;
    renderedSignatureRef.current = signature;
    const geoChanged = geoSignature !== fittedGeoSignatureRef.current;
    fittedGeoSignatureRef.current = geoSignature;

    // Clear existing markers
    layer.clearLayers();
    if (userMarkerRef.current) {
      userMarkerRef.current.remove();
      userMarkerRef.current = null;
    }

    // Build markers first, then add them in bulk so MarkerCluster can yield
    // between chunks on dense national result sets.
    const venueMarkers = [];
    validVenues.forEach(v => {
      // ═══ TOUR STOPS — distinct red pin + tour popup ═══
      const isTourStop = isPokerTourStop(v);
      const venueIcon = isTourStop
        ? createPokerTourIcon(L, v, { variant: 'compact' })
        : createPokerVenueIcon(L, v, { variant: 'compact' });
      const popupHtml = isTourStop
        ? buildPokerTourPopupHtml(v, { variant: 'compact' })
        : buildPokerVenuePopupHtml(v, { variant: 'compact' });

      // Tour pins render at exact venue coordinates — tour takes visual precedence
      const coords = toLeafletLatLng(v.latitude ?? v.lat, v.longitude ?? v.lng);
      if (!coords) return;

      const marker = L.marker(coords, {
        icon: venueIcon,
        venueData: v,
        roomLogo: isTourStop || v.is_private || v.is_home_game || v.venue_type==='home_game' ? null : v.logo_url,
        zIndexOffset: isTourStop ? 500 : 0,
        keyboard: true,
        title: v.name || 'Poker venue',
        alt: `${v.name || 'Poker venue'} map marker`,
      })
        .bindPopup(popupHtml, { className: 'pnm-popup', maxWidth: 300, closeButton: true });

      // Touch preview on mobile
      marker.on('click', function(e) {
        if ('ontouchstart' in window) {
          e.originalEvent?.preventDefault?.();
          marker.openPopup();
        }
      });

      if (!isTourStop && onVenueSelectRef.current) {
        marker.on('click', () => onVenueSelectRef.current(v));
      }

      venueMarkers.push(marker);
    });
    addPokerMapLayers(layer, venueMarkers);
    scheduleKeyboardTargetSync();
    const currentBounds = map.getBounds();
    viewportBoundsRef.current = pokerMapBoundsFromLeaflet(currentBounds);
    setViewportCount(validVenues.filter((venue) => {
      const coords = toLeafletLatLng(venue.latitude ?? venue.lat, venue.longitude ?? venue.lng);
      return Boolean(coords) && currentBounds.contains(coords);
    }).length);
    setZoomLevel(map.getZoom());
    if (!telemetrySentRef.current) {
      telemetrySentRef.current = true;
      const duration = Math.max(0, Date.now() - loadStartedAtRef.current);
      setMapLoadMs(duration);
      capturePokerNearMeEvent('map_runtime_ready', {
        route: typeof window !== 'undefined' ? window.location.pathname : undefined,
        surface: 'venue_map_panel',
        result_count: validVenues.length,
        duration_ms: duration,
        clustering: clusteringAvailable ? 'available' : 'fallback',
        runtime_source: 'local',
        zoom_level: map.getZoom(),
        verified_count: integritySummary.verified,
        approximate_count: integritySummary.approximate,
        held_count: integritySummary.held,
      });
    }

    // Add user location marker
    const userCoords = userLocation ? toLeafletLatLng(userLocation.lat, userLocation.lng) : null;
    if (userCoords) {
      const userIcon = createPokerUserLocationIcon(L);

      userMarkerRef.current = L.marker(userCoords, {
        icon: userIcon,
        // A ZIP center can cover the only room. Keep venue taps above the search pin.
        zIndexOffset: -1000,
        keyboard: true,
        title: 'Your location',
        alt: 'Your location map marker',
      })
        .addTo(map)
        .bindPopup(buildPokerUserLocationPopupHtml({ title: 'Search Center' }), { className: 'pnm-popup', maxWidth: 300, closeButton: true });
      scheduleKeyboardTargetSync();
    }

    // Fit bounds to show ALL venue markers — auto-expands when search widens.
    // Only when the geography actually changed (see geoSignature above).
    if (!geoChanged) return;
    const validVenueCoords = validVenues
      .map(v => toLeafletLatLng(v.latitude ?? v.lat, v.longitude ?? v.lng))
      .filter(Boolean);
    if (validVenueCoords.length > 0) {
      const bounds = L.latLngBounds(validVenueCoords);
      if (userCoords) bounds.extend(userCoords);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13, animate: true, duration: 0.6 });
      }
    } else if (userCoords) {
      // No venues — just center on user
      const zoom = radiusMiles && radiusMiles !== 'any' && radiusMiles !== 'Any'
        ? radiusToZoom(radiusMiles) : 10;
      map.setView(userCoords, zoom, { animate: true, duration: 0.6 });
    }
  }, [activeVenues, userLocation, radiusMiles, mapReady, clusteringAvailable, integritySummary]);

  // Dynamic radius zoom is now handled by the Phase 2 markers effect above
  // (venues prop changes when radius filter changes, triggering fitBounds)

  async function searchCurrentMapArea() {
    const bounds = viewportBoundsRef.current;
    if (!enableViewportSearch || !bounds || areaSearchBusy) return;
    viewportAbortRef.current?.abort();
    const controller = new AbortController();
    viewportAbortRef.current = controller;
    setAreaSearchBusy(true);
    setAreaSearchError('');
    let timedOut = false;
    let deadline = null;
    let rejectInterrupted;
    const interrupted = new Promise((_resolve, reject) => { rejectInterrupted = reject; });
    const onAbort = () => {
      clearTimeout(deadline);
      rejectInterrupted(controller.signal.reason || new Error('Map area search interrupted'));
    };
    controller.signal.addEventListener('abort', onAbort, { once: true });
    // One deadline covers transport AND response parsing. Explicit settlement
    // also releases the UI when a browser/provider ignores AbortSignal.
    deadline = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error('Map area search timed out'));
    }, 30000);
    try {
      const params = appendPokerMapBounds(new URLSearchParams({ limit: '1000', offset: '0' }), bounds);
      const normalizedState = String(viewportState || '').toUpperCase();
      if (/^[A-Z]{2}$/.test(normalizedState)) params.set('state', normalizedState);
      const bboxParam = `${bounds.west.toFixed(4)},${bounds.south.toFixed(4)},${bounds.east.toFixed(4)},${bounds.north.toFixed(4)}`;
      const liveQs = new URLSearchParams({ bbox: bboxParam, compact: '1', limit: '500' });
      if (/^[A-Z]{2}$/.test(normalizedState)) liveQs.set('state', normalizedState);
      const { response, payload, livePayload } = await Promise.race([interrupted, (async () => {
        const [response, liveRes] = await Promise.all([
          fetch(`/api/poker/venues?${params.toString()}`, {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          }),
          fetch(`/api/poker/live-tables?${liveQs.toString()}`, {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          }).catch(() => null),
        ]);
        if (controller.signal.aborted) throw controller.signal.reason;
        const [payload, livePayload] = await Promise.all([
          response.json().catch(() => null),
          liveRes && liveRes.ok ? liveRes.json().catch(() => null) : Promise.resolve(null),
        ]);
        if (controller.signal.aborted) throw controller.signal.reason;
        return { response, payload, livePayload };
      })()]);
      // Reset, changed filters or unmount revoke this request's ownership even
      // if a transport completes after aborting.
      if (!mountedRef.current || controller.signal.aborted || viewportAbortRef.current !== controller) return;
      // The API can answer 200 with a stale/empty JSON fallback. Preserve the
      // established map rather than certify that fallback as a fresh area scan.
      if (!response.ok || payload?.success === false || payload?.degraded === true || !Array.isArray(payload?.data)) {
        throw new Error(payload?.error || `Area search returned ${response.status}`);
      }

      const liveById = new Map();
      if (Array.isArray(livePayload?.venues)) {
        for (const lv of livePayload.venues) {
          if (lv?.venue_id != null) liveById.set(String(lv.venue_id), lv);
        }
      }

      // API venue results do not always include page-specific tour pins. Preserve
      // only priority tour stops that genuinely fall inside the selected bounds.
      const priorityPins = baseVenuesRef.current.filter((venue) =>
        ['tour_stop', 'poker_tour'].includes(venue?.venue_type) && isVenueWithinPokerMapBounds(venue, bounds));
      const seen = new Set();
      const merged = [...payload.data, ...priorityPins].filter((venue) => {
        const key = `${venue?.venue_type || 'venue'}:${venue?.id || venue?.name || ''}`;
        if (!venue || seen.has(key)) return false;
        seen.add(key);
        return true;
      }).map((venue) => {
        const lv = venue?.id != null ? liveById.get(String(venue.id)) : null;
        return lv ? { ...venue, live_data: lv } : venue;
      });
      const mergedIntegrity = summarizeVenueIntegrity(merged);
      setViewportVenues(merged);
      setAreaSearchAvailable(false);
      capturePokerNearMeEvent('map_area_searched', {
        route: typeof window !== 'undefined' ? window.location.pathname : undefined,
        surface: 'venue_map_panel',
        result_count: merged.length,
        visible_count: merged.length,
        zoom_level: mapInstanceRef.current?.getZoom(),
        clustering: clusteringAvailable ? 'available' : 'fallback',
        source: 'viewport_api',
        verified_count: mergedIntegrity.verified,
        approximate_count: mergedIntegrity.approximate,
        held_count: mergedIntegrity.held,
      });
    } catch (error) {
      if (mountedRef.current && viewportAbortRef.current === controller) {
        if (timedOut) {
          setAreaSearchError('Area Search Timed Out. Existing Map Results Were Kept. Try Again.');
          setAreaSearchAvailable(true);
        } else if (!controller.signal.aborted && error?.name !== 'AbortError') {
          setAreaSearchError('Area search unavailable · try again');
        }
      }
    } finally {
      clearTimeout(deadline);
      controller.signal.removeEventListener('abort', onAbort);
      if (mountedRef.current && viewportAbortRef.current === controller) {
        viewportAbortRef.current = null;
        setAreaSearchBusy(false);
      }
    }
  }

  function resetMapArea() {
    viewportAbortRef.current?.abort();
    viewportAbortRef.current = null;
    fittedGeoSignatureRef.current = null;
    setViewportVenues(null);
    setAreaSearchAvailable(false);
    setAreaSearchBusy(false);
    setAreaSearchError('');
  }

  return (
    <MapSurfaceFrame
      className="pnm-map-surface--fill pnm-map-surface--primary"
      eyebrow="National Discovery Grid"
      title="Explore poker rooms"
      detail={`${mappedVenueCount} mapped locations · pan the map to search another area`}
      onLayoutChange={handleMapLayoutChange}
    >
    <div className="pnm-map-stage" style={{ position: 'relative', height: '100%' }}>
      {['degraded', 'unavailable'].includes(tileStatus) && <PokerNearMePanelShell as="aside" className="pnm-map-tile-warning" bodyClassName="pnm-map-status__copy" data-map-tile-warning="true" data-map-tile-status={tileStatus} role="status">
        <p>Map Background Unavailable Or Incomplete. Venue Markers And Controls Remain Available.</p>
        <button type="button" className="pnm-map-status__action" data-map-tile-retry="true" onClick={() => mapSessionRef.current?.retryTiles()}>Retry Map Background</button>
        <a className="pnm-map-status__action" data-map-tile-list="true" href="/hub/poker-near-me/venues">Browse Venue List</a>
      </PokerNearMePanelShell>}
      <p id={mapInstructionsId} className="sr-only">
        Interactive Poker Venue Map. Use Arrow Keys To Pan, Plus And Minus To Zoom, And Tab To Move Between Venue Markers.
      </p>
      <div
        ref={mapRef}
        className="pnm-leaflet-map"
        role="region"
        aria-label="Poker venues map"
        aria-describedby={mapInstructionsId}
        aria-busy={!mapReady}
        data-map-ready={mapReady ? 'true' : 'false'}
        data-map-marker-count={mappedVenueCount}
        data-map-visible-count={viewportCount}
        data-map-zoom={Math.round(zoomLevel)}
        data-map-load-ms={mapLoadMs == null ? '' : mapLoadMs}
        data-map-clustering={clusteringAvailable ? 'available' : 'fallback'}
        data-map-style-source="local"
        data-map-foundation="shared-v3"
        data-map-integrity-held={integritySummary.held}
        tabIndex={0}
        style={{
          width: '100%', height: '100%', minHeight: 300, overflow: 'hidden',
          background: '#020406',
        }}
      />
      {!mapReady && !mapError && (
        <div className="pnm-map-status pnm-map-status--loading" role="status">
          <span className="pnm-map-status__title">Loading Map...</span>
        </div>
      )}
      {mapError && (
        <div className="pnm-map-status pnm-map-status--error" role="alert">
          <strong className="pnm-map-status__title">Map Unavailable</strong>
          <p>{mapError}</p>
          <a className="pnm-map-status__action" href="/hub/poker-near-me/venues">Browse Venue List</a>
          <button type="button" className="pnm-map-status__action" onClick={() => { resetPokerMapRuntime(); setMapReady(false); setMapLoadAttempt(value => value + 1); }}>Try Map Again</button>
        </div>
      )}
      <MapCoverageReadout
        total={mappedVenueCount}
        visible={viewportCount}
        zoom={zoomLevel}
        ready={mapReady}
        clustering={clusteringAvailable && mappedVenueCount >= 20}
        busy={areaSearchBusy}
        error={areaSearchError}
        areaSearchAvailable={enableViewportSearch && mapReady && (!viewportVenues || areaSearchAvailable)}
        areaScoped={!!viewportVenues}
        onSearchArea={searchCurrentMapArea}
        onReset={resetMapArea}
        verified={integritySummary.verified}
        approximate={integritySummary.approximate}
        held={integritySummary.held}
      />
    </div>
    </MapSurfaceFrame>
  );
}
