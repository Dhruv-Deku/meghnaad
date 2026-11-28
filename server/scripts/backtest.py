"""Backtest of the sow/wait advice on the 2024 and 2025 monsoons, scored against IMD gauge data.

Places: 30 named rainfed districts plus every 1-degree IMD cell over the central and western monsoon
belt (an unbiased sample, so the result does not hinge on which districts we picked).

A simulated farmer calls on the first sowing rain of the groundnut window (10 Jun - 7 Aug; >= 20 mm
over 3 days, the onset definition in build-imd.py), waits 3 days whenever the soil is not ready yet
(< 50 mm over 14 days, crops.json), 4 days when a dry spell is flagged (the app's own wait lengths),
and sows the first time the advice is "sow", or after 2 dry-spell waits in a row. The seed is lost if a run of >= 10 days each under 2.5 mm starts within 20 days of sowing
(the app's false-start definition, build-imd.py).

Rules compared (what each one waits on):
  first_rain (traditional)    nothing: sow on the first sowing rain, ready or not
  soil_rule_only              soil readiness only (MEGHNAAD without any dry-spell signal)
  history_static (app today)  replay mode as built: >= 50% of the previous 30 monsoons at that cell
                              had a false start. The same number every day, so it cannot time sowing.
  history_by_date             previous 30 monsoons, ready days within 7 days of this calendar date
  dry_week_* / dry5_* / week_under_*   forecasts made that day (archived ECMWF IFS + NOAA GFS runs,
                              Open-Meteo Previous Runs API, from 2024, 7-day lead, deterministic)

The rule is chosen on 2024 only (fewest seeds lost, at most 4 days later on average than the soil rule
alone, at most 2% more farmers unsown) and
then scored on 2025, which it never saw. Forecast downloads are cached in raw/backtest (gitignored).

  python server/scripts/backtest.py            -> server/data/cache/backtest.json
"""
import json, os, time, urllib.parse, urllib.request
from datetime import date, timedelta
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
IMD = os.path.join(ROOT, 'raw', 'imd')
RAW = os.path.join(ROOT, 'raw', 'backtest')
OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'backtest.json')
NX, NY, LAT0, LON0, RES = 135, 129, 6.5, 66.5, 0.25
DRY_MM, DRY_RUN, WINDOW, READY_MM = 2.5, 10, 20, 50.0
SOW_FROM, SOW_TO = (6, 10), (8, 7)               # groundnut window, crops.json
YEARS = (2024, 2025)
MODELS = ('ecmwf_ifs025', 'gfs_seamless')
CAP = 2                                          # at most two dry-spell waits in a row (8 days)

NAMED = {  # district headquarters, rainfed SW-monsoon farming
    'Amreli': (21.60, 71.22), 'Rajkot': (22.30, 70.80), 'Junagadh': (21.52, 70.46), 'Bhavnagar': (21.76, 72.15),
    'Jamnagar': (22.47, 70.06), 'Porbandar': (21.64, 69.61), 'Surendranagar': (22.73, 71.64), 'Morbi': (22.82, 70.84),
    'Kutch': (23.25, 69.67), 'Banaskantha': (24.17, 72.43), 'Botad': (22.17, 71.67), 'Gir Somnath': (20.91, 70.37),
    'Jodhpur': (26.24, 73.02), 'Bikaner': (28.02, 73.31), 'Jaipur': (26.91, 75.79),
    'Beed': (18.99, 75.76), 'Latur': (18.40, 76.56), 'Aurangabad': (19.88, 75.34), 'Akola': (20.70, 77.00), 'Solapur': (17.66, 75.91),
    'Kalaburagi': (17.33, 76.83), 'Raichur': (16.20, 77.36), 'Chitradurga': (14.23, 76.40),
    'Anantapur': (14.68, 77.60), 'Kurnool': (15.83, 78.04), 'Mahabubnagar': (16.74, 77.99),
    'Ujjain': (23.18, 75.78), 'Indore': (22.72, 75.86), 'Jhansi': (25.45, 78.57), 'Banda': (25.48, 80.33),
}


def grid_points(step=4):
    a = np.fromfile(os.path.join(IMD, 'ind2024_rfp25.grd'), dtype='<f4').reshape(-1, NY, NX)
    pts = {}
    for iy in range(0, NY, step):
        for ix in range(0, NX, step):
            lat, lon = LAT0 + iy * RES, LON0 + ix * RES
            if 13 <= lat <= 28 and 68.5 <= lon <= 83 and a[180, iy, ix] > -1:
                pts[f'cell {lat:.2f},{lon:.2f}'] = (lat, lon)
    return pts


