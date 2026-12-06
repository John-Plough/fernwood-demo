import { participationStroke, participationWidth } from './participation.js';
import { buildingColors } from './watercolor.js';
import { applyBuildingColorOverrides } from './building-color-overrides.js';
import { matchAccessoryBuildings } from './building-properties.js';
import { pavedWidths, pavementStroke, streetWidth } from './surface-widths.js';

const streetTypes = new Set(['residential', 'secondary', 'tertiary', 'unclassified']);
const pedestrianTypes = new Set(['footway', 'path', 'steps', 'cycleway', 'pedestrian']);
const unpavedSurfaces = new Set(['unpaved', 'gravel', 'fine_gravel', 'compacted', 'dirt', 'earth', 'ground', 'grass', 'sand']);

export function isLoopTrail({ properties }) {
  return properties.name === 'Boardman Lake Loop Trail';
}

export const layerDefinitions = [
  { key: 'water', name: 'Water', style: { color: '#829fa6', fillColor: '#a8c4cd', className: 'paint-lake' } },
  { key: 'green', name: 'Other green spaces', style: { color: '#acb68b', fillColor: '#cbd3a3', className: 'paint-green' } },
  { key: 'woods', name: 'Wooded areas', style: { color: '#9aab81', fillColor: '#aebe92', className: 'paint-woods' } },
  { key: 'service', name: 'Other service roads', style: { color: '#9c907b', weight: 2.2 }, hidden: true },
  { key: 'streets', name: 'Streets' },
  { key: 'alleys', name: 'Alleys' },
  { key: 'paths', name: 'Sidewalks and paths', style: { color: '#657d58', weight: 1.6, dashArray: '3 3' } },
  { key: 'buildings', name: 'Building footprints', style: { color: '#826e58', weight: .8, lineJoin: 'round' } },
];

export function groupGeography(features) {
  const groups = Object.fromEntries(layerDefinitions.map(({ key }) => [key, []]));
  for (const feature of features) {
    if (feature.geometry.type === 'Point') continue;
    const tags = feature.properties;
    if (tags.building) groups.buildings.push(feature);
    if (tags.natural === 'water' || tags.waterway) groups.water.push(feature);
    if (tags.natural === 'wood') groups.woods.push(feature);
    if (tags.landuse === 'grass' || tags.leisure === 'golf_course' || tags.leisure === 'park') {
      groups.green.push(feature);
    }
    if (streetTypes.has(tags.highway)) groups.streets.push(feature);
    if (pedestrianTypes.has(tags.highway)) groups.paths.push(feature);
    if (tags.highway === 'service') {
      groups[tags.service === 'alley' ? 'alleys' : 'service'].push(feature);
    }
  }
  return groups;
}

export function prepareRoutes(groups, boundary) {
  const trailEnds = new Set(groups.paths.filter(isLoopTrail).flatMap(({ geometry }) =>
    [geometry.coordinates[0].join(','), geometry.coordinates.at(-1).join(',')]
  ));
  groups.paths = groups.paths.map((feature) => {
    const { coordinates } = feature.geometry;
    const loopTrailCrossing = feature.properties.footway === 'crossing' &&
      trailEnds.has(coordinates[0].join(',')) && trailEnds.has(coordinates.at(-1).join(','));
    return loopTrailCrossing ? { ...feature, loopTrailCrossing } : feature;
  });
  // Only label candidates are split for prioritization. Stroke the original centerlines continuously.
  return Object.fromEntries(['streets', 'paths'].map((key) => [
    key,
    groups[key].flatMap((feature) => {
      if (isLoopTrail(feature)) return [{ ...feature, core: true }];
      return boundary.splitLine(feature.geometry.coordinates).map(({ core, coordinates }) => ({
        ...feature, core, geometry: { type: 'LineString', coordinates },
      }));
    }),
  ]));
}

