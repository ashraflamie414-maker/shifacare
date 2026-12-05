import { useRef, useState } from "react";
import { api } from "../api/client.js";
import Table from "../components/Table.jsx";
import { Chip, ErrorState, Field, Loading, Message, Page } from "../components/ui.jsx";
import { useAsync } from "../utils/hooks.js";
import { date } from "../utils/format.js";
import { openPrescription } from "../utils/openFile.js";
import { fileError } from "../utils/validation.js";

const note = (p) => p.status === "rejected" ? `Reason: ${p.reviewNotes}. Upload a new prescription.`
  : p.status === "approved" ? (p.used ? "Used for an order" : "Ready to use at checkout") : "Waiting for a pharmacist";

export default function Prescriptions() {
  const { data, error, reload } = useAsync(() => api("/prescriptions/mine"), []);
  const input = useRef(null);
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const upload = async (event) => {
    event.preventDefault();
    setMessage(null);
    const file = input.current.files[0];
    const invalid = fileError(file);
    setProblem(invalid);
    if (invalid) return;
    const form = new FormData();
    form.append("file", file);
    setBusy(true);
    try {
      await api("/prescriptions", { method: "POST", form });
      setMessage({ type: "success", text: "Uploaded. A pharmacist will review it soon." });
      input.current.value = "";
      reload();
    } catch (e) { setMessage({ type: "failure", text: e.message }); }
    setBusy(false);
  };

  return (
    <Page eyebrow="Account" title="My prescriptions">
      <form className="shop-card shop-form" onSubmit={upload} noValidate>
        <h2>Upload a prescription</h2>
        <p className="stock-note">For prescription-only medicines. A pharmacist reviews it before your order can be completed.</p>
        <div className="form-field">
          <label htmlFor="rx-file">Prescription file (JPG, PNG or PDF, up to 4 MB)</label>
          <input type="file" id="rx-file" ref={input} accept=".jpg,.jpeg,.png,.pdf" aria-invalid={!!problem}
            onChange={(e) => setProblem(fileError(e.target.files[0]))} />
          {problem && <span className="error" role="alert">{problem}</span>}
        </div>
        <button type="submit" className="btn" disabled={busy}>{busy ? "Uploading..." : "Upload"}</button>
        <Message message={message} />
      </form>
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading />
        : data.length === 0 ? <p className="state-message">No prescriptions uploaded yet.</p> : (
          <Table label="My prescriptions" head={["File", "Uploaded", "Status", "Note", "Open"]}>
            {data.map((p) => (
              <tr key={p.id}>
                <td>{p.originalName}</td><td>{date(p.uploadedAt)}</td><td><Chip status={p.status} /></td><td>{note(p)}</td>
                <td><button type="button" className="btn btn-outline btn-sm" aria-label={`View ${p.originalName}`}
                  onClick={() => openPrescription(p.id).catch((e) => setMessage({ type: "failure", text: e.message }))}>View</button></td>
              </tr>
            ))}
          </Table>
        )}
    </Page>
  );
}
