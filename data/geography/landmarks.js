// Reviewed OpenStreetMap feature IDs from neighborhood.geojson.
// Buildings default to an interior label point. Area anchors use [longitude, latitude]
// so the labels sit on the part of each feature visible near Fernwood.
export const landmarks = [
  { text: 'Boardman Lake', featureId: 'relation/19899635', water: true, anchorLatitude: 44.7493 },
  { text: 'Right Brain', lines: ['Right', 'Brain'], featureId: 'way/255623583', replaceAddress: true, minZoom: 15.5 },
  { text: 'TC Country Club', lines: ['TC Country', 'Club'], featureId: 'way/1286852755', minZoom: 15.5 },
  { text: 'Eagles Club', lines: ['Eagles', 'Club'], featureId: 'way/323064695', replaceAddress: true, minZoom: 15.5 },
  { text: 'Mobil Station', lines: ['Mobil', 'Station'], featureId: 'way/270716607', replaceAddress: true, minZoom: 15.5 },
  { text: 'TC Whiskey', lines: ['TC', 'Whiskey'], featureId: 'way/323064705', replaceAddress: true, minZoom: 15.5 },
  { text: 'State Police', lines: ['State', 'Police'], featureId: 'way/270716582', replaceAddress: true, minZoom: 15.5 },
  { text: 'Boardman Lake Loop Trail', routeName: 'Boardman Lake Loop Trail', minZoom: 14 },
];
