import { useState } from "react";
import { api } from "../../api/client.js";
import { Chip, ErrorState, Loading } from "../../components/ui.jsx";
import { useAsync } from "../../utils/hooks.js";
import { date } from "../../utils/format.js";
import { openPrescription } from "../../utils/openFile.js";
import { can } from "../../utils/permissions.js";

// `q` is the override query string. It is empty for a pharmacist.
const withQ = (path, q) => (q ? `${path}?${q}` : path);

function Context({ id, q }) {
  const { data, error } = useAsync(() => api(withQ(`/prescriptions/${id}/context`, q)), [id, q]);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <Loading />;
  return (
    <div className="shop-notice">
      {data.order ? <p>Order {data.order.orderNumber} (<Chip status={data.order.status} />)</p> : <p className="muted">Not used for an order yet.</p>}
      {data.items.length ? <ul>{data.items.map((i) => <li key={i.name}>{i.quantity} x {i.name}</li>)}</ul> : <p className="muted">No prescription items to show yet.</p>}
    </div>
  );
}

function Item({ item: p, act, reload, q, historyView }) {
  const [reason, setReason] = useState("");
  const [fix, setFix] = useState("");
  const [open, setOpen] = useState(false);
  const patch = (action, body, text) => act(() => api(withQ(`/prescriptions/${p.id}/${action}`, q), { method: "PATCH", body }), text, reload);
  const correct = (status) => act(() => api(withQ(`/prescriptions/${p.id}/correct`, q), { method: "POST", body: { status, correctionReason: fix.trim(), ...(status === "rejected" && { reason: reason.trim() }) } }), "Decision corrected. The correction is in the audit log.", reload);
  return (
    <div className="shop-card">
      <p><strong>{p.customer?.name}</strong> <span className="muted">{date(p.uploadedAt)}</span> {historyView && <Chip status={p.status} />}</p>
      <p>{p.originalName}{" "}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => act(() => openPrescription(p.id, q ? decodeURIComponent(q.slice("overrideReason=".length)) : ""), "File opened.")}>View file</button>{" "}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(!open)}>{open ? "Hide details" : "Order details"}</button></p>
      {open && <Context id={p.id} q={q} />}
      {historyView ? (
        <>
          <p className="muted">Reviewed by {p.reviewedBy?.name || "unknown"} on {date(p.reviewedAt)}{p.reviewNotes ? `. Reason: ${p.reviewNotes}` : ""}{p.used ? ". Used for an order, so it can no longer be corrected." : ""}</p>
          {!p.used && (
            <div className="inline-form">
              <input aria-label={`Correction reason for ${p.originalName}`} placeholder="Correction reason (at least 10 characters)" maxLength={300} value={fix} onChange={(e) => setFix(e.target.value)} />
              {p.status === "rejected"
                ? <button type="button" className="btn btn-sm" disabled={fix.trim().length < 10} onClick={() => correct("approved")}>Correct to approved</button>
                : <>
                    <input aria-label={`New rejection reason for ${p.originalName}`} placeholder="New rejection reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
                    <button type="button" className="btn btn-outline btn-sm" disabled={fix.trim().length < 10 || reason.trim().length < 3} onClick={() => correct("rejected")}>Correct to rejected</button>
                  </>}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="inline-form">
            <button type="button" className="btn btn-sm" onClick={() => patch("approve", {}, "Prescription approved. The customer was notified.")}>Approve</button>
            <input aria-label={`Rejection reason for ${p.originalName}`} placeholder="Rejection reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
            <button type="button" className="btn btn-outline btn-sm" disabled={reason.trim().length < 3}
              onClick={() => patch("reject", { reason: reason.trim() }, "Prescription rejected. The customer was notified.")}>Reject</button>
          </div>
          <p className="muted">A rejection needs a reason of at least 3 characters.</p>
        </>
      )}
    </div>
  );
}

function List({ act, q, view }) {
  const { data, error, reload } = useAsync(() => api(withQ(`/prescriptions/${view}`, q)), [view, q]);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  if (!data.length) return <p className="state-message">{view === "pending" ? "No prescriptions waiting for review." : "No reviewed prescriptions yet."}</p>;
  return data.map((p) => <Item key={p.id + p.status} item={p} act={act} reload={reload} q={q} historyView={view === "reviewed"} />);
}

export default function StaffPrescriptions({ act, user }) {
  const reviewer = can(user, "prescriptions:review");
  const override = !reviewer && can(user, "prescriptions:override");
  const [view, setView] = useState("pending");
  const [draft, setDraft] = useState("");
  const [reason, setReason] = useState("");
  if (!reviewer && !override) return <p className="shop-notice warn">Only pharmacists review prescriptions.</p>;
  const q = override ? `overrideReason=${encodeURIComponent(reason)}` : "";
  return (
    <>
      {override && (
        <div className="shop-notice warn">
          <p>You have the separate prescription override permission. Every use needs a reason and is written to the audit log.</p>
          <div className="inline-form">
            <input aria-label="Override reason" placeholder="Why do you need to review prescriptions? (at least 5 characters)" maxLength={300} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button type="button" className="btn btn-sm" disabled={draft.trim().length < 5} onClick={() => setReason(draft.trim())}>Use override</button>
          </div>
        </div>
      )}
      {(!override || reason) && (
        <>
          <nav className="shop-tabs" aria-label="Prescription lists">
            <button type="button" className={`btn btn-sm${view === "pending" ? "" : " btn-outline"}`} onClick={() => setView("pending")}>Waiting for review</button>
            <button type="button" className={`btn btn-sm${view === "reviewed" ? "" : " btn-outline"}`} onClick={() => setView("reviewed")}>Review history</button>
          </nav>
          <List act={act} q={q} view={view} />
        </>
      )}
    </>
  );
}
