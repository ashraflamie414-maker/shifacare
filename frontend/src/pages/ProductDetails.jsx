import { OFFLINE_TEXT, allItems, getProduct, getProducts } from "../api/products.js";
import ProductCard, { AddToCart } from "../components/ProductCard.jsx";
import { ErrorState, Loading } from "../components/ui.jsx";
import { AUDIENCE_LABELS, NEED_LABELS } from "../data/catalog.js";
import { Link } from "../router.jsx";
import { useShop } from "../state/shop.jsx";
import { useAsync } from "../utils/hooks.js";
import { money } from "../utils/format.js";

export default function ProductDetails({ id }) {
  // the product itself comes from GET /products/:id; related products share a health need
  const { data, error, reload } = useAsync(async () => {
    const one = await getProduct(id);
    if (!one.data) return { ...one, related: [] };
    const need = one.data.needs?.[0];
    const rel = await getProducts(`?limit=8${need ? `&need=${encodeURIComponent(need)}` : ""}`);
    return { ...one, related: allItems(rel.data) };
  }, [id]);
  const { favorites, toggleFavorite } = useShop();
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading text="Loading product..." />;
  const product = data.data;
  if (!product) return <div className="container section"><h1>Product not found</h1><Link to="/products" className="link-more">Browse products</Link></div>;
  const related = data.related.filter((p) => p.id !== product.id && p.needs.some((n) => product.needs.includes(n))).slice(0, 4);
  const saved = favorites.includes(product.id);

  return (
    <div className="page-details">
      <div className="container">
        {data.offline && <p className="shop-notice warn" role="status">{OFFLINE_TEXT}</p>}
        <div className="details-layout">
          <div className="details-media"><img src={`/images/${product.image}`} alt={product.name} /></div>
          <div className="details-info">
            <span className="product-tag">{product.category}</span>
            <h1>{product.name}</h1>
            <p className="product-price">{money(product.price)}</p>
            <p>{product.description}</p>
            <ul className="details-meta">
              <li>Helps with: {product.needs.map((k) => NEED_LABELS[k]).join(", ")}</li>
              <li>Suitable for: {product.audiences.map((k) => AUDIENCE_LABELS[k]).join(", ")}</li>
              <li>Form: {product.form}</li>
              <li>Availability: {product.available === false ? "Out of stock" : typeof product.stockQuantity === "number" ? `${product.stockQuantity} in stock` : "In stock"}</li>
              {product.requiresPrescription && <li>Prescription required: upload an approved prescription before checkout</li>}
            </ul>
            <p className="health-note">Always read the leaflet and ask your pharmacist or doctor if you are unsure. Keep out of reach of children.</p>
            <AddToCart product={product} />
            <button type="button" className="btn btn-outline" onClick={() => toggleFavorite(product.id)}>{saved ? "Remove from favorites" : "Add to favorites"}</button>
          </div>
        </div>
        {related.length > 0 && (
          <section className="section">
            <h2>Related products</h2>
            <div className="product-grid">{related.map((p) => <ProductCard key={p.id} product={p} headingLevel="h3" />)}</div>
          </section>
        )}
      </div>
    </div>
  );
}
