import { useCallback, useEffect, useState } from "react";

// Loading / error / data for any async request; ignores out-of-date answers.
export function useAsync(fn, deps) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let active = true;
    setState((s) => ({ ...s, loading: true, error: "" }));
    fn()
      .then((data) => active && setState({ data, error: "", loading: false }))
      .catch((e) => active && setState({ data: null, error: e.message, loading: false }));
    return () => { active = false; };
  }, [...deps, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = useCallback(() => setTick((n) => n + 1), []);
  const setData = useCallback((data) => setState({ data, error: "", loading: false }), []);
  return { ...state, reload, setData };
}

// Real-time validation: errors appear after a field is left, then update on every key.
export function useForm(initial, validate) {
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState({});
  const all = validate(values);
  const errors = Object.fromEntries(Object.entries(all).filter(([k]) => touched[k]));
  const field = (name) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.value })),
    onBlur: () => setTouched((t) => ({ ...t, [name]: true }))
  });
  const submit = (form) => {
    setTouched(Object.fromEntries(Object.keys(values).map((k) => [k, true])));
    const first = Object.keys(all)[0];
    if (first) form?.elements.namedItem(first)?.focus();
    return !first;
  };
  const reset = () => { setValues(initial); setTouched({}); };
  return { values, errors, field, submit, reset };
}
