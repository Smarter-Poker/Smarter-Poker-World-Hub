import { US_BOUNDS, openingBounds } from '../../lib/poker-near-me/mapBounds';
import { bindMapViewport, scopedMapRows } from '../../lib/poker-near-me/mapViewport.mjs';
/**
 * Venue Map — Premium US-Only Leaflet Map with Neon Markers
 * ═══════════════════════════════════════════════════════════
 * - Black mask hides everything outside the continental US
 * - Subtle gold state boundary lines
 * - Glowing venue markers with venue-type coloring
 * - Gradient cluster orbs with size tiers
 * - Futuristic Metal themed popups and controls
 * 
 * Dependencies:
 * - Leaflet + leaflet.markercluster (loaded from pinned npm packages)
 * - Dark tile layer from CartoDB
 * - /public/data/us-states-simplified.json
 * - /public/data/us-mask-outer.json
 */

import { mapPoint, toLeafletLatLng } from '../../lib/poker-near-me/mapPoint.mjs';
import React, { useRef, useState, useEffect, useId, useMemo, useCallback } from 'react';
import { haversineMiles, radiusToZoom } from './pnm-utils';
import { mountUsMapArt, US_NIGHT_TILES } from '../../lib/poker-near-me/usMapArt.mjs';
import MapPreferenceChooser from './MapPreferenceChooser';
import MapCoverageReadout from './MapCoverageReadout';
import MapSurfaceFrame from './MapSurfaceFrame';
import { PokerNearMeConsoleIcon, PokerNearMePanelShell } from './PokerNearMeConsole';
import {
  addPokerMapLayers,
  createPokerMapSession,
  isTouchMap,
  keepPokerPopupOpen,
  createPokerMarkerLayer,
  POKER_MAP_DETAIL_ZOOM,
  loadPokerMapRuntime,
  resetPokerMapRuntime,
  settleFullScreenMap,
} from '../../lib/poker-near-me/mapRuntime';
import { capturePokerNearMeEvent } from '../../lib/poker-near-me/activity';
import { isVenueMapEligible, summarizeVenueIntegrity } from '../../lib/poker-near-me/venueIntegrity';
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
  pokerVenueTheme,
  POKER_MAP_LEGEND_ITEMS,
  syncPokerMapKeyboardTargets,
} from './mapPresentation';

// ─── Constants ───
const GEOFENCE_RADII = {
  casino: 500,
  card_room: 200,
  poker_club: 200,
  charity: 200,
  tour_stop: 300,
  poker_tour: 300,
};
const DEFAULT_GEOFENCE_RADIUS = 300;

function getGeofenceRadius(venueType) {
  return GEOFENCE_RADII[venueType] || DEFAULT_GEOFENCE_RADIUS;
}

// ─── Custom CSS for Leaflet elements ───
const LEAFLET_CUSTOM_CSS = `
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
.leaflet-map-pane,
.leaflet-tile-pane {
  touch-action: none !important;
}
/* Attribution, popups, legend and HUD chrome are painted by the shared
   poker-near-me-console-map.css; this block keeps Leaflet behaviour only. */

/* ═══ VENUE PIN — Remove Leaflet default white border from divIcons ═══ */
.venue-map-marker {
  background: transparent !important;
  border: none !important;
}

/* ═══ VENUE LABEL — Hide at low zoom ═══ */
.venue-labels-hidden .venue-pin-label {
  display: none !important;
}

/* ═══ CLUSTER ICON OVERRIDES ═══ */
.venue-cluster-icon {
  background: transparent !important;
  border: none !important;
}
.marker-cluster-small, .marker-cluster-medium, .marker-cluster-large {
  background: transparent !important;
}
.marker-cluster div {
  background: transparent !important;
}

@media (prefers-reduced-motion: reduce) {
  .pnm-leaflet-map *, .pnm-leaflet-map *::before, .pnm-leaflet-map *::after {
    animation: none !important;
    transition: none !important;
  }
}
`;

// ─── Error Boundary ───
export class MapErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.warn('Map rendering error:', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <PokerNearMePanelShell as="div" className="pnm-map-boundary" role="alert">
          <PokerNearMeConsoleIcon name="alert" className="pnm-map-boundary__icon" />
          <p className="pnm-map-boundary__title">Map Unavailable</p>
          <p className="pnm-map-boundary__copy">Unable To Load The Map. This May Be Caused By An Ad Blocker Or Network Issue.</p>
          <a className="pnm-map-status__action" href="/hub/poker-near-me/venues">Browse Venue List</a>
          {/* [VM8 FIX] Stack trace hidden in production — was leaking internal file paths and source structure to end users. */}
          {process.env.NODE_ENV === 'development' && (
            <pre className="pnm-map-boundary__debug">
              {this.state.error?.message}
              {'\n'}
              {this.state.error?.stack}
            </pre>
          )}
          <button
            type="button"
            className="pnm-map-status__action"
            onClick={() => this.setState({ hasError: false, error: null })}
          >Try Again</button>
        </PokerNearMePanelShell>
      );
    }
    return this.props.children;
  }
}

