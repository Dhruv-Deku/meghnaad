"""Satellite soil moisture for India's sowing seasons from ESA CCI Soil Moisture v09.2 COMBINED
(daily, 0.25 deg, top few cm, CC-BY 4.0; raw/soilmoisture, gitignored), 15 May - 31 Aug, 2014-2024.
Outputs (server/data/cache):
  sm-chital.json      daily volumetric soil moisture (m3/m3) at Chital's cell, every season
  sm-districts.json   daily district-mean soil moisture for every district, packed as bytes
                      (value = round(sm * 250), 255 = no data) in base64, one string per district
Run: python server/scripts/build-soil-moisture.py
"""
import base64, datetime as dt, glob, json, os, re
import h5py, numpy as np
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
RAW = os.path.join(ROOT, 'raw', 'soilmoisture')
CACHE = os.path.join(ROOT, 'server', 'data', 'cache')
CHITAL = (21.7402, 71.2268)
LAT_RANGE, LON_RANGE = (6.0, 38.0), (68.0, 98.0)

files = sorted(glob.glob(os.path.join(RAW, 'ESACCI-SOILMOISTURE-*.nc')))
dates = [re.search(r'COMBINED-(\d{8})', f).group(1) for f in files]
dates = [f'{d[:4]}-{d[4:6]}-{d[6:]}' for d in dates]
print(f'{len(files)} daily files, {dates[0]} .. {dates[-1]}')

with h5py.File(files[0], 'r') as h:
    lat, lon = h['lat'][:], h['lon'][:]
ii = np.where((lat >= LAT_RANGE[0]) & (lat <= LAT_RANGE[1]))[0]
jj = np.where((lon >= LON_RANGE[0]) & (lon <= LON_RANGE[1]))[0]
la, lo = lat[ii], lon[jj]
ci, cj = int(np.abs(la - CHITAL[0]).argmin()), int(np.abs(lo - CHITAL[1]).argmin())

# District label for every 0.25 deg cell centre.
feats = json.load(open(os.path.join(ROOT, 'web', 'public', 'india-districts.json'), encoding='utf-8'))['features']
geoms = [shape(f['geometry']).buffer(0) for f in feats]
names = [f['properties']['district'] for f in feats]
tree = STRtree(geoms)
label = np.full((len(la), len(lo)), -1, dtype=int)
for a in range(len(la)):
    for b in range(len(lo)):
        p = Point(float(lo[b]), float(la[a]))
        for k in tree.query(p):
            if geoms[k].contains(p):
                label[a, b] = k; break
used = sorted(set(label[label >= 0].tolist()))
print(f'{len(used)} districts have satellite cells')

chital, per_district = [], {k: bytearray() for k in used}
flat_label = label.ravel()
for f, d in zip(files, dates):
    with h5py.File(f, 'r') as h:
        sm = h['sm'][0][np.ix_(ii, jj)].astype('float64')
    sm[(sm < 0) | (sm > 1)] = np.nan
    chital.append(None if np.isnan(sm[ci, cj]) else round(float(sm[ci, cj]), 3))
    # District means in one pass: grouped sums and counts over the cell labels.
    v = sm.ravel()
    ok = (flat_label >= 0) & ~np.isnan(v)
    sums = np.bincount(flat_label[ok], weights=v[ok], minlength=len(names))
    counts = np.bincount(flat_label[ok], minlength=len(names))
    for k in used:
        per_district[k].append(int(round(min(sums[k] / counts[k], 1.0) * 250)) if counts[k] else 255)

seasons = {}
for d, v in zip(dates, chital):
    seasons.setdefault(d[:4], {'dates': [], 'sm': []})
    seasons[d[:4]]['dates'].append(d); seasons[d[:4]]['sm'].append(v)
json.dump({'source': 'ESA CCI Soil Moisture v09.2 COMBINED (daily, 0.25 deg, CC-BY 4.0)', 'units': 'm3/m3 (top few cm)',
           'cell': {'lat': float(la[ci]), 'lon': float(lo[cj])}, 'seasons': seasons},
          open(os.path.join(CACHE, 'sm-chital.json'), 'w'), separators=(',', ':'))
json.dump({'source': 'ESA CCI Soil Moisture v09.2 COMBINED (daily, 0.25 deg, CC-BY 4.0)',
           'encoding': 'base64 bytes, one per date; soil moisture m3/m3 = byte / 250; 255 = no data',
           'dates': dates, 'districts': {names[k]: base64.b64encode(bytes(v)).decode() for k, v in per_district.items()}},
          open(os.path.join(CACHE, 'sm-districts.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

s15 = seasons.get('2015')
if s15:
    i25 = s15['dates'].index('2015-06-25') if '2015-06-25' in s15['dates'] else None
    if i25 is not None:
        after = [(s15['dates'][k], s15['sm'][k]) for k in range(i25, min(i25 + 28, len(s15['sm']))) if s15['sm'][k] is not None]
        print('Chital 2015 after the flood rain:', after[:1], '...', after[-1:], f'(min {min(v for _, v in after)})')
print('saved sm-chital.json and sm-districts.json', os.path.getsize(os.path.join(CACHE, 'sm-districts.json')) // 1024, 'KB')
