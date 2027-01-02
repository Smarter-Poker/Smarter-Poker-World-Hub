const LEAFLET_STYLES = Object.freeze([
  {
    id: 'leaflet',
    href: '/vendor/leaflet/leaflet.css',
  },
  {
    id: 'marker-cluster',
    href: '/vendor/leaflet/MarkerCluster.css',
  },
  {
    id: 'marker-cluster-default',
    href: '/vendor/leaflet/MarkerCluster.Default.css',
  },
  {
    id: 'poker-map-controls',
    href: '/vendor/leaflet/poker-map-controls.css',
  },
]);

let runtimePromise = null;

const POKER_MAP_TILE_PROVIDER = Object.freeze({
  // CARTO's formerly keyless raster endpoint now returns branded
  // `API KEY REQUIRED` tiles. Keep the map useful without baking a secret
  // into the browser by using Esri's public Dark Gray Canvas services.
  baseUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  referenceUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Map &copy; Esri, HERE, Garmin, OpenStreetMap + GIS contributors',
  maxNativeZoom: 16,
});

function ensureStylesheet({ id, href }) {
  if (typeof document === 'undefined') return;
  if (document.querySelector(`link[data-pnm-map-style="${id}"]`)) return;

  const targetHref = new URL(href, document.baseURI).href.toLowerCase();
  const existing = [...document.querySelectorAll('link[rel="stylesheet"]')]
    .find((link) => String(link.href || '').toLowerCase() === targetHref);
  if (existing) {
    existing.dataset.pnmMapStyle = id;
    return;
  }

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.dataset.pnmMapStyle = id;
  document.head.appendChild(link);
}

export function resetPokerMapRuntime() {
  runtimePromise = null;
}

/**
 * Load the map engine once per browser session from the repository's pinned
 * npm packages. Styles and their image assets are vendored under /public, so
 * the controls and clusters remain usable even when third-party CDNs fail.
 */
export async function loadPokerMapRuntime() {
  if (typeof window === 'undefined') throw new Error('Poker map runtime is browser-only');
  if (runtimePromise) return runtimePromise;

  runtimePromise = (async () => {
    LEAFLET_STYLES.forEach(ensureStylesheet);

    const leafletModule = await import('leaflet');
    const L = leafletModule.default || leafletModule;

    // leaflet.markercluster is a UMD plugin and attaches itself to the shared
    // Leaflet namespace. Expose the npm instance before importing the plugin.
    window.L = L;
    if (typeof L.markerClusterGroup !== 'function') {
      await import('leaflet.markercluster');
    }

    return {
      L,
      clusteringAvailable: typeof L.markerClusterGroup === 'function',
    };
  })().catch((error) => {
    runtimePromise = null;
    throw error;
  });

  return runtimePromise;
}

// Show venue name labels at city-detail zoom, while keeping adjacent logo
// markers clustered until street-level zoom so nearby rooms (e.g. Helena's
// Rialto and Miller's Crossing, ~24px apart at Z13) never overlap on screen.
export const POKER_MAP_DETAIL_ZOOM = 13;
export const POKER_MAP_UNCLUSTER_ZOOM = 16;

export function createPokerClusterOptions({
  iconCreateFunction,
  disableClusteringAtZoom = POKER_MAP_UNCLUSTER_ZOOM,
  zoomToBoundsOnClick = true,
} = {}) {
  return {
    // National views need a wider capture radius; city/street views keep the
    // 44px touch target floor plus clearance so pins cannot sit on top of each other.
    maxClusterRadius: (zoom) => {
      if (zoom <= 4) return 72;
      if (zoom <= 8) return 60;
      if (zoom < POKER_MAP_DETAIL_ZOOM) return 52;
      return 48;
    },
    iconCreateFunction,
    spiderfyOnMaxZoom: true,
    showCoverageOnHover: false,
    zoomToBoundsOnClick,
    disableClusteringAtZoom,
    removeOutsideVisibleBounds: true,
    animateAddingMarkers: false,
    chunkedLoading: true,
    chunkInterval: 50,
    chunkDelay: 12,
  };
}

