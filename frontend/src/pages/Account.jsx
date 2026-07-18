import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Nav } from "@/components/continuum/Nav";
import { NotchedBar } from "@/components/continuum/Logo";
import { RecapPlayer } from "@/components/continuum/RecapPlayer";
import { SplitHeadline } from "@/components/continuum/Headline";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

const BACKEND = process.env.REACT_APP_BACKEND_URL;

const fmtDuration = (sec) => {
  if (!sec || sec < 0) return "—";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
};

const fmtTime = (iso) => {
  try { return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }
  catch { return "—"; }
};
const fmtDate = (iso) => {
  try { return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" }); }
  catch { return "—"; }
};

export default function Account() {
  const { user, refresh } = useAuth();
  const [recaps, setRecaps] = useState([]);
  const [demosLeft, setDemosLeft] = useState(user ? Math.max(0, 2 - (user.demos_used || 0)) : 2);
  const [sessions, setSessions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(null);

  const load = async () => {
    const [r, s] = await Promise.all([api.get("/recaps"), api.get("/sessions")]);
    setRecaps(r.data.recaps);
    setDemosLeft(r.data.demos_left ?? demosLeft);
    setSessions(s.data.sessions);
    if (r.data.recaps.length && !active) setActive(r.data.recaps[0]);
    if (active) {
      const updated = r.data.recaps.find((x) => x.id === active.id);
      if (updated) setActive(updated);
    }
  };

  useEffect(() => {
    load();
    // Poll faster while a recap is generating for a snappy loading→ready swap
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => { refresh?.(); }, []); // eslint-disable-line

  const generateNow = async () => {
    setBusy(true);
    try { await api.post("/recaps/generate"); toast.success("Rendering your recap…"); await load(); }
    catch { toast.error("Failed to start"); }
    finally { setBusy(false); }
  };

  const downloadRecap = (r) => {
    if (!r?.download_url) return;
    const a = document.createElement("a");
    a.href = `${BACKEND}${r.download_url}`;
    a.download = `continuum-recap-${new Date(r.created_at).toISOString().slice(0,10)}.mp4`;
    // pass bearer via query? No — download endpoint requires JWT header.
    // Use fetch → blob → object URL so we can carry the Authorization header.
    fetchWithAuth(`${BACKEND}${r.download_url}`)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        a.href = url;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      })
      .catch(() => toast.error("Download failed"));
  };

  const fetchWithAuth = async (url) => {
    const token = localStorage.getItem("continuum_token");
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.blob();
  };

  const isGenerating = active?.status === "generating";
  const isFailed = active?.status === "render_failed";
  const videoSrc = active?.video_url ? `${BACKEND}${active.video_url}` : null;
  const posterSrc = active?.thumbnail_url ? `${BACKEND}${active.thumbnail_url}` : null;

  return (
    <div className="min-h-screen">
      <Nav />
      <div className="max-w-7xl mx-auto px-6 py-16">
        <div className="flex flex-wrap items-end justify-between gap-6 mb-12">
          <SplitHeadline
            eyebrow="Your library"
            boldPart={<>Previously,</>}
            italicPart="on you."
            testId="account-title"
          />
          <div className="flex items-center gap-8">
            <div>
              <div className="tracked-label text-muted2">Previews remaining</div>
              <div className="font-display text-white text-3xl mt-1" data-testid="account-demos-remaining">{demosLeft} / 2</div>
            </div>
            <div>
              <div className="tracked-label text-muted2">Extension</div>
              <div className={`font-display text-lg mt-1 ${user?.extension_paired ? "accent" : "text-muted2"}`} data-testid="account-ext-status">
                {user?.extension_paired ? "· Paired" : "· Not paired"}
              </div>
            </div>
            {!user?.extension_paired && (
              <Link to="/connect" className="btn-secondary" data-testid="account-pair-cta">Pair now</Link>
            )}
          </div>
        </div>

        {demosLeft === 0 && (
          <div className="card-panel p-6 mb-10 flex flex-wrap items-center justify-between gap-4" data-testid="account-demos-exhausted">
            <div>
              <div className="tracked-label accent">You've used both previews</div>
              <p className="text-white mt-2 text-[15px]">Join the waitlist for full access — unlimited sessions and recaps.</p>
            </div>
            <Link to="/waitlist" className="btn-primary">Join waitlist</Link>
          </div>
        )}

        <div className="grid lg:grid-cols-5 gap-8">
          <div className="lg:col-span-3">
            <RecapPlayer
              src={videoSrc}
              poster={posterSrc}
              loading={isGenerating}
              failed={isFailed}
              onRetry={generateNow}
              title={active ? `${fmtDate(active.session_started_at || active.created_at)} · ${fmtTime(active.session_started_at || active.created_at)} to ${fmtTime(active.session_ended_at || active.completed_at || active.created_at)} · ${fmtDuration(active.session_duration_sec)}` : "No recap yet"}
              testId="account-recap-player"
            />
            {active?.resume && (
              <a
                href={active.resume.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 card-panel p-4 flex items-center justify-between gap-4 hover:border-brand transition-colors"
                data-testid="account-resume"
              >
                <div className="min-w-0">
                  <div className="tracked-label accent">Resume where you left off</div>
                  <div className="font-display text-white text-sm mt-1 truncate">{active.resume.title || active.resume.url}</div>
                  <div className="font-mono text-[10px] text-muted2 mt-1 truncate">
                    {active.resume.url}
                    {active.resume.video_time ? ` · at ${Math.floor(active.resume.video_time/60).toString().padStart(2,"0")}:${Math.floor(active.resume.video_time%60).toString().padStart(2,"0")}` : ""}
                    {active.resume.scroll_pct ? ` · ${Math.round(active.resume.scroll_pct*100)}% down page` : ""}
                  </div>
                </div>
                <span className="btn-secondary shrink-0">Open →</span>
              </a>
            )}
            <div className="mt-6 flex items-center justify-between gap-3 flex-wrap">
              <span className="tracked-label text-muted2">
                {isGenerating ? "Rendering… you'll see it here as soon as it's ready" : active ? `Status · ${active.status} · ${active.capture_count || 0} screenshots · ${demosLeft} preview${demosLeft === 1 ? "" : "s"} left` : "Trigger a recap after ending a session"}
              </span>
              <div className="flex items-center gap-2">
                {active?.download_url && !isGenerating && (
                  <button onClick={() => downloadRecap(active)} className="btn-secondary" data-testid="account-download">
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M7 1v9m0 0l-3-3m3 3l3-3M2 12h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    Download
                  </button>
                )}
                <button onClick={generateNow} disabled={busy || demosLeft === 0} className="btn-secondary disabled:opacity-40" data-testid="account-generate">
                  {busy ? "…" : "Generate recap now"}
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <div className="tracked-label text-muted2 mb-2">Recap library</div>
            {recaps.length === 0 && (
              <div className="card-panel p-6 text-muted2 text-sm">No recaps yet. End a session in the extension and one will appear here.</div>
            )}
            {recaps.map((r) => {
              const isActive = active?.id === r.id;
              const thumb = r.thumbnail_url ? `${BACKEND}${r.thumbnail_url}` : null;
              return (
                <button key={r.id} onClick={() => setActive(r)}
                  className={`w-full text-left card-panel p-3 flex items-center gap-3 transition-colors ${isActive ? "border-brand" : "hover:border-edge"}`}
                  data-testid={`recap-item-${r.id}`}>
                  <div className="w-24 aspect-video rounded overflow-hidden shrink-0 relative bg-ink-800">
                    {thumb ? (
                      <img src={thumb} alt="Recap thumbnail" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-muted2 tracked-label text-[9px]">no thumb</div>
                    )}
                    {r.status === "generating" && (
                      <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                        <div className="w-5 h-5 rounded-full border-2 border-brand border-t-transparent animate-spin" />
                      </div>
                    )}
                    {r.video_url && (
                      <div className="absolute bottom-1 right-1 bg-black/70 rounded px-1 text-[9px] font-mono text-white">screenshot 1</div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-display text-white text-sm truncate">{fmtDate(r.session_started_at || r.created_at)}</div>
                    <div className="font-mono text-[10px] text-muted2 mt-0.5 truncate">
                      {fmtTime(r.session_started_at || r.created_at)} to {fmtTime(r.session_ended_at || r.completed_at || r.created_at)} · {fmtDuration(r.session_duration_sec)}
                    </div>
                    <div className={`tracked-label mt-1 ${r.status === "ready" ? "accent" : "text-muted2"}`}>· {r.status} · {r.capture_count} caps</div>
                  </div>
                  {r.download_url && (
                    <span
                      role="button"
                      onClick={(e) => { e.stopPropagation(); downloadRecap(r); }}
                      className="p-2 rounded-full hover:bg-ink-800 text-muted2 hover:text-white cursor-pointer"
                      data-testid={`recap-download-${r.id}`}
                      aria-label="Download recap"
                    >
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M7 1v9m0 0l-3-3m3 3l3-3M2 12h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </span>
                  )}
                </button>
              );
            })}
            <div className="mt-8">
              <div className="tracked-label text-muted2 mb-2">Recent sessions</div>
              {sessions.slice(0, 5).map((s) => (
                <div key={s.id} className="flex items-center justify-between border-b border-edge py-2" data-testid={`session-row-${s.id}`}>
                  <span className="text-white text-sm">{s.subject || "General"}</span>
                  <span className="font-mono text-[10px] text-muted2">
                    {fmtTime(s.started_at)}{s.ended_at ? ` to ${fmtTime(s.ended_at)}` : " · active"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
