"""The sowing backtest, with never-sown seasons costed (the honest version of backtest-soil.py's headline).

backtest-soil.py counts a season the rule never sows as "no seed lost", which flatters any rule that waits. Here a
farmer who is still waiting when the sowing window closes sows on its last day anyway (as farmers do), and that
sowing is scored like any other. Also: of the seasons MEGHNAAD's rule left unsown, how many would sowing on the
first rain have lost? Test years 2015-2025, the same 194 places, farmer and seed-loss definition.

  python server/scripts/backtest-unsown.py [path to raw/imd]   -> server/data/cache/backtest-unsown.json
"""
import importlib.util, json, os, sys
from datetime import date, timedelta
import numpy as np

HERE = os.path.dirname(__file__)
spec = importlib.util.spec_from_file_location('soil', os.path.join(HERE, 'backtest-soil.py'))
soil = importlib.util.module_from_spec(spec); spec.loader.exec_module(soil)
bt = soil.bt
if len(sys.argv) > 1:
    bt.IMD = sys.argv[1]                       # the raw IMD grids can live in another checkout
OUT = os.path.join(HERE, '..', 'data', 'cache', 'backtest-unsown.json')
LAG = soil.LAG


def forced(o, y, ready_mm, wait_rule=None):
    """(days late, seed lost?, sown by the rule?) or None if no sowing rain at all."""
    r = soil.season(o, y, ready_mm, wait_rule)
    if r is None:
        return None
    if r[0] is not None:
        return r[0], r[1], True
    # Still waiting when the window closed: the farmer sows on its last day.
    d = date(y, *bt.SOW_FROM)
    while (d.month, d.day) <= bt.SOW_TO:
        i = bt.doy(d) + LAG
        if np.nansum(o[i - 2:i + 1]) >= 20:
            break
        d += timedelta(days=1)
    start, last = d, date(y, *bt.SOW_TO)
    i = bt.doy(last) + LAG
    return (last - start).days, bt.fails(o, i, bt.WINDOW), False


def summary(rows):
    rows = [r for r in rows if r is not None]
    n = len(rows)
    return {'farmerSeasons': n, 'seedLost': sum(1 for r in rows if r[1]), 'seedLostPct': round(100 * sum(1 for r in rows if r[1]) / n, 1),
            'sownAtWindowEnd': sum(1 for r in rows if not r[2]), 'avgDaysLate': round(sum(r[0] for r in rows) / n, 1)}


if __name__ == '__main__':
    years = list(range(1965, 2026))
    obs = bt.imd_series(years)
    may20 = lambda y: bt.doy(date(y, 5, 20))

    def usual_onset(o, y, n):
        offs = [x for x in (soil.onset_offset(obs[yy][n][may20(yy):]) for yy in range(y - 30, y)) if x is not None]
        first = date(y, 5, 20) + timedelta(days=int(np.median(offs))) if offs else date(y, 6, 10)
        return lambda d: d < first

    rules = {'first rain (today)': (0, None), 'soil rule only': (50, None), 'MEGHNAAD (soil + usual onset)': (50, 'onset')}
    out = {'testYears': '2015-2025', 'places': len(bt.POINTS), 'rules': {}}
    rows_by_rule = {}
    for name, (mm, w) in rules.items():
        rows = [(y, n, forced(obs[y][n], y, mm, usual_onset(obs[y][n], y, n) if w else None)) for y in soil.TEST for n in bt.POINTS]
        rows_by_rule[name] = rows
        out['rules'][name] = summary([r for _, _, r in rows])
        print(name, out['rules'][name], flush=True)

    # The seasons MEGHNAAD left unsown: what did sowing on the first rain do in those same place-years?
    first = {(y, n): r for y, n, r in rows_by_rule['first rain (today)']}
    unsown = [(y, n) for y, n, r in rows_by_rule['MEGHNAAD (soil + usual onset)'] if r is not None and not r[2]]
    lost_if_first = sum(1 for k in unsown if first.get(k) and first[k][1])
    out['meghnaadUnsown'] = {'seasons': len(unsown), 'firstRainWouldHaveLost': lost_if_first,
                             'pct': round(100 * lost_if_first / len(unsown), 1) if unsown else None}
    out['definitions'] = {'forcedSowing': 'a farmer still waiting when the window (10 Jun - 7 Aug) closes sows on 7 Aug',
                          'seedLost': '>= 10 consecutive days < 2.5 mm starting within 20 days of sowing'}
    print('unsown by MEGHNAAD', out['meghnaadUnsown'])
    json.dump(out, open(OUT, 'w', encoding='utf-8'), indent=1)
    print('saved', OUT)
