// The Idempotency-Key is created once per checkout and kept in sessionStorage, so pressing
// the button twice or retrying after a network failure never creates a second order.
import { useRef, useState } from "react";
import { api } from "../api/client.js";
import CardFields, { Choice } from "../components/PaymentFields.jsx";
import { Chip, ErrorState, Field, Loading, Message, Page } from "../components/ui.jsx";
import { Link } from "../router.jsx";
import { useShop } from "../state/shop.jsx";
import { useAsync, useForm } from "../utils/hooks.js";
import { date, money } from "../utils/format.js";
import { validateAddress, validateCard } from "../utils/validation.js";

function checkoutKey() {
  let key = sessionStorage.getItem("checkoutKey");
  if (!key) {
    key = "co-" + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random().toString(16).slice(2));
    sessionStorage.setItem("checkoutKey", key);
  }
  return key;
}

function AddressForm({ open, onSaved }) {
  const form = useForm({ label: "", street: "", city: "", governorate: "", postalCode: "" }, validateAddress);
  const [error, setError] = useState("");
  const save = async (event) => {
    event.preventDefault();
    if (!form.submit(event.target)) return;
    try { await api("/addresses", { method: "POST", body: form.values }); form.reset(); setError(""); onSaved(); }
    catch (e) { setError(e.message); }
  };
  return (
    <details open={open || undefined}>
      <summary className="link-more">Add a new address</summary>
      <form className="shop-form" onSubmit={save} noValidate>
        <Field label="Label (Home, Work)" maxLength={30} {...form.field("label")} />
        <Field label="Street and building" maxLength={150} {...form.field("street")} />
        <Field label="City" maxLength={60} {...form.field("city")} />
        <Field label="Governorate" maxLength={60} {...form.field("governorate")} />
        <Field label="Postal code (optional)" maxLength={10} {...form.field("postalCode")} />
        <button type="submit" className="btn btn-outline btn-sm">Save address</button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </details>
  );
}

export default function Checkout() {
  const { data, error, reload, setData } = useAsync(
    () => Promise.all([api("/cart"), api("/addresses"), api("/prescriptions/mine")]).then(([cart, addresses, rx]) => ({ cart, addresses, rx })), []);
  const { refreshCart } = useShop();
  const card = useForm({ number: "", expiry: "", cvv: "" }, validateCard);
  const [address, setAddress] = useState("");
  const [rx, setRx] = useState("");
  const [pay, setPay] = useState("cash_on_delivery");
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const submitting = useRef(false);

  if (result) {
    const { order, duplicate } = result;
    const failed = order.payment.status === "failed";
    return (
      <Page title={failed ? "Order placed, payment failed" : "Order confirmed"}>
        <section className="shop-card">
          {duplicate && <p className="muted">This order was already placed. We did not create a second one.</p>}
          <p>Order number: <strong>{order.orderNumber}</strong> · Total: <strong>{money(order.totalAmount)}</strong></p>
          <p>Payment: <Chip status={order.payment.status} /></p>
          {failed && <div className="shop-notice bad">{order.payment.failureReason}. Your order is saved. You can retry or choose another payment method.</div>}
          <Link to={`/orders/${order.id}`} className="btn">{failed ? "Retry payment" : "Track order"}</Link>{" "}
          <Link to="/products" className="btn btn-outline">Continue shopping</Link>
        </section>
      </Page>
    );
  }
  if (error) return <Page title="Checkout"><ErrorState error={error} onRetry={reload} /></Page>;
  if (!data) return <Page title="Checkout"><Loading /></Page>;
  const { cart, addresses } = data;
  if (cart.items.length === 0) return <Page title="Checkout"><p className="state-message">Your cart is empty. <Link to="/products" className="link-more">Browse products</Link></p></Page>;

  const approved = data.rx.filter((p) => p.status === "approved" && !p.used);
  const addressId = address || addresses[0]?._id || "";
  const rxId = rx || String(approved[0]?.id ?? "");
  const fail = (text) => { setMessage({ type: "failure", text }); window.scrollTo(0, 0); };

  const place = async () => {
    if (submitting.current) return;
    setMessage(null);
    if (!addressId) return fail("Choose or add a delivery address.");
    if (cart.requiresPrescription && !rxId) return fail("Your cart has prescription medicines. You need an approved prescription.");
    if (pay === "card" && !card.submit(document.getElementById("card-form"))) return fail("Check the card details.");
    const body = { addressId, paymentMethod: pay, expectedTotal: cart.total };
    if (cart.requiresPrescription) body.prescriptionId = rxId;
    if (pay === "card") body.card = card.values;
    submitting.current = true;
    setBusy(true);
    try {
      const answer = await api("/orders", { method: "POST", body, headers: { "Idempotency-Key": checkoutKey() } });
      sessionStorage.removeItem("checkoutKey");
      refreshCart();
      setResult(answer);
      window.scrollTo(0, 0);
    } catch (e) {
      const changed = e.status === 409 && (e.data?.currentTotal !== undefined || e.data?.problems);
      fail([e.message, e.data?.problems?.join(". "), changed && "Your cart was refreshed."].filter(Boolean).join(" "));
      if (changed) reload();
    }
    submitting.current = false;
    setBusy(false);
  };

  return (
    <Page title="Checkout">
      <Message message={message} />
      <div className="shop-layout">
        <div>
          <section className="shop-card">
            <h2>1. Delivery address</h2>
            <fieldset><legend className="sr-only">Delivery address</legend>
              {addresses.length === 0 && <p className="muted">You have no saved address yet. Add one below.</p>}
              {addresses.map((a) => (
                <Choice key={a._id} name="address" value={a._id} current={addressId} onChange={setAddress}>{a.label}: {a.street}, {a.city}, {a.governorate} {a.postalCode}</Choice>
              ))}
            </fieldset>
            <AddressForm open={addresses.length === 0} onSaved={async () => setData({ ...data, addresses: await api("/addresses") })} />
          </section>
          {cart.requiresPrescription && (
            <section className="shop-card">
              <h2>2. Prescription</h2>
              {approved.length ? approved.map((p) => (
                <Choice key={p.id} name="rx" value={String(p.id)} current={rxId} onChange={setRx}>{p.originalName} (approved {date(p.reviewedAt)})</Choice>
              )) : <div className="shop-notice bad">You have no approved prescription. <Link to="/prescriptions">Upload one</Link> and wait for the pharmacist to approve it.</div>}
            </section>
          )}
          <section className="shop-card">
            <h2>{cart.requiresPrescription ? "3" : "2"}. Payment method</h2>
            <fieldset><legend className="sr-only">Payment method</legend>
              <Choice name="pay" value="cash_on_delivery" current={pay} onChange={setPay}>Cash on delivery</Choice>
              <Choice name="pay" value="card" current={pay} onChange={setPay}>Credit / debit card (simulated, no real money moves)</Choice>
            </fieldset>
            {pay === "card" && <form id="card-form" onSubmit={(e) => { e.preventDefault(); place(); }} noValidate><CardFields form={card} /></form>}
          </section>
        </div>
        <aside className="shop-card">
          <h2>Order summary</h2>
          {cart.items.map((i) => <p className="muted line" key={i.productId}><span>{i.quantity} x {i.name}</span><strong>{money(i.subtotal)}</strong></p>)}
          <div className="shop-total"><span>Total</span><span>{money(cart.total)}</span></div>
          <button type="button" className="btn btn-block" onClick={place} disabled={busy}>{busy ? "Placing order..." : "Place order"}</button>
        </aside>
      </div>
    </Page>
  );
}
