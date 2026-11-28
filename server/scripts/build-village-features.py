"""Per-village land facts for all 627 Amreli villages, from 10 m and 30 m rasters (raw/, gitignored):
  croplandPct  share of the village that is cropland   (ESA WorldCover 2021, 10 m, CC-BY 4.0)
  elevM        mean elevation                          (Copernicus GLO-30 DEM)
  slopeDeg     mean slope
  flatPct      share of land flatter than 0.5 deg, where water stands longest after heavy rain
Writes server/data/cache/amreli-village-features.json and adds the same fields to
web/public/amreli-villages.json so the map can colour villages.
Run: python server/scripts/build-village-features.py            (Amreli, updates the map file)
     python server/scripts/build-village-features.py gujarat    (all 18,797 Gujarat villages)
"""
import glob, json, math, os, sys
import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.windows import from_bounds

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
RAW = os.path.join(ROOT, 'raw')
PUBLIC = os.path.join(ROOT, 'web', 'public', 'amreli-villages.json')
OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'amreli-village-features.json')

wc = [rasterio.open(p) for p in sorted(glob.glob(os.path.join(RAW, 'landcover', '*.tif')))]
dem = [rasterio.open(p) for p in sorted(glob.glob(os.path.join(RAW, 'dem', '*.tif')))]


def covering(srcs, bounds):
    x0, y0, x1, y1 = bounds
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    for s in srcs:
        b = s.bounds
        if b.left <= cx < b.right and b.bottom <= cy < b.top:
            return s
    return None


def read(src, geom, bounds):
    w = from_bounds(*bounds, src.transform).round_offsets().round_lengths()
    data = src.read(1, window=w)
    mask = geometry_mask([geom], out_shape=data.shape, transform=src.window_transform(w), invert=True)
    return data, mask, src.window_transform(w)


def bounds_of(geom):
    pts = [p for poly in (geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]) for ring in poly for p in ring]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


ALL = len(sys.argv) > 1 and sys.argv[1] == 'gujarat'
if ALL:
    OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'gujarat-village-features.json')
    gj = json.load(open(os.path.join(RAW, 'geo', 'gj-villages.geojson'), encoding='utf-8'))
    for ft in gj['features']:
        p = ft['properties']
        ft['properties'] = {'name': p.get('NAME'), 'taluka': p.get('SUB_DISTRICT'), 'district': p.get('DISTRICT'), 'code': p.get('CENSUS_CODE_2001')}
    gj['features'] = [f for f in gj['features'] if f['geometry'] and f['properties']['name']]
else:
    gj = json.load(open(PUBLIC, encoding='utf-8'))
features = {}
for ft in gj['features']:
    g, props = ft['geometry'], ft['properties']
    b = bounds_of(g)
    out = {}
    s = covering(wc, b)
    if s:
        lc, m, _ = read(s, g, b)
        cells = lc[m]
        if cells.size:
            out['croplandPct'] = round(100 * float((cells == 40).mean()))
            out['builtPct'] = round(100 * float((cells == 50).mean()))
    s = covering(dem, b)
    if s:
        z, m, tr = read(s, g, b)
        z = z.astype('float64')
        if m.any():
            lat = (b[1] + b[3]) / 2
            dx = abs(tr.a) * 111320 * math.cos(math.radians(lat))
            dy = abs(tr.e) * 110540
            gy, gx = np.gradient(z, dy, dx)
            slope = np.degrees(np.arctan(np.hypot(gx, gy)))[m]
            out['elevM'] = round(float(z[m].mean()))
            out['slopeDeg'] = round(float(slope.mean()), 2)
            out['flatPct'] = round(100 * float((slope < 0.5).mean()))
    props.update(out)
    features[props.get('code') or props['name']] = {'name': props['name'], 'taluka': props.get('taluka'), **({'district': props['district']} if ALL else {}), **out}

json.dump({'sources': ['ESA WorldCover 2021 v200 (10 m, CC-BY 4.0)', 'Copernicus GLO-30 DEM (30 m)'],
           'villages': features}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
if not ALL:
    json.dump(gj, open(PUBLIC, 'w', encoding='utf-8'), separators=(',', ':'))

vals = [v for v in features.values() if 'croplandPct' in v]
crop = np.array([v['croplandPct'] for v in vals])
print(f'{len(features)} villages; cropland median {int(np.median(crop))}%, {int((crop >= 70).sum())} villages >= 70% cropland')
for n in ['Chital', 'Amreli', 'Dhari', 'Bagasara']:
    hit = [v for v in features.values() if v['name'] == n]
    print(' ', n, hit[0] if hit else 'not found')
