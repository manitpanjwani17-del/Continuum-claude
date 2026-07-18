import React, { useState, useRef, useEffect } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { Logo, Wordmark } from "./Logo";
import { GetExtensionButton } from "./GetExtensionButton";
import { useAuth } from "@/lib/auth";

const NAV_LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/how-it-works", label: "How It Works" },
  { to: "/features", label: "Features" },
  { to: "/live-recap", label: "Live Recap" },
];

const pillLink = ({ isActive }) =>
  `px-4 py-2 rounded-full text-sm transition-colors ${
    isActive ? "bg-ink-800 text-white" : "text-muted2 hover:text-white"
  }`;

const AccountMenu = ({ user, onSignOut }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  const initial = (user?.email || "?")[0].toUpperCase();
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 group"
        data-testid="nav-account-menu">
        <span className="w-9 h-9 rounded-full bg-gradient-to-br from-brand to-[#7A0510] flex items-center justify-center font-display text-white text-sm shadow-lg shadow-brand/30">
          {initial}
        </span>
        <span className="hidden sm:inline font-mono text-[10px] tracked-label text-muted2 max-w-[140px] truncate">{user.email}</span>
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-56 card-panel p-2 z-[60]" data-testid="nav-account-dropdown">
          <div className="px-3 py-2 border-b border-edge">
            <div className="tracked-label text-muted2">Signed in as</div>
            <div className="font-mono text-xs text-white truncate mt-1">{user.email}</div>
            <div className="tracked-label text-muted2 mt-2">Previews · {Math.max(0, 2 - (user.demos_used || 0))}/2 · {user.extension_paired ? "Paired" : "Not paired"}</div>
          </div>
          <Link to="/account" onClick={() => setOpen(false)} className="block px-3 py-2 text-sm text-white hover:bg-ink-800 rounded" data-testid="nav-menu-account">Account</Link>
          {!user.extension_paired && (
            <Link to="/connect" onClick={() => setOpen(false)} className="block px-3 py-2 text-sm text-white hover:bg-ink-800 rounded" data-testid="nav-menu-connect">Pair extension</Link>
          )}
          <button onClick={() => { setOpen(false); onSignOut(); }} className="block w-full text-left px-3 py-2 text-sm text-muted2 hover:text-white hover:bg-ink-800 rounded" data-testid="nav-menu-signout">Sign out</button>
        </div>
      )}
    </div>
  );
};

export const Nav = () => {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  return (
    <header className="sticky top-0 z-50 bg-ink-950/80 backdrop-blur-md border-b border-edge" data-testid="nav-header">
      <div className="max-w-7xl mx-auto flex items-center justify-between px-6 py-4">
        <Link to="/" className="flex items-center gap-2.5" data-testid="nav-logo">
          <Logo size={32} />
          <Wordmark />
        </Link>
        <nav className="hidden md:flex items-center gap-1 bg-ink-900 border border-edge rounded-full p-1">
          {NAV_LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={pillLink}
              data-testid={`nav-${l.label.toLowerCase().replace(/\s+/g, "-")}`}>
              {l.label}
            </NavLink>
          ))}
          {user && <NavLink to="/account" className={pillLink} data-testid="nav-account">Account</NavLink>}
        </nav>
        <div className="flex items-center gap-3">
          {user ? (
            <AccountMenu user={user} onSignOut={() => { logout(); nav("/"); }} />
          ) : (
            <>
              <Link to="/login" className="text-sm text-muted2 hover:text-white transition-colors" data-testid="nav-signin">Sign in</Link>
              <GetExtensionButton testId="nav-get-extension" label="Get Extension" />
            </>
          )}
        </div>
      </div>
    </header>
  );
};
