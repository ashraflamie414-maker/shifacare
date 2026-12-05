import { useState } from "react";
import { api } from "../../api/client.js";
import Table from "../../components/Table.jsx";
import { Chip, ErrorState, Field, Loading, Options, Pagination } from "../../components/ui.jsx";
import { navigate, useRouter } from "../../router.jsx";
import { useAsync } from "../../utils/hooks.js";
import { date, money } from "../../utils/format.js";
import { toPage } from "../../utils/paging.js";
import { ORDER_STATUSES } from "../../utils/stats.js";
import { can } from "../../utils/permissions.js";

const NEXT = { confirmed: ["processing", "cancelled"], processing: ["shipped", "cancelled"], shipped: ["delivered"], delivered: [], cancelled: [] };

function Row({ order: o, onUpdate, intervention }) {
  const [next, setNext] = useState("");
  const options = NEXT[o.status] || [];
  return (
    <tr>
      <td><strong>{o.orderNumber}</strong><br /><span className="muted">{date(o.createdAt)}</span></td>
      <td>{o.customer?.name || "-"}<br /><span className="muted">{[o.customer?.email, o.customer?.phone, o.address?.street, o.address?.city].filter(Boolean).join(", ")}</span></td>
      <td>{o.items.map((i) => <div key={i.name}>{i.quantity} x {i.name}</div>)}</td>
      <td>{money(o.totalAmount)}</td>
      <td>{o.payment ? <>{o.payment.method === "card" ? "card" : "cash"} <Chip status={o.payment.status} /></> : "-"}</td>
      <td><Chip status={o.status} /></td>
      <td>{options.length ? (
        <div className="inline-form">
          <select aria-label={`New status for ${o.orderNumber}`} value={next || options[0]} onChange={(e) => setNext(e.target.value)}><Options list={options.map((s) => [s, s])} /></select>
          <button type="button" className="btn btn-sm" aria-label={`Update ${o.orderNumber}`} onClick={() => onUpdate(o.id, next || options[0], intervention)}>{intervention ? "Intervene" : "Update"}</button>
        </div>
      ) : "-"}</td>
    </tr>
  );
}

export default function StaffOrders({ act, user }) {
  const intervention = !can(user, "orders:fulfil"); // an admin may step in, but must say why (recorded in the audit log)
  const { query } = useRouter();
  const status = query.get("status") || "";
  const page = Math.max(1, Number(query.get("page")) || 1);
  const [search, setSearch] = useState("");
  const go = (s, p) => navigate(`/staff?tab=orders${s ? `&status=${s}` : ""}${p > 1 ? `&page=${p}` : ""}`, { replace: true });

  const { data, error, reload } = useAsync(
    () => api(`/staff/orders?${new URLSearchParams({ page, limit: 10, ...(status && { status }), ...(search && { search }) })}`),
    [status, page, search]);
  const text = search.trim().toLowerCase();
  const view = data && toPage(data, { page, limit: 10, filter: (o) =>
    (!status || o.status === status) && (!text || `${o.orderNumber} ${o.customer?.name} ${o.customer?.email}`.toLowerCase().includes(text)) });
  const update = (id, to, needsReason) => {
    let reason;
    if (needsReason) {
      reason = (window.prompt("Reason for this admin intervention (at least 5 characters, written to the audit log):") || "").trim();
      if (reason.length < 5) return undefined;
    }
    return act(() => api(`/staff/orders/${id}/status`, { method: "PATCH", body: { status: to, ...(reason && { reason }) } }), "Order updated. The customer was notified.", reload);
  };

  return (
    <>
      <div className="filters">
        <Field label="Filter by status" as="select" value={status} onChange={(e) => go(e.target.value, 1)}>
          <option value="">All</option><Options list={ORDER_STATUSES.map((s) => [s, s])} />
        </Field>
        <Field label={can(user, "users:manage") ? "Search order or customer" : "Search order number or customer name"} type="search" value={search} onChange={(e) => { setSearch(e.target.value); if (page > 1) go(status, 1); }} />
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : !view ? <Loading /> : (
        <>
          <Table label="Customer orders" head={["Order", "Customer", "Items", "Total", "Payment", "Status", "Change status"]}>
            {view.items.length ? view.items.map((o) => <Row key={o.id + o.status} order={o} onUpdate={update} intervention={intervention} />) : <tr><td colSpan={7}>No orders.</td></tr>}
          </Table>
          <Pagination page={view.page} pages={view.pages} onChange={(n) => go(status, n)} />
        </>
      )}
    </>
  );
}