export function drawGeography(L, map, groups, boundary, coreBuildings, participants, bindHousehold) {
  const propertyMatches = matchAccessoryBuildings(groups.buildings, [...groups.streets, ...groups.alleys]);
  applyBuildingColorOverrides(propertyMatches, new Map(groups.buildings.map((building) => [buildingId(building), building])));
  const scaledSurfaces = [];
  const participationPaths = [];
  const mapZoom = () => map.getZoom() ?? map.options.minZoom;
  map.on('load zoomend', () => {
    for (const [layer, style] of scaledSurfaces) layer.setStyle(style);
    for (const path of participationPaths) {
      const weight = participationWidth(mapZoom());
      path.setStyle({ weight });
      path.getElement()?.style.setProperty('--household-stroke-width', `${weight}px`);
    }
  });

  // Shared pavement and casing panes hide internal edges wherever road surfaces meet.
  const casingPane = map.createPane('road-casing');
  casingPane.style.zIndex = 415;
  casingPane.style.opacity = .67;
  map.createPane('road-pavement').style.zIndex = 418;
  map.createPane('minor-paths').style.zIndex = 419;
  const roadPaneOrder = { paths: 420, buildings: 421 };
  return layerDefinitions.map((definition, index) => {
    const { key, style } = definition;
    const pane = map.createPane(key);
    pane.style.zIndex = roadPaneOrder[key] ?? 410 + index;
    const draw = (paint, features = groups[key], paneName = key) =>
      L.geoJSON(features, { pane: paneName, interactive: false, style: paint });
    function drawPavement(features, widthMeters, paint, { edgeMeters = 0, paneName = key, maxMeters } = {}) {
      const scaled = (feature) => ({
        ...paint(feature),
        weight: pavementStroke(feature, widthMeters(feature), map.options.crs.scale(mapZoom()), edgeMeters, maxMeters),
      });
      const layer = draw(scaled, features, paneName);
      scaledSurfaces.push([layer, scaled]);
      return layer;
    }
    function isContext(feature) {
      if (key === 'buildings') return !coreBuildings.has(feature);
      if (key === 'woods' || key === 'green') {
        return !feature.geometry.coordinates[0].some(boundary.contains);
      }
      return feature.core === false;
    }
    if (key === 'paths') {
      const sidewalkPane = 'sidewalks';
      map.createPane(sidewalkPane).style.zIndex = 413;
      const [trail, sidewalks, crossings, minorPaths] = [[], [], [], []];
      for (const feature of groups.paths) {
        const { footway, surface } = feature.properties;
        if (isLoopTrail(feature) || feature.loopTrailCrossing) trail.push(feature);
        else if (footway === 'sidewalk' && !unpavedSurfaces.has(surface)) sidewalks.push(feature);
        else if (footway === 'crossing') crossings.push(feature);
        else minorPaths.push(feature);
      }
      const sidewalkWidth = () => pavedWidths.sidewalk;
      const trailWidth = () => pavedWidths.loopTrail;
      const sidewalkOpacity = () => .62 + .38 * Math.max(0, Math.min(1, (mapZoom() - 16) / 3));
      return { ...definition, layer: L.layerGroup([
        draw({ ...style, opacity: .73 }, minorPaths, 'minor-paths'),
        // Keep the mapped crossing geometry, letting road paint cover ordinary crossings.
        draw({ color: '#92999a', weight: .9, opacity: .24 },
          crossings, sidewalkPane),
        drawPavement(sidewalks, sidewalkWidth, () => ({
          color: '#92999a', opacity: .50 * sidewalkOpacity(),
          className: 'sidewalk-edge',
        }), { edgeMeters: .45, paneName: sidewalkPane }),
        drawPavement(sidewalks, sidewalkWidth, () => ({
          color: '#c8cdce', opacity: .94 * sidewalkOpacity(),
          className: 'sidewalk-concrete',
        }), { paneName: sidewalkPane }),
        // Stack a pale shoulder, muted edge, and solid paved center above the roads and minor paths.
        drawPavement(trail, trailWidth, () => ({ color: '#f5e9c9', opacity: .78 }), { edgeMeters: 1.8 }),
        drawPavement(trail, trailWidth, () => ({ color: '#777d63', opacity: .9 }), { edgeMeters: .8 }),
        drawPavement(trail, trailWidth, (feature) => ({
          color: feature.loopTrailCrossing ? '#ead9b2' : '#d0c2a0',
          opacity: 1, className: 'loop-trail-paving',
        })),
      ]) };
    }
    if (key === 'streets' || key === 'alleys') {
      const alley = key === 'alleys';
      const width = alley ? () => pavedWidths.alley : streetWidth;
      const maxMeters = alley ? pavedWidths.residentialStreet * .65 : undefined;
      const casing = () => ({ color: '#b39b73', opacity: 1 });
      const pavement = () => ({ color: '#fff5db', opacity: 1 });
      const edgeMeters = alley ? .7 : 1.2;
      return { ...definition, layer: L.layerGroup([
        drawPavement(groups[key], width, casing, { edgeMeters, maxMeters, paneName: 'road-casing' }),
        drawPavement(groups[key], width, pavement, { maxMeters, paneName: 'road-pavement' }),
      ]) };
    }
    const layer = draw((feature) => {
      const context = isContext(feature);
      const paint = { weight: 1, ...style, opacity: context ? .28 : .73, fillOpacity: context ? .29 : .91 };
      if (key === 'buildings') {
        const main = propertyMatches.get(feature);
        const colorSource = main ?? feature;
        const id = buildingId(colorSource);
        const index = buildingColorIndex(colorSource);
        Object.assign(paint, { className: `paint-building-${index}`, fillColor: buildingColors[index] });
        if (main) {
          paint.fillOpacity *= .79;
          paint.opacity *= .72;
        } else if (!context && participants.has(id)) {
          paint.className += ' participating-building';
          paint.color = participationStroke(paint.fillColor);
          paint.weight = participationWidth(mapZoom());
          paint.opacity = .98;
        }
      }
      return paint;
    });
    if (key === 'buildings') {
      layer.eachLayer((path) => {
        if (!path.options.className?.endsWith(' participating-building')) return;
        participationPaths.push(path);
        bindHousehold(path, participants.get(buildingId(path.feature)));
        path.on('add', () => path.getElement().style.setProperty('--household-stroke-width', `${path.options.weight}px`));
      });
    }
    if (key === 'water') {
      const shoreline = draw({ fill: false, color: '#9bb5b5', weight: 7, opacity: .33 });
      return { ...definition, layer: L.layerGroup([shoreline, layer]) };
    }
    return { ...definition, layer };
  });
}

function buildingId(feature) {
  return feature.id ?? feature.properties['@id'];
}

function buildingColorIndex(feature) {
  const index = [...buildingId(feature)].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  return index % buildingColors.length;
}
