/**
 * The Poker Discovery Map's own picture of the country (Dan, 2027-01-02): only the United
 * States, drawn as a lit machined plate with its cities named, never a flat street map with
 * Canada and Mexico around it.
 *
 * Three ranges, one look:
 *   country and region (below 7)  the rendered plate; no street tiles are shown
 *   metro area (7 to 10)          street tiles, with the neighbouring countries covered
 *   street (11 and closer)        the street map alone: the border file is good to about a
 *                                 fifth of a mile, which up close would cut through a city
 */
export const US_ART_BELOW = 7;
export const US_STREETS_FROM = 11;
export const US_NIGHT_TILES = 'contrast(1.25) sepia(1) hue-rotate(178deg) saturate(3.1) brightness(.5)';

const PLATE = '/images/pnm-redesign/us-map-plate-v1';
// The corners the plate was painted to, in Web Mercator.
const PLATE_BOUNDS = [[22.5, -128], [51, -64]];
export const US_FRAME = [[24.5, -124.8], [49.45, -66.9]];

/** Borders are saved as steps of a thousandth of a degree: [lng, lat, lng step, lat step, ...]. */
export function unpackLine(steps) {
  const line = [];
  let lng = 0;
  let lat = 0;
  for (let i = 0; i + 1 < steps.length; i += 2) {
    lng += steps[i];
    lat += steps[i + 1];
    line.push([lat / 1000, lng / 1000]);
  }
  return line;
}

/**
 * Which city names fit, biggest first. A name stands beside its own point; where a pin is
 * in the way it takes the next free side. A pin over several cities is named once, for the
 * biggest, and only right beside where that city is: San Francisco never lands in Nevada.
 */
export function placeCityNames(cities, { project, width, height, zoom, pins = [] }) {
  const placed = [];
  const air = zoom < 5 ? 15 : zoom < 7 ? 12 : 9;
  // From far out only places everyone knows; the rest arrive as the map comes closer.
  const known = zoom < 4 ? 60 : zoom < 5 ? 130 : zoom < 6 ? 320 : cities.length;
  const named = new Set();
  const hits = (a, b, gap = 0) => a.left - gap < b.right && a.right + gap > b.left && a.top - gap < b.bottom && a.bottom + gap > b.top;
  for (const [name, lat, lng] of cities.slice(0, known)) {
    const { x, y } = project(lat / 1000, lng / 1000);
    if (x < 4 || y < 14 || x > width - 4 || y > height - 10) continue;
    const major = placed.length < (zoom < 4 ? 5 : zoom < 7 ? 12 : 4);
    const w = name.length * (major ? 7.6 : 6.6) + 6;
    const over = pins.find((pin) => hits({ left: x - 3, right: x + 3, top: y - 3, bottom: y + 3 }, pin));
    if (over && named.has(over)) continue;
    const at = over || { left: x - 5, right: x + 5, top: y - 5, bottom: y + 5 };
    const midX = (at.left + at.right) / 2;
    const midY = over ? (at.top + at.bottom) / 2 : y;
    const spots = [[at.right + 3, midY], [at.left - 3 - w, midY], [midX - w / 2, at.bottom + 9], [midX - w / 2, at.top - 9]];
    const away = (box) => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
    const boxes = spots.map(([left, mid]) => ({ left, right: left + w, top: mid - 8, bottom: mid + 8 }));
    if (over) boxes.sort((a, b) => away(a) - away(b));
    const spot = boxes.find((box) => box.left > 2 && box.right < width - 2 && box.top > 2 && box.bottom < height - 2 && away(box) <= 30
      && !pins.some((pin) => hits(box, pin)) && !placed.some((other) => hits(box, other, air)));
    if (!spot) continue;
    if (over) named.add(over);
    placed.push({ ...spot, x, y, name, major, covered: Boolean(over) });
    if (placed.length >= 70) break;
  }
  return placed;
}

function paneAt(map, name, zIndex) {
  const pane = map.getPane(name) || map.createPane(name);
  pane.style.zIndex = String(zIndex);
  pane.style.pointerEvents = 'none';
  return pane;
}

/**
 * Draws the country on an existing Leaflet map. Everything is added to the map itself, so
 * removing the map removes it. `isLive` stops a slow download drawing on a closed map.
 */