/** Add marker collections in one operation so MarkerCluster can yield between chunks. */
export function addPokerMapLayers(layer, markers) {
  const validMarkers = (markers || []).filter(Boolean);
  if (!layer || validMarkers.length === 0) return;
  if (typeof layer.addLayers === 'function') {
    layer.addLayers(validMarkers);
    return;
  }
  validMarkers.forEach((marker) => layer.addLayer(marker));
}

// A finger pans only the full screen map, so on touch the small one is a preview.
export function isTouchMap() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
}

/**
 * On a touch screen a small map inside a page must not swallow the finger that is
 * scrolling the page, so it only pans once it fills the screen. The frame publishes
 * both facts as attributes; this follows them for every Poker Near Me map.
 */
export function followMapFrame(map, container) {
  const frame = container?.closest?.('[data-map-tap-opens="true"]');
  if (!frame || !map?.dragging || typeof window === 'undefined') return () => {};
  if (!isTouchMap()) return () => {};
  const follow = () => {
    if (frame.getAttribute('data-map-fullscreen') === 'true') map.dragging.enable();
    else map.dragging.disable();
  };
  follow();
  const observer = new window.MutationObserver(follow);
  observer.observe(frame, { attributes: true, attributeFilter: ['data-map-fullscreen'] });
  return () => observer.disconnect();
}

/**
 * Opens a redrawn pin's card where the old one was, without moving the map. The
 * pin may sit inside a group and so not be on the map itself; the card still can.
 */
export function keepPokerPopupOpen(map, marker) {
  const card = marker?.getPopup?.();
  if (!map || !card) return false;
  const { autoPan } = card.options;
  card.options.autoPan = false;
  card.setLatLng(marker.getLatLng());
  map.openPopup(card);
  card.options.autoPan = autoPan;
  return true;
}

/**
 * A map that has just filled the screen shows every room it has, not the small
 * map's crop. If a room's card is open that room is centred with its area, and a camera
 * the player already moved is left alone.
 */
export function settleFullScreenMap(map, points, { moved = false } = {}) {
  if (!map) return 'none';
  map.invalidateSize({ pan: false });
  const card = map._popup;
  if (card && map.hasLayer(card)) {
    map.setView(card.getLatLng(), Math.max(map.getZoom(), 11), { animate: false });
    return 'card';
  }
  if (moved || !points?.length) return 'kept';
  map.fitBounds(points, { padding: [44, 44], maxZoom: 12, animate: false });
  return 'rooms';
}

