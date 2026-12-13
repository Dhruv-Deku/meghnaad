// Headline facts for the "Why MEGHNAAD" panel and the deck, each computed from cached data
// with its source. Nothing here is typed in by hand.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cache, SERVER_DIR } from './data.js';
import { soilMoisturePercentile } from './soilmoisture.js';

let memo;
const titleCase = (x) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase();
export function facts() {
  if (memo) return memo;
  const out = [];
  const add = (id, text, value, unit, source, note) => out.push({ id, text, value, unit, source, ...(note ? { note } : {}) });

  const imd = cache('imd-districts.json');
  const am = imd?.districts.find((d) => d.district === 'Amreli');
  const all = imd?.districts.filter((d) => d.severePct30y != null).map((d) => d.severePct30y).sort((a, b) => a - b);
  if (am && all?.length) {
    add('false_start_amreli', 'Share of the last 30 monsoons in Amreli whose first sowing rain was followed by 15+ dry days', am.severePct30y, '%', imd.source);
    add('false_start_india', 'The same for the median Indian district', all[Math.floor(all.length / 2)], '%', imd.source);
  }
  const tm = cache('imd-amreli.json')?.years.find((y) => y.year === 2015);
  if (tm) add('june_2015', 'Dry days in a row that followed the June 2015 Amreli flood rain', tm.dryDays, 'days', 'IMD 0.25° gridded rainfall');

  const g = cache('gauges-amreli.json');
  if (g) {
    const near = g.within100kmOfChital.filter((s) => s.lastYear);
    add('open_gauges', 'Indian rain gauges in NOAA\'s open archive that have published any data since 2020', g.indiaReportingSince2020, `of ${g.indiaWithData}`, g.source, g.note);
    const live = near.filter((s) => s.lastYear >= 2020).sort((x, y) => x.km - y.km);
    if (near.length) add('nearby_gauges', `Open-archive rain gauges within 100 km of Chital still publishing since 2020${live.length ? ` (nearest: ${titleCase(live[0].name)}, ${live[0].km} km)` : ''}`, live.length, `of ${near.length}`, g.source, g.note);
  }
  const v = cache('rain-variability.json');
  if (v) add('rain_varies', 'On monsoon days with 10+ mm at Chital, share of 5 km cells 12-18 km away that got within 25% of the same rain', v.shareWithin25pct, '%', v.source, v.note);
  const c = cache('cyclones-amreli.json');
  if (c) add('cyclones', 'Cyclones and depressions that passed within 300 km of Amreli since 1980', c.storms.length, 'storms', c.source);
  const fr = cache('frost-amreli.json');
  if (fr) add('frost', 'Winters in the last 30 with a night at or below 4 °C over the Amreli 1° grid cell', fr.last30.wintersWithA4CNight, `of ${fr.last30.winters}`, fr.source, fr.note);
  const vf = cache('amreli-village-features.json');
  if (vf) {
    const crop = Object.values(vf.villages).map((x) => x.croplandPct).filter((x) => x != null).sort((a, b) => a - b);
    add('cropland', 'Median share of cropland across Amreli\'s villages', crop[Math.floor(crop.length / 2)], '%', vf.sources[0]);
  }
  const vi = cache('villages/index.json');
  if (vi) add('villages', `Villages MEGHNAAD can place a farmer on, across ${Object.keys(vi.states).length} states`, vi.total, 'villages', vi.source);
  const dn = cache('imd-district-normals.json');
  if (dn) add('amreli_cv', "Year-to-year swing of Amreli's monsoon total (coefficient of variation, 1996-2025)", dn.districts.Amreli?.jjasCvPct, '%', dn.source);
  const dt = cache('imd-district-temperature.json');
  if (dt?.districts?.Amreli) {
    const w = Object.values(dt.districts).map((d) => d.warmingCPerDecade).filter((x) => x != null).sort((x, y) => x - y);
    add('amreli_warming', `Warming of Amreli's annual mean temperature since 1951 (India's median district: ${w[Math.floor(w.length / 2)]} °C per decade)`, dt.districts.Amreli.warmingCPerDecade, '°C per decade', dt.source, dt.note);
  }
  const soilDir = cache('village-soil/gj.json');
  if (soilDir) {
    const states = ['br', 'ga', 'gj', 'ka', 'kl', 'mh', 'or', 'rj', 'sk'];
    const n = states.reduce((acc, st) => acc + (cache(`village-soil/${st}.json`)?.rows.filter((r) => r[9] != null).length ?? 0), 0);
    add('soil_villages', 'Villages with their own soil texture and root-zone water capacity (SoilGrids 2.0 + Saxton & Rawls 2006)', n, 'villages', 'ISRIC SoilGrids 2.0 (250 m)');
  }
  const osm = cache('villages-osm/index.json');
  if (osm) add('osm_places', `Villages and towns searchable in all ${Object.keys(osm.states).length} states and UTs (OpenStreetMap), ${Object.values(osm.states).reduce((a, v) => a + v.withLocalScript, 0)} with names in Indian scripts`, osm.total, 'places', osm.source);
  const lt = cache('lightning-districts.json');
  if (lt?.districts?.Amreli) {
    const a = lt.districts.Amreli;
    add('lightning_amreli', `Lightning flashes per km² per year over Amreli (India's median district: ${lt.indiaMedianFlashesPerKm2Year}); ${a.afternoonEveningSharePct}% strike between noon and 9 pm, peaking around ${a.peakHourLocal}:00`, a.flashesPerKm2Year, 'flashes/km²/yr', lt.source, lt.note);
    const top = Object.entries(lt.districts).sort((x, y) => y[1].flashesPerKm2Year - x[1].flashesPerKm2Year)[0];
    add('lightning_top', `India's most lightning-struck district (${top[0]})`, top[1].flashesPerKm2Year, 'flashes/km²/yr', lt.source);
  }
  const smc = cache('sm-chital.json')?.seasons?.['2015'];
  if (smc) {
    const i = smc.dates.indexOf('2015-06-25');
    const win = smc.sm.slice(i, i + 25).filter((x) => x != null);
    if (i >= 0 && win.length) add('sm_2015', `Satellite-measured topsoil moisture at Chital on 25 June 2015 (${smc.sm[i]}), and its low in the dry weeks that followed`, Math.min(...win), 'm³/m³', 'ESA CCI Soil Moisture v09.2 (satellite, daily)');
  }
  const gr = cache('grace-districts.json');
  if (gr?.districts?.Amreli) {
    add('water_amreli', "Change in total water storage under Amreli since 2002 (GRACE satellites; groundwater + soil + surface water)", gr.districts.Amreli.trendCmPerYear, 'cm per year', gr.source, gr.note);
    const pb = ['Ludhiana', 'Sangrur', 'Kurukshetra'].map((n) => gr.districts[n]?.trendCmPerYear).filter((x) => x != null);
    if (pb.length) add('water_punjab', 'Same measure in Punjab and Haryana farm districts (Ludhiana, Sangrur, Kurukshetra), where pumping drains groundwater', Math.round((pb.reduce((a, b) => a + b, 0) / pb.length) * 10) / 10, 'cm per year', gr.source, gr.note);
  }
  const p25 = soilMoisturePercentile('Amreli', '2015-06-25'), p10 = soilMoisturePercentile('Amreli', '2015-07-10');
  if (p25 && p10) add('sm_percentile_2015', `Amreli's topsoil on 25 June 2015 was wetter than ${p25.percentile}% of the previous ${p25.years} years; by 10 July it was wetter than only`, p10.percentile, '% of past years', 'ESA CCI Soil Moisture v09.2 (satellite), earlier years only');
  const ivi = cache('imerg-vs-imd.json');
  if (ivi) {
    add('satellite_vs_gauges', `District monsoon seasons (2001-2025) where NASA's IMERG satellite rain differed from IMD rain gauges by more than 25% (median gap ${ivi.medianAbsDiffPct}%)`, ivi.shareOver25Pct, '%', 'NASA GPM IMERG Final V07 vs IMD gridded rainfall', ivi.note);
    if (ivi.districts.Amreli) add('satellite_amreli', "Median amount by which the satellite over-counted Amreli's monsoon rain compared with gauges", ivi.districts.Amreli.medianDiffPct, '%', 'NASA GPM IMERG Final V07 vs IMD gridded rainfall');
  }
  const national = JSON.parse(readFileSync(join(SERVER_DIR, 'data', 'national-facts.json'), 'utf8')).facts;
  memo = { local: out, national, note: 'local facts are computed from cached data; national facts were checked against their sources' };
  return memo;
}
