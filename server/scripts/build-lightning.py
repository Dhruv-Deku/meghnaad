"""Lightning climatology for India from NASA's TRMM Lightning Imaging Sensor (raw/lightning, gitignored;
downloaded from NASA GHRC with an Earthdata token):
  LIS 0.1 deg Very High Resolution Full / Monthly / Diurnal Climatology, 1998-2013 (Albrecht et al. 2016)
  LIS/OTD 0.5 deg High Resolution Full Climatology v2.3.2015 (cross-check)
Outputs (server/data/cache):
  lightning-grid.json       flashes/km2/year on a 0.1 deg grid over India (any village or point can look it up)
  lightning-districts.json  per district: mean/max flash density, monthly profile and lightning season,
                            hour-of-day profile and peak hour (local standard time), India rank
Run: python server/scripts/build-lightning.py
"""
import json, os
import h5py, numpy as np
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
L = os.path.join(ROOT, 'raw', 'lightning')
CACHE = os.path.join(ROOT, 'server', 'data', 'cache')
BOX = (68.0, 6.0, 98.0, 37.5)                              # lon0, lat0, lon1, lat1


def load(name, var):
    with h5py.File(os.path.join(L, name), 'r') as h:
        return h['Latitude'][:], h['Longitude'][:], h[var][:]


lat, lon, full = load('lis_vhrfc_1998_2013_v01.nc', 'VHRFC_LIS_FRD')          # (lat, lon) flashes/km2/yr
_, _, monthly = load('lis_vhrmc_1998_2013_v01.nc', 'VHRMC_LIS_FRD')          # (12, lat, lon) flashes/km2/day
_, _, diurnal = load('lis_vhrdc_1998_2013_v01.nc', 'VHRDC_LIS_FRD')          # (24, lat, lon) flashes/km2/hour
ii = np.where((lat >= BOX[1]) & (lat <= BOX[3]))[0]
jj = np.where((lon >= BOX[0]) & (lon <= BOX[2]))[0]
la, lo = lat[ii], lon[jj]
F = np.where(np.isfinite(full[np.ix_(ii, jj)]), full[np.ix_(ii, jj)], np.nan)
M = monthly[:, ii][:, :, jj]
D = diurnal[:, ii][:, :, jj]
order = np.argsort(la)                                     # store south -> north
la, F, M, D = la[order], F[order], M[:, order], D[:, order]
print(f'India window: {len(la)} x {len(lo)} cells; lat {la[0]:.2f}..{la[-1]:.2f}, lon {lo[0]:.2f}..{lo[-1]:.2f}')

# ---------- grid for point lookups ----------
grid = {'source': 'NASA TRMM LIS 0.1 deg Very High Resolution Full Climatology (VHRFC), 1998-2013, GHRC DAAC',
        'units': 'flashes per km2 per year', 'lat0': round(float(la[0]), 3), 'lon0': round(float(lo[0]), 3), 'res': 0.1,
        'nlat': len(la), 'nlon': len(lo),
        'values': [[None if not np.isfinite(v) else round(float(v), 1) for v in row] for row in F]}
json.dump(grid, open(os.path.join(CACHE, 'lightning-grid.json'), 'w'), separators=(',', ':'))

# ---------- districts ----------
feats = json.load(open(os.path.join(ROOT, 'web', 'public', 'india-districts.json'), encoding='utf-8'))['features']
geoms = [shape(f['geometry']).buffer(0) for f in feats]
names = [f['properties']['district'] for f in feats]
tree = STRtree(geoms)
cells = {}
for a in range(len(la)):
    for b in range(len(lo)):
        if not np.isfinite(F[a, b]):
            continue
        p = Point(float(lo[b]), float(la[a]))
        for k in tree.query(p):
            if geoms[k].contains(p):
                cells.setdefault(names[k], []).append((a, b)); break

days = np.array([31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
out = {}
for name, cs in cells.items():
    A, B = np.array([c[0] for c in cs]), np.array([c[1] for c in cs])
    fr = F[A, B]
    per_month = np.nanmean(M[:, A, B], axis=1) * days                             # flashes/km2/month
    hours = np.nanmean(D[:, A, B], axis=1)
    share_h = hours / hours.sum() * 100 if hours.sum() > 0 else hours
    share_m = per_month / per_month.sum() * 100 if per_month.sum() > 0 else per_month
    out[name] = {
        'flashesPerKm2Year': round(float(np.nanmean(fr)), 1), 'maxFlashesPerKm2Year': round(float(np.nanmax(fr)), 1),
        'monthlySharePct': [round(float(x), 1) for x in share_m],
        'seasonMonths': [m + 1 for m in range(12) if share_m[m] >= 10],
        'peakMonth': int(np.argmax(per_month)) + 1,
        'hourlySharePct': [round(float(x), 1) for x in share_h],
        'peakHourLocal': int(np.argmax(hours)),
        'afternoonEveningSharePct': round(float(share_h[12:21].sum())),            # 12:00-20:59 local standard time
        'cells': len(cs),
    }
ranked = sorted(out, key=lambda n: -out[n]['flashesPerKm2Year'])
for r, n in enumerate(ranked, 1):
    out[n]['indiaRank'] = r

# Cross-check against the combined LIS/OTD 0.5 deg climatology for one point.
with h5py.File(os.path.join(L, 'LISOTD_HRFC_V2.3.2015.nc'), 'r') as h:
    hl, hn, hf = h['Latitude'][:], h['Longitude'][:], h['HRFC_COM_FR'][:]
    amreli_hrfc = float(hf[np.abs(hl - 21.6).argmin(), np.abs(hn - 71.2).argmin()])

json.dump({'source': 'NASA TRMM LIS 0.1 deg Very High Resolution Full, Monthly and Diurnal Climatologies, 1998-2013 (GHRC DAAC)',
           'note': 'Satellite-observed flash density (cloud and ground flashes). Hours are local standard time. '
                   'seasonMonths = months holding at least 10% of the year\'s lightning.',
           'indiaMedianFlashesPerKm2Year': round(float(np.median([v['flashesPerKm2Year'] for v in out.values()])), 1),
           'districts': out}, open(os.path.join(CACHE, 'lightning-districts.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

a = out.get('Amreli')
print(f'{len(out)} districts. India median {np.median([v["flashesPerKm2Year"] for v in out.values()]):.1f} flashes/km2/yr')
print(f'Amreli: {a["flashesPerKm2Year"]} flashes/km2/yr (rank {a["indiaRank"]}/{len(out)}), season months {a["seasonMonths"]}, '
      f'peak month {a["peakMonth"]}, peak hour {a["peakHourLocal"]}:00, {a["afternoonEveningSharePct"]}% between 12:00-21:00 '
      f'| LIS/OTD 0.5 deg cross-check: {amreli_hrfc:.1f}')
print('top 5:', [(n, out[n]['flashesPerKm2Year']) for n in ranked[:5]])
print(f'grid file {os.path.getsize(os.path.join(CACHE, "lightning-grid.json")) // 1024} KB, districts file {os.path.getsize(os.path.join(CACHE, "lightning-districts.json")) // 1024} KB')
