import { useEffect, useState } from "react";
import { OFFLINE_TEXT, getProducts } from "../api/products.js";
import ProductCard from "../components/ProductCard.jsx";
import { ErrorState, Field, Loading, Options, Page, Pagination } from "../components/ui.jsx";
import { AUDIENCE_LABELS, NEED_LABELS } from "../data/catalog.js";
import { navigate, useRouter } from "../router.jsx";
import { useAsync } from "../utils/hooks.js";
import { parseBudget, productFilter, toPage } from "../utils/paging.js";
import { BUDGETS } from "./Home.jsx";

const LIMIT = 8;
const KEYS = ["search", "audience", "need", "budget", "availability"];

// The URL is the state of the filters, so a filtered page can be shared or bookmarked.
export default function Products() {
  const { query } = useRouter();
  const filters = Object.fromEntries(KEYS.map((k) => [k, query.get(k) || ""]));
  const page = Math.max(1, Number(query.get("page")) || 1);
  const [search, setSearch] = useState(filters.search);

  const update = (changes) => {
    const next = new URLSearchParams(window.location.search);
    Object.entries({ page: "", ...changes }).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    navigate(`/products${next.toString() ? `?${next}` : ""}`, { replace: true });
  };

  useEffect(() => { setSearch(filters.search); }, [filters.search]);
  useEffect(() => {
    if (search === filters.search) return undefined;
    const timer = setTimeout(() => update({ search }), 300); // wait until typing stops
    return () => clearTimeout(timer);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const key = JSON.stringify({ ...filters, page });
  const { data, error, loading, reload } = useAsync(async () => {
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    const { min, max } = parseBudget(filters.budget);
    ["search", "audience", "need", "availability"].forEach((k) => filters[k] && params.set(k, filters[k]));
    if (filters.budget) { params.set("minPrice", String(min)); if (max !== Infinity) params.set("maxPrice", String(max)); }
    const result = await getProducts(`?${params}`);
    return { ...toPage(result.data, { page, limit: LIMIT, filter: productFilter(filters) }), offline: result.offline };
  }, [key]);

  const select = (name, label, first, list) => (
    <Field label={label} as="select" value={filters[name]} onChange={(e) => update({ [name]: e.target.value })}>
      <option value="">{first}</option><Options list={list} />
    </Field>
  );

  return (
    <Page eyebrow="Explore" title="All products" className="page-products">
      <form className="products-toolbar" onSubmit={(e) => e.preventDefault()} role="search">
        <Field label="Search" type="search" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
        {select("audience", "Who is it for?", "Anyone", Object.entries(AUDIENCE_LABELS))}
        {select("need", "Health need", "Any need", Object.entries(NEED_LABELS))}
        {select("budget", "Budget", "Any budget", BUDGETS)}
        {select("availability", "Availability", "All", [["in-stock", "In stock"], ["out-of-stock", "Out of stock"]])}
        <button type="button" className="btn btn-outline" onClick={() => { setSearch(""); navigate("/products", { replace: true }); }}>Reset</button>
      </form>
      {data?.offline && <p className="shop-notice warn" role="status">{OFFLINE_TEXT}</p>}
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading text="Loading products..." /> : (
        <div aria-busy={loading}>
          <p className="products-count" role="status">{data.total} product{data.total === 1 ? "" : "s"}</p>
          <div className="product-grid">
            {data.items.length ? data.items.map((p) => <ProductCard key={p.id} product={p} />)
              : <p className="state-message">No products match your filters. Try resetting them or ask our pharmacist.</p>}
          </div>
          <Pagination page={data.page} pages={data.pages} onChange={(n) => update({ page: n > 1 ? String(n) : "" })} />
        </div>
      )}
    </Page>
  );
}
