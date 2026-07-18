import React, { useEffect, useRef, useState } from "react";
import { NotchedBar } from "./Logo";

const BACKEND = process.env.REACT_APP_BACKEND_URL;

// Real demo recap: served from /api/demo/recap. Uses /api/demo/thumb as
// the poster so the tile always shows a real screenshot even before the
// user hits play. Once playing, the video is uninterrupted.
export const DemoRecap = ({ testId = "demo-recap" }) => {
  const ref = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dur, setDur] = useState(0);
  const [ready, setReady] = useState(false);
  const src = `${BACKEND}/api/demo/recap`;
  const poster = `${BACKEND}/api/demo/thumb`;

  useEffect(() => {
    const v = ref.current; if (!v) return;
    const onTime = () => setProgress(v.currentTime / (v.duration || 1));
    const onMeta = () => { setDur(v.duration || 0); setReady(true); };
    const onEnd = () => { setPlaying(false); };
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("ended", onEnd);
    return () => {
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("ended", onEnd);
    };
  }, []);

  const toggle = () => {
    const v = ref.current; if (!v) return;
    if (v.paused) v.play().then(() => setPlaying(true)).catch(() => {});
    else { v.pause(); setPlaying(false); }
  };
  const seek = (e) => {
    const v = ref.current; if (!v || !v.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    v.currentTime = ((e.clientX - rect.left) / rect.width) * v.duration;
  };
  const fmt = (s) => `${Math.floor(s/60).toString().padStart(2,"0")}:${Math.floor(s%60).toString().padStart(2,"0")}`;

  return (
    <div className="card-panel overflow-hidden" data-testid={testId}>
      <div className="relative aspect-video bg-ink-950 overflow-hidden">
        <video
          ref={ref}
          src={src}
          poster={poster}
          className="w-full h-full object-contain bg-ink-950"
          playsInline
          preload="metadata"
          data-testid={`${testId}-video`}
        />
        <div className="absolute top-4 left-4 right-4 flex items-center justify-between pointer-events-none">
          <div className="flex items-center gap-2 bg-black/60 backdrop-blur-md border border-edge rounded-full px-3 py-1.5">
            <span className="rec-dot" />
            <span className="font-condensed uppercase text-white text-[11px] tracking-[0.28em]">Previously on you</span>
          </div>
          <div className="flex items-center gap-2 bg-black/60 backdrop-blur-md border border-edge rounded-full px-3 py-1.5">
            <span className="font-mono text-[10px] tracked-label text-white/70">S1 · E01 · Screenshot 1</span>
          </div>
        </div>
        {!playing && (
          <button
            onClick={toggle}
            className="absolute inset-0 flex items-center justify-center group"
            data-testid={`${testId}-bigplay`}
            aria-label="Play recap"
          >
            <span className="w-20 h-20 rounded-full bg-brand/95 flex items-center justify-center shadow-2xl group-hover:scale-105 transition-transform">
              <svg width="26" height="26" viewBox="0 0 12 12"><polygon points="3,1 11,6 3,11" fill="white"/></svg>
            </span>
          </button>
        )}
      </div>
      <div className="px-5 py-4 border-t border-edge flex items-center gap-4">
        <button onClick={toggle} disabled={!ready}
          className="w-9 h-9 rounded-full bg-brand hover:bg-brand-hover flex items-center justify-center transition-colors disabled:opacity-40"
          data-testid={`${testId}-play`}
          aria-label={playing ? "Pause" : "Play"}>
          {playing ? (
            <svg width="12" height="12" viewBox="0 0 12 12"><rect x="2" y="1.5" width="2.5" height="9" fill="white"/><rect x="7.5" y="1.5" width="2.5" height="9" fill="white"/></svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 12 12"><polygon points="2,1 11,6 2,11" fill="white"/></svg>
          )}
        </button>
        <div className="flex-1 cursor-pointer" onClick={seek} data-testid={`${testId}-scrubber`}>
          <NotchedBar progress={progress} notches={48} />
        </div>
        <div className="font-mono text-[10px] tracked-label text-muted2 whitespace-nowrap">{fmt(dur * progress)} / {fmt(dur)}</div>
      </div>
    </div>
  );
};
