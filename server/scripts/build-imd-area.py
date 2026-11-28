"""IMD 0.25 deg daily rainfall for an 8x8-cell box around Amreli, 15 May - 31 July 2010-2025.
The Crowd agent's simulated neighbour reports for a replay date are interpolated from
these real gauge-grid values, so the demo crowd matches what actually fell that day.
Output: server/data/cache/imd-amreli-area.json
Run: python server/scripts/build-imd-area.py
"""
import datetime as dt, json, os
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
IMD = os.path.join(ROOT, 'raw', 'imd')
OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'imd-amreli-area.json')
NX, NY, LAT0, LON0, RES = 135, 129, 6.5, 66.5, 0.25
LATS = [20.75 + RES * k for k in range(8)]     # 20.75 .. 22.50
LONS = [70.50 + RES * k for k in range(8)]     # 70.50 .. 72.25
rows = [round((la - LAT0) / RES) for la in LATS]
cols = [round((lo - LON0) / RES) for lo in LONS]

days = {}
for y in range(2010, 2026):
    a = np.fromfile(os.path.join(IMD, f'ind{y}_rfp25.grd'), dtype='<f4').reshape(-1, NY, NX)
    start = dt.date(y, 5, 15).timetuple().tm_yday - 1
    for k in range(78):                                  # 15 May - 31 Jul
        grid = a[start + k][np.ix_(rows, cols)]
        d = dt.date(y, 5, 15) + dt.timedelta(k)
        days[str(d)] = [[None if v < 0 else round(float(v), 1) for v in r] for r in grid]

with open(OUT, 'w') as f:
    json.dump({'source': 'IMD 0.25 deg daily gridded rainfall (Pai et al. 2014), imdpune.gov.in',
               'units': 'mm/day', 'lats': LATS, 'lons': LONS, 'days': days}, f, separators=(',', ':'))
print(f'{len(days)} days, {len(LATS)}x{len(LONS)} cells -> {os.path.getsize(OUT) // 1024} KB')
