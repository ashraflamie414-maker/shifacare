import { useState } from "react";
import { api } from "../api/client.js";
import CardFields, { Choice } from "../components/PaymentFields.jsx";
import Table from "../components/Table.jsx";
import { Chip, ErrorState, Loading, Message, Page, Pagination } from "../components/ui.jsx";
import { Link } from "../router.jsx";
import { useShop } from "../state/shop.jsx";
import { useAsync, useForm } from "../utils/hooks.js";
import { date, money } from "../utils/format.js";
import { toPage } from "../utils/paging.js";
import { validateCard } from "../utils/validation.js";

export function Orders() {
  const [page, setPage] = useState(1);
  const { data, error, reload } = useAsync(async () => toPage(await api(`/orders?page=${page}&limit=10`), { page, limit: 10 }), [page]);
  return (
    <Page eyebrow="Account" title="My orders">
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading />
        : data.total === 0 ? <p className="state-message">You have no orders yet. <Link to="/products" className="link-more">Browse products</Link></p> : (
          <>
            <Table label="My orders" head={["Order", "Date", "Items", "Total", "Status", "Payment", "Details"]}>
              {data.items.map((o) => (
                <tr key={o.id}>
                  <td><strong>{o.orderNumber}</strong></td><td>{date(o.createdAt)}</td>
                  <td>{o.items.reduce((n, i) => n + i.quantity, 0)}</td><td>{money(o.totalAmount)}</td>
                  <td><Chip status={o.status} /></td><td><Chip status={o.payment.status} /></td>
                  <td><Link to={`/orders/${o.id}`} className="btn btn-outline btn-sm" aria-label={`Details of order ${o.orderNumber}`}>Details</Link></td>
                </tr>
              ))}
            </Table>
            <Pagination page={data.page} pages={data.pages} onChange={setPage} />
          </>
        )}
    </Page>
  );
}

export function OrderDetail({ id }) {
  const url = `/orders/${encodeURIComponent(id)}`;
  const { data: o, error, reload } = useAsync(() => api(url), [id]);
  const { refreshCart } = useShop();
  const card = useForm({ number: "", expiry: "", cvv: "" }, validateCard);
  const [method, setMethod] = useState("card");
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const back = <Link to="/orders" className="link-more">All orders</Link>;
  if (error) return <Page title="Order" action={back}><ErrorState error={error} onRetry={reload} /></Page>;
  if (!o) return <Page title="Order" action={back}><Loading /></Page>;

  const p = o.payment;
  const canPay = o.status !== "cancelled" && !p.paymentUrl && (p.status === "failed" || (p.status === "pending" && p.method === "card"));
  const act = async (fn) => {
    setBusy(true);
    setMessage(null);
    try { setMessage(await fn()); refreshCart(); reload(); }
    catch (e) { setMessage({ type: "failure", text: e.message }); }
    setBusy(false);
  };
  const payNow = (event) => {
    event.preventDefault();
    if (method === "card" && !card.submit(event.target)) return;
    act(async () => {
      const body = { paymentMethod: method, ...(method === "card" && { card: card.values }) };
      const updated = await api(`${url}/pay`, { method: "POST", body });
      const status = updated.payment.status;
      return status === "failed" ? { type: "failure", text: `Payment failed: ${updated.payment.failureReason}` }
        : { type: "success", text: status === "successful" ? "Payment successful." : "Payment method updated." };
    });
  };
  const cancel = () => window.confirm("Cancel this order?") && act(async () => {
    await api(`${url}/cancel`, { method: "POST" });
    return { type: "success", text: "Order cancelled." };
  });

  return (
    <Page title={`Order ${o.orderNumber}`} action={back}>
      <Message message={message} />
      <div className="shop-layout">
        <div>
          <section className="shop-card">
            <h2>Items</h2>
            {o.items.map((i) => <p className="line" key={i.name}><span>{i.quantity} x {i.name} <span className="muted">({money(i.unitPrice)} each)</span></span><strong>{money(i.quantity * i.unitPrice)}</strong></p>)}
            {o.deliveryFee !== undefined && <p className="line"><span>Delivery</span><strong>{o.deliveryFee ? money(o.deliveryFee) : "Free"}</strong></p>}
            <div className="shop-total"><span>Total</span><span>{money(o.totalAmount)}</span></div>
          </section>
          <section className="shop-card">
            <h2>Tracking</h2>
            <p>Current status: <Chip status={o.status} /></p>
            <ol className="timeline">{o.history.map((h) => <li key={h.status + h.changedAt}><strong>{h.status}</strong> <span className="muted">{date(h.changedAt)}</span></li>)}</ol>
            {o.status === "confirmed" && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={cancel}>Cancel order</button>}
          </section>
        </div>
        <div>
          <section className="shop-card">
            <h2>Payment</h2>
            <p>Method: {p.method === "card" ? `Card${p.cardLast4 ? ` ending ${p.cardLast4}` : ""}` : "Cash on delivery"}</p>
            <p>Status: <Chip status={p.status} /></p>
            {p.status === "failed" && <div className="shop-notice bad">{p.failureReason}</div>}
            {p.status === "pending" && p.paymentUrl && <p><a className="btn btn-block" href={p.paymentUrl} target="_blank" rel="noopener noreferrer">Pay securely with Paymob</a></p>}
            {p.status === "pending" && p.method === "cash_on_delivery" && <p className="muted">You pay the courier when the order arrives.</p>}
            {canPay && (
              <form onSubmit={payNow} noValidate>
                <Choice name="pay" value="cash_on_delivery" current={method} onChange={setMethod}>Switch to cash on delivery</Choice>
                <Choice name="pay" value="card" current={method} onChange={setMethod}>Pay by card (simulated)</Choice>
                {method === "card" && <CardFields form={card} />}
                <button type="submit" className="btn btn-block" disabled={busy}>Pay now</button>
              </form>
            )}
          </section>
          <section className="shop-card">
            <h2>Delivery address</h2>
            <p>{o.address.label}<br />{o.address.street}<br />{o.address.city}, {o.address.governorate} {o.address.postalCode}</p>
          </section>
        </div>
      </div>
    </Page>
  );
}
