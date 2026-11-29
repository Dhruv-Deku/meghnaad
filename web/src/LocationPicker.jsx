import { useEffect, useState } from 'react';
import { getPlaces, getNearPlace } from './api.js';
import { FARMER } from './farmer.js';
import { PinIcon } from './Icons.jsx';

/** Where the farmer is: shown on the phone, changed by search (towns and villages) or GPS. */
export default function LocationPicker({ place, onPlace }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const term = q.trim();
    if (!open || term.length < 2) { setResults([]); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      setStatus('Searching…');
      getPlaces(term)
        .then((r) => { if (alive) { setResults(Array.isArray(r) ? r : []); setStatus(''); } })
        .catch(() => { if (alive) setStatus("Couldn't search right now."); });
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [q, open]);

  const pick = (p) => {
    onPlace(p ? { village: p.name, lat: p.lat, lon: p.lon, district: p.district ?? null, state: p.state ?? null } : null);
    setOpen(false);
    setQ('');
  };

  const useGps = () => {
    if (!navigator.geolocation) { setStatus('This browser cannot share its location.'); return; }
    setStatus('Finding you…');
    navigator.geolocation.getCurrentPosition(
      (pos) => getNearPlace(pos.coords.latitude, pos.coords.longitude)
        .then((p) => { setStatus(''); pick(p); })
        .catch(() => setStatus("Couldn't find a village near you.")),
      (err) => setStatus(err.code === 1 ? 'Location permission was refused.' : "Couldn't get your location."),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  };

  const label = place ? [place.village, place.district].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') : `${FARMER.village}, ${FARMER.district}`;
  return (
    <div className="loc">
      <button type="button" className="loc-chip" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Location: ${label}. Change`}>
        <PinIcon /> {label}
      </button>
      {open && (
        <div className="loc-panel" role="dialog" aria-label="Choose your location">
          <button type="button" className="loc-gps" onClick={useGps}>Use my location</button>
          <label className="sr-only" htmlFor="loc-q">Search a village or town</label>
          <input id="loc-q" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Village or town, any script" autoComplete="off" />
          {status && <p className="loc-status" role="status">{status}</p>}
          {results.length > 0 && (
            <ul className="loc-results">
              {results.map((r) => (
                <li key={`${r.name}-${r.lat}-${r.lon}`}>
                  <button type="button" onClick={() => pick(r)}>
                    <strong>{r.name}</strong> <span>{[r.district, r.state].filter((x, i, a) => x && a.indexOf(x) === i).join(', ')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {place && <button type="button" className="loc-reset" onClick={() => pick(null)}>Back to {FARMER.village} (demo farmer)</button>}
        </div>
      )}
    </div>
  );
}
