import { streetLabelAxes } from '../../data/geography/street-label-axes.js';
import { lakeLabelAnchor } from './lake-label.js';
import { streetLabelText } from './street-label-text.js';
import { addressKey } from './building-properties.js';
import { landmarks } from '../../data/geography/landmarks.js';
const verifiedSharedAddresses = {};

// Leaflet zoom at which addresses start to fit comfortably at block scale.
export const HOUSE_NUMBER_MIN_ZOOM = 17.25;

// Keep short street runs from picking up extra labels as their text gets narrower.
const STREET_REPEAT_DISTANCE = 340;

function scanline(rings, latitude) {
  const crossings = [];
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [x1, y1] = ring[i - 1];
      const [x2, y2] = ring[i];
      if ((y1 > latitude) !== (y2 > latitude)) {
        crossings.push(x1 + (x2 - x1) * (latitude - y1) / (y2 - y1));
      }
    }
  }
  return crossings.sort((a, b) => a - b);
}

function contains(rings, [longitude, latitude]) {
  const crossings = scanline(rings, latitude);
  for (let i = 0; i < crossings.length; i += 2) {
    if (longitude > crossings[i] && longitude < crossings[i + 1]) return true;
  }
  return false;
}

function interiorPoint(rings) {
  const latitudes = rings.flatMap((ring) => ring.map((point) => point[1])).sort((a, b) => a - b);
  const middle = (latitudes[0] + latitudes.at(-1)) / 2;
  let widest = 0;
  let point;

  // Prefer the middle of the footprint. Try between vertices if that cut is empty.
  for (const latitude of [middle, ...latitudes.slice(1).map((y, i) => (y + latitudes[i]) / 2)]) {
    const crossings = scanline(rings, latitude);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const width = crossings[i + 1] - crossings[i];
      if (width > widest) {
        widest = width;
        point = [(crossings[i] + crossings[i + 1]) / 2, latitude];
      }
    }
    if (point) return point;
  }
}

export function houseLabels(features, buildings) {
  const polygons = buildings.filter(({ geometry }) => geometry.type === 'Polygon');
  const addressed = new Map();
  const pointMatches = new Map();

  function record(index, key, building, tags) {
    if (!index.has(key)) index.set(key, new Map());
    index.get(key).set(building, tags['addr:housenumber'].trim());
  }

  for (const building of polygons) {
    const key = addressKey(building.properties);
    if (key) record(addressed, key, building, building.properties);
  }

  for (const { geometry, properties } of features) {
    const key = addressKey(properties);
    if (geometry.type !== 'Point' || !key) continue;
    const matches = polygons.filter((building) => contains(building.geometry.coordinates, geometry.coordinates));
    if (matches.length !== 1) continue;
    const [building] = matches;
    if (!building.properties['addr:housenumber'] || addressKey(building.properties) === key) {
      record(pointMatches, key, building, properties);
    }
  }

  const candidates = [];
  for (const key of new Set([...addressed.keys(), ...pointMatches.keys()])) {
    const direct = addressed.get(key);
    const points = pointMatches.get(key);
    // An agreeing point can disambiguate duplicate address tags on footprints.
    const confirmed = [...(points ?? [])].filter(([building]) => direct?.has(building));
    const matches = direct?.size > 1 && confirmed.length === 1 ? confirmed : [...(direct ?? points)];
    if (matches.length !== 1) continue;
    const [[building, text]] = matches;
    const point = interiorPoint(building.geometry.coordinates);
    if (point) candidates.push({ building, text, point });
  }

  const byBuilding = new Map();
  for (const candidate of candidates) {
    if (!byBuilding.has(candidate.building)) byBuilding.set(candidate.building, []);
    byBuilding.get(candidate.building).push(candidate);
  }
  return [...byBuilding.values()].flatMap((matches) => {
    const [first] = matches;
    if (matches.length === 1) return matches;
    // A shared footprint gets one compact label only when every number was reviewed.
    const expected = verifiedSharedAddresses[first.building.id ?? first.building.properties['@id']];
    const observed = new Set(matches.map(({ text }) => text));
    if (expected?.length === matches.length && expected.every((text) => observed.has(text))) {
      return [{ ...first, text: expected.join(' / ') }];
    }
    return [];
  });
}

