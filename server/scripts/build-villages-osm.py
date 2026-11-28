"""All-India village and town points from OpenStreetMap (raw/osm/india-latest.osm.pbf, ODbL), tagged with
state (geoBoundaries ADM1) and district (geoBoundaries ADM2), keeping names in Indian scripts
(name:hi, name:gu, name:mr, ...) so a spoken village name can be matched in the farmer's own script.
Complements the DataMeet boundaries (9 states) with every other state.
Output: server/data/cache/villages-osm/<state-slug>.json  rows [name, localNames, district, lat, lon, place]
        server/data/cache/villages-osm/index.json
Run: python server/scripts/build-villages-osm.py
"""
import json, os, re
import osmium
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
PBF = os.path.join(ROOT, 'raw', 'osm', 'india-latest.osm.pbf')
OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'villages-osm')
PLACES = {'village', 'hamlet', 'town', 'city'}
SCRIPTS = ['hi', 'gu', 'mr', 'te', 'kn', 'ta', 'bn', 'pa', 'or', 'ml', 'as', 'ur']


class Places(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.rows = []

    def node(self, n):
        t = n.tags
        if t.get('place') not in PLACES or not t.get('name'):
            return
        local = {k: t.get(f'name:{k}') for k in SCRIPTS if t.get(f'name:{k}')}
        self.rows.append((t.get('name'), local, n.location.lat, n.location.lon, t.get('place')))


def tree_of(path, key):
    feats = json.load(open(path, encoding='utf-8'))['features']
    geoms = [shape(f['geometry']).buffer(0) for f in feats]
    return STRtree(geoms), geoms, [f['properties'][key] for f in feats]


def locate(tree, geoms, names, pt):
    for i in tree.query(pt):
        if geoms[i].contains(pt):
            return names[i]
    return None


h = Places()
h.apply_file(PBF, locations=False)
print(f'{len(h.rows)} OSM places (village/hamlet/town/city) in the extract')

states = tree_of(os.path.join(ROOT, 'raw', 'geo', 'india-states-simplified.geojson'), 'shapeName')
dists = tree_of(os.path.join(ROOT, 'web', 'public', 'india-districts.json'), 'district')
by_state = {}
for name, local, lat, lon, place in h.rows:
    pt = Point(lon, lat)
    st = locate(*states, pt)
    if not st:
        continue                                   # outside India's land boundary
    by_state.setdefault(st, []).append([name, local or None, locate(*dists, pt) or '', round(lat, 4), round(lon, 4), place])

os.makedirs(OUT, exist_ok=True)
index = {}
for st, rows in sorted(by_state.items()):
    slug = re.sub(r'[^a-z]+', '-', st.lower()).strip('-')
    json.dump({'state': st, 'source': 'OpenStreetMap contributors (ODbL), Geofabrik India extract',
               'fields': ['name', 'localNames', 'district', 'lat', 'lon', 'place'], 'rows': rows},
              open(os.path.join(OUT, f'{slug}.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    index[slug] = {'state': st, 'places': len(rows), 'withLocalScript': sum(1 for r in rows if r[1])}
json.dump({'source': 'OpenStreetMap contributors (ODbL)', 'states': index, 'total': sum(v['places'] for v in index.values())},
          open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
for slug, v in sorted(index.items(), key=lambda kv: -kv[1]['places'])[:12]:
    print(f"  {v['state']:28s} {v['places']:7d} places, {v['withLocalScript']:6d} with an Indian-script name")
print('total places:', sum(v['places'] for v in index.values()), '| with Indian-script names:', sum(v['withLocalScript'] for v in index.values()))