POINTS = {**NAMED, **grid_points()}


def cell(lat, lon):
    return round((lat - LAT0) / RES), round((lon - LON0) / RES)


def imd_series(years):
    """{year: {point: np.array of daily mm (index = day of year - 1)}}"""
    out = {}
    for y in years:
        a = np.fromfile(os.path.join(IMD, f'ind{y}_rfp25.grd'), dtype='<f4').reshape(-1, NY, NX)
        out[y] = {}
        for name, (lat, lon) in POINTS.items():
            iy, ix = cell(lat, lon)
            s = a[:, iy, ix]
            if (s < -1).all():                       # outside the land mask: nearest valid neighbour
                for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                    if not (a[:, iy + dy, ix + dx] < -1).all():
                        s = a[:, iy + dy, ix + dx]; break
            out[y][name] = np.where(s < 0, np.nan, s).astype(float)
    return out


def doy(d):
    return d.timetuple().tm_yday - 1


def false_start(series):
    """build-imd.py definition on a series starting 20 May."""
    s3 = np.convolve(np.nan_to_num(series), np.ones(3), 'valid')
    hits = np.nonzero(s3 >= 20.0)[0]
    if hits.size == 0 or hits[0] > 90:
        return None
    onset = int(hits[0]) + 2
    run = 0
    for k in range(onset + 1, min(onset + 1 + WINDOW + DRY_RUN, len(series))):
        run = run + 1 if series[k] < DRY_MM else 0
        if run >= DRY_RUN and k - run + 1 <= onset + WINDOW:
            return True
    return False


def fails(obs, i, horizon):
    """True if a >= 10-day dry run (obs < 2.5 mm) starts within days i+1 .. i+horizon; None if data missing."""
    run = 0
    for k in range(i + 1, min(i + 1 + horizon + DRY_RUN, len(obs))):
        if np.isnan(obs[k]):
            return None
        run = run + 1 if obs[k] < DRY_MM else 0
        if run >= DRY_RUN and k - run + 1 <= i + horizon:
            return True
    return False


def longest_dry(vals):
    best = run = 0
    for v in vals:
        run = run + 1 if v is not None and v < DRY_MM else 0
        best = max(best, run)
    return best


def fetch(name, lat, lon, y):
    os.makedirs(RAW, exist_ok=True)
    path = os.path.join(RAW, f'{name.replace(" ", "_").replace(",", "_")}-{y}.json')
    if os.path.exists(path):
        return json.load(open(path))
    p = urllib.parse.urlencode({'latitude': lat, 'longitude': lon, 'start_date': f'{y}-05-21', 'end_date': f'{y}-10-07',
                                'hourly': ','.join(f'precipitation_previous_day{k}' for k in range(1, 8)),
                                'models': ','.join(MODELS), 'timezone': 'Asia/Kolkata'})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(f'https://previous-runs-api.open-meteo.com/v1/forecast?{p}', timeout=60) as r:
                j = json.load(r)
            json.dump(j, open(path, 'w'))
            time.sleep(0.4)
            return j
        except Exception as e:
            if '429' in str(e):                      # hourly quota: skip this place-year, re-run later to fill it
                print(f'  skipped {name} {y}: API quota', flush=True); return None
            print(f'  retry {name} {y}: {e}', flush=True); time.sleep(10 * (attempt + 1))
    print(f'  skipped {name} {y}: could not fetch', flush=True)
    return None


def daily_forecasts(j):
    """{model: {lead k: {date iso: mm}}} from hourly previous_dayK columns (complete days only)."""
    t = j['hourly']['time']
    out = {}
    for m in MODELS:
        out[m] = {}
        for k in range(1, 8):
            col = j['hourly'].get(f'precipitation_previous_day{k}_{m}') or []
            day = {}
            for ts, v in zip(t, col):
                day.setdefault(ts[:10], []).append(v)
            out[m][k] = {d: (sum(vs) if len(vs) == 24 and all(v is not None for v in vs) else None) for d, vs in day.items()}
    return out


def contingency(pairs):
    """(forecast yes, observed yes) pairs -> accuracy, hit rate, false alarm ratio, how often it happened."""
    a = sum(1 for f, o in pairs if f and o); b = sum(1 for f, o in pairs if f and not o)
    c = sum(1 for f, o in pairs if not f and o); n = len(pairs)
    return {'n': n, 'accuracyPct': round(100 * (n - b - c) / n, 1), 'hitRatePct': round(100 * a / max(a + c, 1), 1),
            'falseAlarmPct': round(100 * b / max(a + b, 1), 1), 'observedPct': round(100 * (a + c) / n, 1)}


