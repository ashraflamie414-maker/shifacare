import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, session } from "../api/client.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (session.token() ? session.user() : null));
  // false until the server has confirmed the role of a stored login
  const [checked, setChecked] = useState(() => !session.token());

  useEffect(() => {
    const expired = () => setUser(null);
    window.addEventListener("session-expired", expired);
    if (session.token()) {
      api("/auth/me")
        .then(({ user: me }) => {
          const merged = { ...session.user(), ...me };
          session.save(session.token(), merged);
          setUser(merged);
        })
        .catch(() => {})
        .finally(() => setChecked(true));
    }
    return () => window.removeEventListener("session-expired", expired);
  }, []);

  const login = useCallback(async (email, password) => {
    const result = await api("/auth/login", { method: "POST", body: { email, password } });
    session.save(result.token, result.user);
    setUser(result.user);
    setChecked(true);
  }, []);

  const logout = useCallback(() => {
    api("/auth/logout", { method: "POST" }).catch(() => {});
    session.clear();
  }, []);

  const value = useMemo(() => ({ user, checked, login, logout }), [user, checked, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
