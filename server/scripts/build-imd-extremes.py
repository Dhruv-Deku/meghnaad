"""Rain-day climate for every district from IMD 0.25 deg daily rainfall (raw/imd), 1996-2025, using IMD's
own rainfall categories (IMD Forecasting Circular / terminology):
  rainy day >= 2.5 mm, heavy >= 64.5 mm, very heavy >= 115.6 mm, extremely heavy >= 204.5 mm
Per district (cell-averaged): rainy days per year and per monsoon, heavy / very heavy / extremely heavy
days per decade (in any cell of the district), the median longest monsoon dry spell, and the trend in
heavy-rain days (are downpours getting more frequent?).
Output: server/data/cache/imd-district-extremes.json
Run: python server/scripts/build-imd-extremes.py
"""
import json, os
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
IMD = os.path.join(ROOT, 'raw', 'imd')
NX, NY, LAT0, LON0, RES = 135, 129, 6.5, 66.5, 0.25
YEARS = range(1996, 2026)

# Label every grid cell with the district its centre falls in.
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

stats = {k: [] for k in ('rainy', 'rainyJJAS', 'heavy', 'vheavy', 'xheavy', 'dryspell')}
for y in YEARS:
    a = np.clip(np.fromfile(os.path.join(IMD, f'ind{y}_rfp25.grd'), dtype='<f4').reshape(-1, NY, NX), 0, None)
    jun1 = 151 + (a.shape[0] == 366)
    jjas = a[jun1:jun1 + 122]
    stats['rainy'].append((a >= 2.5).sum(axis=0))
    stats['rainyJJAS'].append((jjas >= 2.5).sum(axis=0))
    stats['heavy'].append((a >= 64.5).sum(axis=0))
    stats['vheavy'].append((a >= 115.6).sum(axis=0))
    stats['xheavy'].append((a >= 204.5).sum(axis=0))
    # Longest run of dry days (< 2.5 mm) inside June-September, per cell.
    dry = jjas < 2.5
    run = np.zeros(dry.shape[1:], dtype=int); best = np.zeros_like(run)
    for d in dry:
        run = np.where(d, run + 1, 0); best = np.maximum(best, run)
    stats['dryspell'].append(best)
    print(f' {y}', end='', flush=True)
print()

S = {k: np.stack(v) for k, v in stats.items()}                      # years x NY x NX
yr = np.array(list(YEARS), dtype=float)
out = {}
for k, name in enumerate(names):
    m = labels == k
    cell = lambda key: S[key][:, m]                                  # years x cells
    heavy_any = (cell('heavy') > 0).sum(axis=1)                      # years with >= 1 heavy day somewhere
    heavy_series = cell('heavy').mean(axis=1)
    trend = np.polyfit(yr, heavy_series, 1)[0] * 10
    out[name] = {
        'rainyDaysPerYear': round(float(cell('rainy').mean()), 1),
        'monsoonRainyDays': round(float(cell('rainyJJAS').mean()), 1),
        'heavyDaysPerDecade': round(float(cell('heavy').mean() * 10), 1),
        'veryHeavyDaysPerDecade': round(float(cell('vheavy').mean() * 10), 1),
        'extremelyHeavyDaysPerDecade': round(float(cell('xheavy').mean() * 10), 2),
        'yearsWithAHeavyDayPct': round(100 * float((heavy_any > 0).mean())),
        'medianLongestMonsoonDrySpellDays': int(np.median(cell('dryspell').mean(axis=1))),
        'heavyDaysTrendPerDecade': round(float(trend), 2),
    }

json.dump({'source': 'IMD 0.25 deg daily gridded rainfall', 'period': '1996-2025',
           'categories': {'rainyDay': '>= 2.5 mm', 'heavy': '>= 64.5 mm', 'veryHeavy': '>= 115.6 mm', 'extremelyHeavy': '>= 204.5 mm'},
           'note': 'Per-decade counts are per grid cell (~27 km), averaged over the district.',
           'districts': out}, open(os.path.join(ROOT, 'server', 'data', 'cache', 'imd-district-extremes.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, separators=(',', ':'))
a = out['Amreli']
print(f'{len(out)} districts. Amreli: {a}')
up = sorted(out.items(), key=lambda kv: -kv[1]['heavyDaysTrendPerDecade'])[:3]
print('fastest-rising heavy-rain districts:', [(n, v['heavyDaysTrendPerDecade']) for n, v in up])
