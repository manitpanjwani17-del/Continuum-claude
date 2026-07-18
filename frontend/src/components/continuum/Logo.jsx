import React from "react";

// Continuum interlocking-C mark — two mirrored Cs, opening outward,
// overlapping in the middle, rendered with a layered red gradient on
// a deep black rounded square. Matches the product logo file.
export const Logo = ({ size = 32, className = "" }) => {
  const uid = React.useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-label="Continuum" role="img">
      <defs>
        <linearGradient id={`gL-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FF4A5F"/>
          <stop offset="55%" stopColor="#E50914"/>
          <stop offset="100%" stopColor="#6E0410"/>
        </linearGradient>
        <linearGradient id={`gR-${uid}`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FF4A5F"/>
          <stop offset="55%" stopColor="#E50914"/>
          <stop offset="100%" stopColor="#6E0410"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="100" height="100" rx="15" fill="#0A0A0A"/>
      {/* Left C — opens LEFT: arc drawn on the right half of an ellipse centered at (42,50) */}
      <path
        d="M 63 30 A 24 24 0 1 0 63 70"
        stroke={`url(#gL-${uid})`}
        strokeWidth="13"
        strokeLinecap="round"
        fill="none"
        transform="translate(-4 0)"
      />
      {/* Right C — opens RIGHT: mirrored, centered at (58,50) */}
      <path
        d="M 37 30 A 24 24 0 1 1 37 70"
        stroke={`url(#gR-${uid})`}
        strokeWidth="13"
        strokeLinecap="round"
        fill="none"
        transform="translate(4 0)"
      />
      {/* subtle upper highlight */}
      <path
        d="M 30 30 A 24 24 0 0 1 70 30"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
};

// Notched progress-timeline bar — recurring motif
export const NotchedBar = ({ progress = 0.42, notches = 32, className = "" }) => (
  <div className={`flex items-center gap-[3px] ${className}`}>
    {Array.from({ length: notches }).map((_, i) => {
      const pct = i / notches;
      const on = pct <= progress;
      const head = Math.abs(pct - progress) < (1 / notches);
      return (
        <div key={i} className="h-3 w-[3px] rounded-[1px] transition-colors duration-300"
          style={{
            background: head ? "#E50914" : on ? "#FFFFFF" : "#2A2A2A",
            boxShadow: head ? "0 0 10px rgba(229,9,20,0.7)" : undefined,
          }} />
      );
    })}
  </div>
);

export const Wordmark = ({ className = "" }) => (
  <span className={`font-wordmark text-white text-[22px] leading-none tracking-[-0.03em] ${className}`}>Continuum</span>
);
