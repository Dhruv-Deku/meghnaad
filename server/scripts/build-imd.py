"""Monsoon onset + false-start analysis over IMD 0.25 deg daily gridded rainfall
(raw/imd/ind{year}_rfp25.grd, 135 x 129 float32 per day, -999 = missing/outside India).

Definitions (ours, modelled on standard agronomic onset criteria):
  onset       first day from 20 May with >= 20 mm over 3 days (a rain farmers sow on)
  false start a run of >= 10 consecutive days each < 2.5 mm beginning within
              20 days after onset, i.e. the seed would sit in drying soil
  severe      the same, but the dry run lasts >= 15 days

Outputs (small, shipped with the app):
  server/data/cache/imd-districts.json  per-district false-start frequency + onset
  server/data/cache/imd-amreli.json     year-by-year detail for the Amreli cell
Run: python server/scripts/build-imd.py   (re-run as more years finish downloading)
"""
import glob, json, os, re
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
IMD = os.path.join(ROOT, 'raw', 'imd')
CACHE = os.path.join(ROOT, 'server', 'data', 'cache')
NX, NY, LAT0, LON0, RES = 135, 129, 6.5, 66.5, 0.25
ONSET_MM, DRY_MM, DRY_RUN, WINDOW = 20.0, 2.5, 10, 20
SEVERE_RUN = 15   # a dry spell this long usually forces re-sowing
AMRELI = (21.60, 71.22)


def load_year(y):
    a = np.fromfile(os.path.join(IMD, f'ind{y}_rfp25.grd'), dtype='<f4')
    return a.reshape(-1, NY, NX)


def analyse(series, start_doy):
    """series: daily mm for one cell from start_doy onwards. Returns onset idx, false-start info."""
    s3 = np.convolve(series, np.ones(3), 'valid')
    hits = np.nonzero(s3 >= ONSET_MM)[0]
    if hits.size == 0 or hits[0] > 90:          # no sowing rain by mid-August
        return None, None
    onset = int(hits[0]) + 2                     # day the 3-day total crosses 20 mm
    dry = series < DRY_MM
    run = 0
    for k in range(onset + 1, min(onset + 1 + WINDOW + DRY_RUN, len(series))):
        run = run + 1 if dry[k] else 0
        if run >= DRY_RUN and k - run + 1 <= onset + WINDOW:
            start = k - run + 1
            while k + 1 < len(series) and dry[k + 1]:   # measure the whole dry spell
                k += 1
            return onset, {'dryStart': start, 'dryDays': k - start + 1}
    return onset, None


years = sorted(int(re.search(r'ind(\d{4})_', f).group(1)) for f in glob.glob(os.path.join(IMD, 'ind*_rfp25.grd')))
print(f'{len(years)} years available: {years[0]}-{years[-1]}')

# District lookup for every 0.25 deg cell centre (bounding-box prefilter + ray casting)
with open(os.path.join(ROOT, 'web', 'public', 'india-districts.json'), encoding='utf-8') as f:
    districts = json.load(f)['features']
polys = []
for ft in districts:
    g = ft['geometry']
    for p in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']):
        ring = np.array(p[0])
        polys.append((ft['properties']['district'], ring, ring[:, 0].min(), ring[:, 0].max(), ring[:, 1].min(), ring[:, 1].max()))


def in_ring(x, y, r):
    xi, yi, xj, yj = r[:, 0], r[:, 1], np.roll(r[:, 0], 1), np.roll(r[:, 1], 1)
    cross = ((yi > y) != (yj > y)) & (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi)
    return bool(np.count_nonzero(cross) % 2)


def district_of(lon, lat):
    for name, r, x0, x1, y0, y1 in polys:
        if x0 <= lon <= x1 and y0 <= lat <= y1 and in_ring(lon, lat, r):
            return name
    return None


first = load_year(years[-1])
land = first[0] > -998
cells = [(i, j) for i in range(NY) for j in range(NX) if land[i, j]]
cell_district = {c: district_of(LON0 + c[1] * RES, LAT0 + c[0] * RES) for c in cells}
print(f'{len(cells)} land cells, {sum(1 for v in cell_district.values() if v)} matched to districts')

ai, aj = round((AMRELI[0] - LAT0) / RES), round((AMRELI[1] - LON0) / RES)
by_district = {}
amreli_years = []
for y in years:
    d = load_year(y)
    start = 139 if d.shape[0] == 365 else 140    # 20 May (0-based day of year)
    season = np.clip(d[start:start + 150], 0, None)
    for (i, j) in cells:
        name = cell_district[(i, j)]
        if not name:
            continue
        onset, fs = analyse(season[:, i, j], start)
        rec = by_district.setdefault(name, {})
        rec.setdefault(y, []).append((onset, fs is not None, bool(fs and fs['dryDays'] >= SEVERE_RUN)))
    onset, fs = analyse(season[:, ai, aj], start)
    jjas = d[151:273, ai, aj] if d.shape[0] == 365 else d[152:274, ai, aj]
    to_date = lambda k: str(np.datetime64(f'{y}-01-01') + np.timedelta64(start + k, 'D'))
    amreli_years.append({
        'year': y,
        'onset': to_date(onset) if onset is not None else None,
        'falseStart': fs is not None,
        'dryFrom': to_date(fs['dryStart']) if fs else None,
        'dryDays': fs['dryDays'] if fs else None,
        'jjasMm': round(float(np.clip(jjas, 0, None).sum())),
        'daily': [round(float(v), 1) for v in season[:75, ai, aj]] if fs else None,  # 20 May - 2 Aug
    })
    print(f'  {y}: Amreli onset {amreli_years[-1]["onset"]}  false start={fs is not None}')

out = []
for name, yrs in sorted(by_district.items()):
    recent = [yy for yy in yrs if yy >= years[-1] - 29]
    def pct(ys, k=1):
        flags = [r[k] for yy in ys for r in yrs[yy]]
        return round(100 * sum(flags) / len(flags)) if flags else None
    onsets = [r[0] for yy in recent for r in yrs[yy] if r[0] is not None]
    out.append({'district': name, 'falseStartPctAll': pct(list(yrs)), 'falseStartPct30y': pct(recent),
                'severePctAll': pct(list(yrs), 2), 'severePct30y': pct(recent, 2),
                'medianOnsetDaysAfter20May': int(np.median(onsets)) if onsets else None,
                'cells': len(yrs[years[-1]])})

meta = {'source': 'IMD 0.25 deg daily gridded rainfall (Pai et al. 2014), imdpune.gov.in',
        'years': [years[0], years[-1]], 'nYears': len(years),
        'definition': f'severe = dry run >= {SEVERE_RUN} days; onset = first >= {ONSET_MM:.0f} mm in 3 days after 20 May; false start = >= {DRY_RUN} consecutive days < {DRY_MM} mm starting within {WINDOW} days of onset'}
with open(os.path.join(CACHE, 'imd-districts.json'), 'w') as f:
    json.dump({**meta, 'districts': out}, f, separators=(',', ':'))
with open(os.path.join(CACHE, 'imd-amreli.json'), 'w') as f:
    json.dump({**meta, 'cell': {'lat': LAT0 + ai * RES, 'lon': LON0 + aj * RES}, 'years': amreli_years}, f, separators=(',', ':'))
fs_years = [r['year'] for r in amreli_years if r['falseStart']]
print(f'Amreli false-start years: {fs_years} ({len(fs_years)}/{len(years)})')
print(f'saved imd-districts.json ({len(out)} districts) and imd-amreli.json')
