/**
 * The console's small bar charts (the Data desk's lightning and rain normals). tone 'danger' (lightning, the default)
 * or 'rain' (rain normals). The peak carries the colour and its value, and so does any bar within 15% of it
 * (Amreli's September and October lightning are 24% and 21%: marking one alone overstated the peak).
 * unit: written after each marked value. The Proof page keeps its own plainer Bars.
 */
export function Bars({ values, labels, peak, label, tone = 'danger', unit = tone === 'rain' ? ' mm' : '%' }) {
  const max = Math.max(1, ...values);
  const marked = (v, i) => i === peak || (peak != null && peak >= 0 && v >= max * 0.85);
  return (
    <div className={`lp-bars lp-bars--marked tone-${tone}`} role="img" aria-label={label}>
      {values.map((v, i) => (
        <span key={i} className="lp-col">
          {/* the bars share the column above the tick (20px); the tallest takes 85% of it, so its value fits above.
              The value is placed out of the flow, so a marked bar is never squeezed shorter than its neighbours */}
          <span className={`lp-bar${marked(v, i) ? ' is-peak' : ''}`} style={{ height: `calc((100% - 20px) * ${((v / max) * 0.85).toFixed(4)})` }}>
            {marked(v, i) && <span className="lp-val" aria-hidden="true">{Math.round(v)}{unit}</span>}
          </span>
          <span className="lp-tick">{labels[i]}</span>
        </span>
      ))}
    </div>
  );
}
