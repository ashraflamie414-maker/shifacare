import { useState } from "react";
import { api } from "../../api/client.js";
import BarChart from "../../components/BarChart.jsx";
import { ErrorState, Field, Loading } from "../../components/ui.jsx";
import { navigate } from "../../router.jsx";
import { useAsync } from "../../utils/hooks.js";
import { money } from "../../utils/format.js";

export default function Dashboard() {
  const [days, setDays] = useState(0);
  // the numbers are computed by the database (GET /staff/stats), not in the browser
  const { data: s, error, reload } = useAsync(() => api(`/staff/stats?days=${days}`), [days]);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!s) return <Loading text="Loading dashboard..." />;
  return (
    <>
      <div className="narrow">
        <Field label="Period" as="select" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={0}>All time</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option>
        </Field>
      </div>
      <dl className="stats">
        {(s.scope === "full"
          ? [["Orders", s.orders], ["Sales (not cancelled)", money(s.sales)], ["Average order", money(s.average)], ["Low stock products", s.lowStock]]
          : [["Orders", s.orders], ["Open orders", s.openOrders], ["Low stock products", s.lowStock]]
        ).map(([k, v]) => (
          <div className="shop-card" key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
      <div className="charts">
        <BarChart title="Orders by status (select to open)" data={s.byStatus} onSelect={(status) => navigate(`/staff?tab=orders&status=${status}`)} />
        {s.scope === "full" && <BarChart title="Sales per day" data={s.salesByDay} format={money} />}
        {s.scope === "full" && <BarChart title="Best-selling products" data={s.topProducts} />}
      </div>
    </>
  );
}
