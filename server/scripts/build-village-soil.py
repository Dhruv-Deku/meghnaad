"""Soil for every village in server/data/cache/villages (227k villages, 9 states), from the SoilGrids
layers in raw/soil (clay, sand, organic carbon at 0-5, 5-15, 15-30 cm; ISRIC, 250 m, CC-BY 4.0).

Water the root zone can hold is estimated with the Saxton & Rawls (2006) pedotransfer equations
(Soil Sci. Soc. Am. J. 70:1569-1578): field capacity (33 kPa) and wilting point (1500 kPa) from
sand, clay and organic matter; available water = (FC - WP) x 300 mm for the top 30 cm.

Output: server/data/cache/village-soil/<state>.json rows
  [code, name, district, clayPct, sandPct, siltPct, ocPct, fcPct, wpPct, awcMm, texture]
Run: python server/scripts/build-village-soil.py
"""
import glob, json, os
import numpy as np, rasterio
from rasterio.warp import transform

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
SOIL = os.path.join(ROOT, 'raw', 'soil')
VIL = os.path.join(ROOT, 'server', 'data', 'cache', 'villages')
OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'village-soil')
DEPTHS = [('0-5cm', 5), ('5-15cm', 10), ('15-30cm', 15)]            # thickness weights for the 0-30 cm average
FIELDS = ['code', 'name', 'district', 'clayPct', 'sandPct', 'siltPct', 'ocPct', 'fcPct', 'wpPct', 'awcMm', 'texture']


def saxton_rawls(sand, clay, om):
    """Volumetric water at 1500 kPa and 33 kPa. sand, clay as fractions; om in % (capped at 8)."""
    S, C, OM = sand, clay, np.minimum(om, 8.0)
    t1500 = -0.024 * S + 0.487 * C + 0.006 * OM + 0.005 * S * OM - 0.013 * C * OM + 0.068 * S * C + 0.031
    wp = t1500 + (0.14 * t1500 - 0.02)
    t33 = -0.251 * S + 0.195 * C + 0.011 * OM + 0.006 * S * OM - 0.027 * C * OM + 0.452 * S * C + 0.299
    fc = t33 + (1.283 * t33 ** 2 - 0.374 * t33 - 0.015)
    return wp, fc


def usda_texture(sand, silt, clay):
    """USDA soil texture triangle (inputs in %)."""
    if silt + 1.5 * clay < 15: return 'sand'
    if silt + 1.5 * clay >= 15 and silt + 2 * clay < 30: return 'loamy sand'
    if (7 <= clay < 20 and sand > 52 and silt + 2 * clay >= 30) or (clay < 7 and silt < 50 and silt + 2 * clay >= 30): return 'sandy loam'
    if 7 <= clay < 27 and 28 <= silt < 50 and sand <= 52: return 'loam'
    if (silt >= 50 and 12 <= clay < 27) or (50 <= silt < 80 and clay < 12): return 'silt loam'
    if silt >= 80 and clay < 12: return 'silt'
    if 20 <= clay < 35 and silt < 28 and sand > 45: return 'sandy clay loam'
    if 27 <= clay < 40 and 20 < sand <= 45: return 'clay loam'
    if 27 <= clay < 40 and sand <= 20: return 'silty clay loam'
    if clay >= 35 and sand > 45: return 'sandy clay'
    if clay >= 40 and silt >= 40: return 'silty clay'
    if clay >= 40 and sand <= 45 and silt < 40: return 'clay'
    return 'loam'


layers = {}
for prop in ('clay', 'sand', 'soc'):
    for d, _ in DEPTHS:
        layers[(prop, d)] = rasterio.open(os.path.join(SOIL, f'{prop}_{d}_mean.tif'))
crs = layers[('clay', '0-5cm')].crs

os.makedirs(OUT, exist_ok=True)
summary = {}
for path in sorted(glob.glob(os.path.join(VIL, '*.json'))):
    if path.endswith('index.json'):
        continue
    vil = json.load(open(path, encoding='utf-8'))
    code = os.path.basename(path)[:-5]
    rows = vil['villages']
    xs, ys = transform('EPSG:4326', crs, [r['lon'] for r in rows], [r['lat'] for r in rows])
    pts = list(zip(xs, ys))
    acc = {}
    for prop in ('clay', 'sand', 'soc'):
        total = np.zeros(len(rows)); wsum = np.zeros(len(rows))
        for d, w in DEPTHS:
            v = np.array([s[0] for s in layers[(prop, d)].sample(pts)], dtype=float)
            ok = v > 0
            total[ok] += v[ok] * w; wsum[ok] += w
        acc[prop] = np.where(wsum > 0, total / np.maximum(wsum, 1), np.nan)
    clay, sand = acc['clay'] / 10, acc['sand'] / 10                 # g/kg -> %
    oc = acc['soc'] / 100                                            # dg/kg -> %
    wp, fc = saxton_rawls(sand / 100, clay / 100, oc * 1.724)       # organic matter = 1.724 x organic carbon
    out = []
    for i, r in enumerate(rows):
        if np.isnan(clay[i]) or np.isnan(sand[i]) or np.isnan(oc[i]) or np.isnan(fc[i]) or np.isnan(wp[i]):
            out.append([r['code'], r['name'], r['district'], None, None, None, None, None, None, None, None]); continue
        silt = max(0.0, 100 - clay[i] - sand[i])
        awc = max(0.0, (fc[i] - wp[i]) * 300)
        out.append([r['code'], r['name'], r['district'], round(float(clay[i]), 1), round(float(sand[i]), 1), round(float(silt), 1),
                    round(float(oc[i]), 2), round(float(fc[i]) * 100, 1), round(float(wp[i]) * 100, 1), round(float(awc)), usda_texture(sand[i], silt, clay[i])])
    json.dump({'state': code, 'fields': FIELDS, 'method': 'SoilGrids 2.0 (0-30 cm, thickness-weighted) + Saxton & Rawls (2006) pedotransfer',
               'sources': ['ISRIC SoilGrids 2.0, 250 m, CC-BY 4.0', 'Saxton & Rawls 2006, Soil Sci. Soc. Am. J. 70:1569-1578'], 'rows': out},
              open(os.path.join(OUT, f'{code}.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'),
              allow_nan=False)                         # NaN is not valid JSON: fail loudly instead
    good = [o for o in out if o[9] is not None]
    awcs = sorted(o[9] for o in good)
    tex = {}
    for o in good: tex[o[10]] = tex.get(o[10], 0) + 1
    summary[code] = len(good)
    print(f'{code}: {len(good)}/{len(rows)} villages, median water capacity {awcs[len(awcs) // 2] if awcs else None} mm, '
          f'top textures {sorted(tex.items(), key=lambda t: -t[1])[:3]}', flush=True)
    chital = [o for o in out if o[1] == 'Chital' and o[2] == 'Amreli']
    if chital: print('   Chital:', dict(zip(FIELDS, chital[0])))
print('total villages with soil:', sum(summary.values()))
