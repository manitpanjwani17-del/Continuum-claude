import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { api, saveAuth } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { Logo } from "@/components/continuum/Logo";

// AuthCallback: reads Emergent's session_id from the URL fragment,
// exchanges it for a Continuum JWT server-side, saves the JWT, and
// navigates to /account. Uses a useRef guard against StrictMode re-runs.
export default function AuthCallback() {
  const nav = useNavigate();
  const { refresh } = useAuth();
  const processed = useRef(false);

  useEffect(() => {
    if (processed.current) return;
    processed.current = true;
    (async () => {
      try {
        const hash = window.location.hash || "";
        const m = hash.match(/session_id=([^&]+)/);
        if (!m) {
          toast.error("Missing session — please try again.");
          nav("/login", { replace: true });
          return;
        }
        const session_id = decodeURIComponent(m[1]);
        // clean the URL immediately so the token never lingers
        window.history.replaceState({}, "", "/auth/callback");
        const { data } = await api.post("/auth/google/session", { session_id });
        saveAuth(data.token, data.user);
        await refresh();
        toast.success("Welcome, " + (data.user.name || data.user.email));
        nav("/account", { replace: true });
      } catch (e) {
        toast.error(e?.response?.data?.detail || "Google sign-in failed");
        nav("/login", { replace: true });
      }
    })();
  }, [nav, refresh]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-ink-950">
      <div className="text-center">
        <div className="animate-pulse mb-6 inline-flex"><Logo size={64} /></div>
        <div className="tracked-label text-muted2">Signing you in with Google…</div>
      </div>
    </div>
  );
}
