// The signature: every number is set as a reading, like the scale on a rain gauge.
// The figure uses tabular digits and the unit is set small beside it.

/** "18 mm" -> ["18", "mm"], "70%" -> ["70", "%"]; text with no leading number stays whole. */
export function splitReading(text) {
  const m = /^(-?[\d.,]+)\s*(.*)$/.exec(String(text ?? '').trim());
  return m ? [m[1], m[2]] : [String(text ?? ''), ''];
}

/** A unit takes a space before it, except % and °C, which sit against the figure. */
export const unitGap = (unit) => (unit && unit !== '%' && unit !== '°C' ? ' ' : '');

export default function Reading({ value, unit, className = '' }) {
  const [num, u] = unit === undefined ? splitReading(value) : [value, unit ?? ''];
  return (
    <span className={`reading ${className}`.trim()}>
      {`${num}${unitGap(u)}`}
      {u ? <small>{u}</small> : null}
    </span>
  );
}