def follow(o, start, lag, wait_rule, check_soil=True):
    """The simulated farmer. Returns (days late, seed lost?) or (None, None) if the window closed first."""
    d, waits = start, 0
    while (d.month, d.day) <= SOW_TO:
        i = doy(d) + lag
        if check_soil and np.nansum(o[i - 13:i + 1]) < READY_MM:
            d += timedelta(days=3); continue
        if waits >= CAP or not wait_rule(d):
            return (d - start).days, fails(o, i, WINDOW)
        waits += 1
        d += timedelta(days=4)
    return None, None


def period_risk(hist_series, years, md):
    """Share (%) of ready days within 7 days of this calendar date, over past monsoons, followed by a false start."""
    hit = tot = 0
    for s, yy in zip(hist_series, years):
        c = doy(date(yy, *md))
        for dd in range(c - 7, c + 8):
            if np.nansum(s[dd - 13:dd + 1]) >= READY_MM:
                f = fails(s, dd, WINDOW)
                if f is not None:
                    tot += 1; hit += f
    return 100 * hit / tot if tot >= 10 else 0.0


def farmer_table(events, rule_of, check_soil=True):
    out = [follow(e['obs'], e['start'], e['lag'], rule_of(e), check_soil) for e in events]
    sown = [o for o in out if o[0] is not None]
    lost = sum(1 for o in sown if o[1])
    return {'farmerSeasons': len(out), 'seedLost': lost, 'seedLostPct': round(100 * lost / len(out), 1),
            'neverSowed': len(out) - len(sown), 'avgDaysLate': round(sum(o[0] for o in sown) / len(sown), 1) if sown else None}


