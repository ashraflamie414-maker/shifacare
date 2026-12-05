// Card inputs shared by checkout and payment retry. Card data is never stored.
import { Field } from "./ui.jsx";

export function Choice({ name, value, current, onChange, children }) {
  return (
    <label className={`shop-choice${current === value ? " is-selected" : ""}`}>
      <input type="radio" name={name} value={value} checked={current === value} onChange={() => onChange(value)} /> {children}
    </label>
  );
}

export default function CardFields({ form }) {
  return (
    <>
      <div className="card-fields">
        <Field label="Card number" inputMode="numeric" autoComplete="off" maxLength={23} placeholder="4242 4242 4242 4242" {...form.field("number")} />
        <Field label="Expiry (MM/YY)" autoComplete="off" maxLength={5} placeholder="12/30" {...form.field("expiry")} />
        <Field label="CVV" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="123" {...form.field("cvv")} />
      </div>
      <p className="muted">Test mode: a card number ending in 0000 is declined and one ending in 1111 has insufficient funds. Card details are never saved.</p>
    </>
  );
}
