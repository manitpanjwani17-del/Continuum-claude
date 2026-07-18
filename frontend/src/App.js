import React from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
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

const Protected = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-muted2 tracked-label">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
};

function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/waitlist" element={<Waitlist />} />
      <Route path="/how-it-works" element={<HowItWorks />} />
      <Route path="/features" element={<Features />} />
      <Route path="/live-recap" element={<LiveRecap />} />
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