// ─── Helper: Truncate venue name for map label ───
// ─── Main Map Component ───
export default function VenueMap({
  venues,
  userLocation: requestedUserLocation,
  centerLocation: requestedCenterLocation,
  fullHeight = false,
  onVenueClick,
  hideLegend = false,
  radiusMiles,
  uniformColor,
  onOpenIframeModal,
  disableClustering = false,
  clusterTourStops = false,
  isFavorited,
  mapEyebrow = 'Location intelligence',
  mapTitle = 'Poker discovery map',
  mapDetail,
  mapControls,
  allowFullscreen = true,
  onChooseArea,
  onSearchBounds = null,
  daylight = false,
  rememberView = false,
  homeGameDirectory = false,
  // The rendered country with nothing around it: the discovery maps.
  usOnly = false,
}) {
  // A state-only location has no coordinates: it filters the list, it is never a pin.
  const userLocation = mapPoint(requestedUserLocation);
  const centerLocation = mapPoint(requestedCenterLocation);
  const normalizedUniformColor = typeof uniformColor === 'string' && /^#[0-9a-f]{6}$/i.test(uniformColor.trim())
    ? uniformColor.trim()
    : null;
  // Open, the key covers California; on the country map it starts as one small button.
  const [legendCollapsed, setLegendCollapsed] = useState(usOnly);
  const [visibleCount, setVisibleCount] = useState(0);
  const [viewportCount, setViewportCount] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(0);
  const [mapLoadMs, setMapLoadMs] = useState(null);
  const [areaMovedByUser, setAreaMovedByUser] = useState(false);
  const [pendingBounds, setPendingBounds] = useState(null);
  const userInteractedRef = useRef(false);
  const mapContainerRef = useRef(null);
  const mountedRef = useRef(true);
  const scopedVenues = useMemo(() => scopedMapRows(venues, userLocation, radiusMiles), [venues, userLocation, radiusMiles]);
  const venuesRef = useRef(scopedVenues);
  const loadStartedAtRef = useRef(Date.now());
  const telemetrySentRef = useRef(false);
  const integritySummary = useMemo(() => summarizeVenueIntegrity(scopedVenues), [scopedVenues]);
  venuesRef.current = scopedVenues;

  // Unconditional unmount handler for background polling safety
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const mapInstanceRef = useRef(null);
  const mapSessionRef = useRef(null);
  const countryRef = useRef(null);
  const clusterGroupRef = useRef(null);
  const tourLayerRef = useRef(null); // ← Tour stops NEVER cluster
  const circlesGroupRef = useRef(null);
  const userMarkerRef = useRef(null);
  const radiusCircleRef = useRef(null);
  const keyboardSyncFrameRef = useRef(0);
  const keyboardObserverRef = useRef(null);
  const onOpenIframeModalRef = useRef(onOpenIframeModal);
  // WIRING FIX: `onVenueClick` was destructured and never used, so map pin → venue card
  // sync (scroll + highlight, implemented on the page) could never fire. Held in a ref so
  // wiring it does not add a marker-rebuild trigger.
  const onVenueClickRef = useRef(onVenueClick);
  // Content signature of the markers currently drawn — see the marker effect below.
  const renderedSignatureRef = useRef(null);
  const fittedGeographyRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [tileStatus, setTileStatus] = useState('loading');
  const [mapLoadAttempt, setMapLoadAttempt] = useState(0);
  const [clusteringAvailable, setClusteringAvailable] = useState(false);
  const mapInstructionsId = `pnm-map-instructions-${useId().replace(/:/g, '')}`;

  const scheduleKeyboardTargetSync = useCallback(() => {
    if (typeof window === 'undefined' || keyboardSyncFrameRef.current) return;
    keyboardSyncFrameRef.current = window.requestAnimationFrame(() => {
      keyboardSyncFrameRef.current = 0;
      syncPokerMapKeyboardTargets(mapContainerRef.current);
    });
  }, []);

  const cameraMovedRef = useRef(false);
  const wasExpandedRef = useRef(false);
  const recenterRef = useRef(null);
  const handleMapLayoutChange = useCallback((expanded) => {
    const map = mapInstanceRef.current;
    map?.invalidateSize?.({ pan: false });
    if (map && expanded) {
      const points = venuesRef.current
        .filter((venue) => isVenueMapEligible(venue) && !venue.hideOnMap)
        .map((venue) => toLeafletLatLng(venue.latitude ?? venue.lat, venue.longitude ?? venue.lng))
        .filter(Boolean);
      const settled = settleFullScreenMap(map, points, { moved: cameraMovedRef.current && !isTouchMap() });
      if (settled === 'rooms') countryRef.current?.frameIfNational(points);
      // Framing the rooms is ours, not the player's, so it is not remembered as a move.
      if (settled === 'rooms') map.fire('pnm:reset-view');
    } else if (map && wasExpandedRef.current && (isTouchMap() || !cameraMovedRef.current)) {
      // Back in the page the small map shows the search area again.
      map.closePopup();
      recenterRef.current?.();
    }
    wasExpandedRef.current = expanded === true;
    scheduleKeyboardTargetSync();
  }, [scheduleKeyboardTargetSync]);

  // Keep the national map legible whenever the available viewport is narrow
  // or short. Re-entering a constrained orientation collapses the legend, but
  // the user can immediately expand it again; the CSS then gives the legend
  // temporary ownership of the shared HUD lane.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const constrainedViewport = window.matchMedia('(max-width: 768px), (max-height: 500px)');
    const collapseForConstrainedViewport = (event) => {
      if (event.matches) setLegendCollapsed(true);
    };
    collapseForConstrainedViewport(constrainedViewport);
    if (typeof constrainedViewport.addEventListener === 'function') {
      constrainedViewport.addEventListener('change', collapseForConstrainedViewport);
      return () => constrainedViewport.removeEventListener('change', collapseForConstrainedViewport);
    }
    constrainedViewport.addListener?.(collapseForConstrainedViewport);
    return () => constrainedViewport.removeListener?.(collapseForConstrainedViewport);
  }, []);

  // Keep the refs current without triggering re-init
  useEffect(() => { onOpenIframeModalRef.current = onOpenIframeModal; }, [onOpenIframeModal]);
  useEffect(() => { onVenueClickRef.current = onVenueClick; }, [onVenueClick]);

  // Load the shared, locally bundled Leaflet runtime once per browser session.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setMapError('');
    loadPokerMapRuntime()
      .then((runtime) => {
        if (!mountedRef.current) return;
        setClusteringAvailable(runtime.clusteringAvailable);
        setMapReady(true);
      })
      .catch((err) => {
        console.warn('Failed to load local Leaflet runtime:', err);
        if (mountedRef.current) setMapError('The map engine could not be loaded. Venue lists remain available.');
      });
  }, [mapLoadAttempt]);

  // Inject custom CSS once
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (document.querySelector('#venue-map-custom-css')) return;
    const style = document.createElement('style');
    style.id = 'venue-map-custom-css';
    style.textContent = LEAFLET_CUSTOM_CSS;
    document.head.appendChild(style);
  }, []);

  // Initialize map once Leaflet is ready
  useEffect(() => {
    if (!mapReady || !mapContainerRef.current) return;
    let sessionActive = true;
    
    const handlePopupClicks = createPokerPopupClickHandler({
      onOpenDetails: (path, title) => {
        // Opening a profile is an explicit transition away from map
        // exploration. Close the shared fullscreen frame first so the detail
        // surface is visible and becomes the sole focus owner.
        window.dispatchEvent(new Event('pnm:close-map-fullscreen'));
        if (onOpenIframeModalRef.current) onOpenIframeModalRef.current(path, title);
        else window.location.assign(path);
      },
    });
    
    // [VM4 FIX] Declare container at effect scope so early-return guard can safely reference it.
    // Previously "container" was only defined inside updateLabelVisibility() at line ~921,
    // so the early-return at line 776-779 threw ReferenceError: container is not defined
    // on every re-render where mapReady changed with an already-initialized map instance.
    const container = mapContainerRef.current;

    // If a map instance somehow already exists on this container (e.g. Strict Mode),
    // we MUST destroy it completely before recreating, otherwise Leaflet throws
    // "Map container is already initialized."
    mapSessionRef.current?.destroy();
    mapSessionRef.current = null;
    mapInstanceRef.current = null;

    // New mount — add listener for this session
    container.addEventListener('click', handlePopupClicks);

    const L = window.L;
    // Continental US bounds — tight fit
    const usBounds = L.latLngBounds(
      L.latLng(24.396308, -125.0),   // Southwest
      L.latLng(49.384358, -66.93457) // Northeast
    );

    const session = createPokerMapSession({
      L,
      container,
      tileStyle: rememberView ? 'dark_all' : 'dark_nolabels',
      onTileStatus: ({ status }) => { if (sessionActive) setTileStatus(status); },
      mapOptions: {
        maxBounds: usBounds.pad(0.05),
        maxBoundsViscosity: 1.0,
        // Zoom four crops a coast on phones even after fitBounds.
        minZoom: homeGameDirectory ? 2 : container.clientWidth < 600 ? 3 : 4,
        dragging: true,
        tap: true,
        touchZoom: true,
        scrollWheelZoom: !!fullHeight,
        doubleClickZoom: true,
        boxZoom: true,
      },
    });
    const { map } = session;
    mapSessionRef.current = session;

    // A narrow screen opens on the player's side of the country until they choose an area.
    const narrow = container.clientWidth < 600 && !homeGameDirectory && !userLocation && !centerLocation;
    map.fitBounds(narrow ? openingBounds(Intl.DateTimeFormat().resolvedOptions().timeZone) : usBounds, { padding: narrow ? [4, 4] : [20, 20], maxZoom: 6 });

    mapInstanceRef.current = map;

    // maxBounds can refuse Leaflet's autoPan near the national border; keep
    // every dossier fully inside the visible map instead of under its edge.
    const detachPopupGuard = attachPokerPopupViewportGuard(map);

    // MarkerCluster may keep nodes just beyond the clipped pane and creates
    // cluster icons asynchronously while chunking a large national dataset.
    // Reconcile focus targets after every viewport change and DOM insertion.
    map.on('moveend zoomend resize', scheduleKeyboardTargetSync);
    keyboardObserverRef.current?.disconnect();
    keyboardObserverRef.current = new MutationObserver(scheduleKeyboardTargetSync);
    keyboardObserverRef.current.observe(container, { childList: true, subtree: true });
    scheduleKeyboardTargetSync();

    // ═══ LOAD US GEOJSON OVERLAYS ═══
    const loadOverlays = async () => {
      try {
        // Load states GeoJSON for boundaries + mask
        const statesResp = await fetch('/data/us-states-simplified.json');
        const statesData = await statesResp.json();
        if (!mountedRef.current || mapSessionRef.current !== session) return;

        // 1. INVERSE MASK — Black out everything outside the US
        // Create a single massive polygon covering the world, with ALL US states as holes
        const worldOuter = [
          [90, -180], [90, 180], [-90, 180], [-90, -180], [90, -180]
        ];

        // Collect ALL state polygon rings as holes in one L.polygon call
        const allHoles = [];
        statesData.features.forEach(function(feature) {
          const geom = feature.geometry;
          if (geom.type === 'Polygon') {
            allHoles.push(geom.coordinates[0].map(function(c) { return [c[1], c[0]]; }));
          } else if (geom.type === 'MultiPolygon') {
            geom.coordinates.forEach(function(poly) {
              allHoles.push(poly[0].map(function(c) { return [c[1], c[0]]; }));
            });
          }
        });

        // The simplified coast is right for the whole country and wrong up close: near
        // Chicago it cut through the lake and through city names. Zoomed in, the
        // street map already draws the water, so the mask steps aside.
        let maskPane = 'overlayPane';
        if (typeof map.createPane === 'function') {
          maskPane = 'pnmMaskPane';
          const pane = map.getPane(maskPane) || map.createPane(maskPane);
          pane.style.zIndex = '340'; // under the city names (350), which it used to cut in half
          pane.style.pointerEvents = 'none';
          const showMask = () => { pane.style.display = map.getZoom() >= 7 ? 'none' : ''; };
          map.on('zoomend', showMask);
          showMask();
        }

        // Single polygon: world outer ring + all US state holes
        L.polygon([worldOuter].concat(allHoles), {
          color: 'transparent',
          fillColor: '#040608',
          fillOpacity: 0.72,
          interactive: false,
          pane: maskPane,
        }).addTo(map);

        // 2. STATE BOUNDARY LINES — Subtle gold outlines
        L.geoJSON(statesData, {
          style: function() {
            return {
              color: 'rgba(255,255,255,0.15)',
              weight: 1,
              fillColor: 'transparent',
              fillOpacity: 0,
              interactive: false,
            };
          },
          pane: 'overlayPane',
        }).addTo(map);

      } catch (err) {
        console.warn('Could not load US overlays:', err);
      }
    };
    if (usOnly) {
      countryRef.current = mountUsMapArt({ L, map, container, daylight, opening: narrow ? openingBounds(Intl.DateTimeFormat().resolvedOptions().timeZone) : null, isLive: () => mountedRef.current && mapSessionRef.current === session });
    } else loadOverlays();

    // ═══ VENUE MARKERS — Cluster group (populated by separate useEffect) ═══
    // If the optional cluster plugin cannot initialize, preserve a functional plain map.
    const { layer: clusterGroup } = createPokerMarkerLayer({
      L,
      map,
      clusteringAvailable,
      disableClustering,
      zoomToBoundsOnClick: false,
      iconCreateFunction: (cluster) => createPokerClusterIcon(L, cluster),
    });
    clusterGroupRef.current = clusterGroup;
    const detachClusterPicker = attachPokerClusterPicker({ L, map, clusterGroup, variant: 'primary' });

    // ═══ TOUR STOP LAYER — Always-visible, NEVER clustered ═══
    // Tour pins must always be visible as distinct markers regardless of zoom
    const tourLayer = L.layerGroup();
    map.addLayer(tourLayer);
    tourLayerRef.current = tourLayer;

    // Geofence circles at high zoom
    const circlesGroup = L.layerGroup();
    circlesGroup.addTo(map);
    circlesGroupRef.current = circlesGroup;

    // Fresh, empty layers — force the marker effect's signature guard to redraw.
    renderedSignatureRef.current = null;
    fittedGeographyRef.current = null;

    function updateCircles() {
      circlesGroup.clearLayers();
      const zoom = map.getZoom();
      if (zoom >= 11) {
        clusterGroup.eachLayer(function(marker) {
          if (marker._venueCircle) {
            circlesGroup.addLayer(marker._venueCircle);
          }
        });
      }
    }

    // ═══ LABEL VISIBILITY BASED ON ZOOM ═══
    // Hide venue name labels when zoomed out to prevent clutter
    function updateLabelVisibility() {
      const zoom = map.getZoom();
      const container = mapContainerRef.current;
      if (!container) return;
      if (zoom >= POKER_MAP_DETAIL_ZOOM) {
        container.classList.remove('venue-labels-hidden');
      } else {
        container.classList.add('venue-labels-hidden');
      }
    }

    map.on('zoomend', updateCircles);
    map.on('zoomend', updateLabelVisibility);
    function updateCoverage() {
      const bounds = map.getBounds();
      const count = venuesRef.current.filter(function(venue) {
        if (!isVenueMapEligible(venue)) return false;
        if (venue.hideOnMap) return false;
        const coords = toLeafletLatLng(venue.latitude ?? venue.lat, venue.longitude ?? venue.lng);
        return Boolean(coords) && bounds.contains(coords);
      }).length;
      setViewportCount(count);
      setZoomLevel(map.getZoom());
      if (userInteractedRef.current) {
        const center = bounds.getCenter();
        setPendingBounds({
          north: bounds.getNorth(),
          south: bounds.getSouth(),
          east: bounds.getEast(),
          west: bounds.getWest(),
          centerLat: center.lat,
          centerLng: center.lng,
          count,
        });
        setAreaMovedByUser(true);
      }
    }
    const markUserInteraction = () => { userInteractedRef.current = true; };
    map.on('dragstart', markUserInteraction);
    map.on('moveend', updateCoverage);
    map.on('zoomend', updateCoverage);
    // Set initial label visibility
    updateLabelVisibility();
    updateCoverage();

    // ═══ SHOW USER LOCATION PIN IMMEDIATELY IF AVAILABLE ═══
    const initialUserLatLng = userLocation ? toLeafletLatLng(userLocation.lat, userLocation.lng) : null;
    if (initialUserLatLng) {
      const userIcon = createPokerUserLocationIcon(L);

      userMarkerRef.current = L.marker(initialUserLatLng, {
        icon: userIcon,
        zIndexOffset: 2000,
        keyboard: true,
        title: 'You Are Here',
        alt: 'Your location map marker',
      })
        .addTo(map)
        .bindPopup(buildPokerUserLocationPopupHtml({ title: 'You Are Here' }), { className: 'venue-popup', maxWidth: 300, closeButton: true });

      // Do NOT auto-zoom to user location — keep full US overview so users can explore all venues
    }

    return () => {
      sessionActive = false;
      container.removeEventListener('click', handlePopupClicks);
      detachClusterPicker();
      detachPopupGuard();
      keyboardObserverRef.current?.disconnect();
      keyboardObserverRef.current = null;
      if (keyboardSyncFrameRef.current) window.cancelAnimationFrame(keyboardSyncFrameRef.current);
      keyboardSyncFrameRef.current = 0;
      mapSessionRef.current?.destroy();
      mapSessionRef.current = null;
      countryRef.current = null;
      mapInstanceRef.current = null;
      clusterGroupRef.current = null;
      circlesGroupRef.current = null;
      tourLayerRef.current = null;
      userMarkerRef.current = null;
      radiusCircleRef.current = null;
    };
  }, [mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // ═══ UPDATE MARKERS when venues prop changes ═══
  useEffect(() => {
    if (!mapReady || !mapInstanceRef.current || !clusterGroupRef.current) return;
    const L = window.L;
    const clusterGroup = clusterGroupRef.current;
    const circlesGroup = circlesGroupRef.current;
    const tourLayer = tourLayerRef.current;

    // PERF FIX: two of this effect's deps change identity on EVERY parent render —
    // `isFavorited` is a bare arrow re-created each render, and `venues` is rebuilt inline
    // by the panels (sort/filter in the render body). Rebuilding every marker on every
    // parent state change rebuilt popup HTML for the whole dataset and snapped shut any
    // popup the user had open. Compare a content signature of everything the pins and
    // popups actually display and bail out when nothing meaningful changed.
    const drawnVenues = scopedVenues.filter(isVenueMapEligible);
    const signature = createPokerVenueContentSignature(drawnVenues, {
      userLocation,
      overrideColor: normalizedUniformColor,
      isFavorited,
    });
    const renderKey = homeGameDirectory ? JSON.stringify([signature, radiusMiles]) : signature;
    if (renderKey === renderedSignatureRef.current) return;
    renderedSignatureRef.current = renderKey;
    if (homeGameDirectory && (radiusMiles || !drawnVenues.length)) fittedGeographyRef.current = null;

    // New counts redraw every pin. The card a player is reading must outlive that.
    const openCard = mapInstanceRef.current._popup;
    const readingId = openCard?.isOpen?.() ? openCard._source?._venueData?.id : null;

    // Clear existing markers
    clusterGroup.clearLayers();
    if (circlesGroup) circlesGroup.clearLayers();
    // ← Always clear tour layer too
    if (tourLayer) tourLayer.clearLayers();

    const validVenues = drawnVenues;

    // [VM3 FIX] Compute distances into a local Map — do NOT mutate prop objects in place.
    // Mutating v._distanceMi directly bypasses React change detection since object refs stay identical.
    // (The full nearest-venue sort that used to live here fed a `nearestVenue` state nothing
    // ever read — the "Navigate to Nearest" button was never rendered — so it is gone.)
    const distanceMap = new Map();
    if (userLocation && Number.isFinite(Number(userLocation.lat)) && Number.isFinite(Number(userLocation.lng))) {
      const uLat = Number(userLocation.lat);
      const uLng = Number(userLocation.lng);
      validVenues.forEach(function(v) {
        const vLat = Number(v.latitude ?? v.lat);
        const vLng = Number(v.longitude ?? v.lng);
        if (Number.isFinite(vLat) && Number.isFinite(vLng)) {
          distanceMap.set(v.id, haversineMiles(uLat, uLng, vLat, vLng));
        }
      });
    }

    // Update visible count
    setVisibleCount(validVenues.length);
    const userLatLng = userLocation ? toLeafletLatLng(userLocation.lat, userLocation.lng) : null;

    const clusteredMarkers = [];
    const tourMarkers = [];
    validVenues.forEach(function(venue) {
      const venueCoords = toLeafletLatLng(venue.latitude ?? venue.lat, venue.longitude ?? venue.lng);
      if (!venueCoords) return;
      // ═══ TOUR STOPS — NEVER clustered, always distinct red/gold pins ═══
      const isTourStop = isPokerTourStop(venue);
      const venueIcon = isTourStop
        ? createPokerTourIcon(L, venue)
        : createPokerVenueIcon(L, venue, { overrideColor: normalizedUniformColor });

      // Saved (favourited) venue pins print the painted saved holder beside
      // the same marker machine. Geometry, hit box and anchor are unchanged,
      // so a saved pin still sits exactly on its coordinates and geofence.
      const isFav = !isTourStop && isFavorited && isFavorited('venue', venue.id);
      const finalIcon = isFav
        ? createPokerVenueIcon(L, venue, { overrideColor: normalizedUniformColor, saved: true })
        : venueIcon;
      // Pass distance via local data attr — do NOT mutate venue object
      const distMi = distanceMap.get(venue.id) ?? null;
      const venueWithDist = distMi != null ? { ...venue, _distanceMi: distMi } : venue;
      const popupHtml = isTourStop
        ? buildPokerTourPopupHtml(venueWithDist)
        : buildPokerVenuePopupHtml(venueWithDist, { overrideColor: normalizedUniformColor });

      // UX FIX: tour pins used to be drawn +0.012 lat / -0.008 lng (~1.3km) away from the
      // venue they represent, which put the pin in a different neighbourhood at city zoom
      // and left it visibly detached from its own geofence circle (drawn at true coords).
      // Visual precedence is already guaranteed by the never-clustered tourLayer plus the
      // zIndexOffset below, so tour pins now render at their real position.
      const marker = L.marker(venueCoords, {
        icon: finalIcon,
        venueData: venueWithDist,
        roomLogo: isTourStop || venue.is_private || venue.is_home_game || venue.venue_type==='home_game' ? null : venue.logo_url,
        zIndexOffset: isTourStop ? 1000 : isFav ? 500 : 0,
        keyboard: true,
        title: venue.name || 'Poker venue',
        alt: `${venue.name || 'Poker venue'} map marker`,
      })
        .bindPopup(popupHtml, { maxWidth: 320, className: 'venue-popup', closeButton: true });

      if (!isTourStop) {
        const radius = getGeofenceRadius(venue.venue_type);
        const circleColor = pokerVenueTheme(venue.venue_type, normalizedUniformColor).fill;
        const circle = L.circle(venueCoords, {
          radius: radius,
          color: circleColor,
          weight: 1,
          opacity: 0.35,
          fillColor: circleColor,
          fillOpacity: 0.08,
        });
        marker._venueCircle = circle;
      }

      marker._venueData = venue;

      // Hover preview on desktop only — `mouseover` is synthesised on tap, so on touch it
      // double-fired with the click handler below. A short open delay keeps popups from
      // flickering as the cursor crosses a dense cluster; `mouseout` only cancels a
      // still-pending open. It must NOT close an already-open popup: the popup sits above
      // the pin, so moving the cursor toward it fires `mouseout` and the user could never
      // reach the View Details / Directions buttons inside it. Leaflet popups are
      // autoClose by default, so opening another pin's popup still closes this one.
      const isTouchDevice = typeof window !== 'undefined' && 'ontouchstart' in window;
      if (!isTouchDevice) {
        let hoverTimer = null;
        marker.on('mouseover', function() {
          if (hoverTimer) clearTimeout(hoverTimer);
          hoverTimer = setTimeout(function() { marker.openPopup(); }, 140);
        });
        marker.on('mouseout', function() {
          if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
        });
      }

      // Touch preview on mobile — first tap opens popup instead of requiring double tap
      marker.on('click', function(e) {
        if (isTouchDevice) {
          e.originalEvent?.preventDefault?.();
          marker.openPopup();
        }
        // WIRING FIX: notify the page so it can scroll to and highlight the matching card.
        // Tour stops are excluded (they render as tour cards under a different DOM id),
        // matching how the sibling VenueMapPanel wires its own onVenueSelect.
        if (!isTourStop && onVenueClickRef.current && !window.matchMedia?.('(max-width: 720px)').matches) {
          onVenueClickRef.current(venue);
        }
      });

      if (isTourStop && !clusterTourStops) {
        // Live tour maps keep priority tour pins visible. Dense national series
        // directories can opt into clustering without changing marker identity.
        tourMarkers.push(marker);
      } else {
        clusteredMarkers.push(marker);
      }
    });
    addPokerMapLayers(clusterGroup, clusteredMarkers);
    addPokerMapLayers(tourLayer, tourMarkers);
    const reading = readingId == null ? null : [...clusteredMarkers, ...tourMarkers].find((marker) => marker._venueData.id === readingId);
    if (reading) keepPokerPopupOpen(mapInstanceRef.current, reading);
    scheduleKeyboardTargetSync();

    // A caller that supplies neither a centre nor a radius (the global search
    // overlay) has no view of its own, so the national opening bounds stayed in
    // force and a search for one city answered with the whole country. Frame the
    // rows the caller passed, once per result geography, so panning and zooming
    // afterwards is still the user's. Callers that do pass a centre or a radius
    // keep the view their own effect sets.
    const geographySignature = createPokerVenueGeographySignature(validVenues, { userLocation, radiusMiles });
    if (!centerLocation && !radiusMiles && validVenues.length > 0
      && geographySignature !== fittedGeographyRef.current) {
      fittedGeographyRef.current = geographySignature;
      const framePoints = validVenues
        .map(function(venue) {
          return toLeafletLatLng(venue.latitude ?? venue.lat, venue.longitude ?? venue.lng);
        })
        .filter(Boolean);
      if (userLatLng && !homeGameDirectory) framePoints.push(userLatLng);
      if (framePoints.length > 0) {
        const resultBounds = L.latLngBounds(framePoints);
        // Every room in the country, Alaska and Puerto Rico included, is not a view a phone can use.
        const nationwide = !homeGameDirectory && !userLatLng && resultBounds.getEast() - resultBounds.getWest() > 45;
        if (countryRef.current?.frameIfNational(framePoints)) {
          // The country map frames itself: the player's side of it on a phone, all of it elsewhere.
        } else if (nationwide) {
          const phone = mapInstanceRef.current.getSize().x < 600;
          mapInstanceRef.current.fitBounds(phone ? openingBounds(Intl.DateTimeFormat().resolvedOptions().timeZone) : US_BOUNDS, { padding: [4, 4], maxZoom: 6 });
        } else if (resultBounds.isValid()) {
          mapInstanceRef.current.fitBounds(resultBounds, { padding: [34, 34], maxZoom: 12 });
        }
      }
    }

    const bounds = mapInstanceRef.current.getBounds();
    setViewportCount(validVenues.filter(function(venue) {
      const coords = toLeafletLatLng(venue.latitude ?? venue.lat, venue.longitude ?? venue.lng);
      return Boolean(coords) && bounds.contains(coords);
    }).length);
    setZoomLevel(mapInstanceRef.current.getZoom());
    if (!telemetrySentRef.current) {
      telemetrySentRef.current = true;
      const duration = Math.max(0, Date.now() - loadStartedAtRef.current);
      setMapLoadMs(duration);
      capturePokerNearMeEvent('map_runtime_ready', {
        route: typeof window !== 'undefined' ? window.location.pathname : undefined,
        surface: 'venue_map',
        result_count: validVenues.length,
        duration_ms: duration,
        clustering: disableClustering ? 'disabled' : clusteringAvailable ? 'available' : 'fallback',
        runtime_source: 'local',
        zoom_level: mapInstanceRef.current.getZoom(),
        verified_count: integritySummary.verified,
        approximate_count: integritySummary.approximate,
        held_count: integritySummary.held,
      });
    }
  // [VM2 FIX] Added isFavorited and userLocation to deps — missing caused:
  //   - Favorites gold ring never appearing after a favorite action
  //   - Distance/nearest venue not recomputing when GPS location resolves
  }, [homeGameDirectory, scopedVenues, normalizedUniformColor, mapReady, isFavorited, userLocation, radiusMiles, clusterTourStops, integritySummary]); // eslint-disable-line react-hooks/exhaustive-deps

  // Update user location marker
  useEffect(() => {
    if (!mapReady || !mapInstanceRef.current) return;
    const L = window.L;
    const map = mapInstanceRef.current;

    if (userMarkerRef.current) {
      map.removeLayer(userMarkerRef.current);
      userMarkerRef.current = null;
    }

    const nextUserLatLng = userLocation ? toLeafletLatLng(userLocation.lat, userLocation.lng) : null;
    if (nextUserLatLng) {
      const userIcon = createPokerUserLocationIcon(L);

      userMarkerRef.current = L.marker(nextUserLatLng, {
        icon: userIcon,
        zIndexOffset: 2000,
        keyboard: true,
        title: 'You Are Here',
        alt: 'Your location map marker',
      })
        .addTo(map)
        .bindPopup(buildPokerUserLocationPopupHtml({ title: 'You Are Here' }), { className: 'venue-popup', maxWidth: 300, closeButton: true });
      scheduleKeyboardTargetSync();

      // Do NOT auto-zoom — user explores the full map freely
    }
  }, [userLocation, mapReady, scheduleKeyboardTargetSync]);

  const viewCenter = centerLocation || userLocation;
  const viewLat = viewCenter?.lat;
  const viewLng = viewCenter?.lng;
  const [cameraMoved, setCameraMoved] = useState(false);
  cameraMovedRef.current = cameraMoved;
  const fitHomeGames = () => {
    const map = mapInstanceRef.current;
    if (!map || !homeGameDirectory) return;
    // Never refetch or widen the user's search. Only the eligible redacted
    // markers already drawn on this map participate in the reset.
    const points = venuesRef.current.filter(isVenueMapEligible)
      .map(v => toLeafletLatLng(v.latitude ?? v.lat, v.longitude ?? v.lng)).filter(Boolean);
    if (!points.length) return;
    map.invalidateSize({pan:false});
    map.fitBounds(window.L.latLngBounds(points), {padding:[34,34], maxZoom:12, animate:false});
  };
  const recenter = () => {
    const map = mapInstanceRef.current;
    if (!map || !viewCenter) return;
    userInteractedRef.current = false;
    map.setView([viewLat, viewLng], radiusToZoom(radiusMiles), {animate:false});
    // A pan without a zoom does not fire zoomstart. Explicitly record the reset.
    map.fire('pnm:reset-view');
    setCameraMoved(false);
    setAreaMovedByUser(false);
    setPendingBounds(null);
    onSearchBounds?.(null);
  };
  // Where the phone really is, only when asked, only on this map: it moves the pin and is
  // never saved, sent or used to search. The area a player chose stays as it is.
  const [locating, setLocating] = useState('');
  const showWhereIAm = () => {
    const geo = typeof navigator === 'undefined' ? null : navigator.geolocation;
    if (!geo) { setLocating('This Phone Does Not Share Its Location Here.'); return; }
    setLocating('Finding You\u2026');
    geo.getCurrentPosition(({ coords }) => {
      const spot = toLeafletLatLng(coords.latitude, coords.longitude);
      const map = mapInstanceRef.current;
      if (!spot || !map) { setLocating('Your Location Could Not Be Read.'); return; }
      setLocating('');
      if (userMarkerRef.current) userMarkerRef.current.setLatLng(spot);
      else {
        userMarkerRef.current = window.L.marker(spot, { icon: createPokerUserLocationIcon(window.L), zIndexOffset: 2000, keyboard: true, title: 'You Are Here', alt: 'Your location map marker' }).addTo(map);
      }
      map.setView(spot, Math.max(map.getZoom(), 11), { animate: false });
    }, (error) => setLocating(error?.code === 1 ? 'Location Is Off For This App. Your ZIP Still Works.' : 'No Location Signal. Your ZIP Still Works.'),
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  };
  recenterRef.current = viewCenter && Number(radiusMiles) > 0 ? recenter : null;

  // ═══ DYNAMIC RADIUS ZOOM + VISUAL CIRCLE — Adjust map zoom and show radius overlay ═══
  // Uses centerLocation (GPS or city centroid) to zoom appropriately
  useEffect(() => {
    if (!mapReady || !mapInstanceRef.current) return;
    const L = window.L;
    const map = mapInstanceRef.current;
    
    // Remove previous radius circle
    if (radiusCircleRef.current) {
      map.removeLayer(radiusCircleRef.current);
      radiusCircleRef.current = null;
    }
    
    // No radius means this caller owns result framing, not a nationwide search.
    if (radiusMiles == null || radiusMiles === '') return;
    // Explicit Any works without GPS (including denied location access).
    if (radiusMiles === 'any' || radiusMiles === 'Any') {
      const usBounds = L.latLngBounds(
        L.latLng(24.396308, -125.0),
        L.latLng(49.384358, -66.93457)
      );
      if (countryRef.current) countryRef.current.frameNation();
      else map.fitBounds(usBounds, { padding: [20, 20], maxZoom: 6, animate: true, duration: 0.8 });
      return;
    }
    const center = centerLocation || userLocation;
    if (!center || center.lat === null || center.lng === null || center.lat === '' || center.lng === '') return;
    const cLat = Number(center.lat);
    const cLng = Number(center.lng);
    if (!Number.isFinite(cLat) || !Number.isFinite(cLng) || Math.abs(cLat) > 90 || Math.abs(cLng) > 180 || (cLat === 0 && cLng === 0)) return;
    if (!Number.isFinite(Number(radiusMiles)) || Number(radiusMiles) <= 0) return;
    
    const zoom = radiusToZoom(radiusMiles);
    map.setView([cLat, cLng], zoom, { animate: false });
    
    // ═══ VISUAL RADIUS CIRCLE OVERLAY ═══
    // Draw a prominent gold circle showing the search boundary
    const radiusMeters = Number(radiusMiles) * 1609.34; // miles → meters
    radiusCircleRef.current = L.circle([cLat, cLng], {
      radius: radiusMeters,
      color: '#ffffff',
      weight: 2.5,
      opacity: 0.85,
      fill: false,
      dashArray: '10, 10',
      interactive: false,
    }).addTo(map);
  }, [radiusMiles, viewLat, viewLng, mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    userInteractedRef.current = false;
    setPendingBounds(null);
    setAreaMovedByUser(false);
    setCameraMoved(false);
    if (mapReady && rememberView) {
      return bindMapViewport(mapInstanceRef.current, {lat:viewLat, lng:viewLng}, radiusMiles, setCameraMoved, { restore: !isTouchMap() });
    }
  }, [mapReady, rememberView, viewLat, viewLng, radiusMiles]);

  // Tone belongs to the street tiles only. Venue art, attribution and the
  // user's camera remain intact when switching between night and daylight.
  useEffect(() => {
    if (!mapReady) return;
    const map = mapInstanceRef.current;
    for (const key of ['tilePane', 'pnmReferencePane']) {
      const pane = map?.getPane?.(key);
      if (pane) pane.style.filter = daylight ? 'invert(1) contrast(1.08)' : usOnly ? US_NIGHT_TILES : '';
    }
    countryRef.current?.setDay(daylight);
  }, [mapReady, daylight, usOnly]);


  return (
    <MapSurfaceFrame
      className={fullHeight ? 'pnm-map-surface--fill' : ''}
      eyebrow={mapEyebrow}
      title={mapTitle}
      detail={mapDetail || `${integritySummary.mapped} mapped locations · select a marker for details`}
      controls={mapControls}
      onLayoutChange={handleMapLayoutChange}
      allowFullscreen={allowFullscreen}
    >
    <div
      className="pnm-map-stage"
      style={{ position: 'relative', width: '100%', height: fullHeight ? '100%' : 'auto' }}
      // The map is treated as one keyboard control, while its pointer-operated
      // pins and cluster orbs still preserve the shared 44px touch floor.
      // Text inside the map stays at 12px or more.
      data-allow-small-target="true"
    >
      {!mapReady && !mapError && (
        <div className="pnm-map-status pnm-map-status--loading" role="status">
          <span className="pnm-map-status__title">Loading Map...</span>
          <span className="pnm-map-status__detail">{scopedVenues.length} Venues Ready</span>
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
      {['degraded', 'unavailable'].includes(tileStatus) && <PokerNearMePanelShell as="aside" className="pnm-map-tile-warning" bodyClassName="pnm-map-status__copy" data-map-tile-warning="true" data-map-tile-status={tileStatus} role="status">
        <p>Map Background Unavailable Or Incomplete. Venue Markers And Controls Remain Available.</p>
        <button type="button" className="pnm-map-status__action" data-map-tile-retry="true" onClick={() => mapSessionRef.current?.retryTiles()}>Retry Map Background</button>
        <a className="pnm-map-status__action" data-map-tile-list="true" href="/hub/poker-near-me/venues">Browse Venue List</a>
      </PokerNearMePanelShell>}
      <div
        ref={mapContainerRef}
        className="pnm-leaflet-map"
        role="region"
        aria-label="Interactive poker venue map"
        aria-describedby={mapInstructionsId}
        aria-busy={!mapReady}
        data-map-ready={mapReady ? 'true' : 'false'}
        data-map-marker-count={visibleCount}
        data-map-visible-count={viewportCount}
        data-map-zoom={Math.round(zoomLevel)}
        data-map-load-ms={mapLoadMs == null ? '' : mapLoadMs}
        data-map-clustering={disableClustering ? 'disabled' : clusteringAvailable ? 'available' : 'fallback'}
        data-map-style-source="local"
        data-map-foundation="shared-v3"
        data-map-integrity-held={integritySummary.held}
        tabIndex={0}
        style={{
          width: '100%',
          ...(fullHeight
            ? { height: '100%', minHeight: 400 }
            : { aspectRatio: '16 / 9', maxHeight: '50vh', minHeight: 260 }),
          overflow: 'hidden',
          display: mapReady && !mapError ? 'block' : 'none',
        }}
      />
      <p id={mapInstructionsId} className="sr-only">
        Interactive Poker Venue Map. Use Arrow Keys To Pan, Plus And Minus To Zoom, And Tab To Move Between Venue Markers.
      </p>
      <div
        className="pnm-map-overlay-stack"
        data-legend-expanded={mapReady && !legendCollapsed && !hideLegend ? 'true' : 'false'}
      >
        {/* ═══ VENUE TYPE LEGEND ═══ */}
        {mapReady && !hideLegend && (
          // A11Y: the legend is the collapse/expand control, so it needs a role, a tab
          // stop and keyboard activation. Kept as a div (not a button) so the existing
          // .venue-map-legend layout and its block-level children stay valid.
          <div
            className="venue-map-legend venue-map-legend--coverage"
            data-legend-collapsed={legendCollapsed ? 'true' : 'false'}
            role="button"
            tabIndex={0}
            aria-expanded={!legendCollapsed}
            aria-label="Map Key"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                e.preventDefault();
                e.stopPropagation();
                setLegendCollapsed(!legendCollapsed);
              }
            }}
            onClick={(e) => { e.stopPropagation(); setLegendCollapsed(!legendCollapsed); }}>
            <div className="venue-map-legend__body">
            <div className="venue-map-legend-title">Map Key</div>
            {!legendCollapsed && POKER_MAP_LEGEND_ITEMS.map(item => (
              <div key={item.type} className="venue-map-legend-item">
                <span className={`pnm-map-key pnm-map-key--${item.type}`} aria-hidden="true">{item.type === 'group' ? '3' : ''}</span>
                <span className="venue-map-legend-label">{item.label}</span>
              </div>
            ))}
            </div>
          </div>
        )}

        {mapReady && !homeGameDirectory && (
          <button type="button" className="pnm-where-i-am" onClick={(e) => { e.stopPropagation(); showWhereIAm(); }}>Show Where I Am</button>
        )}
        {locating && <p role="status" className="pnm-where-i-am__note">{locating}</p>}

        <MapCoverageReadout
          onFitAll={homeGameDirectory && mapReady && viewportCount < visibleCount ? fitHomeGames : undefined}
          onRecenter={cameraMoved && viewCenter ? recenter : undefined}
          onChooseArea={mapReady && !viewCenter && visibleCount === 0 ? onChooseArea : undefined}
          total={visibleCount}
          visible={viewportCount}
          zoom={zoomLevel}
          ready={mapReady}
          clustering={!disableClustering && clusteringAvailable && visibleCount >= 20}
          verified={integritySummary.verified}
          approximate={integritySummary.approximate}
          held={integritySummary.held}
        />
      </div>

      {/* Map Preference Chooser — gear icon */}
      {mapReady && (
        <MapPreferenceChooser position="top-right" />
      )}
      {mapReady && typeof onSearchBounds === 'function' && areaMovedByUser && pendingBounds && (
        <button
          type="button"
          data-testid="map-search-this-area-btn"
          onClick={() => {
            onSearchBounds(pendingBounds);
            setAreaMovedByUser(false);
          }}
          style={{
            position: 'absolute',
            top: '12px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 620,
            minHeight: '44px',
            padding: '8px 16px',
            borderRadius: '999px',
            border: '1px solid rgba(56, 189, 248, 0.7)',
            background: 'rgba(15, 23, 42, 0.94)',
            color: '#f8fafc',
            fontSize: '13px',
            fontWeight: 700,
            boxShadow: '0 8px 24px rgba(2, 6, 23, 0.45)',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Search This Area ({pendingBounds.count})
        </button>
      )}
    </div>
    </MapSurfaceFrame>
  );
}
