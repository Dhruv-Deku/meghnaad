"""District rainfall climate for all of India from IMD 0.25 deg gridded rainfall (raw/imd):
  monthlyNormalMm   mean rain per month, 1991-2020 (the standard WMO normal period)
  jjasNormalMm      June-September normal
  jjasByYear        June-September total for each year 1996-2025 (for "this year vs normal")
  jjasCvPct         year-to-year variability of the monsoon (coefficient of variation)
  driestYear / wettestYear in the last 30
Output: server/data/cache/imd-district-normals.json
Run: python server/scripts/build-imd-normals.py   (takes a few minutes)
"""
import json, os
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
IMD = os.path.join(ROOT, 'raw', 'imd')
OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'imd-district-normals.json')
NX, NY, LAT0, LON0, RES = 135, 129, 6.5, 66.5, 0.25

with open(os.path.join(ROOT, 'web', 'public', 'india-districts.json'), encoding='utf-8') as f:
    districts = json.load(f)['features']
polys = []
for ft in districts:
    g = ft['geometry']
    for p in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']):
        r = np.array(p[0])
        polys.append((ft['properties']['district'], r, r[:, 0].min(), r[:, 0].max(), r[:, 1].min(), r[:, 1].max()))


def district_of(lon, lat):
    for name, r, x0, x1, y0, y1 in polys:
        if x0 <= lon <= x1 and y0 <= lat <= y1:
            xi, yi, xj, yj = r[:, 0], r[:, 1], np.roll(r[:, 0], 1), np.roll(r[:, 1], 1)
            if np.count_nonzero(((yi > lat) != (yj > lat)) & (lon < (xj - xi) * (lat - yi) / (yj - yi + 1e-12) + xi)) % 2:
                return name
    return None


land = np.fromfile(os.path.join(IMD, 'ind2025_rfp25.grd'), dtype='<f4').reshape(-1, NY, NX)[0] > -998
labels = np.full((NY, NX), -1, dtype=int)
names = []
for i in range(NY):
    for j in range(NX):
        if land[i, j]:
            d = district_of(LON0 + j * RES, LAT0 + i * RES)
            if d:
                if d not in names:
                    names.append(d)
                labels[i, j] = names.index(d)
print(f'{len(names)} districts with grid cells')

month_edges = lambda leap: np.cumsum([0, 31, 29 if leap else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
monthly = {y: None for y in range(1991, 2021)}
jjas = {}
for y in range(1991, 2026):
    a = np.clip(np.fromfile(os.path.join(IMD, f'ind{y}_rfp25.grd'), dtype='<f4').reshape(-1, NY, NX), 0, None)
    e = month_edges(a.shape[0] == 366)
    per_month = np.stack([a[e[m]:e[m + 1]].sum(axis=0) for m in range(12)])       # 12 x NY x NX
    if y <= 2020:
        monthly[y] = per_month
    jjas[y] = per_month[5:9].sum(axis=0)
    print(f'  {y}', end='', flush=True)
print()

mon_normal = np.mean(np.stack([monthly[y] for y in range(1991, 2021)]), axis=0)      # 12 x NY x NX
out = {}
for k, name in enumerate(names):
    m = labels == k
    series = {y: round(float(jjas[y][m].mean())) for y in range(1996, 2026)}
    vals = np.array(list(series.values()), dtype=float)
    normal = [round(float(mon_normal[mm][m].mean())) for mm in range(12)]
    out[name] = {
        'cells': int(m.sum()), 'monthlyNormalMm': normal, 'jjasNormalMm': int(sum(normal[5:9])),
        'jjasByYear': series, 'jjasCvPct': round(float(vals.std() / vals.mean() * 100)) if vals.mean() else None,
        'driestYear': int(min(series, key=series.get)), 'wettestYear': int(max(series, key=series.get)),
    }

json.dump({'source': 'IMD 0.25 deg daily gridded rainfall (Pai et al. 2014)', 'normalPeriod': '1991-2020',
           'districts': out}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
a = out.get('Amreli')
print(f'saved {os.path.getsize(OUT) // 1024} KB; Amreli JJAS normal {a["jjasNormalMm"]} mm, CV {a["jjasCvPct"]}%, '
      f'driest {a["driestYear"]} ({a["jjasByYear"][str(a["driestYear"])] if isinstance(next(iter(a["jjasByYear"])), str) else a["jjasByYear"][a["driestYear"]]} mm), wettest {a["wettestYear"]}')
