import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { reportsToGeoJSON, markerLngLat, findVillageFeature } from './mapUtils.js';
import { getDistrictsCached } from './api.js';
import { DISTRICT_LAYERS, layerById, joinDistricts, scaleFor, fillColorExpr, formatValue } from './mapLayers.js';

const STYLE_URL = { light: 'https://tiles.openfreemap.org/styles/positron', dark: 'https://tiles.openfreemap.org/styles/dark' };
const SAURASHTRA = [71.2, 21.6];
const INDIA_VIEW = { center: [79.5, 22.5], zoom: 3.6 };

// India's district boundaries (5 MB) and their numbers load once per page, however often the map mounts.
let districtData = null;
function loadDistrictData() {
  districtData ??= Promise.all([
    fetch('/india-districts.json', { cache: 'force-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    getDistrictsCached().then((d) => d?.districts ?? []).catch(() => []),
  ]);
  return districtData;
}
const EMPTY_FC = { type: 'FeatureCollection', features: [] };

// The base map is OpenStreetMap data, which draws the Line of Control as a border. We hide its country and
// disputed boundaries, and any labels for the occupied regions, and draw India's official boundary instead
// (Survey of India, via DataMeet's india-composite.geojson, CC-0), which includes all of Jammu & Kashmir and Ladakh.
const HIDE_LABELS = ['Azad Kashmir', 'Azad Jammu and Kashmir', 'Azad Jammu & Kashmir', 'Gilgit-Baltistan', 'Gilgit Baltistan', 'Aksai Chin'];

// Place names in English where the tiles have one (Urdu, Chinese and Cyrillic names read as noise to this reader),
// the local name otherwise.
const NAME_EN = ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']];

/** The base style, quieted: English names, no shops or bus stops, and the first label layer (our fills go under it). */
function tuneBaseStyle(map) {
  const layers = map.getStyle()?.layers ?? [];
  for (const l of layers) {
    if (l.type !== 'symbol') continue;
    if (l['source-layer'] === 'poi' || /poi|aerodrome|transport/.test(l.id)) { map.setLayoutProperty(l.id, 'visibility', 'none'); continue; }
    if (l.layout?.['text-field']) map.setLayoutProperty(l.id, 'text-field', NAME_EN);
  }
  return layers.find((l) => l.type === 'symbol' && l.layout?.visibility !== 'none')?.id;
}

function applyIndiaBoundary(map) {
  const layers = map.getStyle()?.layers ?? [];
  for (const l of layers) {
    const isBoundary = l['source-layer'] === 'boundary';
    const level2 = /boundary_2|disputed|country/.test(l.id);
    if (isBoundary && level2) map.setLayoutProperty(l.id, 'visibility', 'none');
    if (l['source-layer'] === 'place' && /state|country/.test(l.id) && l.filter) {
      const names = ['literal', HIDE_LABELS];
      map.setFilter(l.id, ['all', l.filter,
        ['!', ['in', ['coalesce', ['get', 'name:latin'], ''], names]],
        ['!', ['in', ['coalesce', ['get', 'name_en'], ['get', 'name'], ''], names]]]);
    }
  }
}

// Used when the base map style can't load (offline demo, blocked network): raindrops and village
// outlines still render on a plain background in the page's theme, so the map is never blank.
const FALLBACK_BG = { light: '#e6ece8', dark: '#16191d' };
const fallbackStyle = (dark) => ({
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? FALLBACK_BG.dark : FALLBACK_BG.light } }],
});

