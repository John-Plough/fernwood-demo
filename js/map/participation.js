export const participationOutline = {
  minWidth: 1.8,
  maxWidth: 3.2,
  widthAtZoom17: 2.4,
  pixelsPerZoom: .3,
  darkness: .52,
};

export function participationWidth(zoom) {
  const { minWidth, maxWidth, widthAtZoom17, pixelsPerZoom } = participationOutline;
  return Math.max(minWidth, Math.min(maxWidth, widthAtZoom17 + (zoom - 17) * pixelsPerZoom));
}

export function participationStroke(fillColor) {
  // Scaling all RGB channels equally darkens the pigment while preserving its hue.
  const scale = 1 - participationOutline.darkness;
  const rgb = fillColor.slice(1).match(/../g).map((channel) =>
    Math.round(Number.parseInt(channel, 16) * scale).toString(16).padStart(2, '0'));
  return `#${rgb.join('')}`;
}

export async function loadDemoHouseholds(search) {
  if (new URLSearchParams(search).get('demo') !== '1') return new Map();

  try {
    const response = await fetch(new URL('../../data/demo/households.json', import.meta.url));
    // The demonstration file can be removed independently of the base map.
    if (response.status === 404) return new Map();
    if (!response.ok) throw new Error(`Demonstration households returned HTTP ${response.status}.`);
    const households = await response.json();
    const byBuilding = new Map(households.map((household) => [household.buildingId, household]));
    return byBuilding;
  } catch (error) {
    console.warn('Could not load demonstration households.', error);
    return new Map();
  }
}
