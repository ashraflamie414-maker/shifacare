import { useId } from "react";

export function Field({ label, error, hint, children, as: Tag = "input", ...props }) {
  const id = useId();
  const described = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <Tag id={id} aria-invalid={error ? true : undefined} aria-describedby={described} {...props}>{children}</Tag>
      {hint && <span className="field-hint" id={`${id}-hint`}>{hint}</span>}
      {error && <span className="error" id={`${id}-error`}>{error}</span>}
    </div>
  );
}

export function Options({ list }) {
  return list.map(([value, label]) => <option key={value} value={value}>{label}</option>);
}

export function Message({ message }) {
  return (
    <div aria-live="polite">
      {message?.text && <p className={`form-message ${message.type}`} role={message.type === "failure" ? "alert" : undefined}>{message.text}</p>}
    </div>
  );
}

export const Loading = ({ text = "Loading..." }) => <p className="state-message" role="status">{text}</p>;

export function ErrorState({ error, onRetry }) {
  return (
    <div className="state-message state-error" role="alert">
      <p>{error}</p>
      {onRetry && <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export const Chip = ({ status }) => <span className={`chip ${status}`}>{status}</span>;

export function Page({ eyebrow, title, action, className = "page-shop", children }) {
  return (
    <div className={`section ${className}`}>
      <div className="container">
        <header className="section-head">
          <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1></div>
          {action}
        </header>
        {children}
      </div>
    </div>
  );
}

export function Pagination({ page, pages, onChange }) {
  if (pages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Pagination">
      <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
      <span aria-live="polite">Page {page} of {pages}</span>
      <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button>
    </nav>
  );
}
