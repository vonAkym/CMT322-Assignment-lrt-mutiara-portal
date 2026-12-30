// The place of an advisory on the map. Uses the same OpenStreetMap base map and LRT line as the
// disruption map (Module 2, see ../map/mapkit.js).
//   LocationPicker: in the staff form (UC06, UC07) and on the Report form (Module 3). Search a street or click the map
//   to drop the pin; drag it to adjust.
//   PlaceMap: on the advisory page (UC02) and a ticket's page (Module 4). A small map with the pin.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { createMap, inPenang, lineLayer, pin } from '../map/mapkit.js';
import { findPlace } from '../map/api.js';
import Icon from '../../shared/Icon.jsx';

const round = (n) => Math.round(n * 1e6) / 1e6; // six decimal places is about 10 cm
const ZOOM = 16;

// Address of the full map, zoomed to this advisory's pin (the map page reads these).
export const mapUrl = (a) =>
  `/map?${new URLSearchParams({ at: `${a.lat},${a.lng}`, name: a.location || a.title, advisory: String(a.id) })}`;

// value is { lat, lng } or null. onChange gets the new { lat, lng }, or null when the pin is removed.
// onFound gets the name of a place found by the search, so the form can fill in the Location box.
// The other props are for the Report form: place names the spot in the texts, locate adds a "Use my current location"
// button, and wheelZoom={false} lets the mouse wheel scroll the page past the map.
export function LocationPicker({ value, onChange, onFound, place = 'works location', empty = 'No pin yet. Click the map where the works are.', locate = false, wheelZoom = true }) {
  const box = useRef(null);
  const map = useRef(null);
  const spot = useRef(null);
  const cb = useRef({ onChange, onFound });
  cb.current = { onChange, onFound };
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [locating, setLocating] = useState(false);

  // Sets the pin where the map was clicked or the pin was dragged. The database only accepts places in Penang.
  const drop = ({ lat, lng }) => {
    if (!inPenang(lat, lng)) {
      setMsg('That spot is outside Penang, so the pin was not placed there.');
      return false;
    }
    setMsg('');
    cb.current.onChange({ lat: round(lat), lng: round(lng) });
    return true;
  };

  useEffect(() => {
    const m = createMap(box.current, { scrollWheelZoom: wheelZoom });
    lineLayer().layer.addTo(m);
    spot.current = L.layerGroup().addTo(m);
    m.on('click', ({ latlng }) => drop(latlng));
    if (value) m.setView([value.lat, value.lng], ZOOM); // editing: start at the saved pin
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []);

  // The pin, which can be dragged to fine-tune it.
  useEffect(() => {
    spot.current.clearLayers();
    if (!value) return;
    const marker = pin('spot', { ...value, name: place[0].toUpperCase() + place.slice(1) }, null, { draggable: true, interactive: true }).addTo(spot.current);
    marker.on('dragend', () => { if (!drop(marker.getLatLng())) marker.setLatLng([value.lat, value.lng]); });
  }, [value && value.lat, value && value.lng]);

  // OpenStreetMap search, inside Penang. It runs on the button or Enter, never on every key (its usage rules).
  const search = async () => {
    const term = q.trim();
    if (!term) return;
    setMsg('Searching OpenStreetMap…');
    try {
      const hit = await findPlace(term);
      if (!map.current) return; // the page was closed while searching
      if (!hit) { setMsg(`No place called "${term}" was found in Penang. Click the map instead.`); return; }
      setMsg(`Pin placed at ${hit.name}. Drag it or click the map to adjust.`);
      map.current.setView([hit.lat, hit.lng], 17);
      cb.current.onChange({ lat: round(hit.lat), lng: round(hit.lng) });
      if (cb.current.onFound) cb.current.onFound(hit.name);
    } catch (e) {
      console.error(e);
      setMsg('Could not search OpenStreetMap. Click the map to place the pin instead.');
    }
  };

  // The device's own position. The browser asks the visitor first, and it is only used to place the pin.
  const locateMe = () => {
    if (!navigator.geolocation) { setMsg('This browser cannot give your location. Search for a place or click the map instead.'); return; }
    setLocating(true);
    setMsg('Finding your location…');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!map.current) return; // the page was closed while waiting
      setLocating(false);
      const { latitude: lat, longitude: lng, accuracy } = coords;
      if (!inPenang(lat, lng)) { setMsg('Your location is outside Penang. Search for the place or click the map instead.'); return; }
      const rough = accuracy > 100; // computers often only know their position to a few hundred metres or worse
      map.current.setView([lat, lng], rough ? 15 : 17);
      cb.current.onChange({ lat: round(lat), lng: round(lng) });
      setMsg(rough
        ? `Your device only knows your location to within about ${accuracy >= 1000 ? `${Math.round(accuracy / 1000)} km` : `${Math.round(accuracy / 100) * 100} m`}. Drag the pin to the exact spot.`
        : 'Pin placed at your location. Drag it to the exact spot if needed.');
    }, (e) => {
      if (!map.current) return;
      setLocating(false);
      setMsg(e.code === 1
        ? 'Location access is turned off for this site. Search for a place or click the map instead.'
        : 'Your location could not be found. Search for a place or click the map instead.');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  };

  return (
    <div className="stack pick">
      <div className="pick-find">
        <input id="mfind" className="in" type="search" aria-label="Search a street or place in Penang" placeholder="Find a place, e.g. Komtar"
          value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} />
        <button type="button" className="btn s" onClick={search}>Find</button>
      </div>
      {locate && <button type="button" className="btn s" onClick={locateMe} disabled={locating}><Icon name="pin" size={18} />{locating ? 'Finding your location…' : 'Use my current location'}</button>}
      <div className="lmap-wrap amap-wrap">
        <div ref={box} className="lmap amap" role="region" aria-label={`Map for placing the ${place}. Click to place the pin.`} />
      </div>
      <p className="mut hint" role="status">
        {msg || (value ? `Pin at ${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}. Drag it or click the map to move it.` : empty)}
      </p>
      {value && <button type="button" className="btn s sm" style={{ alignSelf: 'flex-start' }} onClick={() => { setMsg(''); onChange(null); }}>Remove pin</button>}
    </div>
  );
}

// A small map with the advisory's pin. Read only apart from moving and zooming.
export function PlaceMap({ lat, lng, name, label = 'Map showing where the works are' }) {
  const box = useRef(null);
  useEffect(() => {
    const m = createMap(box.current);
    lineLayer().layer.addTo(m);
    pin('spot', { lat, lng, name }).addTo(m);
    m.setView([lat, lng], ZOOM);
    return () => m.remove();
  }, [lat, lng, name]);
  return (
    <div className="lmap-wrap amap-wrap">
      <div ref={box} className="lmap amap" role="region" aria-label={`${label}: ${name}`} />
    </div>
  );
}
