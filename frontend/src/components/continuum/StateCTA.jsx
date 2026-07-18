import React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/lib/auth";

// Central state-aware CTA. ONE source of truth for what the button says
// and where it goes, driven by shared auth state. Prevents divergent
// per-page hardcoded routes like "Start now → /signup" when the user
// is already logged in.
//
// States (in order of precedence):
//   Logged OUT             → "Claim your 2 previews"      → /signup
//   Logged IN, demos used  → "Join the waitlist"          → /waitlist
//   Logged IN, unpaired    → "Pair your extension"        → /connect
//   Logged IN, paired      → "Open your account"          → /account
export const StateCTA = ({
  variant = "primary",
  loggedOutLabel = "Claim your 2 previews",
  className = "",
  testId,
}) => {
  const { user, loading } = useAuth();
  const cls = (variant === "primary" ? "btn-primary" : "btn-secondary") + " " + className;

  if (loading) return <span className={cls + " opacity-40 pointer-events-none"} data-testid={testId}>…</span>;

  if (!user) {
    return <Link to="/signup" className={cls} data-testid={testId || "state-cta-signup"}>{loggedOutLabel}</Link>;
  }
  const demosLeft = Math.max(0, 2 - (user.demos_used || 0));
  if (demosLeft <= 0) {
    return <Link to="/waitlist" className={cls} data-testid={testId || "state-cta-waitlist"}>Join the waitlist</Link>;
  }
  if (!user.extension_paired) {
    return <Link to="/connect" className={cls} data-testid={testId || "state-cta-pair"}>Pair your extension</Link>;
  }
  return <Link to="/account" className={cls} data-testid={testId || "state-cta-account"}>Open your account</Link>;
};