if __name__ == '__main__':
    print(f'{len(POINTS)} places ({len(NAMED)} named districts + 1-degree grid sample)', flush=True)
    obs = imd_series(YEARS)
    hist = imd_series(range(min(YEARS) - 30, max(YEARS)))
    may20 = lambda y: doy(date(y, 5, 20))
    fc_all = {}
    for y in YEARS:
        for n in POINTS:
            j = fetch(n, *POINTS[n], y)
            if j:
                fc_all[(n, y)] = daily_forecasts(j)
    print(f'{len(fc_all)} of {len(YEARS) * len(POINTS)} place-years have archived forecasts', flush=True)

    # IMD labels a day by the 08:30 IST reading; find which calendar shift lines it up with the IST forecasts.
    best_lag, best_r = 0, -1
    for lag in (-1, 0, 1):
        xs, ys = [], []
        for (n, y), fc in fc_all.items():
            for d, v in fc['ecmwf_ifs025'][1].items():
                i = doy(date.fromisoformat(d)) + lag
                if v is not None and 0 <= i < len(obs[y][n]) and not np.isnan(obs[y][n][i]):
                    xs.append(v); ys.append(obs[y][n][i])
        r = float(np.corrcoef(xs, ys)[0, 1])
        print(f'lag {lag:+d}: r = {r:.3f}')
        if r > best_r:
            best_lag, best_r = lag, r

    def f7(fc, d):
        nxt = [(d + timedelta(days=k)).isoformat() for k in range(1, 8)]
        return {m: [fc[m][k].get(x) for k, x in enumerate(nxt, 1)] for m in MODELS}

    def usable(fc, d):
        return all(None not in v for v in f7(fc, d).values())

    rain3, dryweek, events = {m: [] for m in MODELS}, {m: [] for m in MODELS}, []
    for y in YEARS:
        for n in POINTS:
            if (n, y) not in fc_all:
                continue
            o, fc = obs[y][n], fc_all[(n, y)]
            d, first = date(y, 5, 21), None
            while d <= date(y, 9, 30):
                i = doy(d) + best_lag
                fx = f7(fc, d)
                o7 = [None if np.isnan(o[i + k]) else float(o[i + k]) for k in range(1, 8)]
                for m in MODELS:
                    if None not in fx[m] and None not in o7:
                        rain3[m].append((any(v >= DRY_MM for v in fx[m][:3]), any(v >= DRY_MM for v in o7[:3])))
                        dryweek[m].append((longest_dry(fx[m]) == 7, longest_dry(o7) == 7))
                if first is None and SOW_FROM <= (d.month, d.day) <= SOW_TO and np.nansum(o[i - 2:i + 1]) >= 20 and usable(fc, d):
                    first = d
                d += timedelta(days=1)
            if first is None:
                continue
            past = [p for p in (false_start(hist[yy][n][may20(yy):]) for yy in range(y - 30, y)) if p is not None]
            events.append({'place': n, 'year': y, 'start': first, 'obs': o, 'lag': best_lag, 'fc': fc,
                           'climRisk': 100 * sum(past) / max(len(past), 1),
                           'hist': ([hist[yy][n] for yy in range(y - 30, y)], list(range(y - 30, y))),
                           'fail20': fails(o, doy(first) + best_lag, WINDOW)})

    def fc_rule(test):
        return lambda e: (lambda d: usable(e['fc'], d) and test(f7(e['fc'], d)))
    mean_week = lambda fx: sum(sum(v) for v in fx.values()) / len(fx)
    rules = {
        'soil_rule_only': lambda e: (lambda d: False),
        'history_static (app today)': lambda e: (lambda d: e['climRisk'] >= 50),
        'history_by_date': lambda e: (lambda d: period_risk(*e['hist'], (d.month, d.day)) >= 50),
        'dry_week_any': fc_rule(lambda fx: any(longest_dry(v) == 7 for v in fx.values())),
        'dry_week_both': fc_rule(lambda fx: all(longest_dry(v) == 7 for v in fx.values())),
        'dry5_any': fc_rule(lambda fx: any(longest_dry(v) >= 5 for v in fx.values())),
        'dry5_both': fc_rule(lambda fx: all(longest_dry(v) >= 5 for v in fx.values())),
        'week_under_10mm': fc_rule(lambda fx: mean_week(fx) < 10),
        'week_under_20mm': fc_rule(lambda fx: mean_week(fx) < 20),
    }
    split = {y: [e for e in events if e['year'] == y] for y in YEARS}
    table = {'first_rain (traditional)': {str(y): farmer_table(split[y], lambda e: (lambda d: False), check_soil=False) for y in YEARS}}
    table.update({k: {str(y): farmer_table(split[y], r) for y in YEARS} for k, r in rules.items()})
    base = table['soil_rule_only']['2024']
    ok = [k for k, v in table.items() if k in rules and v['2024']['avgDaysLate'] is not None
          and v['2024']['avgDaysLate'] <= base['avgDaysLate'] + 4
          and v['2024']['neverSowed'] <= base['neverSowed'] + 0.02 * base['farmerSeasons']]
    chosen = min(ok, key=lambda k: (table[k]['2024']['seedLost'], table[k]['2024']['avgDaysLate']))
    for k, v in table.items():
        print(f"{k:28s} 2024 {v['2024']}\n{'':28s} 2025 {v['2025']}")
    print(f'chosen on 2024: {chosen}')

    result = {
        'source': 'IMD 0.25 deg gridded rainfall (truth) vs Open-Meteo Previous Runs API archived ECMWF IFS 0.25 + NOAA GFS forecasts',
        'places': len(POINTS), 'placeYearsWithForecasts': len(fc_all), 'namedDistricts': list(NAMED), 'years': list(YEARS), 'imdDayShift': best_lag, 'leadCorrelation': round(best_r, 3),
        'definitions': {
            'firstRain': '>= 20 mm IMD rain over 3 days inside the groundnut window 10 Jun - 7 Aug (when the farmer calls)',
            'ready': f'>= {READY_MM:.0f} mm IMD rain over the 14 days up to the day (crops.json soil rule)',
            'seedLost': 'a run of >= 10 days each < 2.5 mm starting within 20 days after sowing (app false-start definition)',
            'farmer': 'calls on the first sowing rain, waits 3 days while the soil is not ready and 4 days when a dry spell is flagged, sows after at most 2 dry-spell waits',
            'selection': 'rule chosen on 2024 (fewest seeds lost, <= 4 days later than the soil rule alone, <= 2% more unsown), scored on 2025'},
        'farmerFollowsAdvice': table, 'chosenRule': chosen,
        'forecastSkill': {m: {'rainNext3Days': contingency(rain3[m]), 'fullyDryWeek': contingency(dryweek[m])} for m in MODELS},
        'amreli': [{'year': e['year'], 'firstRain': e['start'].isoformat(), 'seedWouldDieIfSownThatDay': e['fail20']} for e in events if e['place'] == 'Amreli'],
    }
    json.dump(result, open(OUT, 'w', encoding='utf-8'), indent=1)
    print('saved', OUT)
