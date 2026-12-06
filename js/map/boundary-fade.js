// Ground distance from full emphasis at the boundary to subdued context.
export const boundaryFadeMeters = 65;
export const contextFadeMeters = 240;

function falloff(distance, spread) {
  const ratio = Math.min(1, distance / spread);
  return 1 - ratio * ratio * (3 - 2 * ratio);
}

export function contextLabelOpacity(distance) {
  return Math.max(falloff(distance, boundaryFadeMeters), .6 * falloff(distance, contextFadeMeters));
}

export const fadedRoutePanes = {
  service: .38,
  sidewalks: .44,
  'road-casing': .24,
  'road-pavement': .38,
  'minor-paths': .38,
};

// Match the street-label falloff to the masked road surface in ground meters.
export function makeStreetLabelFade(L, { geometry }, contains) {
  const edges = geometry.coordinates.flatMap((ring) => {
    const projected = ring.map(([lng, lat]) => L.CRS.EPSG3857.project(L.latLng(lat, lng)));
    return projected.slice(1).map((end, index) => {
      const start = projected[index];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      return { start, dx, dy, lengthSquared: dx * dx + dy * dy };
    }).filter(({ lengthSquared }) => lengthSquared);
  });
  return ([lng, lat]) => {
    if (contains([lng, lat])) return 1;
    const point = L.CRS.EPSG3857.project(L.latLng(lat, lng));
    let nearest = Infinity;
    for (const { start, dx, dy, lengthSquared } of edges) {
      const x = point.x - start.x;
      const y = point.y - start.y;
      const t = Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared));
      nearest = Math.min(nearest, Math.hypot(x - t * dx, y - t * dy));
    }
    return contextLabelOpacity(nearest * Math.cos(lat * Math.PI / 180));
  };
}

const svgNamespace = 'http://www.w3.org/2000/svg';

function svgElement(parent, name, attributes) {
  const node = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent.append(node);
  return node;
}

function drawFeather(L, crs, rings, distance, resolution) {
  const projected = rings.map((ring) => ring.map(([lng, lat]) => crs.project(L.latLng(lat, lng))));
  const bounds = L.bounds(projected.flat());
  const center = crs.unproject(bounds.getCenter());
  const groundRatio = Math.cos(center.lat * Math.PI / 180);
  const spread = distance / groundRatio;
  const cell = resolution / groundRatio;
  const west = bounds.min.x - spread;
  const north = bounds.max.y + spread;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((bounds.getSize().x + spread * 2) / cell);
  canvas.height = Math.ceil((bounds.getSize().y + spread * 2) / cell);
  const context = canvas.getContext('2d');
  const image = context.createImageData(canvas.width, canvas.height);
  const radius = spread / cell;
  const pixels = projected.map((ring) => ring.map(({ x, y }) => [(x - west) / cell, (north - y) / cell]));

  // Accumulate a smooth falloff from each edge, then fill the interior at full opacity.
  for (const ring of pixels) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1];
      const [bx, by] = ring[i];
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSquared = dx * dx + dy * dy;
      const left = Math.max(0, Math.floor(Math.min(ax, bx) - radius));
      const right = Math.min(canvas.width - 1, Math.ceil(Math.max(ax, bx) + radius));
      const top = Math.max(0, Math.floor(Math.min(ay, by) - radius));
      const bottom = Math.min(canvas.height - 1, Math.ceil(Math.max(ay, by) + radius));
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const t = lengthSquared
            ? Math.max(0, Math.min(1, ((x + .5 - ax) * dx + (y + .5 - ay) * dy) / lengthSquared))
            : 0;
          const d = Math.hypot(x + .5 - ax - t * dx, y + .5 - ay - t * dy) / radius;
          if (d >= 1) continue;
          const offset = (y * canvas.width + x) * 4;
          image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = 255;
          image.data[offset + 3] = Math.max(image.data[offset + 3], 255 * falloff(d, 1));
        }
      }
    }
  }
  context.putImageData(image, 0, 0);
  context.beginPath();
  for (const ring of pixels) {
    context.moveTo(...ring[0]);
    for (const point of ring.slice(1)) context.lineTo(...point);
    context.closePath();
  }
  context.fillStyle = '#fff';
  context.fill('evenodd');
  return {
    url: canvas.toDataURL('image/png'),
    topLeft: crs.unproject(L.point(west, north)),
    bottomRight: crs.unproject(L.point(west + canvas.width * cell, north - canvas.height * cell)),
  };
}

export function installBoundaryFade(L, map, boundary) {
  const rings = boundary.geometry.coordinates;
  const near = drawFeather(L, map.options.crs, rings, boundaryFadeMeters, 1.5);
  const wide = drawFeather(L, map.options.crs, rings, contextFadeMeters, 4);
  const landPanes = ['green', 'woods', 'buildings'];
  const panes = [...Object.entries(fadedRoutePanes), ...landPanes.map((name) => [name, 1])];
  const masks = new WeakMap();

  function update() {
    const origin = map.getPixelOrigin();
    for (const [pane, opacity] of panes) {
      const svg = map.getPane(pane).querySelector('svg');
      if (!svg) continue;
      if (!masks.has(svg)) {
        const defs = svgElement(svg, 'defs', {});
        const id = `boundary-fade-${pane}`;
        const mask = svgElement(defs, 'mask', { id, 'mask-type': 'alpha', maskUnits: 'userSpaceOnUse' });
        const images = [{ feather: wide, node: svgElement(mask, 'image', {
          href: wide.url, opacity, preserveAspectRatio: 'none',
        }) }];
        if (opacity < 1) images.push({ feather: near, node: svgElement(mask, 'image', {
          href: near.url, preserveAspectRatio: 'none',
        }) });
        svg.querySelector('g').setAttribute('mask', `url(#${id})`);
        masks.set(svg, { mask, images });
      }
      const { mask, images } = masks.get(svg);
      const start = map.project(wide.topLeft).subtract(origin);
      const end = map.project(wide.bottomRight).subtract(origin);
      mask.setAttribute('x', start.x);
      mask.setAttribute('y', start.y);
      mask.setAttribute('width', end.x - start.x);
      mask.setAttribute('height', end.y - start.y);
      for (const { feather, node } of images) {
        const topLeft = map.project(feather.topLeft).subtract(origin);
        const bottomRight = map.project(feather.bottomRight).subtract(origin);
        node.setAttribute('x', topLeft.x);
        node.setAttribute('y', topLeft.y);
        node.setAttribute('width', bottomRight.x - topLeft.x);
        node.setAttribute('height', bottomRight.y - topLeft.y);
      }
    }
  }

  // The SVG's paths and the mask image use the same Leaflet layer coordinates.
  map.on('viewreset zoomend moveend overlayadd', update);
  update();
}
