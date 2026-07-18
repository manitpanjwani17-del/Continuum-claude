import React, { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Nav } from "@/components/continuum/Nav";
import { SplitHeadline } from "@/components/continuum/Headline";
import { NotchedBar } from "@/components/continuum/Logo";
import { useAuth } from "@/lib/auth";

const BACKEND = process.env.REACT_APP_BACKEND_URL;

const STEPS = [
  { n: "01", t: "Unzip the download", d: "Locate continuum-extension-v1.0.0.zip in your Downloads folder and extract it. You'll end up with a folder called continuum-extension.",
    icon: (<svg width="28" height="28" viewBox="0 0 28 28" fill="none"><path d="M4 8h8l2 2h10v14H4V8z" stroke="#E50914" strokeWidth="1.8" strokeLinejoin="round"/><path d="M14 14v6m-3-3l3 3 3-3" stroke="#E50914" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>) },
  { n: "02", t: "Open chrome://extensions", d: "In Chrome, paste chrome://extensions into the address bar and press Enter. This opens the Chrome extension manager.",
    icon: (<svg width="28" height="28" viewBox="0 0 28 28" fill="none"><rect x="3" y="6" width="22" height="16" rx="2" stroke="#E50914" strokeWidth="1.8"/><circle cx="8" cy="10" r="1" fill="#E50914"/><circle cx="12" cy="10" r="1" fill="#E50914"/><path d="M3 12h22" stroke="#E50914" strokeWidth="1.5"/></svg>) },
  { n: "03", t: "Enable Developer mode", d: "Flip the Developer mode toggle in the top-right of the extensions page. This unlocks the ability to load a local extension.",
    icon: (<svg width="28" height="28" viewBox="0 0 28 28" fill="none"><rect x="3" y="10" width="22" height="8" rx="4" stroke="#E50914" strokeWidth="1.8"/><circle cx="19" cy="14" r="2.5" fill="#E50914"/></svg>) },
  { n: "04", t: "Click Load unpacked", d: "Click the Load unpacked button that just appeared. Select the continuum-extension folder you unzipped in step 1.",
    icon: (<svg width="28" height="28" viewBox="0 0 28 28" fill="none"><path d="M4 12l10-6 10 6-10 6-10-6z" stroke="#E50914" strokeWidth="1.8" strokeLinejoin="round"/><path d="M4 12v6l10 6 10-6v-6" stroke="#E50914" strokeWidth="1.8" strokeLinejoin="round"/></svg>) },
  { n: "05", t: "Pin the Continuum icon", d: "Click the puzzle-piece icon in your Chrome toolbar and pin Continuum. Then click the Continuum icon — you'll see a 6-character pairing code.",
    icon: (<svg width="28" height="28" viewBox="0 0 28 28" fill="none"><path d="M14 3l2.5 2.5L14 8l-3.5-3.5L14 3z" fill="#E50914"/><path d="M8 8h12v5h2a3 3 0 010 6h-2v5H14a3 3 0 010-6v-2H8V8z" stroke="#E50914" strokeWidth="1.8" strokeLinejoin="round"/></svg>) },
];

export default function Install() {
  const { user } = useAuth();
  const nav = useNavigate();

  // If the user navigated here manually without triggering the download,
  // fire it once on mount so they always get the file.
  useEffect(() => {
    const key = "ct_install_downloaded";
    if (!sessionStorage.getItem(key)) {
      const a = document.createElement("a");
      a.href = `${BACKEND}/api/extension/download`;
      a.download = "continuum-extension-v1.0.0.zip";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      sessionStorage.setItem(key, "1");
    }
  }, []);

  const reDownload = () => {
    const a = document.createElement("a");
    a.href = `${BACKEND}/api/extension/download`;
    a.download = "continuum-extension-v1.0.0.zip";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  };

  return (
    <div className="min-h-screen">
      <Nav />
      <section className="py-20">
        <div className="max-w-5xl mx-auto px-6">
          <SplitHeadline
            eyebrow="Install · v1.0.0 · Chrome MV3"
            boldPart={<>Your download</>}
            italicPart="just started."
            testId="install-headline"
          />
          <p className="mt-8 text-body text-lg max-w-2xl">
            Five short steps to get the Hovering Board running in Chrome. <span className="text-white font-semibold">The zip you just downloaded</span> contains everything you need.
          </p>

          <div className="mt-8 card-panel p-5 flex flex-wrap items-center justify-between gap-3" data-testid="install-download-strip">
            <div className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-full bg-brand/15 flex items-center justify-center">
                <svg width="18" height="18" viewBox="0 0 14 14" fill="none"><path d="M7 1v9m0 0l-3-3m3 3l3-3M2 12h10" stroke="#E50914" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <div>
                <div className="font-display text-white">continuum-extension-v1.0.0.zip</div>
                <div className="tracked-label text-muted2 mt-0.5">Downloading · check your browser</div>
              </div>
            </div>
            <button onClick={reDownload} className="btn-secondary" data-testid="install-redownload">Download again</button>
          </div>

          <div className="mt-12 space-y-4" data-testid="install-steps">
            {STEPS.map((s, idx) => (
              <div key={s.n} className="card-panel p-7 grid md:grid-cols-[64px_1fr_1fr] gap-6 items-center" data-testid={`install-step-${s.n}`}>
                <div className="flex flex-col items-center gap-2">
                  <div className="w-14 h-14 rounded-xl bg-ink-800 border border-edge flex items-center justify-center">{s.icon}</div>
                  <div className="font-condensed accent text-2xl">{s.n}</div>
                </div>
                <div>
                  <h3 className="font-display text-white text-xl">{s.t}</h3>
                  <p className="mt-2 text-body text-[15px]">{s.d}</p>
                </div>
                <div className="hidden md:block"><NotchedBar progress={(idx+1)/STEPS.length} notches={16} /></div>
              </div>
            ))}
          </div>

          <div className="mt-14 card-panel p-8 flex flex-wrap items-center justify-between gap-4" data-testid="install-connect-cta">
            <div>
              <div className="tracked-label accent">Next</div>
              <div className="mt-2 font-display text-white text-2xl">Enter your pairing code →</div>
              <p className="mt-2 text-body max-w-lg">Open the Continuum icon in your toolbar. It'll show a 6-character code. Type it on the pairing page and this extension will be linked to your account for good.</p>
            </div>
            {user ? (
              <Link to="/connect" className="btn-primary" data-testid="install-goto-connect">Go to /connect</Link>
            ) : (
              <button className="btn-primary" onClick={() => nav("/signup?next=/connect")} data-testid="install-goto-signup">Sign in to pair</button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
