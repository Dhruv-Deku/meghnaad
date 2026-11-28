"""Turns four raw downloads (raw/, gitignored) into small app/deck files in server/data/cache:

  frost-amreli.json        IMD 1 deg daily min temperature 1951-2025: cold nights per winter
  cyclones-amreli.json     IBTrACS North Indian Ocean storms that passed within 300 km of Amreli
  gauges-amreli.json       NOAA GHCN-Daily India stations: how few open rain gauges report today
  rain-variability.json    CHIRPS 5 km daily rain: how different rain is between nearby villages

Run: python server/scripts/build-extras.py
"""
import csv, glob, json, math, os, datetime as dt
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
RAW = os.path.join(ROOT, 'raw')
CACHE = os.path.join(ROOT, 'server', 'data', 'cache')
CHITAL = (21.7402, 71.2268)


def km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def save(name, obj):
    with open(os.path.join(CACHE, name), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    print(f'  saved {name} ({os.path.getsize(os.path.join(CACHE, name)) // 1024} KB)')


# ---------- 1. Frost climatology from IMD 1 deg minimum temperature ----------
def frost():
    i, j = round(21.5 - 7.5), round(71.5 - 67.5)          # 1 deg cell covering Amreli (21-22N, 71-72E)
    winters = []
    for y in range(1951, 2025):                           # winter = Nov(y) .. Feb(y+1)
        a = np.fromfile(os.path.join(RAW, 'imdtemp', f'mintemp_{y}.grd'), dtype='<f4').reshape(-1, 31, 31)
        b = np.fromfile(os.path.join(RAW, 'imdtemp', f'mintemp_{y + 1}.grd'), dtype='<f4').reshape(-1, 31, 31)
        nov1 = dt.date(y, 11, 1).timetuple().tm_yday - 1
        feb_end = (dt.date(y + 1, 3, 1) - dt.date(y + 1, 1, 1)).days
        t = np.concatenate([a[nov1:, i, j], b[:feb_end, i, j]])
        t = t[(t > -50) & (t < 60)]                         # drop missing (99.9)
        winters.append({'winter': f'{y}-{str(y + 1)[2:]}', 'coldestC': round(float(t.min()), 1),
                        'nightsAtOrBelow4C': int((t <= 4).sum()), 'nightsAtOrBelow8C': int((t <= 8).sum())})
    recent = winters[-30:]
    save('frost-amreli.json', {
        'source': 'IMD 1 deg daily gridded minimum temperature (imdpune.gov.in)',
        'cell': {'lat': 21.5, 'lon': 71.5}, 'threshold': 'IMD cold wave (plains): minimum <= 4 C',
        'note': 'A 1 deg (~110 km) cell averages out local frost pockets, so true field minima are colder than these values.',
        'last30': {'winters': len(recent),
                   'wintersWithA4CNight': sum(w['nightsAtOrBelow4C'] > 0 for w in recent),
                   'medianColdestC': float(np.median([w['coldestC'] for w in recent])),
                   'avgNightsAtOrBelow8C': round(float(np.mean([w['nightsAtOrBelow8C'] for w in recent])), 1)},
        'winters': winters})
    r = recent
    print(f'  frost: last 30 winters, {sum(w["nightsAtOrBelow4C"] > 0 for w in r)} had a night <= 4 C; median coldest night {np.median([w["coldestC"] for w in r])} C')


# ---------- 2. Cyclones and depressions near Amreli (IBTrACS) ----------
def cyclones():
    storms = {}
    with open(os.path.join(RAW, 'cyclones', 'ibtracs_NI.csv'), encoding='utf-8') as f:
        rows = csv.DictReader(f)
        next(rows)                                        # units row
        for r in rows:
            if int(r['SEASON']) < 1980:
                continue
            d = km(CHITAL, (float(r['LAT']), float(r['LON'])))
            s = storms.setdefault(r['SID'], {'name': r['NAME'], 'season': int(r['SEASON']), 'closestKm': 1e9})
            wind = int(r['WMO_WIND']) if r['WMO_WIND'].strip() else None
            if d < s['closestKm']:
                s.update(closestKm=round(d), closestTime=r['ISO_TIME'], nature=r['NATURE'])
            if wind and wind > s.get('maxWindKt', 0):
                s['maxWindKt'] = wind
    near = sorted([{'id': k, **v} for k, v in storms.items() if v['closestKm'] <= 300], key=lambda s: s['closestTime'])
    save('cyclones-amreli.json', {'source': 'NOAA IBTrACS v04r01, North Indian Ocean', 'radiusKm': 300, 'since': 1980, 'storms': near})
    print(f'  cyclones: {len(near)} storms within 300 km since 1980; June 2015: {[s["name"] + " " + str(s["closestKm"]) + " km" for s in near if s["closestTime"].startswith("2015-06")]}')


# ---------- 3. Open rain-gauge coverage (GHCN-Daily) ----------
def gauges():
    stations = []
    for line in open(os.path.join(RAW, 'stations', 'ghcnd-stations.txt'), encoding='utf-8'):
        if line.startswith('IN'):
            stations.append({'id': line[0:11], 'lat': float(line[12:20]), 'lon': float(line[21:30]), 'name': line[41:71].strip()})
    last_years, near = {}, []
    for s in stations:
        p = os.path.join(RAW, 'stations', f'{s["id"]}.csv')
        if not os.path.exists(p):
            continue
        with open(p, 'rb') as f:
            f.seek(0, 2)
            f.seek(max(0, f.tell() - 600))
            tail = f.read().decode('utf-8', 'ignore').strip().splitlines()[-1]
        last = tail.split('","')[1][:4] if '","' in tail else None
        if last and last.isdigit():
            last_years[s['id']] = int(last)
        d = km(CHITAL, (s['lat'], s['lon']))
        if d <= 100:
            near.append({**s, 'km': round(d), 'lastYear': last_years.get(s['id'])})
    recent = sum(1 for y in last_years.values() if y >= 2020)
    near.sort(key=lambda s: s['km'])
    save('gauges-amreli.json', {
        'source': 'NOAA GHCN-Daily (open international archive of station data)',
        'indiaStations': len(stations), 'indiaWithData': len(last_years), 'indiaReportingSince2020': recent,
        'within100kmOfChital': near,
        'note': 'IMD runs many more gauges than GHCN shares openly; this measures how much station data is freely available, not how many gauges exist.'})
    print(f'  gauges: {len(stations)} GHCN India stations, {recent} with data since 2020; within 100 km of Chital: {[(s["name"], s["km"], s["lastYear"]) for s in near[:4]]}')


# ---------- 4. Village-to-village rain differences (CHIRPS 5 km) ----------
def variability():
    files = sorted(glob.glob(os.path.join(RAW, 'chirps', 'gujarat_*.npz')))
    if not files:
        print('  variability: no CHIRPS years yet, skipped'); return
    ratios, years, big_ratios, big_days = [], [], [], 0
    for fpath in files:
        z = np.load(fpath)
        rain, lat, lon, dates = z['rain'] / 10.0, z['lat'], z['lon'], z['dates']
        ci, cj = int(np.abs(lat - CHITAL[0]).argmin()), int(np.abs(lon - CHITAL[1]).argmin())
        ring = [(i, j) for i in range(len(lat)) for j in range(len(lon))
                if 12 <= km(CHITAL, (lat[i], lon[j])) <= 18]
        years.append(int(str(dates[0])[:4]))
        for k, d in enumerate(dates):
            if not ('-06-' in str(d) or '-07-' in str(d) or '-08-' in str(d) or '-09-' in str(d)):
                continue
            c = rain[k, ci, cj]
            if c < 10:
                continue                                    # only real rain days at Chital
            if c >= 50:
                big_days += 1                               # a downpour at Chital
            for (i, j) in ring:
                v = rain[k, i, j]
                if v >= 0:
                    ratios.append(v / c)
                    if c >= 50:
                        big_ratios.append(v / c)
    r = np.array(ratios)
    out = {'source': 'CHIRPS v2.0 daily, 0.05 deg (~5 km), UCSB Climate Hazards Center', 'years': years,
           'definition': 'Monsoon days with >= 10 mm at Chital; compared with every 5 km cell 12-18 km away',
           'pairs': int(r.size),
           'shareUnderHalf': round(float((r < 0.5).mean()) * 100), 'shareOverDouble': round(float((r > 2).mean()) * 100),
           'shareWithin25pct': round(float(((r >= 0.75) & (r <= 1.25)).mean()) * 100),
           'shareUnderQuarter': round(float((r < 0.25).mean()) * 100, 1),
           'bigDays': big_days, 'bigDayShareUnderQuarter': round(float((np.array(big_ratios) < 0.25).mean()) * 100, 1) if big_ratios else None,
           'note': 'CHIRPS blends satellite and gauge data and smooths small storms, so real differences are larger.'}
    save('rain-variability.json', out)
    print(f'  variability ({len(years)} years): {out["shareWithin25pct"]}% of cells 12-18 km away within 25% of Chital, {out["shareUnderHalf"]}% under half, {out["shareUnderQuarter"]}% under a quarter; downpour days: {big_days}')


for fn in (frost, cyclones, gauges, variability):
    print(f'> {fn.__name__}')
    fn()
