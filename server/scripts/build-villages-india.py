"""Village index for every state DataMeet publishes (raw/villages/*.geojson + raw/geo/gj-villages.geojson):
name, district, sub-district, census code and centre point for each village, one file per state, so
MEGHNAAD can place a farmer from Maharashtra or Bihar on his village just like one from Amreli.
Output: server/data/cache/villages/<state>.json   (+ an index of states and counts)
Run: python server/scripts/build-villages-india.py
"""
import glob, json, os, re

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
RAW = os.path.join(ROOT, 'raw')
OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'villages')
os.makedirs(OUT, exist_ok=True)

STATES = {'br': 'Bihar', 'ga': 'Goa', 'gj': 'Gujarat', 'ka': 'Karnataka', 'kl': 'Kerala', 'mh': 'Maharashtra',
          'or': 'Odisha', 'rj': 'Rajasthan', 'sk': 'Sikkim'}
KEYS = {
    'name': ['NAME', 'VILLAGE', 'VILL_NAME', 'VIL_NAME', 'village', 'name', 'Village', 'NAME_11', 'VILNAM_SOI'],
    'district': ['DISTRICT', 'DIST_NAME', 'DIST', 'district', 'District', 'DISTNAME'],
    'sub': ['SUB_DISTRICT', 'SUB_DIST', 'SUBDISTRIC', 'TEHSIL', 'TALUK', 'TALUKA', 'sub_dist', 'Tehsil', 'SUBDIS_NAM', 'BLOCK'],
    'code': ['CENSUS_CODE_2011', 'CENSUS_CODE_2001', 'CEN_2001', 'CEN_2011', 'CENSUSCODE', 'CEN_2011', 'C_CODE11', 'CODE', 'census_code', 'VILL_CODE', 'TOWN_VILL'],
}


def pick(props, kind):
    for k in KEYS[kind]:
        if props.get(k) not in (None, ''):
            return str(props[k]).strip()
    return None


def centroid(geom):
    polys = [geom['coordinates']] if geom['type'] == 'Polygon' else geom['coordinates']
    ax = ay = at = 0.0
    for p in polys:
        r = p[0]
        for (x0, y0), (x1, y1) in zip(r, r[1:]):
            c = x0 * y1 - x1 * y0
            at += c; ax += (x0 + x1) * c; ay += (y0 + y1) * c
    if abs(at) < 1e-12:
        x, y = polys[0][0][0]
        return x, y
    return ax / (3 * at), ay / (3 * at)


files = {}
for p in glob.glob(os.path.join(RAW, 'villages', '*.geojson')):
    files.setdefault(re.sub(r'\d+$', '', os.path.basename(p)[:-8]), []).append(p)
files['gj'] = [os.path.join(RAW, 'geo', 'gj-villages.geojson')]

index = {}
for code, paths in sorted(files.items()):
    rows, keys_seen = [], set()
    for path in sorted(paths):
        with open(path, encoding='utf-8') as f:
            feats = json.load(f)['features']
        for ft in feats:
            props, geom = ft.get('properties') or {}, ft.get('geometry')
            keys_seen.update(props.keys())
            name = pick(props, 'name')
            if not name or not geom:
                continue
            x, y = centroid(geom)
            rows.append({'name': name.title() if name.isupper() else name, 'district': (pick(props, 'district') or '').title(),
                         'sub': (pick(props, 'sub') or '').title(), 'code': pick(props, 'code'), 'lat': round(y, 4), 'lon': round(x, 4)})
    state = STATES.get(code, code)
    with open(os.path.join(OUT, f'{code}.json'), 'w', encoding='utf-8') as f:
        json.dump({'state': state, 'source': 'DataMeet Indian Village Boundaries (ODbL)', 'villages': rows}, f, ensure_ascii=False, separators=(',', ':'))
    districts = sorted({r['district'] for r in rows if r['district']})
    index[code] = {'state': state, 'villages': len(rows), 'districts': len(districts)}
    print(f'{state:12s} {len(rows):7d} villages, {len(districts):3d} districts | property keys: {sorted(keys_seen)[:12]}')

with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as f:
    json.dump({'source': 'DataMeet Indian Village Boundaries (ODbL)', 'states': index,
               'total': sum(v['villages'] for v in index.values())}, f, indent=1)
print('total villages:', sum(v['villages'] for v in index.values()))
