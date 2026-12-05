import { useState } from "react";
import { api } from "../../api/client.js";
import Table from "../../components/Table.jsx";
import { ErrorState, Field, Loading, Options, Pagination } from "../../components/ui.jsx";
import { useAsync } from "../../utils/hooks.js";

const ROLES = ["customer", "staff", "pharmacist", "admin"];
const ask = (text, min = 3) => {
  const v = (window.prompt(text) || "").trim();
  return v.length >= min ? v : null;
};

function CreateAccount({ act, reload }) {
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "staff" });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const ok = form.name.trim().length >= 3 && /^\S+@\S+\.\S+$/.test(form.email) && form.password.length >= 8;
  const submit = (e) => {
    e.preventDefault();
    if (ok) act(async () => { await api("/admin/users", { method: "POST", body: { ...form, name: form.name.trim(), email: form.email.trim() } }); setForm({ name: "", email: "", password: "", role: "staff" }); }, "Account created. Give the person the password in person; it is not shown again.", reload);
  };
  return (
    <details className="shop-card">
      <summary className="link-more">Create a staff or pharmacist account</summary>
      <form className="shop-form" onSubmit={submit} noValidate>
        <Field label="Full name" maxLength={80} value={form.name} onChange={set("name")} />
        <Field label="Email" type="email" maxLength={120} value={form.email} onChange={set("email")} />
        <Field label="Temporary password (8+ characters)" type="password" autoComplete="new-password" maxLength={72} value={form.password} onChange={set("password")} />
        <Field label="Role" as="select" value={form.role} onChange={set("role")}><Options list={[["staff", "staff"], ["pharmacist", "pharmacist"]]} /></Field>
        <button type="submit" className="btn" disabled={!ok}>Create account</button>
      </form>
    </details>
  );
}

function Row({ u, me, act, reload }) {
  const [role, setRole] = useState(u.role);
  const self = u.id === me;
  const saveRole = () => {
    const reason = ask(role === "admin" ? "Reason for making this person an admin (required):" : "Reason for the role change (optional, at least 3 characters). Cancel to stop.", role === "admin" ? 3 : 0);
    if (reason === null && role === "admin") return;
    act(() => api(`/admin/users/${u.id}`, { method: "PATCH", body: { role, ...(reason && { reason }) } }), "Role updated and recorded in the audit log.", reload);
  };
  const toggle = () => act(() => api(`/admin/users/${u.id}`, { method: "PATCH", body: { isActive: !u.isActive } }), u.isActive ? "Account disabled. Their sessions ended." : "Account enabled.", reload);
  const grant = () => {
    const reason = ask(`Reason to ${u.prescriptionOverride ? "remove" : "give"} the prescription override permission (at least 5 characters):`, 5);
    if (!reason) return;
    act(() => api(`/admin/users/${u.id}/permissions`, { method: "PUT", body: { permission: "prescriptions:override", enabled: !u.prescriptionOverride, reason } }), "Permission updated and recorded in the audit log.", reload);
  };
  return (
    <tr>
      <td>{u.fullName}{self && <span className="muted"> (you)</span>}<br /><span className="muted">{u.email}</span></td>
      <td>
        {self ? u.role : (
          <div className="inline-form">
            <select aria-label={`Role of ${u.fullName}`} value={role} onChange={(e) => setRole(e.target.value)}><Options list={ROLES.map((r) => [r, r])} /></select>
            <button type="button" className="btn btn-sm" disabled={role === u.role} aria-label={`Save role of ${u.fullName}`} onClick={saveRole}>Save</button>
          </div>
        )}
      </td>
      <td>{u.isActive ? "Active" : <span className="chip cancelled">disabled</span>}</td>
      <td>{u.role === "admin" ? (u.prescriptionOverride ? "Override on" : "Off") : "-"}</td>
      <td className="inline-form">
        {self ? "-" : (
          <>
            <button type="button" className="btn btn-outline btn-sm" onClick={toggle}>{u.isActive ? "Disable" : "Enable"}</button>
            {u.role === "admin" && <button type="button" className="btn btn-outline btn-sm" onClick={grant}>{u.prescriptionOverride ? "Remove override" : "Give override"}</button>}
          </>
        )}
      </td>
    </tr>
  );
}

export default function AdminUsers({ act, user }) {
  const [page, setPage] = useState(1);
  const [role, setRole] = useState("");
  const [search, setSearch] = useState("");
  const { data, error, reload } = useAsync(() => api(`/admin/users?${new URLSearchParams({ page, limit: 10, ...(role && { role }), ...(search && { search }) })}`), [page, role, search]);
  return (
    <>
      <CreateAccount act={act} reload={reload} />
      <div className="filters">
        <Field label="Filter by role" as="select" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}><option value="">All</option><Options list={ROLES.map((r) => [r, r])} /></Field>
        <Field label="Search name or email" type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <>
          <Table label="Accounts" head={["Person", "Role", "Status", "Rx override", "Actions"]}>
            {data.items.map((u) => <Row key={`${u.id}-${u.role}-${u.isActive}-${u.prescriptionOverride}`} u={u} me={user.id} act={act} reload={reload} />)}
          </Table>
          <Pagination page={data.page} pages={data.pages} onChange={setPage} />
        </>
      )}
    </>
  );
}
