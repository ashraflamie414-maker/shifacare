import { PRODUCTS_DATA } from "../data/catalog.js";
import { api } from "./client.js";

// If the server is unreachable (not for normal errors) show the demo catalogue and say so.
export async function getProducts(query = "") {
  try {
    return { data: await api(`/products${query}`), offline: false };
  } catch (error) {
    if (error.status === 0 || error.status >= 500) return { data: PRODUCTS_DATA, offline: true };
    throw error;
  }
}
// One product. If the server is unreachable, fall back to the demo catalogue.
export async function getProduct(id) {
  try {
    return { data: await api(`/products/${encodeURIComponent(id)}`), offline: false };
  } catch (error) {
    if (error.status === 404) return { data: null, offline: false };
    if (error.status === 0 || error.status >= 500) return { data: PRODUCTS_DATA.find((p) => String(p.id) === String(id)) || null, offline: true };
    throw error;
  }
}
export const allItems = (data) => (Array.isArray(data) ? data : data.items);
export const OFFLINE_TEXT = "The server is not reachable, so you are seeing a demo catalogue.";
