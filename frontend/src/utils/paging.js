// Works with a server-paginated answer { items, total, page, pages }
// and with a plain array (then filtering/paging happens here).
export function toPage(data, { page = 1, limit = 8, filter = () => true } = {}) {
  if (!Array.isArray(data)) {
    const total = data.total ?? data.items.length;
    return { items: data.items, total, page: data.page ?? page, pages: data.pages ?? Math.max(1, Math.ceil(total / limit)) };
  }
  const list = data.filter(filter);
  const pages = Math.max(1, Math.ceil(list.length / limit));
  const current = Math.min(Math.max(1, page), pages);
  return { items: list.slice((current - 1) * limit, current * limit), total: list.length, page: current, pages };
}

export function parseBudget(value) {
  const n = String(value || "").match(/\d+/g);
  if (!n) return { min: 0, max: Infinity };
  return { min: Number(n[0]), max: n[1] ? Number(n[1]) : Infinity };
}

export function productFilter({ search = "", audience = "", need = "", budget = "", availability = "" }) {
  const text = search.trim().toLowerCase();
  const { min, max } = parseBudget(budget);
  return (p) =>
    (p.name.toLowerCase().includes(text) || (p.description || "").toLowerCase().includes(text)) &&
    (!audience || p.audiences.includes(audience)) &&
    (!need || p.needs.includes(need)) &&
    (!availability || (availability === "in-stock") === (p.available !== false)) &&
    p.price >= min && p.price <= max;
}
