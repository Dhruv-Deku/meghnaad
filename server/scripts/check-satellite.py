"""How well the Satellite agent's number matches the rain gauges at Amreli, 2015-2025 monsoons (Jun-Sep).

Agent logic (agents/satellite.js): heaviest NASA IMERG value of the two UTC days that overlap the
farmer's day. Truth: IMD 0.25 deg gauge-based grid, same cell.

  python server/scripts/check-satellite.py    -> server/data/cache/satellite-check.json
"""
import json, os
from datetime import date, timedelta
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
CACHE = os.path.join(ROOT, 'server', 'data', 'cache')
NX, NY = 135, 129

nasa = json.load(open(os.path.join(CACHE, 'nasa-power-amreli.json')))
imerg = {d['date']: d['imergMm'] for d in nasa['days']}
lat, lon = nasa['place']['lat'], nasa['place']['lon']
iy, ix = round((lat - 6.5) / 0.25), round((lon - 66.5) / 0.25)

pairs = []
for y in range(2015, 2026):
    g = np.fromfile(os.path.join(ROOT, 'raw', 'imd', f'ind{y}_rfp25.grd'), dtype='<f4').reshape(-1, NY, NX)[:, iy, ix]
    d = date(y, 6, 1)
    while d <= date(y, 9, 30):
        s = [v for v in (imerg.get((d + timedelta(k)).isoformat()) for k in (-1, 0)) if v is not None]
        gauge = g[d.timetuple().tm_yday - 1]
        if gauge >= 0 and s:
            pairs.append((float(gauge), max(s)))
        d += timedelta(days=1)

g, s = np.array(pairs).T
big = g >= 50
out = {
    'source': 'NASA GPM IMERG via NASA POWER (heaviest of 2 UTC days, as the agent uses it) vs IMD 0.25 deg gauge grid, Amreli cell',
    'period': 'June-September 2015-2025', 'days': len(pairs),
    'rainDays': {'gaugeDays': int((g >= 2.5).sum()), 'satelliteSawPct': round(100 * float((s[g >= 2.5] >= 2.5).mean())),
                 'satelliteRainOnDryGaugeDayPct': round(100 * float((s[g < 2.5] >= 2.5).mean()))},
    'bigRainDays': {'gaugeDaysOver50mm': int(big.sum()), 'satelliteOver25mmPct': round(100 * float((s[big] >= 25).mean())),
                    'satelliteOver25mmOnDryGaugeDayPct': round(100 * float((s[g < 2.5] >= 25).mean()), 1),
                    'medianSatelliteToGaugeRatio': round(float(np.median(s[big] / g[big])), 2)},
    'correlation': round(float(np.corrcoef(g, s)[0, 1]), 2),
}
json.dump(out, open(os.path.join(CACHE, 'satellite-check.json'), 'w'), indent=1)
print(json.dumps(out, indent=1))
