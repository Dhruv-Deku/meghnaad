import { useState } from 'react';
import { NumberChip } from './MeghSabha.jsx';
// What the farmer's words became: the structured report the parser returned (POST /api/report).
// This is the step MEGHNAAD exists for, so the console shows it in full, every field in plain words.

const INTENSITY = { light: 'Light (halki)', heavy: 'Heavy (tez)', downpour: 'Downpour (moosladhaar)' };
const SOIL = {
  dry: 'Dry',
  damp_surface: 'Damp on top',
  wet_20cm: 'Wet to 20 cm (ek bitta)',
  wet: 'Wet',
  saturated: 'Waterlogged',
};

/** 30 -> "30 minutes", 60 -> "1 hour", 120 -> "2 hours", 90 -> "1 hour 30 minutes". */
export function formatDuration(min) {
  if (min == null) return null;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} minutes`;
  const hours = `${h} hour${h === 1 ? '' : 's'}`;
  return m ? `${hours} ${m} minutes` : hours;
}

export function reportRows(report, farmer) {
  if (!report) return [];
  const pct = report.confidence != null ? `${Math.round(report.confidence * 100)}%` : null;
  return [
    ['Village', report.village ? `${report.village}, ${farmer.district}` : null],
    ['Rain', report.rainMm != null ? `${report.rainMm} mm` : null],
    ['How long', formatDuration(report.durationMin)],
    ['How hard', report.intensity ? (INTENSITY[report.intensity] ?? report.intensity) : null],
    ['Soil', report.soilClass ? (SOIL[report.soilClass] ?? report.soilClass.replace(/_/g, ' ')) : null],
    ['Standing water', report.waterlogging == null ? null : report.waterlogging ? 'Yes' : 'No'],
    ['Reading confidence', pct],
  ];
}

/**
 * How much of the farmer's words the parser could read, in words: the one-line summary never says "100% sure",
 * because it is the reading that is sure, not the rain (the details keep the exact figure).
 */
export function readClarity(confidence) {
  if (confidence >= 0.8) return 'read clearly';
  if (confidence >= 0.4) return 'read in part';
  return 'a rough estimate';
}

/** One line that says what the report found, for the collapsed view. */
export function reportSummary(report, farmer) {
  if (!report) return '';
  const parts = [];
  if (report.rainMm != null) parts.push(`${report.rainMm} mm`);
  if (report.durationMin != null) parts.push(`in ${formatDuration(report.durationMin)}`);
  const head = parts.join(' ');
  const tail = [];
  if (report.soilClass) tail.push(`soil ${(SOIL[report.soilClass] ?? report.soilClass.replace(/_/g, ' ')).toLowerCase()}`);
  if (report.waterlogging) tail.push('standing water');
  if (!head && report.intensity) tail.unshift(`${(INTENSITY[report.intensity] ?? report.intensity).toLowerCase()} rain`);
  if (report.confidence != null) tail.push(readClarity(report.confidence));
  const place = report.village ?? farmer.village;
  return `${place}: ${[head, ...tail].filter(Boolean).join(', ')}`;
}

const LAND_SOURCE = 'ESA WorldCover 10 m land cover and Copernicus 30 m elevation, via /api/report';

/** The reporting village's land facts and lightning (report.villageFacts, report.lightning) as source chips. */
export function villageNumbers(report) {
  const f = report?.villageFacts;
  const l = report?.lightning;
  const out = [];
  if (f?.croplandPct != null) out.push({ label: 'Farmland', value: f.croplandPct, unit: '%', source: LAND_SOURCE });
  if (f?.elevM != null) out.push({ label: 'Height', value: f.elevM, unit: 'm', source: LAND_SOURCE });
  if (f?.flatPct != null) out.push({ label: 'Flat land (water stands longer)', value: f.flatPct, unit: '%', source: LAND_SOURCE });
  if (f?.slopeDeg != null) out.push({ label: 'Slope', value: f.slopeDeg, unit: '°', source: LAND_SOURCE });
  if (l?.flashesPerKm2Year != null) {
    out.push({
      label: l.indiaMedian != null ? `Lightning (India median ${l.indiaMedian})` : 'Lightning',
      value: l.flashesPerKm2Year, unit: 'flashes/km²/yr', source: l.source ?? 'NASA TRMM LIS climatology',
    });
  }
  return out;
}

function VillageChips({ report }) {
  const nums = villageNumbers(report);
  if (!nums.length) return null;
  return (
    <div className="report-village">
      <h4>{report.villageFacts?.name ?? report.village ?? 'The village'}</h4>
      <div className="chips">{nums.map((n) => <NumberChip key={n.label} n={n} />)}</div>
    </div>
  );
}

export default function ReportCard({ current, farmer, collapsible = false }) {
  const r = current?.report;
  const [open, setOpen] = useState(false);
  if (collapsible && r) {
    return (
      <section className="report is-compact" aria-label="What the words became">
        <div className="report-line">
          <p className="report-summary">{reportSummary(r, farmer)}</p>
          <button type="button" className="report-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? 'Less' : 'Details'}
          </button>
        </div>
        {open && (
          <>
            {r.original && <p className="report-heard" lang="hi">“{r.original}”</p>}
            <dl className="report-rows">
              {reportRows(r, farmer).map(([k, v]) => (
                <div key={k} className={v == null ? 'is-missing' : ''}><dt>{k}</dt><dd>{v ?? 'Not given yet'}</dd></div>
              ))}
            </dl>
            <VillageChips report={r} />
          </>
        )}
      </section>
    );
  }
  return (
    <section className="report" aria-labelledby="report-title">
      <h3 id="report-title" className="report-title">
        {r ? (current.provisional ? 'From the missed calls' : 'What the words became') : 'The report'}
      </h3>
      {!r && <p className="report-empty">Nothing yet. A raindrop lands on the map and the report fills in here as soon as the farmer tells MEGHNAAD about the rain.</p>}
      {r && (
        <>
          {r.original && <p className="report-heard" lang="hi">“{r.original}”</p>}
          <dl className="report-rows">
            {reportRows(r, farmer).map(([k, v]) => (
              <div key={k} className={v == null ? 'is-missing' : ''}>
                <dt>{k}</dt>
                <dd>{v ?? 'Not given yet'}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
