"""Land facts for every village in every state we have boundaries for (raw/, gitignored):
  crop   % cropland          (ESA WorldCover 2021, 10 m, CC-BY 4.0)
  built  % built-up
  elev   mean elevation, m   (Copernicus GLO-30 DEM)
  slope  mean slope, degrees
  flat   % of land flatter than 0.5 degrees (where water stands longest)
Output: server/data/cache/village-features/<state>.json as compact rows.
Run: python server/scripts/build-village-features-india.py   (about 10-15 minutes, 4 processes)
"""
import glob, json, math, os, re, sys
from multiprocessing import Pool
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
RAW = os.path.join(ROOT, 'raw')
OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'village-features')
FIELDS = ['code', 'name', 'district', 'crop', 'built', 'elev', 'slope', 'flat']


def tile_paths(lat, lon):
    wc = os.path.join(RAW, 'landcover', f'worldcover_N{math.floor(lat / 3) * 3:02d}E{math.floor(lon / 3) * 3:03d}.tif')
    dem = os.path.join(RAW, 'dem', f'Copernicus_DSM_COG_10_N{math.floor(lat):02d}_00_E{math.floor(lon):03d}_00_DEM.tif')
    return wc, dem


def process_state(args):
    code, paths = args
    import rasterio
    from rasterio.features import geometry_mask
    from rasterio.windows import Window, from_bounds
    opened = {}

    def src(p):
        if p not in opened:
            opened[p] = rasterio.open(p) if os.path.exists(p) else None
        return opened[p]

    def read(s, geom, b):
        w = from_bounds(*b, s.transform).round_offsets().round_lengths()
        w = w.intersection(Window(0, 0, s.width, s.height))
        data = s.read(1, window=w)
        mask = geometry_mask([geom], out_shape=data.shape, transform=s.window_transform(w), invert=True)
        return data, mask, s.window_transform(w)

    rows = []
    for path in paths:
        feats = json.load(open(path, encoding='utf-8'))['features']
        for ft in feats:
            g, p = ft.get('geometry'), ft.get('properties') or {}
            name = p.get('NAME') or p.get('VILLAGE') or p.get('name')
            if not g or not name:
                continue
            pts = [q for poly in (g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]) for ring in poly for q in ring]
            xs, ys = [q[0] for q in pts], [q[1] for q in pts]
            b = (min(xs), min(ys), max(xs), max(ys))
            cy, cx = (b[1] + b[3]) / 2, (b[0] + b[2]) / 2
            wc_p, dem_p = tile_paths(cy, cx)
            crop = built = elev = slope_m = flat = None
            try:
                s = src(wc_p)
                if s:
                    lc, m, _ = read(s, g, b)
                    c = lc[m]
                    if c.size:
                        crop, built = round(100 * float((c == 40).mean())), round(100 * float((c == 50).mean()))
                s = src(dem_p)
                if s:
                    z, m, tr = read(s, g, b)
                    if m.sum() > 4:
                        z = z.astype('float64')
                        dx = abs(tr.a) * 111320 * math.cos(math.radians(cy)); dy = abs(tr.e) * 110540
                        gy, gx = np.gradient(z, dy, dx)
                        sl = np.degrees(np.arctan(np.hypot(gx, gy)))[m]
                        elev, slope_m, flat = round(float(z[m].mean())), round(float(sl.mean()), 2), round(100 * float((sl < 0.5).mean()))
            except Exception:
                pass                                     # malformed polygon or tile edge case: keep the village, no facts
            code_v = p.get('CENSUS_CODE_2001') or p.get('CEN_2001') or p.get('CENSUS_CODE_2011')
            rows.append([code_v, name.title() if name.isupper() else name, (p.get('DISTRICT') or '').title(), crop, built, elev, slope_m, flat])
    with open(os.path.join(OUT, f'{code}.json'), 'w', encoding='utf-8') as f:
        json.dump({'state': code, 'fields': FIELDS,
                   'sources': ['ESA WorldCover 2021 v200 (10 m, CC-BY 4.0)', 'Copernicus GLO-30 DEM (30 m)'], 'rows': rows},
                  f, ensure_ascii=False, separators=(',', ':'))
    have = sum(r[3] is not None for r in rows)
    return code, len(rows), have


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    groups = {}
    for p in glob.glob(os.path.join(RAW, 'villages', '*.geojson')):
        groups.setdefault(re.sub(r'\d+$', '', os.path.basename(p)[:-8]), []).append(p)
    groups['gj'] = [os.path.join(RAW, 'geo', 'gj-villages.geojson')]
    only = sys.argv[1:]
    jobs = sorted((c, sorted(ps)) for c, ps in groups.items() if not only or c in only)
    # Biggest states first so the 4 workers finish together.
    jobs.sort(key=lambda j: -sum(os.path.getsize(p) for p in j[1]))
    with Pool(4) as pool:
        for code, n, have in pool.imap_unordered(process_state, jobs):
            print(f'{code}: {n} villages, {have} with land facts', flush=True)