function addOverlays(map, { reports, villages, india }) {
  applyIndiaBoundary(map);
  // the district colours and India's tint go under the base map's labels, so city names stay readable over them
  const labels = tuneBaseStyle(map);
  const under = labels && map.getLayer(labels) ? labels : undefined;
  // Districts sit under everything and fade out as the map flies in to the villages.
  if (!map.getSource('districts')) {
    map.addSource('districts', { type: 'geojson', data: EMPTY_FC });
    map.addLayer({ id: 'district-fill', type: 'fill', source: 'districts', maxzoom: 9,
      paint: { 'fill-color': 'rgba(0,0,0,0)', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.8, 7, 0.5, 8.6, 0] } }, under);
    // The same numbers raised in 3D: hidden until the 3D switch is on.
    map.addLayer({ id: 'district-3d', type: 'fill-extrusion', source: 'districts', maxzoom: 9, layout: { visibility: 'none' },
      paint: { 'fill-extrusion-color': 'rgba(0,0,0,0)', 'fill-extrusion-height': 0, 'fill-extrusion-opacity': 0.92 } }, under);
    map.addLayer({ id: 'district-line', type: 'line', source: 'districts', maxzoom: 9,
      paint: { 'line-color': 'rgba(110, 118, 114, 0.7)', 'line-width': 0.4, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 8.6, 0] } }, under);
  }
  if (!map.getSource('india')) {
    map.addSource('india', { type: 'geojson', data: india ?? EMPTY_FC });
    map.addLayer({ id: 'india-fill', type: 'fill', source: 'india', paint: { 'fill-color': '#1f6fd1', 'fill-opacity': 0.03 } }, under);
    map.addLayer({ id: 'india-line', type: 'line', source: 'india', paint: { 'line-color': '#5a6b88', 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1, 8, 1.8] } });
  }
  if (!map.getSource('villages')) {
    map.addSource('villages', { type: 'geojson', data: villages ?? EMPTY_FC });
    // Darker where more of the village is farmland (ESA WorldCover, the croplandPct on each outline).
    map.addLayer({ id: 'village-fill', type: 'fill', source: 'villages', minzoom: 8.5,
      paint: { 'fill-color': '#5b6660', 'fill-opacity': ['interpolate', ['linear'], ['coalesce', ['get', 'croplandPct'], 0], 0, 0, 100, 0.2] } });
    map.addLayer({
      id: 'village-lines',
      type: 'line',
      source: 'villages',
      minzoom: 8,
      paint: { 'line-color': 'rgba(29, 42, 68, 0.18)', 'line-width': 0.6 },
    });
  }
  if (!map.getSource('village-hit')) {
    map.addSource('village-hit', { type: 'geojson', data: EMPTY_FC });
    map.addLayer({ id: 'village-hit-fill', type: 'fill', source: 'village-hit', paint: { 'fill-color': '#1f6fd1', 'fill-opacity': 0.12 } });
    map.addLayer({ id: 'village-hit-glow', type: 'line', source: 'village-hit', paint: { 'line-color': '#1f6fd1', 'line-width': 7, 'line-blur': 5, 'line-opacity': 0.35 } });
    map.addLayer({ id: 'village-hit-line', type: 'line', source: 'village-hit', paint: { 'line-color': '#1f6fd1', 'line-width': 2 } });
  }
  if (!map.getSource('reports')) {
    map.addSource('reports', { type: 'geojson', data: reportsToGeoJSON(reports) });
    map.addLayer({
      id: 'report-glow',
      type: 'circle',
      source: 'reports',
      paint: {
        // Sized by rain, and by zoom: small dots over India, full drops over the villages.
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, ['*', ['get', 'r'], 0.4], 6, ['*', ['get', 'r'], 0.85], 9, ['*', ['get', 'r'], 1.9]],
        'circle-color': '#1f6fd1',
        'circle-blur': 1,
        'circle-opacity': ['case', ['==', ['get', 'simulated'], 1], 0.18, 0.3],
      },
    });
    map.addLayer({
      id: 'report-core',
      type: 'circle',
      source: 'reports',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, ['*', ['get', 'r'], 0.22], 6, ['*', ['get', 'r'], 0.45], 9, ['get', 'r']],
        'circle-color': '#1f6fd1',
        'circle-opacity': ['case', ['==', ['get', 'simulated'], 1], 0.55, 0.9],
        'circle-stroke-width': ['case', ['==', ['get', 'suspect'], 1], 2.5, ['==', ['get', 'simulated'], 1], 1, 0],
        'circle-stroke-color': ['case', ['==', ['get', 'suspect'], 1], '#c8372d', '#ffffff'],
      },
    });
  }
}

/**
 * MapLibre rain map centred on Saurashtra. Other farmers' reports are glowing drops sized by rainMm
 * (simulated ones are fainter). The current call's report is ONE marker that falls in from above;
 * the confirmed report replaces the provisional missed-call drop. The matching village outline glows.
 */
