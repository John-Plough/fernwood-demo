// GeoJSON uses longitude first. This tolerance only absorbs floating-point noise.
const epsilon = 1e-9;

function cross([ax, ay], [bx, by]) {
  return ax * by - ay * bx;
}

function subtract([ax, ay], [bx, by]) {
  return [ax - bx, ay - by];
}

function interpolate([ax, ay], [bx, by], fraction) {
  return [ax + fraction * (bx - ax), ay + fraction * (by - ay)];
}

export function makeBoundary(feature) {
  const [ring] = feature.geometry.coordinates;
  const edges = ring.slice(1).map((end, index) => [ring[index], end]);
  const west = Math.min(...ring.map(([x]) => x));
  const east = Math.max(...ring.map(([x]) => x));
  const south = Math.min(...ring.map(([, y]) => y));
  const north = Math.max(...ring.map(([, y]) => y));

  function contains(point) {
    const [x, y] = point;
    if (x < west - epsilon || x > east + epsilon || y < south - epsilon || y > north + epsilon) return false;
    let inside = false;
    for (const [start, end] of edges) {
      const [ax, ay] = start;
      const [bx, by] = end;
      const edge = subtract(end, start);
      if (x >= Math.min(ax, bx) - epsilon && x <= Math.max(ax, bx) + epsilon &&
          y >= Math.min(ay, by) - epsilon && y <= Math.max(ay, by) + epsilon &&
          Math.abs(cross(edge, subtract(point, start))) <= epsilon * Math.hypot(...edge)) return true;
      if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
    }
    return inside;
  }

  function splitLine(coordinates) {
    const runs = [];
    for (let i = 1; i < coordinates.length; i++) {
      const start = coordinates[i - 1];
      const end = coordinates[i];
      const direction = subtract(end, start);
      if (Math.hypot(...direction) < epsilon) continue;
      const cuts = [0, 1];
      for (const [a, b] of edges) {
        const edge = subtract(b, a);
        const denominator = cross(direction, edge);
        if (Math.abs(denominator) < 1e-16) continue;
        const offset = subtract(a, start);
        const along = cross(offset, edge) / denominator;
        const across = cross(offset, direction) / denominator;
        if (along > epsilon && along < 1 - epsilon && across >= -epsilon && across <= 1 + epsilon) cuts.push(along);
      }
      cuts.sort((a, b) => a - b);
      for (let j = 1; j < cuts.length; j++) {
        const from = cuts[j - 1];
        const to = cuts[j];
        if (to - from < epsilon) continue;
        const core = contains(interpolate(start, end, (from + to) / 2));
        const point = interpolate(start, end, to);
        if (runs.at(-1)?.core === core) runs.at(-1).coordinates.push(point);
        else runs.push({ core, coordinates: [interpolate(start, end, from), point] });
      }
    }
    return runs;
  }

  function coreBuilding({ geometry }) {
    return geometry.type === 'Polygon' &&
      geometry.coordinates[0].every(contains) &&
      splitLine(geometry.coordinates[0]).every(({ core }) => core);
  }

  return {
    contains,
    splitLine,
    coreBuilding,
    viewBounds: [[south, west], [north, east + (east - west) * .09]],
  };
}