function lineLabels(L, lines, axes = new Map()) {
  const candidates = [];
  for (const feature of lines) {
    const { geometry, properties, core } = feature;
    if (!properties.name || geometry.type !== 'LineString') continue;
    const guide = axes.get(properties.name);
    const coordinates = geometry.coordinates.map(([lng, lat]) => L.CRS.EPSG3857.project(L.latLng(lat, lng)));
    for (let i = 1; i < coordinates.length; i++) {
      const start = coordinates[i - 1];
      const end = coordinates[i];
      const length = start.distanceTo(end);
      if (!length) continue;
      const position = L.CRS.EPSG3857.unproject(start.add(end).divideBy(2));
      let angle = Math.atan2(start.y - end.y, end.x - start.x) * 180 / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;
      const label = { text: properties.name, point: [position.lng, position.lat], length, angle, context: !core };
      candidates.push(label);

      if (!guide) continue;
      const { axis, coordinate } = guide;
      const from = geometry.coordinates[i - 1][axis];
      const to = geometry.coordinates[i][axis];
      if (from === to || coordinate < Math.min(from, to) || coordinate > Math.max(from, to)) continue;

      // Intersect the guide with the projected road so the marker sits on its rendered centerline.
      const target = L.CRS.EPSG3857.project(axis === 0 ? L.latLng(0, coordinate) : L.latLng(coordinate, 0));
      const key = axis === 0 ? 'x' : 'y';
      const ratio = (target[key] - start[key]) / (end[key] - start[key]);
      const anchor = L.CRS.EPSG3857.unproject(start.add(end.subtract(start).multiplyBy(ratio)));
      candidates.push({ ...label, point: [anchor.lng, anchor.lat], aligned: true });
    }
  }
  return candidates.sort((a, b) => Number(a.context) - Number(b.context) || b.length - a.length);
}

function landmarkLabels(L, features, lines, boundary) {
  const byId = new Map(features.map((feature) => [feature.id ?? feature.properties['@id'], feature]));
  return landmarks.flatMap(({ text, featureId, point, lines: textLines, water, anchorLatitude, replaceAddress, routeName, minZoom }) => {
    if (routeName) {
      return lineLabels(L, lines.filter(({ properties }) => properties.name === routeName))
        .sort((a, b) => Number(boundary.contains(b.point)) - Number(boundary.contains(a.point)))
        .map((candidate) => ({ ...candidate, text, minZoom }));
    }

    const feature = byId.get(featureId);
    if (!feature) return [];
    const anchor = point ?? interiorPoint(feature.geometry.coordinates);
    if (!anchor) return [];
    return [{ text, textLines, point: anchor, water, anchorLatitude, minZoom,
      waterRings: water ? feature.geometry.coordinates : undefined,
      building: replaceAddress ? feature : undefined }];
  });
}

function makeLabels(L, map, kind, candidates) {
  const paneName = `${kind}-labels`;
  const pane = map.createPane(paneName);
  pane.style.zIndex = { street: 620, landmark: 615, house: 610 }[kind];
  pane.style.pointerEvents = 'none';
  return candidates.map((candidate) => {
    const { text, point, angle, context, water, textLines } = candidate;
    const span = document.createElement('span');
    span.textContent = text;
    if (textLines) {
      span.classList.add('map-label-lines');
      span.replaceChildren(textLines[0], document.createElement('br'), textLines[1]);
    }
    if (candidate.opacity !== undefined) span.style.opacity = candidate.opacity;
    if (angle !== undefined) span.style.setProperty('--angle', `${angle}deg`);
    const marker = L.marker([point[1], point[0]], {
      pane: paneName,
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ html: span, className: `map-label map-label--${kind}${context ? ' map-label--context' : ''}${water ? ' map-label--water' : ''}`, iconSize: [0, 0] }),
    });
    return { ...candidate, marker, span };
  });
}