export function createPokerMapSession({
  L,
  container,
  mapOptions = {},
  tileStyle = 'dark_nolabels',
  tileOptions = {},
  onTileStatus,
  attribution = true,
} = {}) {
  if (!L || !container) throw new Error('Poker map session requires Leaflet and a container');
  const map = L.map(container, { zoomControl: true, attributionControl: false, ...mapOptions });
  const sharedTileOptions = {
    maxNativeZoom: POKER_MAP_TILE_PROVIDER.maxNativeZoom,
    maxZoom: 19,
    attribution: '',
    crossOrigin: true,
    ...tileOptions,
  };
  let destroyed = false;
  const tileObservers = [];
  const publishTiles = () => {
    if (destroyed) return;
    const loaded = tileObservers.reduce((count, entry) => count + entry.loaded, 0);
    const failed = tileObservers.reduce((count, entry) => count + entry.failed, 0);
    const loading = tileObservers.some((entry) => entry.loading);
    const status = failed ? (loading || loaded ? 'degraded' : 'unavailable') : loading || !loaded ? 'loading' : 'ready';
    if (container.dataset) container.dataset.mapTiles = status;
    onTileStatus?.({ status, loaded, failed });
  };
  const observeTiles = (layer) => {
    const entry = { layer, loading: true, loaded: 0, failed: 0, tiles: new WeakMap() };
    const loading = () => { entry.loading = true; entry.loaded = 0; entry.failed = 0; entry.tiles = new WeakMap(); publishTiles(); };
    const start = (event) => { if (event.tile) entry.tiles.set(event.tile, true); };
    const settled = (failed) => (event) => {
      // Redraw removes old tiles. Their late image events cannot certify or
      // fail the new batch, nor count one tile twice.
      if (event.tile && !entry.tiles.has(event.tile)) return;
      if (event.tile) entry.tiles.delete(event.tile);
      entry[failed ? 'failed' : 'loaded']++;
      publishTiles();
    };
    entry.handlers = { loading, tileloadstart: start, tileload: settled(false), tileerror: settled(true), load: () => { entry.loading = false; publishTiles(); } };
    tileObservers.push(entry);
    for (const [event, handler] of Object.entries(entry.handlers)) layer.on(event, handler);
    return layer;
  };
  const tiles = observeTiles(L.tileLayer(POKER_MAP_TILE_PROVIDER.baseUrl, sharedTileOptions));
  let referencePane = 'overlayPane';
  if (tileStyle === 'dark_all' && typeof map.createPane === 'function') {
    const pane = (typeof map.getPane === 'function' && map.getPane('pnmReferencePane'))
      || map.createPane('pnmReferencePane');
    pane.style.zIndex = '350';
    pane.style.pointerEvents = 'none';
    referencePane = 'pnmReferencePane';
  }
  const referenceTiles = tileStyle === 'dark_all'
    ? observeTiles(L.tileLayer(POKER_MAP_TILE_PROVIDER.referenceUrl, {
        ...sharedTileOptions,
        pane: referencePane,
      }))
    : null;
  publishTiles();
  const unfollowFrame = followMapFrame(map, container);
  tiles.addTo(map);
  referenceTiles?.addTo(map);
  const brandCredit = attribution
    ? ' · Powered By <a href="https://smarter.poker">Smarter.Poker</a>'
    : '';
  // Provider/data attribution is mandatory on every map. The caller may hide
  // only the optional Smarter.Poker credit, never the underlying map credit.
  L.control.attribution({ prefix: false })
    .addAttribution(`${POKER_MAP_TILE_PROVIDER.attribution}${brandCredit}`)
    .addTo(map);
  return {
    map,
    tiles,
    referenceTiles,
    retryTiles() {
      if (destroyed) return;
      for (const entry of tileObservers) {
        entry.loading = true; entry.loaded = 0; entry.failed = 0; entry.tiles = new WeakMap();
      }
      publishTiles();
      tiles.redraw();
      referenceTiles?.redraw();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unfollowFrame();
      for (const entry of tileObservers) for (const [event, handler] of Object.entries(entry.handlers)) entry.layer.off(event, handler);
      // Leaflet has no public API for cancelling its 250ms zoom-transition
      // fallback. A map can therefore unmount between fitBounds() starting and
      // _onZoomTransitionEnd() firing; that callback then reads the removed
      // map pane and throws on `_leaflet_pos`. Settle the pinned runtime's
      // animation flags before remove() so every queued callback becomes a
      // no-op. _stop() also cancels any in-flight pan/fly animation.
      if (typeof map._stop === 'function') map._stop();
      if (map._animatingZoom) map._animatingZoom = false;
      map.off();
      map.remove();
    },
  };
}

export function createPokerMarkerLayer({
  L,
  map,
  clusteringAvailable = false,
  disableClustering = false,
  iconCreateFunction,
  disableClusteringAtZoom = POKER_MAP_UNCLUSTER_ZOOM,
  zoomToBoundsOnClick = true,
} = {}) {
  if (!L || !map) throw new Error('Poker marker layer requires Leaflet and a map');
  const canCluster = clusteringAvailable && !disableClustering && typeof L.markerClusterGroup === 'function';
  const layer = canCluster
    ? L.markerClusterGroup(createPokerClusterOptions({ iconCreateFunction, disableClusteringAtZoom, zoomToBoundsOnClick }))
    : L.layerGroup();
  layer.addTo(map);
  return { layer, clustering: canCluster ? 'available' : disableClustering ? 'disabled' : 'fallback' };
}

export const pokerMapRuntimeContract = Object.freeze({
  executableSource: 'local-npm',
  styleSource: 'local-public',
  tileProvider: 'esri-dark-gray-canvas',
  keylessTileRuntime: true,
  chunkedLoading: true,
  densityAwareClustering: true,
  sharedSessionLifecycle: true,
  sharedMarkerLayerFactory: true,
});
