// Where these axes cross their mapped centerlines, prefer a street label.
// The numbered rows share longitudes; the north–south streets share a latitude.
export const streetLabelAxes = [
  {
    axis: 0,
    coordinate: -85.62535,
    streets: ['West Fourteenth Street', 'West Fifteenth Street', 'West Sixteenth Street', 'West Seventeenth Street'],
  },
  {
    axis: 0,
    coordinate: -85.6225,
    streets: ['East Fourteenth Street', 'East Fifteenth Street', 'East Sixteenth Street', 'East Seventeenth Street'],
  },
  {
    axis: 1,
    coordinate: 44.74864,
    streets: ['Veterans Drive', 'Arnold Court', 'Pine Street', 'Newcomb Street', 'South Union Street', 'South Cass Street'],
  },
];
