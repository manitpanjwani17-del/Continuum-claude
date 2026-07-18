import React, { createContext, useContext, useEffect, useState } from "react";
import { api, saveAuth, clearAuth, getUser } from "./api";

const Ctx = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(getUser());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // CRITICAL: if returning from Emergent OAuth, skip /auth/me check —
    // AuthCallback will exchange the session_id and set the JWT first.
    if (typeof window !== "undefined" && window.location.hash?.includes("session_id=")) {
      setLoading(false);
      return;
    }
    (async () => {
      const t = localStorage.getItem("continuum_token");
      if (!t) { setLoading(false); return; }
      try {
        const { data } = await api.get("/auth/me");
        setUser({ ...data.user, extension_paired: data.extension_paired });
        localStorage.setItem("continuum_user", JSON.stringify({ ...data.user, extension_paired: data.extension_paired }));
      } catch {
        clearAuth();
        setUser(null);
      } finally { setLoading(false); }
    })();
  }, []);

  const login = async (email, password) => {
    const { data } = await api.post("/auth/login", { email, password });
    saveAuth(data.token, data.user);
    setUser(data.user);
  };
  const signup = async (email, password) => {
    const { data } = await api.post("/auth/signup", { email, password });
    saveAuth(data.token, data.user);
    setUser(data.user);
  };
  const logout = () => { clearAuth(); setUser(null); };
  const refresh = async () => {
    const { data } = await api.get("/auth/me");
    setUser({ ...data.user, extension_paired: data.extension_paired });
  };

  return <Ctx.Provider value={{ user, loading, login, signup, logout, refresh }}>{children}</Ctx.Provider>;
};

export const useAuth = () => useContext(Ctx);
