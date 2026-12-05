import { useState } from "react";
import { api } from "../api/client.js";
import { Field, Message } from "../components/ui.jsx";
import { Link, navigate, useRouter, Redirect } from "../router.jsx";
import { useAuth } from "../state/auth.jsx";
import { useForm } from "../utils/hooks.js";
import { safeNext } from "../utils/routes.js";
import { validateLogin, validateRegister } from "../utils/validation.js";

function Shell({ eyebrow, heading, text, points, reverse, children }) {
  return (
    <div className={`auth-page${reverse ? " auth-page-reverse" : ""}`}>
      <section className={`auth-aside${reverse ? " auth-aside-mint" : ""}`} aria-label={eyebrow}>
        <p className="eyebrow">{eyebrow}</p>
        <p className="auth-aside-title">{heading}</p>
        <p className="auth-aside-text">{text}</p>
        <ul className="auth-points">{points.map((p) => <li key={p}>{p}</li>)}</ul>
      </section>
      <section className="auth-main"><div className="auth-card">{children}</div></section>
    </div>
  );
}

export function Login() {
  const { user, login } = useAuth();
  const { query } = useRouter();
  const form = useForm({ email: "", password: "" }, validateLogin);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  if (user) return <Redirect to={safeNext(query.get("next"))} />;

  const submit = async (event) => {
    event.preventDefault();
    if (!form.submit(event.target)) return;
    setBusy(true);
    setMessage(null);
    try { await login(form.values.email.trim(), form.values.password); }
    catch (e) { setMessage({ type: "failure", text: e.message }); setBusy(false); }
  };

  return (
    <Shell eyebrow="Welcome back" heading="Good to see you again" text="Log in to track your orders and prescriptions." points={["Save the products you use", "Follow your orders", "Reorder faster next time"]}>
      <h1>Login</h1>
      <p className="auth-lead">Enter your email and password to continue.</p>
      {query.get("registered") && !message && <p className="form-message success" role="status">Account created. You can log in now.</p>}
      <Message message={message} />
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field label="Email address" type="email" autoComplete="email" {...form.field("email")} />
        <Field label="Password" type="password" autoComplete="current-password" {...form.field("password")} />
        <button type="submit" className="btn btn-block" disabled={busy}>{busy ? "Logging in..." : "Log in"}</button>
      </form>
      <p className="auth-switch">New to Shifacare? <Link to="/register">Create an account</Link></p>
    </Shell>
  );
}

export function Register() {
  const form = useForm({ fullName: "", email: "", password: "", confirmPassword: "" }, validateRegister);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!form.submit(event.target)) return;
    setBusy(true);
    setMessage(null);
    const { fullName, email, password } = form.values;
    try {
      await api("/auth/register", { method: "POST", body: { fullName: fullName.trim(), email: email.trim(), password } });
      navigate("/login?registered=1");
    } catch (e) { setMessage({ type: "failure", text: e.message }); setBusy(false); }
  };

  return (
    <Shell reverse eyebrow="Join Shifacare" heading="Find the right care for everyone at home" text="Create a free account to order and follow your deliveries." points={["Build your own favorites", "Upload prescriptions", "Free to join"]}>
      <h1>Create account</h1>
      <p className="auth-lead">It only takes a minute.</p>
      <Message message={message} />
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field label="Full name" autoComplete="name" {...form.field("fullName")} />
        <Field label="Email address" type="email" autoComplete="email" {...form.field("email")} />
        <Field label="Password" type="password" autoComplete="new-password" hint="Use at least 8 characters." {...form.field("password")} />
        <Field label="Confirm password" type="password" autoComplete="new-password" {...form.field("confirmPassword")} />
        <button type="submit" className="btn btn-block" disabled={busy}>{busy ? "Creating account..." : "Create account"}</button>
      </form>
      <p className="auth-switch">Already have an account? <Link to="/login">Login</Link></p>
    </Shell>
  );
}
