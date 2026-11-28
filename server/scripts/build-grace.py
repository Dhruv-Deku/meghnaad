"""Total water storage change for every district from NASA/JPL GRACE and GRACE-FO mascons
(RL06.3 v04 CRI, monthly, Apr 2002 - Sep 2026; raw/grace, gitignored, downloaded via PO.DAAC with an
Earthdata token). GRACE weighs all water below a place (groundwater + soil water + surface water), so
long-term declines in India's farm belts mostly reflect groundwater pumping.
Values: liquid water equivalent thickness anomaly (cm) x the CRI land scale factor, relative to 2004-2009.
Output: server/data/cache/grace-districts.json
  trendCmPerYear (2002-2026), last12MonthsCm, lowestCm (+ month), series (monthly, mm, compact)
Note: mascons are ~3 deg (~300 km), so neighbouring districts share signals; this is a regional measure.
Run: python server/scripts/build-grace.py
"""
import datetime as dt, json, os
import h5py, numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
F = os.path.join(ROOT, 'raw', 'grace', 'GRCTellus.JPL.200204_202609.GLO.RL06.3M.MSCNv04CRI.nc')

with h5py.File(F, 'r') as h:
    lat, lon, t = h['lat'][:], h['lon'][:], h['time'][:]
    land = h['land_mask'][:] == 1
    sf = h['scale_factor'][:]
    lwe = h['lwe_thickness'][:] * np.where(land & (np.abs(sf) < 100), sf, np.nan)[None, :, :]
land_i, land_j = np.where(land & np.isfinite(lwe).all(axis=0) & (np.abs(lwe) < 500).all(axis=0))
months = [(dt.date(2002, 1, 1) + dt.timedelta(days=float(x))).strftime('%Y-%m') for x in t]
years = np.array([(dt.date(2002, 1, 1) + dt.timedelta(days=float(x))).toordinal() for x in t]) / 365.25


def centroid(geom):
    polys = [geom['coordinates']] if geom['type'] == 'Polygon' else geom['coordinates']
    ax = ay = at = 0.0
    for p in polys:
        r = p[0]
        for (x0, y0), (x1, y1) in zip(r, r[1:]):
            c = x0 * y1 - x1 * y0
            at += c; ax += (x0 + x1) * c; ay += (y0 + y1) * c
    return (ax / (3 * at), ay / (3 * at)) if abs(at) > 1e-12 else tuple(polys[0][0][0])


feats = json.load(open(os.path.join(ROOT, 'web', 'public', 'india-districts.json'), encoding='utf-8'))['features']
out = {}
for ft in feats:
    x, y = centroid(ft['geometry'])
    # Nearest valid land cell (coastal and island districts otherwise land on ocean cells).
    d2 = (lat[land_i] - y) ** 2 + ((lon[land_j] - (x % 360) + 180) % 360 - 180) ** 2
    k_ = int(np.argmin(d2))
    if d2[k_] > 1.0:                                   # more than ~1 deg from any valid land cell
        continue
    s = lwe[:, land_i[k_], land_j[k_]].astype('float64')
    k = np.polyfit(years, s, 1)[0]
    lo = int(np.argmin(s))
    out[ft['properties']['district']] = {
        'trendCmPerYear': round(float(k), 2), 'last12MonthsCm': round(float(s[-12:].mean()), 1),
        'lowestCm': round(float(s[lo]), 1), 'lowestMonth': months[lo],
        'series': [int(round(v * 10)) for v in s],                     # mm
    }

json.dump({'source': 'NASA/JPL GRACE & GRACE-FO mascons RL06.3 v04 CRI (PO.DAAC)', 'units': 'cm of water (anomaly vs 2004-2009)',
           'months': months, 'note': 'Total water storage (groundwater + soil + surface water); ~300 km mascons, so a regional signal. '
           'GRACE has an 11-month gap between missions (2017-2018).', 'districts': out},
          open(os.path.join(ROOT, 'server', 'data', 'cache', 'grace-districts.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

a = out['Amreli']
fall = sorted(out.items(), key=lambda kv: kv[1]['trendCmPerYear'])[:5]
print(f'{len(out)} districts, {len(months)} months ({months[0]}..{months[-1]})')
print(f"Amreli: trend {a['trendCmPerYear']} cm/yr, last 12 months {a['last12MonthsCm']} cm, lowest {a['lowestCm']} cm in {a['lowestMonth']}")
print('fastest falling:', [(n, v['trendCmPerYear']) for n, v in fall])
print('size', os.path.getsize(os.path.join(ROOT, 'server', 'data', 'cache', 'grace-districts.json')) // 1024, 'KB')
