import { useState } from "react";
import { api } from "../../api/client.js";
import Table from "../../components/Table.jsx";
import { Chip, ErrorState, Field, Loading, Options, Pagination } from "../../components/ui.jsx";
import { useAsync } from "../../utils/hooks.js";

const WHEN = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default function AuditLog() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [result, setResult] = useState("");
  const [entityType, setEntityType] = useState("");
  const { data, error, reload } = useAsync(
    () => api(`/admin/audit?${new URLSearchParams({ page, limit: 15, ...(action && { action }), ...(actor && { actor }), ...(result && { result }), ...(entityType && { entityType }) })}`),
    [page, action, actor, result, entityType]);
  const reset = (setter) => (e) => { setter(e.target.value); setPage(1); };
  return (
    <>
      <p className="muted">Read only. Nobody can edit or delete these rows, not even an admin.</p>
      <div className="filters">
        <Field label="Action starts with" placeholder="e.g. prescription." value={action} onChange={reset(setAction)} />
        <Field label="Who (email)" type="search" value={actor} onChange={reset(setActor)} />
        <Field label="About" as="select" value={entityType} onChange={reset(setEntityType)}><option value="">Everything</option><Options list={["user", "product", "order", "prescription"].map((r) => [r, r])} /></Field>
        <Field label="Result" as="select" value={result} onChange={reset(setResult)}><option value="">Any</option><Options list={["success", "denied", "failed"].map((r) => [r, r])} /></Field>
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <>
          <Table label="Audit log" head={["When", "Who", "Action", "About", "Reason", "Result"]}>
            {data.items.length ? data.items.map((r) => (
              <tr key={r.id}>
                <td>{WHEN.format(new Date(r.createdAt))}</td>
                <td>{r.actorEmail || "system"}<br /><span className="muted">{r.actorRole}</span></td>
                <td><code>{r.action}</code></td>
                <td>{r.entityType}<br /><span className="muted">{String(r.entityId || "").slice(-8)}</span></td>
                <td>{r.reason || "-"}</td>
                <td><Chip status={r.result === "success" ? "successful" : "failed"} /> <span className="muted">{r.result}</span></td>
              </tr>
            )) : <tr><td colSpan={6}>No matching entries.</td></tr>}
          </Table>
          <Pagination page={data.page} pages={data.pages} onChange={setPage} />
        </>
      )}
    </>
  );
}