export function drawLabels(L, map, features, groups, coreBuildings, boundary, streetFade) {
  const lines = [...groups.streets, ...groups.paths];
  const landmarkRoutes = new Set(landmarks.map(({ routeName }) => routeName).filter(Boolean));
  const axes = new Map(streetLabelAxes.flatMap((guide) => guide.streets.map((name) => [name, guide])));
  const streetCandidates = lineLabels(L, lines.filter(({ properties }) => !landmarkRoutes.has(properties.name)), axes)
    .map((label) => ({
      ...label,
      streetName: label.text,
      text: streetLabelText(label.text),
      opacity: label.context ? streetFade(label.point) : 1,
    }))
    .filter(({ opacity }) => opacity >= .32);
  const streets = makeLabels(L, map, 'street', streetCandidates);
  const places = makeLabels(L, map, 'landmark', landmarkLabels(L, features, lines, boundary));
  const houses = makeLabels(L, map, 'house', houseLabels(features, groups.buildings).filter(({ building }) => coreBuildings.has(building)));
  const streetLayer = L.layerGroup();
  const lakeLayer = L.layerGroup();
  const placeLayer = L.layerGroup();
  const landmarkLayer = L.layerGroup([lakeLayer, placeLayer]);
  const houseLayer = L.layerGroup().addTo(map);
  const housePane = map.getPane('house-labels');
  housePane.setAttribute('aria-hidden', 'true');

  // Measure the actual font once, then lay out visible labels using map pixels.
  const context = document.createElement('canvas').getContext('2d');
  const style = getComputedStyle(document.documentElement);
  const family = style.getPropertyValue('--map-sans').trim();
  const labelFont = `650 11px ${family}`;
  const landmarkFamily = style.getPropertyValue('--landmark-serif').trim();
  const widths = new Map();
  for (const [labels, font] of [[streets, labelFont], [houses, labelFont], [places, `italic 600 13px ${landmarkFamily}`]]) {
    context.font = font;
    for (const label of labels) {
      widths.set(label, Math.max(...(label.textLines ?? [label.text]).map((line) => context.measureText(line).width)));
    }
  }
  const alignedStreets = streets.filter(({ aligned }) => aligned);
  const coreStreets = streets.filter(({ aligned, context }) => !aligned && !context);
  const contextStreets = streets.filter(({ aligned, context }) => !aligned && context);

  const lakeLabels = places.filter(({ water }) => water);
  const siteLabels = places.filter(({ water, length }) => !water && !length);
  const trailLabels = places.filter(({ length }) => length);

  function layout() {
    const size = map.getSize();
    const zoom = map.getZoom();
    const showHouses = zoom >= HOUSE_NUMBER_MIN_ZOOM;
    const metersPerPixel = 40075016.6856 / map.options.crs.scale(zoom);
    const occupied = [];
    const repeats = new Map();
    const placedAlignedStreets = new Set();
    const shownLandmarks = new Set();
    const replacedAddresses = new Set();
    streetLayer.clearLayers();
    placeLayer.clearLayers();
    // Keep the outgoing labels in place until the pane has faded out.
    if (showHouses) houseLayer.clearLayers();
    housePane.classList.toggle('house-labels-visible', showHouses);
    housePane.setAttribute('aria-hidden', String(!showHouses));
    for (const [items, layer] of [[lakeLabels, lakeLayer], [siteLabels, placeLayer],
      [alignedStreets, streetLayer], [coreStreets, streetLayer], [trailLabels, placeLayer],
      [houses, houseLayer], [contextStreets, streetLayer]]) {
      const isStreet = layer === streetLayer;
      const isLandmark = layer === lakeLayer || layer === placeLayer;
      const isHouse = layer === houseLayer;
      if (!map.hasLayer(layer) || (isHouse && !showHouses)) continue;
      for (const label of items) {
        const { marker, text, span, length, minZoom, building } = label;
        if (isLandmark && (zoom < (minZoom ?? 0) || shownLandmarks.has(text))) continue;
        if (isHouse && replacedAddresses.has(building)) continue;
        const houseSpacing = zoom < 16.5 ? 6 : 3;
        const width = widths.get(label) + (isHouse ? houseSpacing : 6);
        const height = label.textLines ? 30 : isLandmark ? 17 : isHouse && zoom >= 16.5 ? 13 : 15;
        if (label.water) {
          const previous = lakeLayer.hasLayer(marker) ? marker.getLatLng() : undefined;
          const anchor = lakeLabelAnchor(map, label.waterRings, label.anchorLatitude, width, height, previous);
          if (!anchor) {
            lakeLayer.removeLayer(marker);
            continue;
          }
          if (anchor !== previous) marker.setLatLng(anchor);
        }
        const point = map.latLngToContainerPoint(marker.getLatLng());
        if (length && !label.aligned && length / metersPerPixel < 12) continue;
        const angle = parseFloat(span.style.getPropertyValue('--angle') || '0') * Math.PI / 180;
        const dx = (width * Math.abs(Math.cos(angle)) + height * Math.abs(Math.sin(angle))) / 2;
        const dy = (width * Math.abs(Math.sin(angle)) + height * Math.abs(Math.cos(angle))) / 2;
        const bounds = L.bounds([point.x - dx, point.y - dy], [point.x + dx, point.y + dy]);
        if (bounds.min.x < 3 || bounds.max.x > size.x - 3 || bounds.min.y < 3 || bounds.max.y > size.y - 3) continue;
        if (occupied.some((other) => other.intersects(bounds))) continue;
        if (isStreet) {
          if (placedAlignedStreets.has(label.streetName)) continue;
          if (!repeats.has(label.streetName)) repeats.set(label.streetName, []);
          const placements = repeats.get(label.streetName);
          if (placements.some((other) => other.distanceTo(point) < STREET_REPEAT_DISTANCE)) continue;
          placements.push(point);
          if (label.aligned) placedAlignedStreets.add(label.streetName);
        }
        if (isLandmark) {
          shownLandmarks.add(text);
          if (building) replacedAddresses.add(building);
        }
        occupied.push(bounds);
        layer.addLayer(marker);
      }
    }
  }

  let frame;
  function scheduleLayout() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(layout);
  }
  map.on('moveend resize overlayadd overlayremove', scheduleLayout);
  return [
    { name: 'Street labels', layer: streetLayer },
    { name: 'Landmarks', layer: landmarkLayer },
  ];
}
