import React from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/lib/auth";
import { Toaster } from "sonner";
import Home from "@/pages/Home";
import { Login, Signup } from "@/pages/Auth";
import Connect from "@/pages/Connect";
import Waitlist from "@/pages/Waitlist";
import Account from "@/pages/Account";
import HowItWorks from "@/pages/HowItWorks";
import Features from "@/pages/Features";
import LiveRecap from "@/pages/LiveRecap";
import Install from "@/pages/Install";
import AuthCallback from "@/pages/AuthCallback";

const Protected = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-muted2 tracked-label">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
};

// Detect Emergent Google Auth's session_id fragment SYNCHRONOUSLY during
// render so we exchange it before ProtectedRoute or AuthProvider run their
// checks. Prevents the race where /auth/me is called before JWT exists.
function AppRouter() {
  const location = useLocation();
  const hash = location.hash || (typeof window !== "undefined" ? window.location.hash : "");
  if (hash.includes("session_id=")) return <AuthCallback />;
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/waitlist" element={<Waitlist />} />
      <Route path="/how-it-works" element={<HowItWorks />} />
      <Route path="/features" element={<Features />} />
      <Route path="/live-recap" element={<LiveRecap />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/install" element={<Install />} />
      <Route path="/connect" element={<Protected><Connect /></Protected>} />
      <Route path="/account" element={<Protected><Account /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster theme="dark" position="top-center" toastOptions={{ style: { background: "#0D0D0D", border: "1px solid #2A2A2A", color: "#FFFFFF" } }} />
        <AppRouter />
      </BrowserRouter>
    </AuthProvider>
  );
}
