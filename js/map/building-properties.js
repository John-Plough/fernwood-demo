const residences = new Set(['house', 'detached', 'semidetached_house', 'terrace', 'apartments', 'residential']);
const outbuildings = new Set(['garage', 'garages', 'shed', 'carport', 'outbuilding', 'barn']);
const maxGap = 14; // meters between footprint edges
const minLead = 5; // meters of clearance over the next plausible building

export function addressKey(tags) {
  const number = tags['addr:housenumber']?.trim();
  const street = tags['addr:street']?.trim();
  return number && street ? `${street.toLowerCase()}|${number.toLowerCase()}` : null;
}

// Local metric projection for this neighborhood. Coordinates stay in the source GeoJSON.
function project([lng, lat]) {
  return [(lng + 85.62) * 79000, (lat - 44.75) * 111000];
}

function edges(points) {
  return points.slice(1).map((point, index) => [points[index], point]);
}

function nearestPoint([x, y], [[ax, ay], [bx, by]]) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared)) : 0;
  return [ax + t * dx, ay + t * dy];
}

function footprintGap(a, b) {
  let distance = Infinity;
  let connector;
  for (const [source, target] of [[a, b], [b, a]]) {
    for (const from of source.points) {
      for (const edge of target.edges) {
        const to = nearestPoint(from, edge);
        const gap = Math.hypot(from[0] - to[0], from[1] - to[1]);
        if (gap < distance) {
          distance = gap;
          connector = [from, to];
        }
      }
    }
  }
  return { distance, connector };
}

function crosses([a, b], [c, d]) {
  const turn = ([x, y], [u, v], [p, q]) => (u - x) * (q - y) - (v - y) * (p - x);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

export function matchAccessoryBuildings(buildings, roads) {
  const footprints = buildings.filter(({ geometry }) => geometry.type === 'Polygon').map((feature) => {
    const points = feature.geometry.coordinates[0].map(project);
    const sides = edges(points);
    const tags = feature.properties;
    return {
      feature, points, edges: sides,
      address: addressKey(tags),
      hasAddress: Boolean(tags['addr:housenumber'] || tags['addr:street']),
      type: tags.building,
      area: Math.abs(sides.reduce((sum, [[x, y], [u, v]]) => sum + x * v - y * u, 0)) / 2,
      box: [
        Math.min(...points.map(([x]) => x)), Math.min(...points.map(([, y]) => y)),
        Math.max(...points.map(([x]) => x)), Math.max(...points.map(([, y]) => y)),
      ],
    };
  });
  const structures = footprints.filter(({ type }) => !outbuildings.has(type) && type !== 'roof');
  const barriers = roads.flatMap(({ geometry }) => edges(geometry.coordinates.map(project)));
  const matches = new Map();

  for (const accessory of footprints.filter(({ type }) => outbuildings.has(type) || type === 'roof')) {
    // A complete address wins when it names exactly one plausible main residence nearby.
    const isResidence = ({ type, address }) => residences.has(type) || (type === 'yes' && Boolean(address));
    if (accessory.hasAddress) {
      const sameAddress = structures.filter((main) => accessory.address && main.address === accessory.address);
      if (sameAddress.length === 1 && isResidence(sameAddress[0]) &&
          footprintGap(accessory, sameAddress[0]).distance <= 35) {
        matches.set(accessory.feature, sameAddress[0].feature);
      }
      continue;
    }
    // A roof without an address could be a porch, shelter, or other unrelated structure.
    if (accessory.type === 'roof') continue;

    // Measure actual footprint edges. Nearby generic or nonresidential buildings can block
    // an inference, and a street or alley between an accessory and its candidate vetoes it.
    const [west, south, east, north] = accessory.box;
    const candidates = structures.filter(({ box: [x1, y1, x2, y2] }) =>
      x1 <= east + maxGap + minLead && x2 >= west - maxGap - minLead &&
      y1 <= north + maxGap + minLead && y2 >= south - maxGap - minLead)
      .map((main) => ({ main, ...footprintGap(accessory, main) }))
      .sort((a, b) => a.distance - b.distance);
    const [closest, second] = candidates;
    if (!closest || closest.distance > maxGap || !isResidence(closest.main) ||
        closest.main.area < accessory.area * 1.5 ||
        (second && second.distance - closest.distance < minLead) ||
        barriers.some((edge) => crosses(closest.connector, edge))) continue;
    matches.set(accessory.feature, closest.main.feature);
  }

  return matches;
}
