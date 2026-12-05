// Work area for staff, pharmacists and admins. Each role sees only its own sections.
// The sections are hidden here, but the real protection is on the server (401/403 on every endpoint).
import { useState } from "react";
import { Message, Page } from "../components/ui.jsx";
import { useAuth } from "../state/auth.jsx";
import { navigate, useRouter } from "../router.jsx";
import { AREA_TITLE, tabsFor } from "../utils/permissions.js";
import Dashboard from "./staff/Dashboard.jsx";
import StaffOrders from "./staff/StaffOrders.jsx";
import StaffProducts from "./staff/StaffProducts.jsx";
import StaffPrescriptions from "./staff/StaffPrescriptions.jsx";
import AdminUsers from "./staff/AdminUsers.jsx";
import AuditLog from "./staff/AuditLog.jsx";

const PANELS = { dashboard: Dashboard, orders: StaffOrders, products: StaffProducts, prescriptions: StaffPrescriptions, users: AdminUsers, audit: AuditLog };

export default function Staff() {
  const { query } = useRouter();
  const { user } = useAuth();
  const [message, setMessage] = useState(null);
  const tabs = tabsFor(user);
  if (!tabs.length) return <Page title="Access denied"><p role="alert">Your role has no work screens.</p></Page>;
  const wanted = query.get("tab") || "";
  const tab = tabs.find((t) => t.key === wanted) || tabs[0];
  const Panel = PANELS[tab.key];
  // run an action, show the result, then reload the list
  const act = async (fn, text, reload) => {
    setMessage(null);
    try { await fn(); setMessage({ type: "success", text }); reload?.(); }
    catch (e) { setMessage({ type: "failure", text: e.message }); }
  };
  return (
    <Page eyebrow={`${user.role} account`} title={AREA_TITLE[user.role] || "Work area"}>
      <nav className="shop-tabs" aria-label="Sections">
        {tabs.map(({ key, label }) => (
          <button key={key} type="button" className={`btn btn-sm${key === tab.key ? "" : " btn-outline"}`} aria-current={key === tab.key ? "page" : undefined}
            onClick={() => { setMessage(null); navigate(`/staff?tab=${key}`); }}>{label}</button>
        ))}
      </nav>
      <Message message={message} />
      <Panel key={tab.key} act={act} user={user} role={user.role} />
    </Page>
  );
}
