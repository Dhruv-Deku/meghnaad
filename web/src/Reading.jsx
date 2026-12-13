// The signature: every number is set as a reading, like the scale on a rain gauge.
// The figure uses tabular digits and the unit is set small beside it.

/** "18 mm" -> ["18", "mm"], "70%" -> ["70", "%"]; text with no leading number stays whole. */
export function splitReading(text) {
  const m = /^(-?[\d.,]+)\s*(.*)$/.exec(String(text ?? '').trim());
  return m ? [m[1], m[2]] : [String(text ?? ''), ''];
}

/** A unit takes a space before it, except % and °C, which sit against the figure. */
export const unitGap = (unit) => (unit && unit !== '%' && unit !== '°C' ? ' ' : '');

const GROUPED = [new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }), new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 })];

/**
 * One number format on every page: Indian digit grouping (2,558; 1,23,456) and no more decimals than the figure
 * can carry, one from 10 up (86.21% -> 86.2%), two below it (0.25 m³/m³ stays). Text figures ("50-60") stay as written.
 */
export function formatFigure(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value;
  return GROUPED[Math.abs(value) >= 10 ? 1 : 0].format(value);
}

export default function Reading({ value, unit, className = '' }) {
  const [raw, u] = unit === undefined ? splitReading(value) : [value, unit ?? ''];
  const num = formatFigure(raw);
  return (
    <span className={`reading ${className}`.trim()}>
      {`${num}${unitGap(u)}`}
      {u ? <small>{u}</small> : null}
    </span>
  );
}
