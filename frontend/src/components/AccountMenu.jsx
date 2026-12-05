import { useEffect, useId, useRef, useState } from "react";
import { Link, navigate } from "../router.jsx";
import { useAuth } from "../state/auth.jsx";
import { ROLE_LABEL, accountLinks } from "../utils/permissions.js";
import { Icon } from "./Layout.jsx";

// The person icon opens this menu. It never logs out by itself: only the "Log out" item does.
// Keyboard: Enter/Space opens, Arrow keys move between items, Escape closes and returns focus to the button, Tab out closes.
export default function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const button = useRef(null);
  const id = useId();
  const name = user?.fullName || user?.name || user?.email || "";

  const close = (refocus = false) => { setOpen(false); if (refocus) button.current?.focus(); };
  const items = () => [...(root.current?.querySelectorAll('[role="menuitem"]') || [])];

  useEffect(() => {
    if (!open) return undefined;
    items()[0]?.focus();
    const outside = (e) => { if (root.current && !root.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  if (!user) {
    return (
      <Link to="/login" className="account-login" aria-label="Log in">
        <span className="icon-link" aria-hidden="true"><Icon name="user" /></span>
        <span className="account-name">Log in</span>
      </Link>
    );
  }

  const onKeyDown = (e) => {
    if (e.key === "Escape" && open) { e.stopPropagation(); close(true); return; }
    if (!open || !["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const list = items();
    const at = list.indexOf(document.activeElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : (at + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
    list[next]?.focus();
  };
  const onBlur = (e) => { if (open && !root.current.contains(e.relatedTarget)) setOpen(false); };

  return (
    <div className="account" ref={root} onKeyDown={onKeyDown} onBlur={onBlur}>
      <button type="button" ref={button} className="account-button" aria-haspopup="menu" aria-expanded={open} aria-controls={`${id}-panel`}
        aria-label={`Account menu for ${name}`} onClick={() => setOpen(!open)}>
        <span className="icon-link" aria-hidden="true"><Icon name="user" /></span>
        <span className="account-name" aria-hidden="true">{name}</span>
      </button>
      {open && (
        <div className="account-panel" id={`${id}-panel`}>
          <div className="account-who">
            <strong className="account-who-name">{name}</strong>
            <span className="account-who-email">{user.email}</span>
            <span className="account-who-role">{ROLE_LABEL[user.role] || user.role}</span>
          </div>
          <ul role="menu" aria-label="Account">
            {accountLinks(user).map((l) => (
              <li role="none" key={l.to}><Link to={l.to} role="menuitem" tabIndex={-1} onClick={() => close()}>{l.label}</Link></li>
            ))}
            <li role="none" className="account-sep">
              <button type="button" role="menuitem" tabIndex={-1} className="account-logout"
                onClick={() => { close(); navigate("/"); logout(); }}>Log out</button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
