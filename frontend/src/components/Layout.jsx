import { useEffect, useRef, useState } from "react";
import { Link, useRouter } from "../router.jsx";
import AccountMenu from "./AccountMenu.jsx";
import { useAuth } from "../state/auth.jsx";
import { useShop } from "../state/shop.jsx";
import { AREA_TITLE, tabsFor } from "../utils/permissions.js";

const ICONS = {
  search: <><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></>,
  heart: <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />,
  cart: <><circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" /><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />
};
export const Icon = ({ name }) => <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>;

function IconLink({ to, label, icon, count }) {
  return (
    <Link to={to} className="icon-link" aria-label={count ? `${label} (${count})` : label}>
      <Icon name={icon} />
      {count > 0 && <span className="icon-badge" aria-hidden="true">{count > 99 ? "99+" : count}</span>}
    </Link>
  );
}

export default function Layout({ title, children }) {
  const { path } = useRouter();
  const { user } = useAuth();
  const { cartCount, notes } = useShop();
  const [open, setOpen] = useState(false);
  const main = useRef(null);
  const first = useRef(true);

  // After a client-side navigation: close the menu, set the title, move focus to the content.
  useEffect(() => {
    setOpen(false);
    if (first.current) { first.current = false; return; }
    main.current.focus({ preventScroll: true });
  }, [path]);
  useEffect(() => { document.title = `Shifacare | ${title}`; }, [title]);

  const links = [["/", "Home"], ["/products", "Products"], ["/product-finder", "Product Finder"]];
  const isCustomer = user?.role === "customer";
  if (isCustomer) links.push(["/orders", "My Orders"], ["/prescriptions", "Prescriptions"]);
  if (user && !isCustomer && tabsFor(user).length) links.push(["/staff", AREA_TITLE[user.role] || "Work area"]);

  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="announcement"><p>Licensed pharmacists &middot; Free delivery over 300 EGP</p></div>
      <header className="site-header" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
        <div className="container header-inner">
          <Link to="/" className="logo">Shifa<span>care</span></Link>
          <nav className={`main-nav${open ? " open" : ""}`} id="main-nav" aria-label="Main navigation">
            <ul className="nav-links">
              {links.map(([to, text]) => (
                <li key={to}><Link to={to} className={path === to ? "active" : undefined} aria-current={path === to ? "page" : undefined}>{text}</Link></li>
              ))}
            </ul>
          </nav>
          <div className="header-actions">
            <IconLink to="/products" label="Search products" icon="search" />
            <IconLink to="/favorites" label="Favorites" icon="heart" />
            {(!user || isCustomer) && <IconLink to="/cart" label="Cart" icon="cart" count={cartCount} />}
            {user ? (
              <>
                <IconLink to="/notifications" label="Notifications" icon="bell" count={notes.unreadCount} />
              </>
            ) : null}
            <AccountMenu />
            <button type="button" className="nav-toggle" aria-label="Menu" aria-expanded={open} aria-controls="main-nav" onClick={() => setOpen(!open)}><Icon name="menu" /></button>
          </div>
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1}>{children}</main>
      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div>
              <Link to="/" className="logo">Shifa<span>care</span></Link>
              <p className="footer-about">Your neighborhood pharmacy, online. Genuine products and friendly pharmacist advice.</p>
            </div>
            <div><h2 className="footer-title">Explore</h2><ul><li><Link to="/products">Products</Link></li><li><Link to="/product-finder">Product Finder</Link></li><li><Link to="/favorites">Favorites</Link></li></ul></div>
            <div><h2 className="footer-title">Account</h2><ul><li><Link to="/login">Login</Link></li><li><Link to="/register">Register</Link></li></ul></div>
            <div><h2 className="footer-title">Contact</h2><ul><li><a href="mailto:contact@shifacare.com">contact@shifacare.com</a></li><li>Cairo, Egypt</li><li>Open daily, 9 AM - 11 PM</li></ul></div>
          </div>
          <p className="footer-note">Information on this site is not medical advice. Ask your pharmacist or doctor if you are unsure whether a product is right for you.</p>
          <p className="footer-bottom">&copy; 2026 Shifacare. All rights reserved.</p>
        </div>
      </footer>
    </>
  );
}
