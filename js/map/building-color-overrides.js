// Keys are OSM footprint IDs. Values are the property's primary footprint ID,
// or null to keep the footprint independent. See README.md for examples.
export const buildingColorOverrides = {
  'way/1204936062': 'way/1204936065', // 1305 South Union Street
  'way/1204936063': 'way/1204936064', // 1311 South Union Street
  'way/1204936057': 'way/1204936056', // 1321 South Union Street
};

export function applyBuildingColorOverrides(matches, buildingsById, overrides = buildingColorOverrides) {
  for (const [footprintId, primaryId] of Object.entries(overrides)) {
    const footprint = buildingsById.get(footprintId);
    if (!footprint) continue;
    if (primaryId === null) {
      matches.delete(footprint);
      continue;
    }

    const primary = buildingsById.get(primaryId);
    // Corrections point directly to the primary. Ignore missing IDs, self-links, and chains.
    if (!primary || footprint === primary || overrides[primaryId] != null) continue;
    matches.delete(primary);
    matches.set(footprint, primary);
  }
}
