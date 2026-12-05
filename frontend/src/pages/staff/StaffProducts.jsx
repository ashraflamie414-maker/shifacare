import { useState } from "react";
import { api } from "../../api/client.js";
import Table from "../../components/Table.jsx";
import { ErrorState, Field, Loading, Options, Pagination } from "../../components/ui.jsx";
import { NEED_LABELS } from "../../data/catalog.js";
import { useAsync, useForm } from "../../utils/hooks.js";
import { toPage } from "../../utils/paging.js";
import { validateProduct } from "../../utils/validation.js";

const EMPTY = { name: "", description: "", price: "", category: "Vitamins", form: "", image: "product-1.svg", need: "pain", stockQuantity: "0" };

function AddProduct({ act, reload }) {
  const form = useForm(EMPTY, validateProduct);
  const [rx, setRx] = useState(false);
  const submit = (event) => {
    event.preventDefault();
    if (!form.submit(event.target)) return;
    const { need, price, stockQuantity, ...rest } = form.values;
    const body = { ...rest, price: Number(price), stockQuantity: Number(stockQuantity), requiresPrescription: rx, needs: [need], audiences: ["adults", "kids", "seniors"] };
    act(async () => { await api("/products", { method: "POST", body }); form.reset(); setRx(false); }, "Product added.", reload);
  };
  return (
    <details className="shop-card">
      <summary className="link-more">Add a product</summary>
      <form className="shop-form" onSubmit={submit} noValidate>
        <Field label="Name" maxLength={200} {...form.field("name")} />
        <Field label="Description" maxLength={1000} {...form.field("description")} />
        <Field label="Price (EGP)" inputMode="decimal" {...form.field("price")} />
        <Field label="Category" maxLength={100} {...form.field("category")} />
        <Field label="Dosage form" maxLength={100} {...form.field("form")} />
        <Field label="Image file name" {...form.field("image")} />
        <Field label="Health need" as="select" {...form.field("need")}><Options list={Object.entries(NEED_LABELS)} /></Field>
        <Field label="Stock quantity" inputMode="numeric" {...form.field("stockQuantity")} />
        <label className="shop-choice narrow-wide"><input type="checkbox" checked={rx} onChange={(e) => setRx(e.target.checked)} /> Prescription required</label>
        <button type="submit" className="btn">Add product</button>
      </form>
    </details>
  );
}

function Row({ product: p, act, reload }) {
  const [price, setPrice] = useState(p.price);
  const [stock, setStock] = useState(p.stockQuantity);
  const valid = Number(price) > 0 && Number.isInteger(Number(stock)) && Number(stock) >= 0 && String(stock) !== "";
  const save = () => act(async () => {
    await api(`/products/${p.id}`, { method: "PUT", body: { price: Number(price) } });
    await api(`/products/${p.id}/stock`, { method: "PATCH", body: { stockQuantity: Number(stock) } });
  }, "Product saved.", reload);
  const remove = () => window.confirm("Remove this product from the shop? Past orders keep it.") &&
    act(() => api(`/products/${p.id}`, { method: "DELETE" }), "Product removed from the shop.", reload);
  const restore = () => act(() => api(`/products/${p.id}`, { method: "PUT", body: { isActive: true } }), "Product is visible again.", reload);
  return (
    <tr>
      <td>{p.id}</td><td>{p.name}</td>
      <td><input className="f-price" aria-label={`Price of ${p.name}`} aria-invalid={!(Number(price) > 0)} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></td>
      <td><input className="f-stock" aria-label={`Stock of ${p.name}`} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} />{p.stockQuantity === 0 && <span className="chip failed">out</span>}</td>
      <td>{p.requiresPrescription ? "Yes" : "No"}</td>
      <td>{p.isActive === false ? <span className="chip cancelled">hidden</span> : "Yes"}</td>
      <td className="inline-form">
        <button type="button" className="btn btn-sm" disabled={!valid} aria-label={`Save ${p.name}`} onClick={save}>Save</button>
        {p.isActive === false
          ? <button type="button" className="btn btn-outline btn-sm" onClick={restore}>Restore</button>
          : <button type="button" className="btn btn-outline btn-sm" aria-label={`Remove ${p.name}`} onClick={remove}>Remove</button>}
      </td>
    </tr>
  );
}

export default function StaffProducts({ act }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const { data, error, reload } = useAsync(
    () => api(`/staff/products?${new URLSearchParams({ page, limit: 10, ...(search && { search }) })}`), [page, search]);
  const view = data && toPage(data, { page, limit: 10, filter: (p) => p.name.toLowerCase().includes(search.trim().toLowerCase()) });
  return (
    <>
      <AddProduct act={act} reload={reload} />
      <div className="narrow"><Field label="Search products" type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
      {error ? <ErrorState error={error} onRetry={reload} /> : !view ? <Loading /> : (
        <>
          <Table label="Products and stock" head={["ID", "Name", "Price", "Stock", "Rx", "Visible", "Actions"]}>
            {view.items.map((p) => <Row key={`${p.id}-${p.price}-${p.stockQuantity}`} product={p} act={act} reload={reload} />)}
          </Table>
          <Pagination page={view.page} pages={view.pages} onChange={setPage} />
        </>
      )}
    </>
  );
}
