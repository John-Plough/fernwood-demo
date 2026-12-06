// Work in projected map pixels so the footprint matches the rendered lake and label.
const clearance = 6;
const positionTolerance = 5;

function waterSpans(edges, y) {
  const cuts = [];
  for (const { x1, y1, x2, y2 } of edges) {
    if ((y1 > y) !== (y2 > y)) cuts.push(x1 + (x2 - x1) * (y - y1) / (y2 - y1));
  }
  cuts.sort((a, b) => a - b);
  const spans = [];
  for (let i = 0; i < cuts.length; i += 2) spans.push([cuts[i], cuts[i + 1]]);
  return spans;
}

// Any shoreline edge in the label's vertical band rules out the horizontal
// positions where the padded rectangle would touch it, including ring holes.
function clearLabelSpans(spans, edges, y, halfWidth, halfHeight) {
  const top = y - halfHeight;
  const bottom = y + halfHeight;
  let available = spans.map(([left, right]) => [left + halfWidth, right - halfWidth])
    .filter(([left, right]) => left <= right);
  for (const { x1, y1, x2, y2 } of edges) {
    if (!available.length) break;
    if (Math.max(y1, y2) < top || Math.min(y1, y2) > bottom) continue;
    const clamp = (t) => Math.max(0, Math.min(1, t));
    const a = y1 === y2 ? x1 : x1 + (x2 - x1) * clamp((top - y1) / (y2 - y1));
    const b = y1 === y2 ? x2 : x1 + (x2 - x1) * clamp((bottom - y1) / (y2 - y1));
    const low = Math.min(a, b) - halfWidth;
    const high = Math.max(a, b) + halfWidth;
    available = available.flatMap(([left, right]) => {
      if (high <= left || low >= right) return [[left, right]];
      const remaining = [];
      if (left < low) remaining.push([left, low]);
      if (right > high) remaining.push([high, right]);
      return remaining;
    });
  }
  return available;
}

export function lakeLabelAnchor(map, rings, latitude, width, height, previous) {
  const size = map.getSize();
  const origin = map.containerPointToLayerPoint([0, 0]).add(map.getPixelOrigin());
  const y = map.project([latitude, 0]).y - origin.y;
  const halfWidth = width / 2 + clearance;
  const halfHeight = height / 2 + clearance;
  if (y < halfHeight || y > size.y - halfHeight) return undefined;

  let fullLakeVisible = true;
  const edges = rings.flatMap((ring) => {
    const pixels = ring.map(([lng, lat]) => map.project([lat, lng]).subtract(origin));
    fullLakeVisible &&= pixels.every(({ x, y }) => x >= 0 && x <= size.x && y >= 0 && y <= size.y);
    return pixels.slice(1).map(({ x: x2, y: y2 }, i) => ({ x1: pixels[i].x, y1: pixels[i].y, x2, y2 }));
  });
  const visibleSpans = waterSpans(edges, y)
    .map(([left, right]) => [Math.max(0, left), Math.min(size.x, right)])
    .filter(([left, right]) => right - left >= 2 * halfWidth)
    .sort(([leftA, rightA], [leftB, rightB]) => (rightB - leftB) - (rightA - leftA));

  for (const span of visibleSpans) {
    const available = clearLabelSpans([span], edges, y, halfWidth, halfHeight);
    if (!available.length) continue;
    const [left, right] = span;
    // Favor the Fernwood side of a partial view while keeping the label over visible water.
    const target = left + (right - left) * (fullLakeVisible ? .5 : .42);
    let best = available[0][0];
    for (const [start, end] of available) {
      const x = Math.max(start, Math.min(end, target));
      if (Math.abs(x - target) < Math.abs(best - target)) best = x;
    }

    if (previous && !fullLakeVisible) {
      const x = map.project(previous).x - origin.x;
      if (Math.abs(x - best) <= positionTolerance &&
        available.some(([start, end]) => x >= start && x <= end)) return previous;
    }
    return [latitude, map.containerPointToLatLng([best, y]).lng];
  }
}
