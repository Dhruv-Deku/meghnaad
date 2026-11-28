"""Turns the raw GeoNames + geoBoundaries downloads (raw/geo, gitignored) into small
files the app ships with:
  server/data/cache/gujarat-places.json   every Gujarat village/town, with Gujarati/Hindi names
  web/public/india-districts.json         district outlines, rounded to ~100 m for the globe
Run: python server/scripts/build-geo.py
"""
import io, json, os, re, zipfile

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
RAW = os.path.join(ROOT, 'raw', 'geo')
CACHE = os.path.join(ROOT, 'server', 'data', 'cache')
PUBLIC = os.path.join(ROOT, 'web', 'public')
os.makedirs(CACHE, exist_ok=True)
os.makedirs(PUBLIC, exist_ok=True)

GUJARATI = re.compile('[઀-૿]')
DEVANAGARI = re.compile('[ऀ-ॿ]')

# --- GeoNames: populated places (feature class P) in Gujarat (admin1 code 09)
places = []
with zipfile.ZipFile(os.path.join(RAW, 'IN.zip')) as z:
    with z.open('IN.txt') as f:
        for line in io.TextIOWrapper(f, encoding='utf-8'):
            c = line.rstrip('\n').split('\t')
            if c[6] != 'P' or c[10] != '09':
                continue
            alts = c[3].split(',') if c[3] else []
            places.append({
                'name': c[2],
                'gu': next((a for a in alts if GUJARATI.search(a)), None),
                'hi': next((a for a in alts if DEVANAGARI.search(a)), None),
                'lat': round(float(c[4]), 4),
                'lon': round(float(c[5]), 4),
                'pop': int(c[14] or 0),
            })
with open(os.path.join(CACHE, 'gujarat-places.json'), 'w', encoding='utf-8') as f:
    json.dump({'source': 'GeoNames IN dump (CC-BY 4.0), download.geonames.org', 'places': places},
              f, ensure_ascii=False, separators=(',', ':'))
print(f'gujarat-places.json: {len(places)} places, '
      f'{sum(1 for p in places if p["gu"])} with Gujarati names')

# --- geoBoundaries districts: keep name only, round coordinates to 3 decimals
with open(os.path.join(RAW, 'india-districts-simplified.geojson'), encoding='utf-8') as f:
    gj = json.load(f)

def rnd(coords):
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], 3), round(coords[1], 3)]
    out = [rnd(c) for c in coords]
    # drop consecutive duplicates created by rounding
    if out and isinstance(out[0][0], (int, float)):
        out = [p for i, p in enumerate(out) if i == 0 or p != out[i - 1]]
    return out

feats = [{'type': 'Feature', 'properties': {'district': ft['properties'].get('shapeName')},
          'geometry': {'type': ft['geometry']['type'], 'coordinates': rnd(ft['geometry']['coordinates'])}}
         for ft in gj['features']]
with open(os.path.join(PUBLIC, 'india-districts.json'), 'w', encoding='utf-8') as f:
    json.dump({'type': 'FeatureCollection',
               'source': 'geoBoundaries IND ADM2 (ODbL), source lgdirectory.gov.in',
               'features': feats}, f, separators=(',', ':'))
print(f'india-districts.json: {len(feats)} districts')
