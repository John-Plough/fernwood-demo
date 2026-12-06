// Keep overview navigation independent of the participation boundary and reset view.
const overviewMargin = 30;
const panMargin = 26;
const westCenteringMargin = 24;

export function installNavigation(L, map, focusBounds, lake) {
  const focus = L.latLngBounds(focusBounds);
  const overview = L.latLngBounds(focus);
  if (lake) overview.extend(L.geoJSON(lake).getBounds());

  function updatePanBounds() {
    const floor = map.getMinZoom();
    const northwest = map.project(overview.getNorthWest(), floor).subtract([panMargin, panMargin]);
    const southeast = map.project(overview.getSouthEast(), floor).add([panMargin, panMargin]);
    const west = map.unproject(northwest, floor);
    const zoom = map.getZoom();

    // Keep a viewport's western half available for context at every
    // exploration zoom. Retain the centered lake overview at the zoom floor.
    if (zoom > floor) {
      const edge = map.project(focus.getNorthWest(), zoom);
      edge.x -= map.getSize().x / 2 + westCenteringMargin;
      west.lng = Math.min(west.lng, map.unproject(edge, zoom).lng);
    }
    map.setMaxBounds(L.latLngBounds(west, map.unproject(southeast, floor)));
  }

  function updateLimits() {
    const wasZoomedOut = map.getZoom() === map.getMinZoom();
    const available = map.getSize().subtract([overviewMargin * 2, overviewMargin * 2]);
    const extentAtZero = map.project(overview.getSouthEast(), 0).subtract(map.project(overview.getNorthWest(), 0));
    const scale = Math.max(1, Math.min(available.x / extentAtZero.x, available.y / extentAtZero.y));
    const snap = map.options.zoomSnap;
    const zoom = Math.floor(map.getScaleZoom(scale, 0) / snap) * snap;
    map.setMinZoom(zoom);
    updatePanBounds();

    if (wasZoomedOut) {
      const northwest = map.project(overview.getNorthWest(), zoom);
      const southeast = map.project(overview.getSouthEast(), zoom);
      map.setView(map.unproject(northwest.add(southeast).divideBy(2), zoom), zoom, { animate: false });
    }
  }

  map.on('resize', updateLimits);
  map.on('zoomend', updatePanBounds);
  updateLimits();
}
