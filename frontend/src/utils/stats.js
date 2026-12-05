// Dashboard metrics computed from the orders and products lists.
export const ORDER_STATUSES = ["confirmed", "processing", "shipped", "delivered", "cancelled"];

export function buildStats(orders, products, days = 0, now = Date.now()) {
  const list = days ? orders.filter((o) => now - new Date(o.createdAt).getTime() <= days * 86400000) : orders;
  const valid = list.filter((o) => o.status !== "cancelled");
  const total = valid.reduce((sum, o) => sum + Number(o.totalAmount), 0);
  const byStatus = ORDER_STATUSES.map((s) => ({ label: s, value: list.filter((o) => o.status === s).length }));
  const perDay = {};
  const sold = {};
  valid.forEach((o) => {
    const day = new Date(o.createdAt).toISOString().slice(0, 10);
    perDay[day] = (perDay[day] || 0) + Number(o.totalAmount);
    o.items.forEach((i) => { sold[i.name] = (sold[i.name] || 0) + i.quantity; });
  });
  return {
    orders: list.length,
    sales: total,
    average: valid.length ? Math.round(total / valid.length) : 0,
    lowStock: products.filter((p) => p.isActive !== false && p.stockQuantity <= 5).length,
    byStatus,
    salesByDay: Object.keys(perDay).sort().slice(-14).map((d) => ({ label: d.slice(5), value: perDay[d] })),
    topProducts: Object.entries(sold).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, value]) => ({ label, value }))
  };
}