export default function RainMap({ reports, current, farmer, dark = false, padding = null, layer = null, year = 2015, onLayerChange, focus = null, onDistrictPick, extrude = false, onExtrude }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const darkRef = useRef(dark);
  darkRef.current = dark;
  const markerRef = useRef(null);
  const tiltRef = useRef(false);
  const dataRef = useRef({ reports, villages: null, india: null });
  const [india, setIndia] = useState(null);
  const [villages, setVillages] = useState(null);
  const [offline, setOffline] = useState(false);
  const [ready, setReady] = useState(0);
  const [loaded, setLoaded] = useState(false);
  // a slow base map says so after 4 s; at 8 s without a style the map falls back to the offline ground (fallBack)
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (loaded) return undefined;
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, [loaded]);
  const [districtSrc, setDistrictSrc] = useState(null);
  const layerDef = layerById(layer);
  const joined = useMemo(
    () => (districtSrc && layerDef ? joinDistricts(districtSrc.geo, districtSrc.api, layerDef, year) : null),
    [districtSrc, layerDef, year],
  );
  const stops = useMemo(() => (joined ? scaleFor(layerDef, joined.values) : []), [joined, layerDef]);
  const layerRef = useRef(layerDef);
  layerRef.current = layerDef;
  const pickRef = useRef(onDistrictPick);
  pickRef.current = onDistrictPick;

  dataRef.current.reports = reports;
  dataRef.current.villages = villages;
  dataRef.current.india = india;

  // Create the map once.
  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: dark ? STYLE_URL.dark : STYLE_URL.light,
      center: INDIA_VIEW.center,
      zoom: INDIA_VIEW.zoom,
      // compact: the credits fold into an (i) button instead of two lines of mono text across the map's foot
      attributionControl: { compact: true, customAttribution: ['© OpenStreetMap contributors', 'India boundary: Survey of India via DataMeet (CC-0)'] },
    });
    mapRef.current = map;
    // bottom right: the top of the map belongs to its key and layer picker
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    // the base style asks for icons it doesn't ship (circle-11); a blank one stops the warning and the retry
    map.on('styleimagemissing', (e) => {
      if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
    });

    let fellBack = false;
    let styleLoadedOnce = false; // map.isStyleLoaded() is false while any tile loads, so it can't tell us this
    const fallBack = () => {
      if (fellBack) return;
      fellBack = true;
      setOffline(true);
      setLoaded(true);
      map.setStyle(fallbackStyle(darkRef.current));
    };
    const styleTimer = setTimeout(() => { if (!styleLoadedOnce) fallBack(); }, 8000);
    map.on('error', (e) => {
      // Style or tile fetch failed before the style ever loaded: switch to the offline style.
      // Only a style that never loaded falls back; a failed tile later on is just a missing tile.
      if (!styleLoadedOnce && !fellBack && /style|fetch|Failed/i.test(String(e?.error?.message ?? ''))) fallBack();
    });
    map.on('load', () => setLoaded(true));

    // Click a raindrop to read the report behind it.
    map.on('click', 'report-core', (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const p = f.properties || {};
      const el = document.createElement('div');
      el.className = 'drop-popup-body';
      const title = document.createElement('strong');
      title.textContent = p.village || 'Farmer report';
      const rain = document.createElement('span');
      rain.textContent = p.rainMm != null && p.rainMm !== 'null' ? `${p.rainMm} mm reported` : 'Rain amount not given';
      const note = document.createElement('span');
      note.className = Number(p.suspect) ? 'is-fake' : '';
      note.textContent = Number(p.suspect)
        ? 'Flagged as fake: the Crowd agent rejects it'
        : Number(p.simulated) ? 'Simulated report for the demo' : 'Farmer report';
      el.append(title, rain, note);
      new maplibregl.Popup({ offset: 14, className: 'drop-popup', maxWidth: '260px' })
        .setLngLat(f.geometry.coordinates)
        .setDOMContent(el)
        .addTo(map);
    });
    // Hover (or tap) a district to read its number; a click also opens its report card when the console offers one.
    const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'district-tip', offset: 12, maxWidth: '240px' });
    const showTip = (e) => {
      const f = e.features?.[0];
      const L = layerRef.current;
      if (!f || !L || map.getZoom() > 8.4) { tip.remove(); return; }
      const el = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = f.properties.district;
      const val = document.createElement('span');
      val.textContent = `${L.label}: ${formatValue(L, f.properties.v ?? null)}`;
      el.append(name, val);
      tip.setLngLat(e.lngLat).setDOMContent(el).addTo(map);
    };
    map.on('mousemove', 'district-fill', showTip);
    map.on('mouseleave', 'district-fill', () => tip.remove());
    map.on('click', 'district-fill', (e) => {
      if (map.getZoom() > 8.4 || map.queryRenderedFeatures(e.point, { layers: ['report-core'] }).length) return;
      showTip(e);
      const name = e.features?.[0]?.properties?.district;
      if (name) pickRef.current?.(name);
    });
    map.on('mouseenter', 'report-core', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'report-core', () => { map.getCanvas().style.cursor = ''; });
    map.on('style.load', () => {
      styleLoadedOnce = true;
      // our layers are on: the map is usable while the base map's tiles fill in, so the cover goes now, not at 'load'
      setLoaded(true);
      try { map.setProjection({ type: 'globe' }); } catch { /* flat map is fine */ }
      addOverlays(map, dataRef.current);
      setReady((n) => n + 1);
    });

    // The flex/grid layout settles after the map is created: keep the canvas matched to its box.
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.resize()) : null;
    ro?.observe(containerRef.current);

    return () => {
      ro?.disconnect();
      clearTimeout(styleTimer);
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Theme switch: swap the base map; style.load re-adds our layers on the new style.
  const firstStyle = useRef(true);
  useEffect(() => {
    if (firstStyle.current) { firstStyle.current = false; return; }
    const map = mapRef.current;
    if (map && !offline) map.setStyle(dark ? STYLE_URL.dark : STYLE_URL.light);
    else if (map?.getLayer('bg')) map.setPaintProperty('bg', 'background-color', dark ? FALLBACK_BG.dark : FALLBACK_BG.light);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark]);

  useEffect(() => {
    let alive = true;
    fetch('/india-official.geojson')
      .then((r) => (r.ok ? r.json() : null))
      .then((fc) => { if (alive && fc?.features) setIndia(fc); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    loadDistrictData().then(([geo, api]) => { if (alive && geo?.features) setDistrictSrc({ geo, api }); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const src = map?.getSource('districts');
    if (!src) return;
    src.setData(joined?.fc ?? EMPTY_FC);
    if (map.getLayer('district-fill')) map.setPaintProperty('district-fill', 'fill-color', fillColorExpr(stops));
  }, [joined, stops, ready]);

  // 3D: each district stands as tall as its number (or its distance from the centre on a two-sided layer).
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getLayer('district-3d')) return;
    const on = Boolean(extrude && layerDef && stops.length > 1);
    if (on) {
      const lo = stops[0][0];
      const hi = stops[stops.length - 1][0];
      const c = layerDef.centre;
      const share = c != null
        ? ['/', ['abs', ['-', ['get', 'v'], c]], Math.max(Math.abs(hi - c), Math.abs(lo - c)) || 1]
        : ['/', ['-', ['get', 'v'], lo], hi - lo || 1];
      map.setPaintProperty('district-3d', 'fill-extrusion-color', fillColorExpr(stops));
      map.setPaintProperty('district-3d', 'fill-extrusion-height', ['case', ['has', 'v'], ['*', 260000, ['max', 0.02, ['min', 1, share]]], 0]);
    }
    map.setLayoutProperty('district-3d', 'visibility', on ? 'visible' : 'none');
    map.setLayoutProperty('district-fill', 'visibility', on ? 'none' : 'visible');
    // Tilt only when the switch changes, so a layer change never interrupts a fly-to.
    if (tiltRef.current !== on) {
      tiltRef.current = on;
      map.easeTo({ pitch: on ? 52 : 0, bearing: on ? -14 : 0, duration: 900, essential: true });
    }
  }, [extrude, layerDef, stops, ready]);

  // A searched village: fly there.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus || focus.lat == null) return;
    map.flyTo({ center: [focus.lon, focus.lat], zoom: focus.zoom ?? 12, speed: 1.2, essential: true });
  }, [focus]);

  useEffect(() => {
    const src = mapRef.current?.getSource('india');
    if (src && india) src.setData(india);
  }, [india, ready]);

  // Keep the drop centred in the part of the map the floating panels leave visible.
  useEffect(() => {
    const map = mapRef.current;
    if (map) map.setPadding(padding ?? { top: 0, bottom: 0, left: 0, right: 0 });
  }, [padding, ready]);

  // Village outlines (shipped by the backend in web/public). Missing file → no outlines, no error.
  useEffect(() => {
    let alive = true;
    fetch('/amreli-villages.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((fc) => { if (alive && fc?.features) setVillages(fc); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const src = mapRef.current?.getSource('villages');
    if (src && villages) src.setData(villages);
  }, [villages, ready]);

  useEffect(() => {
    const src = mapRef.current?.getSource('reports');
    if (src) src.setData(reportsToGeoJSON(reports));
  }, [reports, ready]);

  // The current call's drop: one marker, re-dropped on each new report, never duplicated.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const r = current?.report;
    if (!r) {
      markerRef.current?.remove();
      markerRef.current = null;
      map.getSource('village-hit')?.setData(EMPTY_FC);
      return;
    }
    const lngLat = markerLngLat(r, farmer);
    if (!markerRef.current) {
      const el = document.createElement('div');
      el.className = 'live-drop';
      el.innerHTML = '<span class="live-drop-body"></span><span class="live-drop-ripple"></span><span class="live-drop-label"></span>';
      markerRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(lngLat).addTo(map);
    }
    const marker = markerRef.current;
    marker.setLngLat(lngLat);
    const el = marker.getElement();
    el.classList.toggle('is-provisional', Boolean(current.provisional));
    el.querySelector('.live-drop-label').textContent =
      `${r.village ?? farmer.village}${r.rainMm != null ? `, ${r.rainMm} mm` : ''}`;
    // Restart the fall-in animation.
    el.classList.remove('is-falling');
    void el.offsetWidth;
    el.classList.add('is-falling');

    const hit = findVillageFeature(villages, r.village ?? farmer.village);
    map.getSource('village-hit')?.setData(hit ? { type: 'FeatureCollection', features: [hit] } : EMPTY_FC);
    map.flyTo({ center: lngLat, zoom: current.provisional ? 9.5 : 11, speed: 0.8, essential: true });
  }, [current, villages, farmer, ready]);

  const recenter = () => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({ center: markerLngLat(current?.report, farmer), zoom: current ? 11 : 8.3, speed: 1.2, essential: true });
  };

  return (
    <div className="rainmap">
      <div className="rainmap-head">
        <h2 className="panel-title">Rain reports in Saurashtra</h2>
        <div className="legend">
          <span><i className="lg lg-real" /> Farmer report</span>
          <span><i className="lg lg-sim" /> Simulated</span>
          <span><i className="lg lg-suspect" /> Flagged as fake</span>
        </div>
        <div className="map-layer">
          <label className="map-layer-pick">
            <span className="sr-only">Colour districts by</span>
            <select value={layer ?? 'none'} onChange={(e) => onLayerChange?.(e.target.value)}>
              <option value="none">Rain reports only</option>
              {DISTRICT_LAYERS.map((l) => (
                <option key={l.id} value={l.id}>{l.byYear && joined?.yearUsed ? `Monsoon ${joined.yearUsed} vs normal` : l.label}</option>
              ))}
            </select>
          </label>
          {layerDef && stops.length > 1 && (
            <span className="map-scale" title={layerDef.source}>
              <span className="map-scale-bar" style={{ background: `linear-gradient(90deg, ${stops.map(([, c]) => c).join(', ')})` }} />
              <span className="map-scale-ends"><span>{formatValue(layerDef, stops[0][0], { short: true })}</span><span>{formatValue(layerDef, stops[stops.length - 1][0])}</span></span>
            </span>
          )}
          {layerDef && onExtrude && (
            <button type="button" className="map-3d" aria-pressed={extrude} onClick={() => onExtrude(!extrude)} title={extrude ? 'Lay the map flat' : 'Raise each district by its number'}>
              3D
            </button>
          )}
        </div>
        <button type="button" className="map-recenter" onClick={recenter}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="currentColor" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
          Back to {current?.report?.village ?? farmer.village}
        </button>
      </div>
      <div className="rainmap-frame">
        <div ref={containerRef} className="rainmap-canvas" role="region" aria-label="Map of farmer rain reports" />
        {!loaded && (
          <p className="rainmap-loading" role="status">
            {slow ? 'Still loading the map. The phone and the Megh Sabha work without it.' : 'Loading map…'}
          </p>
        )}
      </div>
      {offline && <p className="rainmap-note">Base map unavailable offline. Reports and village outlines still show.</p>}
    </div>
  );
}
