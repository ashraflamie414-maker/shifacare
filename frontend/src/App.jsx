import { Component } from "react";
import Layout from "./components/Layout.jsx";
import { Loading, Page } from "./components/ui.jsx";
import { Link, Redirect, Router, matchPath, useRouter } from "./router.jsx";
import { AuthProvider, useAuth } from "./state/auth.jsx";
import { ShopProvider } from "./state/shop.jsx";
import { CUSTOMER_ROLES, STAFF_ROLES, guard } from "./utils/routes.js";
import Home from "./pages/Home.jsx";
import Products from "./pages/Products.jsx";
import ProductDetails from "./pages/ProductDetails.jsx";
import ProductFinder from "./pages/ProductFinder.jsx";
import Favorites from "./pages/Favorites.jsx";
import { Login, Register } from "./pages/Auth.jsx";
import Cart from "./pages/Cart.jsx";
import Checkout from "./pages/Checkout.jsx";
import { OrderDetail, Orders } from "./pages/Orders.jsx";
import Prescriptions from "./pages/Prescriptions.jsx";
import Notifications from "./pages/Notifications.jsx";
import Staff from "./pages/Staff.jsx";
import Profile from "./pages/Profile.jsx";

const ROUTES = [
  { path: "/", title: "Home", page: Home },
  { path: "/products", title: "Products", page: Products },
  { path: "/products/:id", title: "Product details", page: ProductDetails },
  { path: "/product-finder", title: "Product Finder", page: ProductFinder },
  { path: "/favorites", title: "Favorites", page: Favorites },
  { path: "/login", title: "Login", page: Login },
  { path: "/register", title: "Create account", page: Register },
  { path: "/cart", title: "Cart", page: Cart, auth: true, roles: CUSTOMER_ROLES },
  { path: "/checkout", title: "Checkout", page: Checkout, auth: true, roles: CUSTOMER_ROLES },
  { path: "/orders", title: "My orders", page: Orders, auth: true, roles: CUSTOMER_ROLES },
  { path: "/orders/:id", title: "Order", page: OrderDetail, auth: true, roles: CUSTOMER_ROLES },
  { path: "/prescriptions", title: "Prescriptions", page: Prescriptions, auth: true, roles: CUSTOMER_ROLES },
  { path: "/profile", title: "Profile", page: Profile, auth: true },
  { path: "/notifications", title: "Notifications", page: Notifications, auth: true },
  { path: "/staff", title: "Staff area", page: Staff, auth: true, roles: STAFF_ROLES }
];

// Old links of the form page.html?id=5
function legacy(path, query) {
  const id = query.get("id");
  if (path === "/product-details") return id ? `/products/${encodeURIComponent(id)}` : "/products";
  if (path === "/orders" && id) return `/orders/${encodeURIComponent(id)}`;
  return null;
}

function Screen() {
  const { path, search, query } = useRouter();
  const { user, checked } = useAuth();
  const old = legacy(path, query);
  if (old) return <Redirect to={old} />;

  let route;
  let params;
  for (const r of ROUTES) {
    params = matchPath(r.path, path);
    if (params) { route = r; break; }
  }
  if (!route) {
    return <Layout title="Page not found"><Page title="Page not found"><Link to="/" className="link-more">Back to home</Link></Page></Layout>;
  }

  let content = <route.page key={path} {...params} />;
  if (route.auth) {
    const decision = guard(user, route.roles);
    if (decision === "login") return <Redirect to={`/login?next=${encodeURIComponent(path + search)}`} />;
    if (route.roles && !checked) content = <Loading text="Checking your account..." />;
    else if (decision === "forbidden") content = <Page title="Access denied"><p role="alert">{route.roles === CUSTOMER_ROLES ? "This page is for customer accounts." : "Your role cannot open this page."}</p></Page>;
  }
  return <Layout title={route.title}>{content}</Layout>;
}

class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="container section" role="alert"><h1>Something went wrong</h1><a href="/" className="link-more">Reload the site</a></main>;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <Router><AuthProvider><ShopProvider><Screen /></ShopProvider></AuthProvider></Router>
    </ErrorBoundary>
  );
}
