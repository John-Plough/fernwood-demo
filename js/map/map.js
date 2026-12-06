import { installHouseholdSearch } from '../profiles/household-search.js';
import { createHouseholdProfiles } from '../profiles/household-profiles.js';
import { drawGeography, groupGeography, prepareRoutes } from './geography.js';
import { drawLabels, HOUSE_NUMBER_MIN_ZOOM } from './labels.js';

import { makeBoundary } from './boundary.js';
import { installNavigation } from './navigation.js';
import { installBoundaryFade, makeStreetLabelFade } from './boundary-fade.js';
import { loadDemoHouseholds } from './participation.js';
import { drawDecoration, installPigment } from './watercolor.js';

const status = document.querySelector('#map-status');

async function start() {
  if (!window.L) throw new Error('Leaflet could not load. Check your internet connection and reload.');
  async function loadGeoJSON(filename) {
    const response = await fetch(new URL(`../../data/geography/${filename}`, import.meta.url));
    if (!response.ok) throw new Error(`Could not load ${filename}.`);
    return response.json();
  }
  const [{ features }, boundaryFeature, focusFeature, participants] = await Promise.all([
    loadGeoJSON('neighborhood.geojson'),
    loadGeoJSON('fernwood-boundary.geojson'),
    loadGeoJSON('fernwood-boundary.geojson'),
    loadDemoHouseholds(window.location.search),
  ]);
  const boundary = makeBoundary(boundaryFeature);
  const visualFocus = makeBoundary(focusFeature);
  const L = window.L;
  const map = L.map('map', {
    minZoom: 0,
    maxBoundsViscosity: 1,
    maxZoom: 21,
    zoomSnap: .25,
    zoomAnimation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  map.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>');

  const profiles = createHouseholdProfiles(L, map, document.querySelector('#household-profile'));
  const groups = groupGeography(features);
  const coreBuildings = new Set(groups.buildings.filter(boundary.coreBuilding));
  const labelRoutes = prepareRoutes(groups, visualFocus);
  const boundaryPane = map.createPane('review-boundary');
  boundaryPane.id = 'fernwood-boundary-overlay';
  boundaryPane.style.zIndex = 590;
  const outline = L.geoJSON(boundaryFeature, {
    pane: 'review-boundary',
    interactive: false,
    style: { fill: false, color: '#a12d66', weight: 2.5, dashArray: '7 5' },
  });
  const layers = [
    ...drawGeography(L, map, groups, visualFocus, coreBuildings, participants, profiles.bind),
    ...drawLabels(L, map, features, { ...groups, ...labelRoutes }, coreBuildings, boundary, makeStreetLabelFade(L, focusFeature, visualFocus.contains)),
  ];
  for (const { layer, hidden } of layers) {
    if (!hidden) layer.addTo(map);
  }
  const boundaryButton = document.querySelector('#toggle-boundary');
  boundaryButton.addEventListener('click', () => {
    const show = !map.hasLayer(outline);
    if (show) outline.addTo(map);
    else outline.remove();
    boundaryButton.textContent = show ? 'Hide boundary' : 'Show boundary';
    boundaryButton.setAttribute('aria-expanded', String(show));
  });
  installHouseholdSearch(document.querySelector('#household-search'), profiles.records(), profiles.navigate);

  function resetView() {
    map.fitBounds(visualFocus.viewBounds, {
      paddingTopLeft: [16, 54],
      paddingBottomRight: [16, 24],
      maxZoom: HOUSE_NUMBER_MIN_ZOOM - map.options.zoomSnap,
      animate: false,
    });
  }
  document.querySelector('#reset-view').addEventListener('click', resetView);
  drawDecoration(L, map);
  document.querySelector('#demo-suffix').hidden = !participants.size;
  document.querySelector('#household-hint').hidden = !participants.size;
  resetView();
  installNavigation(L, map, visualFocus.viewBounds, groups.water.find(({ properties }) => properties.name === 'Boardman Lake'));
  installPigment(map);
  installBoundaryFade(L, map, focusFeature);
  document.querySelector('.map-tools').hidden = false;
  status.hidden = true;
}

start().catch((error) => {
  status.textContent = error.message;
  console.error(error);
});
