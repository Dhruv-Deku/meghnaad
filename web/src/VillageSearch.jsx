import { useEffect, useState } from 'react';
import { getVillages, getDistrictsCached } from './api.js';
import { normName } from './mapLayers.js';
import { notifyError } from './notify.js';
import { NumberChip } from './MeghSabha.jsx';

// Every state code the village data uses (same table as server/lib/ask.js), so no result reads "…, or".
const STATES = {
  an: 'Andaman and Nicobar Islands', ap: 'Andhra Pradesh', ar: 'Arunachal Pradesh', as: 'Assam', br: 'Bihar', ch: 'Chandigarh',
  cg: 'Chhattisgarh', ct: 'Chhattisgarh', dd: 'Daman and Diu', dl: 'Delhi', dn: 'Dadra and Nagar Haveli', ga: 'Goa', gj: 'Gujarat',
  hp: 'Himachal Pradesh', hr: 'Haryana', jh: 'Jharkhand', jk: 'Jammu and Kashmir', ka: 'Karnataka', kl: 'Kerala', la: 'Ladakh',
  ld: 'Lakshadweep', mh: 'Maharashtra', ml: 'Meghalaya', mn: 'Manipur', mp: 'Madhya Pradesh', mz: 'Mizoram', nl: 'Nagaland',
  od: 'Odisha', or: 'Odisha', pb: 'Punjab', py: 'Puducherry', rj: 'Rajasthan', sk: 'Sikkim', tg: 'Telangana', ts: 'Telangana',
  tn: 'Tamil Nadu', tr: 'Tripura', uk: 'Uttarakhand', ut: 'Uttarakhand', up: 'Uttar Pradesh', wb: 'West Bengal',
};
const stateName = (s) => STATES[String(s ?? '').toLowerCase()] ?? s;
export const placeLine = (v) => [v.sub, v.district, stateName(v.state)].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');

/** GET /api/villages?q= in any script; picking a result flies the map there and opens its card. */
export default function VillageSearch({ onPick, onPickDistrict, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [districtHits, setDistrictHits] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | loading | done | error
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); setStatus('idle'); return undefined; }
    setStatus('loading');
    setResults([]); // never leave the last search's places clickable
    setDistrictHits([]);
    if (onPickDistrict) {
      const n = normName(term);
      getDistrictsCached()
        .then((d) => setDistrictHits((d?.districts ?? []).filter((x) => normName(x.district).startsWith(n)).slice(0, 3)))
        .catch(() => {});
    }
    let alive = true;
    const timer = setTimeout(() => {
      getVillages(term)
        .then((r) => {
          if (!alive) return;
          setResults((Array.isArray(r) ? r : r?.results ?? []).slice(0, 8));
          setStatus('done');
        })
        .catch(() => {
          if (!alive) return;
          setResults([]);
          setStatus('error');
          notifyError('Village search needs the server. Start it and try again.', () => setAttempt((n) => n + 1));
        });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [q, attempt]);

  return (
    <div className="village-search" role="dialog" aria-label="Find a village" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="village-search-head">
        <input
          type="search"
          // the person just asked to search, so the field takes focus
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Village name, in any script…"
          aria-label="Village name"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="button" className="sheet-close" onClick={onClose} aria-label="Close search">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
      </div>
      <p className="vs-note" role="status">
        {status === 'loading' ? 'Searching…'
          : status === 'error' ? 'Village search needs the server. Start it and try again.'
            : status === 'done' && !results.length ? `No village called “${q.trim()}”` : ''}
      </p>
      {districtHits.length > 0 && (
        <ul className="vs-results" aria-label="Districts">
          {districtHits.map((d) => (
            <li key={d.district}>
              <button type="button" onClick={() => onPickDistrict(d)}>
                <span className="vs-name">{d.district}</span>
                <span className="vs-meta">District report card</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {results.length > 0 && (
        <ul className="vs-results">
          {results.map((v) => (
            <li key={`${v.code ?? v.name}-${v.lat}-${v.lon}`}>
              <button type="button" onClick={() => onPick(v)}>
                <span className="vs-name">{v.name}</span>
                <span className="vs-meta">{placeLine(v)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const LAND_SRC = 'ESA WorldCover 10 m land cover and Copernicus 30 m elevation';
const SOIL_SRC = 'ISRIC SoilGrids 2.0; water capacity from Saxton & Rawls (2006)';
const LIGHTNING_SRC = 'NASA TRMM LIS climatology, 1998-2013';

/** The village card: land, soil and lightning, every number with its source. */
export function villageCardNumbers(v) {
  const land = v?.land ?? {};
  const soil = v?.soil ?? {};
  const n = (label, value, unit, source) => (value == null ? null : { label, value, unit, source });
  return {
    land: [
      n('Farmland', land.croplandPct, '%', LAND_SRC), n('Built-up', land.builtPct, '%', LAND_SRC),
      n('Height', land.elevM, 'm', LAND_SRC), n('Slope', land.slopeDeg, '°', LAND_SRC),
      n('Flat land (water stands longer)', land.flatPct, '%', LAND_SRC),
    ].filter(Boolean),
    soil: [
      n('Clay', soil.clayPct, '%', SOIL_SRC), n('Sand', soil.sandPct, '%', SOIL_SRC), n('Silt', soil.siltPct, '%', SOIL_SRC),
      n('Organic carbon', soil.organicCarbonPct, '%', SOIL_SRC), n('Water the root zone holds', soil.awcMm, 'mm', SOIL_SRC),
    ].filter(Boolean),
    lightning: [n('Lightning', typeof v?.lightning === 'number' ? v.lightning : v?.lightning?.flashesPerKm2Year, 'flashes/km²/yr', LIGHTNING_SRC)].filter(Boolean),
  };
}

export function VillageCard({ village: v }) {
  if (!v) return null;
  const nums = villageCardNumbers(v);
  const local = v.localNames ? Object.entries(v.localNames) : [];
  return (
    <div className="village-card">
      <h2 className="panel-title">{v.name}</h2>
      <p className="vc-where">{placeLine(v)}</p>
      {local.length > 0 && (
        <p className="vc-local">{local.map(([lang, name]) => <span key={lang} lang={lang}>{name}</span>)}</p>
      )}
      {[['Land', nums.land], ['Soil', nums.soil], ['Lightning', nums.lightning]].map(([title, list]) => (list.length > 0 || (title === 'Soil' && v.soil?.texture)) && (
        <section key={title} className="vc-section">
          <h3>{title}{title === 'Soil' && v.soil?.texture ? `: ${v.soil.texture}` : ''}</h3>
          <div className="chips">{list.map((n) => <NumberChip key={n.label} n={n} />)}</div>
        </section>
      ))}
      {!nums.land.length && !nums.soil.length && !nums.lightning.length && <p className="vc-where">No land or soil data for this place yet.</p>}
    </div>
  );
}
