// A scrollable, keyboard-reachable table.
export default function Table({ label, head, children }) {
  return (
    <div className="shop-card table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="shop-table">
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
