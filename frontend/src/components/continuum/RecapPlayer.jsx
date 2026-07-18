import React, { useEffect, useRef, useState } from "react";
import { NotchedBar } from "./Logo";

// Recap player. Big centered play button overlay (like DemoRecap) —
// preload=auto so the video is actually ready when the user hits play.
// Loading state shown while a recap is generating.
export const RecapPlayer = ({ src, poster, title = "Today's recap", testId = "recap-player", loading = false, failed = false, onRetry }) => {
  const ref = useRef(null);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [dur, setDur] = useState(0);
  const [cur, setCur] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const v = ref.current; if (!v) return;
    setPlaying(false); setReady(false);
    const onTime = () => { setCur(v.currentTime); setProgress(v.currentTime / (v.duration || 1)); };
    const onMeta = () => { setDur(v.duration || 0); setReady(true); };
    const onEnd = () => setPlaying(false);
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("canplay", onMeta);
    v.addEventListener("ended", onEnd);
    v.addEventListener("pause", onPause);
    v.addEventListener("play", onPlay);
    return () => {
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("canplay", onMeta);
      v.removeEventListener("ended", onEnd);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("play", onPlay);
    };
  }, [src]);

  const toggle = () => {
    const v = ref.current; if (!v) return;
    if (v.paused) v.play().then(() => setPlaying(true)).catch((e) => console.warn("play failed", e));
    else { v.pause(); setPlaying(false); }
  };
  const seek = (e) => {
    const v = ref.current; if (!v || !v.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    v.currentTime = ((e.clientX - rect.left) / rect.width) * v.duration;
  };
  const fmt = (s) => `${Math.floor((s||0)/60).toString().padStart(2,"0")}:${Math.floor((s||0)%60).toString().padStart(2,"0")}`;

  return (
    <div className="card-panel overflow-hidden" data-testid={testId}>
      <div className="relative aspect-video bg-ink-950">
        {loading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-ink-950" data-testid={`${testId}-loading`}>
            <div className="relative w-24 h-24 mb-6">
              <div className="absolute inset-0 rounded-full border-4 border-edge" />
              <div className="absolute inset-0 rounded-full border-4 border-brand border-t-transparent animate-spin" />
            </div>
            <div className="font-condensed uppercase text-white text-sm tracking-[0.28em]">Rendering your recap</div>
            <div className="mt-2 text-muted2 text-sm">Claude → ElevenLabs → ffmpeg · usually 30–90 seconds</div>
            <div className="mt-6 w-64"><NotchedBar progress={0.55} notches={40} /></div>
          </div>
        ) : failed ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-ink-950 px-8 text-center" data-testid={`${testId}-failed`}>
            <div className="w-14 h-14 rounded-full border-2 border-brand flex items-center justify-center mb-5">
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none"><path d="M11 6v6m0 4h.01" stroke="#E50914" strokeWidth="2" strokeLinecap="round"/></svg>
            </div>
            <div className="font-condensed uppercase text-white text-sm tracking-[0.28em]">Render failed</div>
            <div className="mt-2 text-muted2 text-sm max-w-md">
              Narration was written but the video couldn't be rendered. Your preview count wasn't spent — try again.
            </div>
            {onRetry && (
              <button onClick={onRetry} className="btn-primary mt-6" data-testid={`${testId}-retry`}>Retry recap</button>
            )}
          </div>
        ) : src ? (
          <>
            <video
              ref={ref}
              src={src}
              poster={poster}
              className="w-full h-full object-contain bg-ink-950"
              playsInline
              preload="auto"
              data-testid={`${testId}-video`}
            />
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
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted2 tracked-label">
            No recap yet — end a session to generate one
          </div>
        )}
      </div>
      <div className="px-5 py-4 border-t border-edge">
        <div className="flex items-center justify-between mb-3">
          <div className="tracked-label text-muted2">Previously on you</div>
          <div className="font-mono text-[10px] text-muted2">{fmt(cur)} / {fmt(dur)}</div>
        </div>
        <div className="cursor-pointer py-2" onClick={seek} data-testid={`${testId}-scrubber`}>
          <NotchedBar progress={progress} notches={48} />
        </div>
        <div className="flex items-center justify-between mt-3">
          <div className="font-display text-white text-[15px] truncate mr-3">{title}</div>
          <button onClick={toggle} disabled={!src || loading || !ready} className="btn-primary disabled:opacity-40" data-testid={`${testId}-play`}>
            {playing ? "Pause" : "Play recap"}
          </button>
        </div>
      </div>
    </div>
  );
};
