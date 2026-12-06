import { canopies, washes } from './watercolor-placement.js';

export const buildingColors = ['#cc9d83', '#d6b578', '#a9b891', '#a9bdc0', '#c9ac92'];

const asset = (name) => new URL(`../../assets/illustrations/watercolor/${name}.png`, import.meta.url).href;
const svgNamespace = 'http://www.w3.org/2000/svg';

function addSvg(parent, tag, attributes) {
  const element = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  parent.append(element);
  return element;
}

// Each pane shares a few raster-backed paints. Footprints retain their original SVG paths.
export function installPigment(map) {
  const paints = {
    water: [['lake', '#a8c4cd', 320, 1]],
    woods: [['woods', '#aebe92', 150, 1]],
    green: [['green', '#cbd3a3', 180, .85]],
    buildings: buildingColors.map((color, index) => [`building-${index}`, color, 26, 1]),
  };
  for (const [pane, patterns] of Object.entries(paints)) {
    const svg = map.getPane(pane).querySelector('svg');
    if (!svg) continue;
    const defs = addSvg(svg, 'defs', {});
    for (const [name, color, size, opacity] of patterns) {
      const pattern = addSvg(defs, 'pattern', {
        id: `watercolor-${name}`, patternUnits: 'userSpaceOnUse', width: size, height: size,
      });
      addSvg(pattern, 'rect', { width: size, height: size, fill: color });
      addSvg(pattern, 'image', {
        href: asset('pigment'), width: size, height: size, opacity,
      });
    }
  }
}

export function drawDecoration(L, map) {
  const set = (name, order, placements, files, opacity) => {
    const pane = map.createPane(name);
    pane.style.zIndex = order;
    pane.style.pointerEvents = 'none';
    return L.layerGroup(placements.map(([lng, lat, width, height = width], index) => {
      const dy = height / (2 * 111000);
      const dx = width / (2 * 111000 * Math.cos(lat * Math.PI / 180));
      return L.imageOverlay(asset(files[index % files.length]), [
        [lat - dy, lng - dx],
        [lat + dy, lng + dx],
      ], { pane: name, opacity, interactive: false, alt: '' });
    }));
  };
  set('garden-washes', 409, washes, ['wash-1', 'wash-2'], .85).addTo(map);
  set('garden-canopies', 413, canopies, ['canopy-1', 'canopy-2', 'canopy-3'], .89).addTo(map);
}
