// Interactive bar chart without a library. Every bar is a real button (keyboard + screen reader).
export default function BarChart({ title, data, format = String, selected, onSelect }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure className="shop-card chart">
      <figcaption><h2>{title}</h2></figcaption>
      {data.length === 0 ? <p className="muted">No data yet.</p> : (
        <ul>
          {data.map((d) => (
            <li key={d.label}>
              <button type="button" className="chart-row" disabled={!onSelect} aria-pressed={onSelect ? selected === d.label : undefined} onClick={() => onSelect?.(d.label)}>
                <span className="chart-label">{d.label}</span>
                <span className="chart-track" aria-hidden="true"><span className="chart-bar" style={{ width: `${(d.value / max) * 100}%` }} /></span>
                <span className="chart-value">{format(d.value)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
