import React from "react";
import { Link } from "react-router-dom";
import { Nav } from "@/components/continuum/Nav";
import { SplitHeadline, Eyebrow } from "@/components/continuum/Headline";
import { NotchedBar } from "@/components/continuum/Logo";
import { StateCTA } from "@/components/continuum/StateCTA";

const steps = [
  { n: "01", t: "Sign up", d: "Email + password. Two free session previews attached immediately — no card, no timer." },
  { n: "02", t: "Load the extension", d: "Chrome → Extensions → Developer mode → Load unpacked → point at /app/extension. The Hovering Board appears bottom-right." },
  { n: "03", t: "Pair", d: "The extension shows a 6-character code. Open /connect on the site and enter it. Done." },
  { n: "04", t: "Study — do nothing else", d: "Continuum tracks dwell, rewinds, subjects, and parallel tabs. Distractions silently pause it." },
  { n: "05", t: "End session (or don't)", d: "Click End Session for a 10s brain dump — or just close the tab. Continuum captures state either way." },
  { n: "06", t: "Recap generates", d: "Claude writes narration. ElevenLabs voices it. ffmpeg composes a Ken-Burns video. One recap per day." },
  { n: "07", t: "Wake up. Watch. Continue.", d: "Your Account page holds a 2-minute cinematic recap, streamed via a signed, expiring URL." },
];

export default function HowItWorks() {
  return (
    <div className="min-h-screen">
      <Nav />
      <section className="py-24">
        <div className="max-w-5xl mx-auto px-6">
          <SplitHeadline
            eyebrow="Walkthrough · A to Z"
            boldPart={<>Seven steps.</>}
            italicPart="No black boxes."
            testId="how-headline"
          />
          <p className="mt-8 text-body text-lg max-w-2xl">
            Continuum has one loop: <span className="text-white font-semibold">record → understand → replay</span>. Here's exactly what happens end to end.
          </p>

          <div className="mt-16 space-y-4" data-testid="steps-list">
            {steps.map((s, i) => (
              <div key={s.n} className="card-panel p-8 grid md:grid-cols-[100px_1fr] gap-6" data-testid={`step-${s.n}`}>
                <div>
                  <div className="font-condensed accent text-5xl">{s.n}</div>
                  <div className="mt-3 hidden md:block"><NotchedBar progress={(i+1)/steps.length} notches={12} /></div>
                </div>
                <div>
                  <h3 className="font-display text-white text-2xl">{s.t}</h3>
                  <p className="mt-3 text-body">{s.d}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-14 flex flex-wrap items-center gap-4">
            <StateCTA variant="primary" loggedOutLabel="Start now" testId="how-cta-start" />
            <Link to="/waitlist" className="btn-secondary" data-testid="how-cta-waitlist">Waitlist</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
