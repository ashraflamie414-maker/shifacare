import { allItems, getProducts } from "../api/products.js";
import ProductCard from "../components/ProductCard.jsx";
import { ErrorState, Loading, Page } from "../components/ui.jsx";
import { useShop } from "../state/shop.jsx";
import { useAsync } from "../utils/hooks.js";

export default function Favorites() {
  const { favorites } = useShop();
  const ids = favorites.join(",");
  const { data, error, reload } = useAsync(async () => {
    if (!ids) return { data: [], offline: false };
    return getProducts(`?limit=50&ids=${ids}`);
  }, [ids]);
  const list = data ? allItems(data.data).filter((p) => favorites.includes(p.id)) : [];
  return (
    <Page eyebrow="Saved" title="Favorites" className="page-products">
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <>
          <p className="products-count" role="status">{list.length} saved product{list.length === 1 ? "" : "s"}</p>
          <div className="product-grid">
            {list.length ? list.map((p) => <ProductCard key={p.id} product={p} />)
              : <p className="state-message">Nothing saved yet. Tap the heart on any product to keep it here.</p>}
          </div>
        </>
      )}
    </Page>
  );
}
