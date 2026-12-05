// Header badges, notifications (WebSocket or polling) and favorites.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, session } from "../api/client.js";
import { useAuth } from "./auth.jsx";

const ShopContext = createContext(null);
const WS_URL = typeof __WS_URL__ === "undefined" ? "" : __WS_URL__;

function readFavorites() {
  try {
    const list = JSON.parse(localStorage.getItem("favorites") || "[]");
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

export function ShopProvider({ children }) {
  const { user } = useAuth();
  const [cartCount, setCartCount] = useState(0);
  const [notes, setNotes] = useState({ notifications: [], unreadCount: 0 });
  const [notesError, setNotesError] = useState("");
  const [favorites, setFavorites] = useState(readFavorites);
  const loggedIn = !!user;

  const isCustomer = user?.role === "customer";
  const refreshCart = useCallback(() => {
    if (!session.token() || !isCustomer) return; // only customers have a cart
    api("/cart").then((c) => setCartCount(c.itemCount)).catch(() => {});
  }, [isCustomer]);

  const refreshNotes = useCallback(() => {
    if (!session.token()) return Promise.resolve();
    return api("/notifications")
      .then((n) => { setNotes(n); setNotesError(""); })
      .catch((e) => setNotesError(e.message));
  }, []);

  useEffect(() => {
    if (!loggedIn) { setCartCount(0); setNotes({ notifications: [], unreadCount: 0 }); return undefined; }
    refreshCart();
    refreshNotes();
    let socket;
    let timer;
    const poll = () => { timer ??= setInterval(refreshNotes, 30000); };
    if (WS_URL) {
      socket = new WebSocket(WS_URL);
      // the token goes in the first message, not in the URL (URLs end up in server logs)
      socket.onopen = () => socket.send(JSON.stringify({ type: "auth", token: session.token() }));
      socket.onmessage = () => { refreshNotes(); refreshCart(); };
      socket.onclose = poll;
    } else poll();
    return () => {
      if (socket) { socket.onclose = null; socket.close(); }
      clearInterval(timer);
    };
  }, [loggedIn, refreshCart, refreshNotes]);

  const toggleFavorite = useCallback((id) => {
    setFavorites((list) => {
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      try { localStorage.setItem("favorites", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ cartCount, setCartCount, refreshCart, notes, notesError, refreshNotes, favorites, toggleFavorite }),
    [cartCount, refreshCart, notes, notesError, refreshNotes, favorites, toggleFavorite]
  );
  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export const useShop = () => useContext(ShopContext);
