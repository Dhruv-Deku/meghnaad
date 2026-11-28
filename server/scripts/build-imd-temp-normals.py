"""District temperature climate for all of India from IMD 1 deg daily max/min temperature (raw/imdtemp):
  tmaxNormalC / tminNormalC   monthly means, 1991-2020
  heatDaysPerYear             days at or above 40 C (IMD heat-wave territory for the plains), 1996-2025 average
  coldNightsPerYear           nights at or below 4 C (IMD cold-wave threshold, plains), 1996-2025 average
  hottestC / coldestC         extremes 1996-2025
  warmingCPerDecade           trend of the annual mean temperature, 1951-2025
Each district takes the 1 deg cell containing its centre, so small districts share values with neighbours.
Output: server/data/cache/imd-district-temperature.json
Run: python server/scripts/build-imd-temp-normals.py
"""
import json, os
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
RAW = os.path.join(ROOT, 'raw', 'imdtemp')
OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'imd-district-temperature.json')
N, LAT0, LON0 = 31, 7.5, 67.5


def load(kind, y):
    a = np.fromfile(os.path.join(RAW, f'{kind}_{y}.grd'), dtype='<f4').reshape(-1, N, N)
    return np.where((a > -50) & (a < 60), a, np.nan)


def centroid(geom):
    polys = [geom['coordinates']] if geom['type'] == 'Polygon' else geom['coordinates']
    ax = ay = at = 0.0
    for p in polys:
        r = p[0]
        for (x0, y0), (x1, y1) in zip(r, r[1:]):
            c = x0 * y1 - x1 * y0
            at += c; ax += (x0 + x1) * c; ay += (y0 + y1) * c
    return (ax / (3 * at), ay / (3 * at)) if abs(at) > 1e-12 else tuple(polys[0][0][0])


districts = json.load(open(os.path.join(ROOT, 'web', 'public', 'india-districts.json'), encoding='utf-8'))['features']
cells = {}
for ft in districts:
    x, y = centroid(ft['geometry'])
    cells[ft['properties']['district']] = (int(round(y - LAT0)), int(round(x - LON0)))

years = range(1951, 2026)
annual_mean, heat, cold, hot_max, cold_min = {}, {}, {}, {}, {}
mon_tmax, mon_tmin = [], []
for y in years:
    tx, tn = load('maxtemp', y), load('mintemp', y)
    annual_mean[y] = np.nanmean((tx + tn) / 2, axis=0)
    if y >= 1996:
        heat[y], cold[y] = np.sum(tx >= 40, axis=0), np.sum(tn <= 4, axis=0)
        hot_max[y], cold_min[y] = np.nanmax(tx, axis=0), np.nanmin(tn, axis=0)
    if 1991 <= y <= 2020:
        e = np.cumsum([0, 31, 29 if tx.shape[0] == 366 else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
        mon_tmax.append(np.stack([np.nanmean(tx[e[m]:e[m + 1]], axis=0) for m in range(12)]))
        mon_tmin.append(np.stack([np.nanmean(tn[e[m]:e[m + 1]], axis=0) for m in range(12)]))
mtx, mtn = np.nanmean(np.stack(mon_tmax), axis=0), np.nanmean(np.stack(mon_tmin), axis=0)
yr = np.array(list(years), dtype=float)

out = {}
for name, (i, j) in cells.items():
    if not (0 <= i < N and 0 <= j < N) or np.isnan(mtx[0, i, j]):
        continue
    series = np.array([annual_mean[y][i, j] for y in years])
    ok = ~np.isnan(series)
    slope = np.polyfit(yr[ok], series[ok], 1)[0] * 10 if ok.sum() > 30 else None
    out[name] = {
        'cell': [LAT0 + i, LON0 + j],
        'tmaxNormalC': [round(float(v), 1) for v in mtx[:, i, j]],
        'tminNormalC': [round(float(v), 1) for v in mtn[:, i, j]],
        'heatDaysPerYear': round(float(np.mean([heat[y][i, j] for y in heat])), 1),
        'coldNightsPerYear': round(float(np.mean([cold[y][i, j] for y in cold])), 1),
        'hottestC': round(float(np.nanmax([hot_max[y][i, j] for y in hot_max])), 1),
        'coldestC': round(float(np.nanmin([cold_min[y][i, j] for y in cold_min])), 1),
        'warmingCPerDecade': round(float(slope), 2) if slope is not None else None,
    }

json.dump({'source': 'IMD 1 deg daily gridded max/min temperature (imdpune.gov.in)', 'normalPeriod': '1991-2020',
           'extremesPeriod': '1996-2025', 'trendPeriod': '1951-2025',
           'note': 'A 1 deg (~110 km) grid smooths local extremes; small districts share their cell with neighbours.',
           'districts': out}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
a = out['Amreli']
w = sorted(v['warmingCPerDecade'] for v in out.values() if v['warmingCPerDecade'] is not None)
print(f'{len(out)} districts, {os.path.getsize(OUT) // 1024} KB')
print(f"Amreli: May Tmax {a['tmaxNormalC'][4]} C, Jan Tmin {a['tminNormalC'][0]} C, heat days {a['heatDaysPerYear']}/yr, "
      f"cold nights {a['coldNightsPerYear']}/yr, warming {a['warmingCPerDecade']} C/decade")
print(f'India median warming {w[len(w) // 2]} C/decade')
