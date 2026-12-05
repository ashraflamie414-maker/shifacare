import { useState } from "react";
import { api } from "../api/client.js";
import { NEED_LABELS } from "../data/catalog.js";
import { Link, navigate } from "../router.jsx";
import { useAuth } from "../state/auth.jsx";
import { useShop } from "../state/shop.jsx";
import { money } from "../utils/format.js";
import { Icon } from "./Layout.jsx";

export function AddToCart({ product }) {
  const { user } = useAuth();
  const { refreshCart } = useShop();
  const [status, setStatus] = useState("");
  const out = product.available === false;
  if (user && user.role !== "customer") return null; // staff, pharmacists and admins do not shop
  const add = async () => {
    if (!user) return navigate("/login?next=" + encodeURIComponent(window.location.pathname));
    setStatus("Adding...");
    try {
      await api("/cart/items", { method: "POST", body: { productId: Number(product.id), quantity: 1 } });
      setStatus("Added to cart");
      refreshCart();
    } catch (e) { setStatus(e.message); }
    setTimeout(() => setStatus(""), 1800);
  };
  return (
    <button type="button" className="btn btn-sm add-to-cart" onClick={add} disabled={out || status === "Adding..."}>
      <span aria-live="polite">{out ? "Out of stock" : status || "Add to cart"}</span>
    </button>
  );
}

export function FavoriteButton({ product }) {
  const { favorites, toggleFavorite } = useShop();
  const saved = favorites.includes(product.id);
  return (
    <button type="button" className={`favorites-btn${saved ? " is-active" : ""}`} aria-pressed={saved}
      aria-label={`Favorite ${product.name}`} onClick={() => toggleFavorite(product.id)}><Icon name="heart" /></button>
  );
}

export default function ProductCard({ product, headingLevel: Heading = "h2" }) {
  const stock = product.available === false ? "Out of stock"
    : typeof product.stockQuantity === "number" && product.stockQuantity <= 5 ? `Only ${product.stockQuantity} left` : "In stock";
  return (
    <article className="product-card">
      <div className="product-card-media">
        <img src={`/images/${product.image}`} alt={product.name} loading="lazy" />
        <FavoriteButton product={product} />
      </div>
      <div className="product-card-body">
        <span className="product-tag">{NEED_LABELS[product.needs?.[0]] || product.category}</span>
        {product.requiresPrescription && <span className="product-tag product-tag-rx">Prescription</span>}
        <Heading className="card-title">{product.name}</Heading>
        <p className="product-price">{money(product.price)}</p>
        <p className={`stock-note${product.available === false ? " is-out" : ""}`}>{stock}</p>
        <div className="card-actions">
          <Link to={`/products/${product.id}`} className="btn btn-outline btn-sm" aria-label={`View details: ${product.name}`}>View details</Link>
          <AddToCart product={product} />
        </div>
      </div>
    </article>
  );
}
