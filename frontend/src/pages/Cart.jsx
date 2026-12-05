import { useEffect, useState } from "react";
import { api } from "../api/client.js";
import { ErrorState, Loading, Message, Page } from "../components/ui.jsx";
import { Link } from "../router.jsx";
import { useShop } from "../state/shop.jsx";
import { useAsync } from "../utils/hooks.js";
import { money } from "../utils/format.js";

export default function Cart() {
  const { data: cart, error, reload, setData } = useAsync(() => api("/cart"), []);
  const { setCartCount } = useShop();
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (cart) setCartCount(cart.itemCount); }, [cart, setCartCount]);

  const change = async (id, quantity) => {
    setBusy(true);
    setMessage(null);
    try {
      setData(await api(`/cart/items/${id}`, quantity ? { method: "PUT", body: { quantity } } : { method: "DELETE" }));
    } catch (e) { setMessage({ type: "failure", text: e.message }); reload(); }
    setBusy(false);
  };

  const problem = cart?.items.some((i) => !i.available);
  return (
    <Page eyebrow="Your order" title="Shopping cart" action={<Link to="/products" className="link-more">Continue shopping</Link>}>
      <Message message={message} />
      {error ? <ErrorState error={error} onRetry={reload} /> : !cart ? <Loading text="Loading cart..." />
        : cart.items.length === 0 ? <p className="state-message">Your cart is empty. <Link to="/products" className="link-more">Browse products</Link></p> : (
          <div className="shop-layout">
            <ul className="shop-card">
              {cart.items.map((i) => (
                <li className="shop-row" key={i.productId}>
                  <img src={`/images/${i.image}`} alt="" />
                  <div>
                    <h2 className="row-title">{i.name}</h2>
                    <p className="muted">{money(i.price)} each{i.requiresPrescription && " · Prescription required"}</p>
                    {!i.available && <p className="error">Not available in this quantity (stock: {i.stockQuantity}). Change it or remove it.</p>}
                  </div>
                  <div className="qty">
                    <button type="button" aria-label={`Decrease quantity of ${i.name}`} disabled={busy || i.quantity <= 1} onClick={() => change(i.productId, i.quantity - 1)}>-</button>
                    <span aria-live="polite">{i.quantity}</span>
                    <button type="button" aria-label={`Increase quantity of ${i.name}`} disabled={busy || i.quantity >= i.stockQuantity} onClick={() => change(i.productId, i.quantity + 1)}>+</button>
                  </div>
                  <strong>{money(i.subtotal)}</strong>
                  <button type="button" className="btn btn-outline btn-sm" aria-label={`Remove ${i.name}`} disabled={busy} onClick={() => change(i.productId, 0)}>Remove</button>
                </li>
              ))}
            </ul>
            <aside className="shop-card">
              <h2>Order summary</h2>
              <p className="muted">{cart.itemCount} item{cart.itemCount === 1 ? "" : "s"}</p>
              {cart.requiresPrescription && <div className="shop-notice warn">Your cart has prescription medicines. <Link to="/prescriptions">Upload your prescription</Link>; a pharmacist must approve it before you can place the order.</div>}
              {cart.deliveryFee !== undefined && <p className="muted line"><span>Delivery</span><span>{cart.deliveryFee ? money(cart.deliveryFee) : "Free"}</span></p>}
              <div className="shop-total"><span>Total</span><span>{money(cart.total)}</span></div>
              <p className="muted">Free delivery over 300 EGP.</p>
              {problem ? <><button type="button" className="btn btn-block" disabled>Proceed to checkout</button><p className="error">Fix the unavailable items first.</p></>
                : <Link to="/checkout" className="btn btn-block">Proceed to checkout</Link>}
            </aside>
          </div>
        )}
    </Page>
  );
}
