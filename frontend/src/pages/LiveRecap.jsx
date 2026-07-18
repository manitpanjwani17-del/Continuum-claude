import React from "react";
import { Link } from "react-router-dom";
import { Nav } from "@/components/continuum/Nav";
import { DemoRecap } from "@/components/continuum/DemoRecap";
import { SplitHeadline, Eyebrow } from "@/components/continuum/Headline";
import { StateCTA } from "@/components/continuum/StateCTA";

export default function LiveRecap() {
  return (
    <div className="min-h-screen">
      <Nav />
      <section className="py-20">
        <div className="max-w-6xl mx-auto px-6">
          <SplitHeadline
            eyebrow="Live Recap · Season 1"
            boldPart={<>A day of study,</>}
            italicPart="in ninety seconds."
            testId="live-headline"
          />
          <p className="mt-8 text-body text-lg max-w-2xl">
            This is a real preview of the format — auto-scripted narration, Ken Burns pans, notched scrubber. What you'd wake up to <span className="text-white font-semibold">every morning</span> after a real session.
          </p>

          <div className="mt-14">
            <DemoRecap testId="live-demo" />
          </div>

          <div className="mt-8 grid md:grid-cols-3 gap-4">
            {[
              ["The narrator", "Calm. Under 60 words per scene. Trained on prestige-TV recap tone."],
              ["The visuals", "Your actual screenshots. Ken-Burns pan/zoom held to each narration line."],
              ["The delivery", "Ready in your library by morning. Streamed via signed, expiring URL."],
            ].map(([t, d]) => (
              <div key={t} className="card-panel p-6">
                <div className="tracked-label text-muted2 mb-2">{t}</div>
                <p className="text-white text-[15px]">{d}</p>
              </div>
            ))}
          </div>

          <div className="mt-16 flex flex-wrap gap-4">
            <StateCTA variant="primary" loggedOutLabel="Get my first recap" testId="live-cta" />
            <Link to="/how-it-works" className="btn-secondary">See the full loop →</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
