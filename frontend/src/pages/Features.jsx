import React from "react";
import { Link } from "react-router-dom";
import { Nav } from "@/components/continuum/Nav";
import { SplitHeadline, Eyebrow, SmallHeadline } from "@/components/continuum/Headline";
import { NotchedBar } from "@/components/continuum/Logo";
import { StateCTA } from "@/components/continuum/StateCTA";

const FEATURES = [
  { t: "Parallel tab tracking", i: "Studying in three tabs at once? Continuum tracks each independently and merges them into one chronological recap." },
  { t: "Auto-bookmarks on struggle", i: "Dwell four minutes on one page? Rewind a video twice in 30 seconds? Continuum quietly saves the moment." },
  { t: "Distraction recovery", i: "Tab out to Instagram? You'll return to a 5-second card showing exactly where you left off." },
  { t: "10-second brain dumps", i: "End of session? One optional voice line captures what you learned, in your own words." },
  { t: "Milestone summaries", i: "Close a chapter — Continuum bundles that section's captures into a dedicated milestone card." },
  { t: "Private signed URLs", i: "Every screenshot and recap is served via an expiring, signed URL. Your library stays yours." },
];

export default function Features() {
  return (
    <div className="min-h-screen">
      <Nav />
      <section className="py-24">
        <div className="max-w-7xl mx-auto px-6">
          <SplitHeadline
            eyebrow="Features"
            boldPart={<><span className="font-condensed accent block text-4xl md:text-6xl mb-3">EVERY EPISODE INCLUDES.</span>Ambient by design,</>}
            italicPart="cinematic on delivery."
            testId="features-headline"
          />
          <p className="mt-8 text-body text-lg max-w-2xl">
            Six pieces work quietly in the background so <span className="text-white font-semibold">nothing interrupts your session</span>. They all show up together in tomorrow morning's recap.
          </p>
          <div className="mt-16 grid md:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="features-grid">
            {FEATURES.map((f, idx) => (
              <div key={f.t} className="card-panel p-7" data-testid={`feature-${idx}`}>
                <div className="flex items-center justify-between mb-6">
                  <span className="font-condensed accent text-3xl">{String(idx+1).padStart(2, "0")}</span>
                  <span className="tracked-label text-muted2">Feature</span>
                </div>
                <h3 className="font-display text-white text-xl leading-tight">{f.t}</h3>
                <p className="mt-3 text-body text-[15px]">{f.i}</p>
                <div className="mt-6"><NotchedBar progress={0.15 + idx * 0.14} notches={22} /></div>
              </div>
            ))}
          </div>
          <div className="mt-16 flex flex-wrap gap-4">
            <StateCTA variant="primary" loggedOutLabel="Claim your 2 previews" testId="features-cta" />
            <Link to="/how-it-works" className="btn-secondary">How it works →</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
