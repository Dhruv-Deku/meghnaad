"""NASA GPM IMERG Final daily rain (V07, 0.1 deg) for India, 15 May - 31 Oct 2001-2025 (raw/imerg),
compared with IMD's gauge-based gridded rainfall district by district.
Outputs (server/data/cache):
  imerg-districts.json   daily district-mean IMERG rain, packed: one byte per day = mm (254 = 254 mm or more,
                         255 = no data), base64 per district; plus June-September totals per year
  imerg-vs-imd.json      per district and year: IMERG vs IMD June-September totals and the % difference
Run: python server/scripts/build-imerg.py
"""
import base64, glob, json, os
import h5py, numpy as np
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
RAW = os.path.join(ROOT, 'raw', 'imerg')
CACHE = os.path.join(ROOT, 'server', 'data', 'cache')
LON = -179.95 + 0.1 * np.arange(2480, 2781)
LAT = -89.95 + 0.1 * np.arange(960, 1276)

files = sorted(glob.glob(os.path.join(RAW, '*.nc4')))
dates = [f'{os.path.basename(f)[:4]}-{os.path.basename(f)[4:6]}-{os.path.basename(f)[6:8]}' for f in files]
print(f'{len(files)} IMERG days, {dates[0]} .. {dates[-1]}')

feats = json.load(open(os.path.join(ROOT, 'web', 'public', 'india-districts.json'), encoding='utf-8'))['features']
geoms = [shape(f['geometry']).buffer(0) for f in feats]
names = [f['properties']['district'] for f in feats]
tree = STRtree(geoms)
label = np.full((len(LON), len(LAT)), -1, dtype=int)                 # (lon, lat) to match the file order
for a in range(len(LON)):
    for b in range(len(LAT)):
        p = Point(float(LON[a]), float(LAT[b]))
        for k in tree.query(p):
            if geoms[k].contains(p):
                label[a, b] = k; break
flat = label.ravel()
used = sorted(set(flat[flat >= 0].tolist()))
print(f'{len(used)} districts have IMERG cells')

daily = {k: bytearray() for k in used}
jjas = {k: {} for k in used}
for f, d in zip(files, dates):
    with h5py.File(f, 'r') as h:
        pr = h['precipitation'][0].astype('float64').ravel()
    pr[(pr < 0) | (pr > 2000)] = np.nan
    ok = (flat >= 0) & ~np.isnan(pr)
    sums = np.bincount(flat[ok], weights=pr[ok], minlength=len(names))
    counts = np.bincount(flat[ok], minlength=len(names))
    in_jjas = d[5:7] in ('06', '07', '08', '09')
    for k in used:
        if counts[k]:
            mm = sums[k] / counts[k]
            daily[k].append(min(254, int(round(mm))))
            if in_jjas:
                jjas[k][d[:4]] = jjas[k].get(d[:4], 0.0) + mm
        else:
            daily[k].append(255)

json.dump({'source': 'NASA GPM IMERG Final daily V07 (0.1 deg), GES DISC', 'dates': dates,
           'encoding': 'base64 bytes, one per date = district-mean rain in mm (254 = 254+, 255 = no data)',
           'districts': {names[k]: {'daily': base64.b64encode(bytes(daily[k])).decode(),
                                    'jjasMm': {y: round(v) for y, v in jjas[k].items()}} for k in used}},
          open(os.path.join(CACHE, 'imerg-districts.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

imd = json.load(open(os.path.join(CACHE, 'imd-district-normals.json'), encoding='utf-8'))['districts']
cmp_out, diffs = {}, []
for k in used:
    n = names[k]
    if n not in imd:
        continue
    rows = {}
    for y, sat in jjas[k].items():
        gauge = imd[n]['jjasByYear'].get(y)
        # A full June-September season only (122 days); partial seasons would bias the comparison.
        if gauge and sum(1 for d in dates if d.startswith(y) and d[5:7] in ('06', '07', '08', '09')) == 122:
            pct = round(100 * (sat - gauge) / gauge)
            rows[y] = {'imergMm': round(sat), 'imdMm': gauge, 'diffPct': pct}
            diffs.append(abs(pct))
    if rows:
        med = float(np.median([r['diffPct'] for r in rows.values()]))
        cmp_out[n] = {'years': rows, 'medianDiffPct': round(med), 'medianAbsDiffPct': round(float(np.median([abs(r['diffPct']) for r in rows.values()])))}
json.dump({'source': 'NASA GPM IMERG Final V07 vs IMD 0.25 deg gauge-based gridded rainfall, June-September totals',
           'note': 'Positive = satellite saw more rain than the gauges. Both are gridded products; IMD is built from rain gauges.',
           'medianAbsDiffPct': round(float(np.median(diffs))), 'shareOver25Pct': round(100 * float(np.mean(np.array(diffs) > 25))),
           'districts': cmp_out}, open(os.path.join(CACHE, 'imerg-vs-imd.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

a = cmp_out.get('Amreli')
print(f'district-seasons compared: {len(diffs)}; median |difference| {np.median(diffs):.0f}%; over 25% off in {100 * np.mean(np.array(diffs) > 25):.0f}% of them')
if a: print('Amreli:', a['medianDiffPct'], '% median,', {y: a['years'][y]['diffPct'] for y in sorted(a['years'])[-6:]})
print('sizes:', os.path.getsize(os.path.join(CACHE, 'imerg-districts.json')) // 1024, 'KB,', os.path.getsize(os.path.join(CACHE, 'imerg-vs-imd.json')) // 1024, 'KB')
