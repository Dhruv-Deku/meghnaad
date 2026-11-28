"""MODIS MOD13Q1 NDVI (250 m, 16-day) around Amreli, 2000-2025, via the keyless ORNL DAAC
subset API. Median NDVI of a ~5x5 km box per date shows when fields actually turned
green each kharif, so a false start shows up as a delayed or failed green-up.
Output: server/data/cache/ndvi-amreli.json
Run: python server/scripts/fetch-ndvi.py
"""
import json, os, statistics, time, urllib.request

LAT, LON, KM = 21.60, 71.22, 2          # kmAboveBelow/kmLeftRight = 2 -> ~17x17 pixels
API = 'https://modis.ornl.gov/rst/api/v1/MOD13Q1'
OUT = os.path.join(os.path.dirname(__file__), '..', 'data', 'cache', 'ndvi-amreli.json')


def get(url):
    req = urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': 'MEGHNAAD-research/0.1'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except Exception as e:
            time.sleep(5 * (attempt + 1))
            last = e
    raise last


dates = [d['modis_date'] for d in get(f'{API}/dates?latitude={LAT}&longitude={LON}')['dates']]
dates = [d for d in dates if 'A2000' <= d <= 'A2025366']
print(f'{len(dates)} MODIS dates')
series = []
for i in range(0, len(dates), 10):                      # API serves at most 10 dates per call
    chunk = dates[i:i + 10]
    j = get(f'{API}/subset?latitude={LAT}&longitude={LON}&band=250m_16_days_NDVI'
            f'&startDate={chunk[0]}&endDate={chunk[-1]}&kmAboveBelow={KM}&kmLeftRight={KM}')
    for s in j['subset']:
        vals = [v * 0.0001 for v in s['data'] if v > -3000]
        if vals:
            series.append({'date': s['calendar_date'], 'ndvi': round(statistics.median(vals), 3)})
    print(f'  {min(i + 10, len(dates))}/{len(dates)}', flush=True)

with open(OUT, 'w') as f:
    json.dump({'source': 'NASA MODIS MOD13Q1 v061 NDVI 250 m via ORNL DAAC subset API',
               'box': {'lat': LAT, 'lon': LON, 'km': KM}, 'series': series}, f, separators=(',', ':'))
print(f'saved {len(series)} points')