export function mountUsMapArt({ L, map, container, daylight = false, opening = null, isLive = () => true }) {
  const art = paneAt(map, 'pnmPlatePane', 330);
  const cover = paneAt(map, 'pnmCoverPane', 340);
  const lines = paneAt(map, 'pnmBorderPane', 345);
  const names = paneAt(map, 'pnmCityPane', 349);
  let day = daylight;
  let cities = [];
  let coverShape = null;
  let edge = [];
  let nearEdge = [];
  let nearAsked = false;
  let seams = [];
  let framed = true;
  let framing = false;
  container.classList.add('pnm-us-map');

  const small = container.clientWidth * (window.devicePixelRatio || 1) < 1100;
  const plate = L.imageOverlay(`${PLATE}${small ? '-sm' : ''}.webp`, PLATE_BOUNDS, { pane: 'pnmPlatePane', interactive: false, alt: '' }).addTo(map);
  // With no picture the tiles and the borders still make a map.
  let plateFailed = false;
  plate.on('error', () => { plateFailed = true; draw(); });

  const drawNames = () => {
    names.textContent = '';
    const zoom = map.getZoom();
    if (zoom >= US_STREETS_FROM || !cities.length) return;
    const size = map.getSize();
    const origin = map.containerPointToLayerPoint([0, 0]);
    const frame = container.getBoundingClientRect();
    const pins = [...container.querySelectorAll('.leaflet-marker-pane .leaflet-marker-icon, .pnm-you-are-here')].map((pin) => {
      const group = pin.querySelector('.pnm-painted-cluster');
      const box = (group || pin).getBoundingClientRect();
      const tip = group ? 0 : 8; // a room's plate stands on its corner, outside its own box
      return { left: box.left - frame.left - tip, right: box.right - frame.left + tip, top: box.top - frame.top - tip, bottom: box.bottom - frame.top + tip };
    });
    const found = placeCityNames(cities, {
      project: (lat, lng) => map.latLngToContainerPoint([lat, lng]), width: size.x, height: size.y, zoom, pins,
    });
    for (const city of found) {
      if (!city.covered) {
        const light = document.createElement('i');
        L.DomUtil.setPosition(light, L.point(city.x + origin.x, city.y + origin.y));
        names.appendChild(light);
      }
      const label = document.createElement('span');
      label.className = `pnm-us-city${city.major ? ' pnm-us-city--major' : ''}`;
      label.textContent = city.name;
      label.style.width = `${city.right - city.left}px`;
      L.DomUtil.setPosition(label, L.point(city.left + origin.x, city.top + origin.y));
      names.appendChild(label);
    }
  };

  function draw() {
    if (!isLive()) return;
    const zoom = map.getZoom();
    const picture = zoom < US_ART_BELOW && !plateFailed;
    const streets = zoom >= US_STREETS_FROM;
    if (!picture && !streets) loadNear();
    container.classList.toggle('pnm-us-map--day', day);
    container.classList.toggle('pnm-us-map--country', picture);
    art.style.opacity = picture ? '1' : '0';
    cover.style.display = picture || streets ? 'none' : '';
    map.getPane('tilePane').style.opacity = picture ? '0' : '1';
    const reference = map.getPane('pnmReferencePane');
    if (reference) reference.style.display = streets ? '' : 'none';
    coverShape?.setStyle({ fillColor: day ? '#dbe5ef' : '#050b16' });
    const ink = day
      ? { edge: ['#2f7fe0', '#1f66c4', '#0b3f8a'], seam: ['#8fa9c4', '#5f7c9a'] }
      : { edge: ['#1877ff', '#4aa8ff', '#e9f6ff'], seam: ['#6fb1f5', '#cfdcea'] };
    edge.forEach((line, i) => line.setStyle({ color: ink.edge[i], opacity: picture ? [0.2, 0.55, 0.95][i] : 0 }));
    nearEdge.forEach((line, i) => line.setStyle({ color: ink.edge[i], opacity: picture || streets ? 0 : [0.2, 0.5, 0.85][i] }));
    seams.forEach((line, i) => line.setStyle({ color: ink.seam[i], opacity: [0.16, picture ? 0.72 : 0.5][i] }));
    drawNames();
  }

  let view = opening || US_FRAME;
  const frame = (bounds) => {
    view = bounds;
    framing = true;
    const snap = map.options.zoomSnap;
    map.options.zoomSnap = 0.25; // the country fills the frame instead of stopping a whole step short
    map.options.minZoom = 2;
    // Zooming out stops at the whole country: there is nothing beyond it.
    const whole = map.getBoundsZoom(US_FRAME, false, L.point(20, 28));
    map.fitBounds(bounds, { padding: [10, 14], maxZoom: 6, animate: false });
    map.options.zoomSnap = snap;
    map.setMinZoom(Math.min(whole, map.getZoom()));
    framing = false;
    framed = true;
  };
  const frameNation = () => frame(US_FRAME);

  // Rooms from coast to coast are shown on the whole country, filling the frame; rooms in
  // one region keep their own closer view.
  const frameIfNational = (points) => {
    const lngs = points.map(([, lng]) => lng);
    if (Math.max(...lngs) - Math.min(...lngs) < 30) return false;
    frame(opening || US_FRAME);
    return true;
  };

  map.on('zoomstart', () => { names.style.visibility = 'hidden'; });
  map.on('moveend', () => { names.style.visibility = ''; draw(); });
  map.on('dragstart', () => { framed = false; });
  // A view set by a search, a radius or a button is not the country view any more.
  map.on('zoomend', () => { if (!framing) framed = false; });
  map.on('resize', () => { if (framed) frame(view); else drawNames(); });
  const read = (file) => fetch(`/data/${file}.json`)
    .then((answer) => { if (!answer.ok) throw new Error(`map data ${answer.status}`); return answer.json(); })
    .then((data) => (isLive() ? data : null));
  const brush = (pane) => L.canvas({ pane, padding: 0.4 });
  const pen = brush('pnmBorderPane');
  const stroke = (paths, weights) => weights.map((weight) => L.polyline(paths.map(unpackLine), {
    weight, opacity: 0, interactive: false, renderer: pen, pane: 'pnmBorderPane', lineJoin: 'round',
  }).addTo(map));

  // The neighbours' exact outline is only needed up close, so only then is it downloaded.
  function loadNear() {
    if (nearAsked) return;
    nearAsked = true;
    read('us-poker-map-near').then((data) => {
      if (!data) return;
      coverShape = L.polygon(data.foreign.map((ring) => [unpackLine(ring)]), {
        stroke: false, fillOpacity: 1, interactive: false, renderer: brush('pnmCoverPane'), pane: 'pnmCoverPane',
      }).addTo(map);
      nearEdge = stroke(data.near, [7, 2.8, 1.2]);
      draw();
    }).catch((error) => { nearAsked = false; console.warn('Could not load the country borders:', error); });
  }

  const ready = read('us-poker-map').then((data) => {
    if (!data) return;
    seams = stroke(data.inner, [3.5, 1]);
    edge = stroke(data.outer, [8, 3.2, 1.3]);
    cities = data.cities;
    map.attributionControl?.addAttribution('Cities &copy; <a href="https://www.geonames.org">GeoNames</a>');
    draw();
    container.dataset.mapCountry = 'ready';
  }).catch((error) => { console.warn('Could not load the country map:', error); });

  // Pins arrive, regroup and split on their own; the names step around wherever they are now.
  let settle = 0;
  const pinPane = map.getPane('markerPane');
  const pinWatch = new window.MutationObserver(() => {
    window.clearTimeout(settle);
    settle = window.setTimeout(() => { if (isLive()) drawNames(); }, 280);
  });
  if (pinPane) pinWatch.observe(pinPane, { childList: true });
  // The frame changes size with the page around it, not only with the window.
  const sizeWatch = typeof window.ResizeObserver === 'function'
    ? new window.ResizeObserver(() => { if (isLive()) map.invalidateSize({ animate: false }); }) : null;
  sizeWatch?.observe(container);
  map.on('unload', () => { pinWatch.disconnect(); sizeWatch?.disconnect(); window.clearTimeout(settle); });

  frame(view);
  draw();

  return { ready, frameNation, frameIfNational, setDay(value) { day = Boolean(value); draw(); } };
}
