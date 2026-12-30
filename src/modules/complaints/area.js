// Which area a pin on the Report form is in, so the Area box can be filled in for the visitor.
// The zones table only has names, so each area is a rough circle here: its centre, and how far it reaches in km. It is a
// first guess the visitor can change. An area that is not listed (added to the table later) is never guessed.
// Komtar comes first because it lies inside George Town.
const AREAS = [
  ['Komtar', 5.4141, 100.3293, 0.5],
  ['George Town', 5.4180, 100.3350, 3],
  ['Sungai Dua', 5.3510, 100.3010, 2],
  ['Bayan Lepas', 5.2950, 100.2650, 4],
  ['Bertam', 5.5170, 100.4400, 5],
];

const km = (lat1, lng1, lat2, lng2) => {
  const rad = Math.PI / 180;
  const x = (lng2 - lng1) * rad * Math.cos(((lat1 + lat2) / 2) * rad), y = (lat2 - lat1) * rad;
  return Math.hypot(x, y) * 6371;
};

// Returns the zone's id as a string (like the Area box), or '' when there is no pin or it is in none of the areas.
export function areaOf(pin, zones) {
  if (!pin) return '';
  const hit = AREAS.find(([name, lat, lng, reach]) => km(pin.lat, pin.lng, lat, lng) <= reach && zones.some((z) => z.name === name));
  return hit ? String(zones.find((z) => z.name === hit[0]).id) : '';
}
