import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Nav } from "@/components/continuum/Nav";
import { SplitHeadline } from "@/components/continuum/Headline";
import { useAuth } from "@/lib/auth";

// Email/password auth. Both /login and /signup share this shell.
const AuthShell = ({ mode }) => {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { login, signup } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "login") await login(email, password);
      else await signup(email, password);
      nav(sp.get("next") || "/account");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen">
      <Nav />
      <div className="max-w-md mx-auto px-6 py-24">
        <SplitHeadline
          eyebrow={mode === "login" ? "Return" : "Enter"}
          boldPart={mode === "login" ? "Sign in" : <>Create your</>}
          italicPart={mode === "login" ? undefined : "account."}
          testId={`${mode}-headline`}
        />
        <p className="mt-6 text-body">
          {mode === "login"
            ? "Return to your recap library."
            : <>Two free session previews included. <span className="text-white font-semibold">No card required.</span></>}
        </p>
        <form onSubmit={submit} className="mt-10 space-y-4">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            data-testid={`${mode}-email`}
            className="w-full bg-transparent border border-[#2A2A2A] rounded px-4 py-3 text-white placeholder:text-muted2 focus:outline-none focus:border-[#E50914]"
          />
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (8+ characters)"
            data-testid={`${mode}-password`}
            className="w-full bg-transparent border border-[#2A2A2A] rounded px-4 py-3 text-white placeholder:text-muted2 focus:outline-none focus:border-[#E50914]"
          />
          <button
            type="submit"
            disabled={busy}
            data-testid={`${mode}-submit`}
            className="w-full bg-[#E50914] hover:bg-[#c40812] disabled:opacity-60 text-white font-semibold rounded px-4 py-3 transition-colors"
          >
            {busy ? "One moment…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <div className="mt-10 text-center text-sm text-muted2">
          {mode === "login" ? (
            <>Never used Continuum? <Link to="/signup" className="accent hover:underline">Create account</Link></>
          ) : (
            <>Already have one? <Link to="/login" className="accent hover:underline">Sign in</Link></>
          )}
        </div>
      </div>
    </div>
  );
};

export const Login = () => <AuthShell mode="login" />;
export const Signup = () => <AuthShell mode="signup" />;
