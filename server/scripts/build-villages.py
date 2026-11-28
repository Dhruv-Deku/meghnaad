"""Village-level geography from DataMeet's Gujarat village boundaries (Census 2001
codes, ODbL), raw/geo/gj-villages.geojson (gitignored). Produces:
  server/data/cache/gujarat-villages.json   all ~18.8k villages: name, taluka, district,
                                            centroid, area -> spoken-name lookup + 10 km neighbours
  web/public/amreli-villages.json           Amreli district village outlines for the map
Run: python server/scripts/build-villages.py
"""
import json, math, os

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
RAW = os.path.join(ROOT, 'raw', 'geo', 'gj-villages.geojson')
CACHE = os.path.join(ROOT, 'server', 'data', 'cache')
PUBLIC = os.path.join(ROOT, 'web', 'public')


def rings(geom):
    polys = [geom['coordinates']] if geom['type'] == 'Polygon' else geom['coordinates']
    return [p[0] for p in polys]


def centroid_area(geom):
    """Area-weighted centroid (lon, lat) and area in km2 of the outer rings."""
    ax = ay = at = 0.0
    for r in rings(geom):
        for (x0, y0), (x1, y1) in zip(r, r[1:]):
            c = x0 * y1 - x1 * y0
            at += c
            ax += (x0 + x1) * c
            ay += (y0 + y1) * c
    if abs(at) < 1e-12:
        x, y = r[0]
        return x, y, 0.0
    cx, cy = ax / (3 * at), ay / (3 * at)
    km2 = abs(at) / 2 * 111.32 ** 2 * math.cos(math.radians(cy))
    return cx, cy, km2


def rnd(c, nd=4):
    if isinstance(c[0], (int, float)):
        return [round(c[0], nd), round(c[1], nd)]
    out = [rnd(x, nd) for x in c]
    if out and isinstance(out[0][0], (int, float)):
        out = [p for i, p in enumerate(out) if i == 0 or p != out[i - 1]]
    return out


with open(RAW, encoding='utf-8') as f:
    feats = json.load(f)['features']

index, amreli = [], []
for ft in feats:
    p, g = ft['properties'], ft['geometry']
    if not g or not p.get('NAME'):
        continue
    x, y, km2 = centroid_area(g)
    index.append({'name': p['NAME'], 'taluka': p.get('SUB_DISTRICT'), 'district': p.get('DISTRICT'),
                  'code': p.get('CENSUS_CODE_2001'), 'type': p.get('TYPE'),
                  'lat': round(y, 4), 'lon': round(x, 4), 'km2': round(km2, 2)})
    if p.get('DISTRICT') == 'Amreli':
        amreli.append({'type': 'Feature', 'geometry': {'type': g['type'], 'coordinates': rnd(g['coordinates'])},
                       'properties': {'name': p['NAME'], 'taluka': p.get('SUB_DISTRICT'), 'code': p.get('CENSUS_CODE_2001')}})

src = 'DataMeet Indian Village Boundaries, Gujarat (Census 2001), ODbL, github.com/datameet/indian_village_boundaries'
with open(os.path.join(CACHE, 'gujarat-villages.json'), 'w', encoding='utf-8') as f:
    json.dump({'source': src, 'villages': index}, f, ensure_ascii=False, separators=(',', ':'))
with open(os.path.join(PUBLIC, 'amreli-villages.json'), 'w', encoding='utf-8') as f:
    json.dump({'type': 'FeatureCollection', 'source': src, 'features': amreli}, f, separators=(',', ':'))

talukas = sorted({v['taluka'] for v in index if v['district'] == 'Amreli'})
print(f'gujarat-villages.json: {len(index)} villages in {len({v["district"] for v in index})} districts')
print(f'amreli-villages.json: {len(amreli)} village outlines, talukas: {", ".join(talukas)}')
for n in ['Chital', 'Lathi', 'Babra', 'Dhari', 'Kunkavav']:
    hit = [v for v in index if v['district'] == 'Amreli' and v['name'].lower().startswith(n.lower())]
    print(f'  {n}: {[(h["name"], h["taluka"], h["lat"], h["lon"], h["km2"]) for h in hit[:2]]}')
