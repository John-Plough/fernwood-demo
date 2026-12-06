// Nominal paved widths in meters. These are estimates where OSM has no usable width tag.
export const pavedWidths = {
  majorRoad: 11,
  residentialStreet: 8,
  alley: 3.5,
  loopTrail: 3.25,
  sidewalk: 1.4,
};

const majorRoads = new Set(['primary', 'secondary', 'tertiary', 'trunk']);
const equatorMeters = 40075016.6856;

export function streetWidth({ properties }) {
  return pavedWidths[majorRoads.has(properties.highway) ? 'majorRoad' : 'residentialStreet'];
}

export function pavementStroke(feature, fallbackMeters, worldPixels, edgeMeters = 0, maxMeters = Infinity) {
  const width = String(feature.properties.width ?? '').trim().match(/^(\d+(?:\.\d+)?)\s*(m|ft)?$/i);
  const measured = width && Number(width[1]) * (width[2]?.toLowerCase() === 'ft' ? .3048 : 1);
  const coordinates = feature.geometry.coordinates;
  const latitude = (coordinates[0][1] + coordinates.at(-1)[1]) / 2;
  // Leaflet's Web Mercator scale is pixels per world. Ground scale also depends on latitude.
  const metersPerPixel = equatorMeters * Math.cos(latitude * Math.PI / 180) / worldPixels;
  const pavedMeters = Math.min(measured > 0 ? measured : fallbackMeters, maxMeters);
  return (pavedMeters + edgeMeters) / metersPerPixel;
}
