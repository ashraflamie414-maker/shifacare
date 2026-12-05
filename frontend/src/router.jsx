// Client-side router built on the History API.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { matchPath, normalizePath } from "./utils/routes.js";

const RouterContext = createContext(null);
const read = () => ({ path: normalizePath(window.location.pathname), search: window.location.search });

export function navigate(to, { replace = false } = {}) {
  window.history[replace ? "replaceState" : "pushState"](null, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function Router({ children }) {
  const [location, setLocation] = useState(read);
  useEffect(() => {
    const update = () => setLocation(read());
    window.addEventListener("popstate", update);
    update(); // a child (Redirect) may have navigated before this listener existed
    return () => window.removeEventListener("popstate", update);
  }, []);
  const value = useMemo(() => ({ ...location, query: new URLSearchParams(location.search) }), [location]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export const useRouter = () => useContext(RouterContext);

export function Link({ to, onClick, children, ...props }) {
  const handle = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    navigate(to);
    window.scrollTo(0, 0);
  };
  return <a href={to} onClick={handle} {...props}>{children}</a>;
}

export function Redirect({ to }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}

export { matchPath };
