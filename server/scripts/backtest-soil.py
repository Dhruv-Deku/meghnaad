"""How much rain should the soil have before MEGHNAAD says "sow"? A 30-year test with no forecasts.

Same places, farmer and seed-loss definition as backtest.py, but the farmer follows only the soil rule
"sow once the last 14 days brought at least X mm", so it can be scored on every monsoon since 1995
using IMD gauge data alone. Thresholds are chosen on 1995-2014 and scored on 2015-2025.
Two rules that need no forecast are also tested, fixed before seeing the results:
  established   ready, and rain (>= 2.5 mm) on at least 3 of the last 7 days: the monsoon has set in,
                not a single storm
  usual_onset   ready, and on or after this cell's median onset date over the previous 30 years
Also scores the app's replay rule as it was built (wait while >= 50% of the past 30 monsoons had a
false start, no limit on waiting), to show why it had to go.

  python server/scripts/backtest-soil.py      -> server/data/cache/backtest-soil.json
"""
import importlib.util, json, os
from datetime import date, timedelta
import numpy as np

HERE = os.path.dirname(__file__)
spec = importlib.util.spec_from_file_location('bt', os.path.join(HERE, 'backtest.py'))
bt = importlib.util.module_from_spec(spec); spec.loader.exec_module(bt)
OUT = os.path.join(HERE, '..', 'data', 'cache', 'backtest-soil.json')
TRAIN, TEST = range(1995, 2015), range(2015, 2026)
THRESHOLDS = (0, 50, 75, 100, 125)         # 0 = sow on the first sowing rain (traditional)
LAG = 1                                    # IMD day shift found in backtest.py


def season(o, y, ready_mm, wait_rule=None):
    """(days late, seed lost?) for one place-year; (None, None) if never sown; None if no sowing rain."""
    d = date(y, *bt.SOW_FROM)
    while (d.month, d.day) <= bt.SOW_TO:
        i = bt.doy(d) + LAG
        if np.nansum(o[i - 2:i + 1]) >= 20:
            break
        d += timedelta(days=1)
    else:
        return None
    start = d
    while (d.month, d.day) <= bt.SOW_TO:
        i = bt.doy(d) + LAG
        if np.nansum(o[i - 13:i + 1]) < ready_mm:
            d += timedelta(days=3); continue
        if wait_rule and wait_rule(d):
            d += timedelta(days=4); continue
        return (d - start).days, bt.fails(o, i, bt.WINDOW)
    return None, None


def onset_offset(series):
    """Days after 20 May of the first >= 20 mm over 3 days (build-imd.py onset), or None."""
    s3 = np.convolve(np.nan_to_num(series), np.ones(3), 'valid')
    hits = np.nonzero(s3 >= 20.0)[0]
    return int(hits[0]) + 2 if hits.size and hits[0] <= 90 else None


def summarise(results):
    results = [r for r in results if r is not None]
    sown = [r for r in results if r[0] is not None]
    lost = sum(1 for r in sown if r[1])
    return {'farmerSeasons': len(results), 'seedLost': lost, 'seedLostPct': round(100 * lost / len(results), 1),
            'neverSowedPct': round(100 * (len(results) - len(sown)) / len(results), 1),
            'avgDaysLate': round(sum(r[0] for r in sown) / len(sown), 1) if sown else None}


if __name__ == '__main__':
    years = list(range(1965, 2026))
    obs = bt.imd_series(years)
    may20 = lambda y: bt.doy(date(y, 5, 20))
    out = {'train': {}, 'test': {}}
    for name, yrs in (('train', TRAIN), ('test', TEST)):
        for t in THRESHOLDS:
            out[name][str(t)] = summarise([season(obs[y][n], y, t) for y in yrs for n in bt.POINTS])
            print(name, t, out[name][str(t)], flush=True)

    # The replay rule as built: a fixed history share, re-asked every 4 days with no limit.
    static = []
    for y in TEST:
        for n in bt.POINTS:
            past = [p for p in (bt.false_start(obs[yy][n][may20(yy):]) for yy in range(y - 30, y)) if p is not None]
            risk = 100 * sum(past) / max(len(past), 1)
            static.append(season(obs[y][n], y, 50, lambda d, r=risk: r >= 50))
    out['test']['50 + history_static (app as built)'] = summarise(static)

    def established(o):
        return lambda d: (np.nan_to_num(o[bt.doy(d) + LAG - 6:bt.doy(d) + LAG + 1]) >= bt.DRY_MM).sum() < 3
    def usual_onset(o, y, n):
        offs = [x for x in (onset_offset(obs[yy][n][may20(yy):]) for yy in range(y - 30, y)) if x is not None]
        first = date(y, 5, 20) + timedelta(days=int(np.median(offs))) if offs else date(y, 6, 10)
        return lambda d: d < first
    for name, yrs in (('train', TRAIN), ('test', TEST)):
        out[name]['50 + established'] = summarise([season(obs[y][n], y, 50, established(obs[y][n])) for y in yrs for n in bt.POINTS])
        out[name]['50 + usual_onset'] = summarise([season(obs[y][n], y, 50, usual_onset(obs[y][n], y, n)) for y in yrs for n in bt.POINTS])
        print(name, 'established', out[name]['50 + established'], '| usual_onset', out[name]['50 + usual_onset'], flush=True)
    print('test app-as-built', out['test']['50 + history_static (app as built)'])

    # Pick on 1995-2014: fewest seeds lost per extra day of waiting, against sowing on the first rain.
    base = out['train']['0']
    def gain(k):
        r = out['train'][k]
        return base['seedLostPct'] - r['seedLostPct'] if r['neverSowedPct'] <= 5 and r['avgDaysLate'] <= 10 else -1
    candidates = [str(t) for t in THRESHOLDS if t] + ['50 + established', '50 + usual_onset']
    chosen = max(candidates, key=gain)
    out.update({'source': 'IMD 0.25 deg gridded rainfall', 'places': len(bt.POINTS), 'trainYears': '1995-2014', 'testYears': '2015-2025',
                'chosenRule': chosen, 'selection': 'largest drop in seed loss vs sowing on the first rain on 1995-2014, with <= 5% never sown and <= 10 days average delay',
                'definitions': {'firstRain': '>= 20 mm over 3 days in 10 Jun - 7 Aug', 'ready': '>= X mm over the last 14 days',
                                'seedLost': '>= 10 consecutive days < 2.5 mm starting within 20 days of sowing'}})
    json.dump(out, open(OUT, 'w', encoding='utf-8'), indent=1)
    print('chosen rule', chosen, 'test', out['test'][chosen], '| saved', OUT)
