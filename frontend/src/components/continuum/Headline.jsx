import React from "react";

// Reusable two-part headline: bold upright + italic emphasis phrase
// (signature typography pattern applied across every page).
export const SplitHeadline = ({ eyebrow, boldPart, italicPart, className = "", testId }) => (
  <div className={className} data-testid={testId}>
    {eyebrow && (
      <div className="mb-6 inline-flex items-center gap-2 bg-ink-900 border border-edge rounded-full px-3 py-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-brand" />
        <span className="font-condensed uppercase text-white text-[11px] tracking-[0.28em]">{eyebrow}</span>
      </div>
    )}
    <h1 className="font-display text-white text-5xl md:text-7xl lg:text-[92px] leading-[0.98]">
      {boldPart}
      {italicPart && (
        <>
          <br/>
          <span className="font-italic-display text-white">{italicPart}</span>
        </>
      )}
    </h1>
  </div>
);

export const Eyebrow = ({ children }) => (
  <div className="mb-6 inline-flex items-center gap-2 bg-ink-900 border border-edge rounded-full px-3 py-1.5">
    <span className="w-1.5 h-1.5 rounded-full bg-brand" />
    <span className="font-condensed uppercase text-white text-[11px] tracking-[0.28em]">{children}</span>
  </div>
);

export const SmallHeadline = ({ boldPart, italicPart, className = "" }) => (
  <h2 className={`font-display text-white text-3xl md:text-5xl leading-[1.02] ${className}`}>
    {boldPart}{" "}
    {italicPart && <span className="font-italic-display">{italicPart}</span>}
  </h2>
);
