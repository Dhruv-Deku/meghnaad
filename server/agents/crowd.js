// Crowd agent: compares the farmer's report with neighbours within 10 km and decides how
// far to trust it. Physically impossible or wildly off reports are rejected out loud.
import { reportsFor, neighbourCheck } from '../lib/reports.js';
import { haversineKm } from '../lib/data.js';

export function crowdAgent(ctx) {
  const { place, date, report } = ctx;
  const all = reportsFor(date);
  const near = all.filter((r) => r.id !== report?.id && haversineKm(place.lat, place.lon, r.lat, r.lon) <= 10);
  const rejected = near.filter((r) => r.trust < 0.35 || r.flags?.length);
  const check = neighbourCheck(place.lat, place.lon, report?.rainMm ?? null, date, 10, report?.id);
  const simulated = near.some((r) => r.simulated);
  const src = `MEGHNAAD farmer reports within 10 km${simulated ? ' (demo reports simulated from IMD gauge data)' : ''}`;
  const nb = check.neighbours === 1 ? 'neighbour' : 'neighbours'; // "1 neighbour", never "1 neighbours"
  const who = simulated ? `simulated ${nb} (from IMD gauges)` : nb;

  const numbers = [{ label: 'Neighbour reports (10 km)', value: check.neighbours, unit: '', source: src }];
  if (check.medianMm != null) numbers.push({ label: 'Neighbour median', value: check.medianMm, unit: 'mm', source: src });

  let verdict, line, trust = null;
  if (!report) {
    verdict = check.neighbours ? 'neighbours_only' : 'no_reports';
    line = check.neighbours ? `${check.neighbours} ${who} reported a median of ${check.medianMm} mm.` : 'No rain reports within 10 km.';
  } else if (report.rainMm == null && !report.flags?.length) {
    // No amount yet (e.g. only "water is standing"): nothing to compare, so neither trust nor reject.
    verdict = 'no_amount';
    line = check.neighbours ? `No rain amount in this report yet; ${check.neighbours} ${who} reported a median of ${check.medianMm} mm.` : 'No rain amount in this report yet.';
  } else {
    trust = report.flags?.length ? 0.05 : check.trust;
    numbers.push({ label: 'Trust in this report', value: trust, unit: '', source: 'Agreement with neighbour median and physical limits' });
    verdict = trust >= 0.7 ? 'trusted' : trust >= 0.35 ? 'doubtful' : 'rejected';
    line = report.flags?.length ? `Rejected: ${report.rainMm} mm is physically impossible for what was described.`
      : check.medianMm == null ? 'No neighbours to compare with yet; report kept with medium trust.'
      : verdict === 'rejected' ? `Rejected: ${report.rainMm} mm contradicts ${check.neighbours} ${who} (median ${check.medianMm} mm).`
      : `${check.neighbours} ${who} within 10 km reported about ${check.medianMm} mm. Report ${verdict}.`;
  }
  if (rejected.length) line += ` ${rejected.length} impossible report${rejected.length > 1 ? 's' : ''} nearby ignored.`;
  return { name: 'Crowd', verdict, line, numbers, trust, medianMm: check.medianMm, neighbours: check.neighbours, rejected: rejected.map((r) => ({ id: r.id, village: r.village, rainMm: r.rainMm })) };
}
