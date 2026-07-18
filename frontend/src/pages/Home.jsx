import React from "react";
import { Link } from "react-router-dom";
import { Nav } from "@/components/continuum/Nav";
import { Logo, NotchedBar } from "@/components/continuum/Logo";
import { DemoRecap } from "@/components/continuum/DemoRecap";
import { SplitHeadline, SmallHeadline, Eyebrow } from "@/components/continuum/Headline";
import { GetExtensionButton } from "@/components/continuum/GetExtensionButton";
import { AmbientBackground } from "@/components/continuum/AmbientBackground";
import { StateCTA } from "@/components/continuum/StateCTA";
import { useAuth } from "@/lib/auth";

const Footer = () => (
  <footer className="border-t border-edge py-10">
    <div className="max-w-7xl mx-auto px-6 flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <Logo size={22} />
        <span className="font-wordmark text-white">Continuum</span>
      </div>
      <span className="font-mono text-[10px] tracked-label text-muted2">© {new Date().getFullYear()} · Ambient memory</span>
    </div>
  </footer>
);

export default function Home() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen">
      <Nav />

      {/* HERO */}
      <section className="relative overflow-hidden" data-testid="hero-section">
        <AmbientBackground />
        <div className="max-w-7xl mx-auto px-6 pt-24 pb-24 grid lg:grid-cols-2 gap-16 items-center relative">
          <div>
            <SplitHeadline
              eyebrow="Chrome Extension · MV3"
              boldPart={<><span className="font-condensed accent block text-4xl md:text-6xl mb-3 tracking-[0.02em]">PREVIOUSLY ON…</span>Never lose your</>}
              italicPart="train of thought."
              testId="hero-title"
            />
            <p className="mt-8 text-body text-lg max-w-lg" data-testid="hero-body">
              Continuum quietly tracks every study session — <span className="text-white font-semibold">pages you read, screenshots you flag, thoughts you dump</span> — then, every morning, plays them back as a <span className="text-white font-semibold">Netflix-style narrated recap</span>. Your study sessions, replayed like your favorite show.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link to="/live-recap" className="btn-primary" data-testid="hero-cta-watch">
                <svg width="14" height="14" viewBox="0 0 12 12" className="ml-[-2px]"><polygon points="2,1 11,6 2,11" fill="white"/></svg>
                Watch a Live Recap
              </Link>
              <GetExtensionButton variant="secondary" testId="hero-cta-install" label="Install Extension" />
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-6 text-muted2 text-sm">
              <span className="flex items-center gap-2" data-testid="hero-badge-tracker">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="6" stroke="#9CA3AF" strokeWidth="1.2"/><path d="M7 3.5V7L9 8.5" stroke="#9CA3AF" strokeWidth="1.2" strokeLinecap="round"/></svg>
                Session tracker
              </span>
              <span className="flex items-center gap-2" data-testid="hero-badge-captures">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="1" y="3" width="12" height="9" rx="1.5" stroke="#9CA3AF" strokeWidth="1.2"/><circle cx="7" cy="7.5" r="2" stroke="#9CA3AF" strokeWidth="1.2"/></svg>
                One-click captures
              </span>
              <span className="flex items-center gap-2" data-testid="hero-badge-braindump">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="5" y="1.5" width="4" height="7.5" rx="2" stroke="#9CA3AF" strokeWidth="1.2"/><path d="M3 7.5c0 2.2 1.8 4 4 4s4-1.8 4-4M7 11.5v1.5" stroke="#9CA3AF" strokeWidth="1.2" strokeLinecap="round"/></svg>
                10s brain dumps
              </span>
            </div>
          </div>

          {/* Live demo recap tile */}
          <div className="relative">
            <div className="absolute -inset-6 rounded-3xl" style={{ background: "radial-gradient(closest-side, rgba(229,9,20,0.18), transparent 70%)" }} />
            <div className="relative">
              <DemoRecap testId="hero-demo-recap" />
              <div className="mt-4 flex items-center justify-between">
                <span className="font-mono text-[10px] tracked-label text-muted2">Real recap · Claude → ElevenLabs → ffmpeg</span>
                <span className="font-mono text-[10px] tracked-label text-muted2">Same demo for everyone · 2 personal previews free</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="divider-thin" />

      {/* LOOP */}
      <section className="py-28">
        <div className="max-w-7xl mx-auto px-6">
          <Eyebrow>The loop</Eyebrow>
          <SmallHeadline boldPart="Record. Understand." italicPart="Replay." />
          <p className="text-body mt-6 max-w-2xl text-lg">Three simple moves. Continuum never asks anything. It just remembers, and narrates it back.</p>
          <div className="mt-14 grid md:grid-cols-3 gap-4">
            {[
              { n: "01", t: "Record", d: "A quiet floating orb tracks dwell time, rewinds, bookmarks — across every open study tab in parallel." },
              { n: "02", t: "Understand", d: "At the end of your day, Claude reads the sequence and writes per-segment narration. Nothing interrupts you." },
              { n: "03", t: "Replay", d: "ElevenLabs voices the script over your screenshots. You wake up to a 2-minute cinematic recap." },
            ].map((s) => (
              <div key={s.n} className="card-panel p-8" data-testid={`loop-card-${s.n}`}>
                <div className="flex items-center justify-between mb-6">
                  <span className="font-condensed accent text-3xl">{s.n}</span>
                  <span className="tracked-label text-muted2">Step</span>
                </div>
                <h3 className="font-display text-white text-2xl">{s.t}</h3>
                <p className="mt-3 text-body">{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="divider-thin" />

      {/* WHAT IT ISN'T */}
      <section className="py-28">
        <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-16">
          <div>
            <Eyebrow>Ground rules</Eyebrow>
            <SmallHeadline boldPart="What Continuum" italicPart="isn't." />
            <p className="text-body mt-6 text-lg max-w-lg">
              Not a chatbot. Not a tutor. Not a quiz. It works in <span className="text-white font-semibold">one direction</span> — it watches, then it narrates. That's the entire product.
            </p>
          </div>
          <div className="space-y-0">
            {[
              ["Not a tutor", "Never interrupts your study session."],
              ["Not a chatbot", "You never talk to it. It talks to you, once a day."],
              ["Not a quiz", "Zero flashcards, zero prompts, zero pop-ups."],
              ["Not surveillance", "One paired account. Private signed URLs. Your recaps stay yours."],
            ].map(([t, d]) => (
              <div key={t} className="flex gap-6 py-5 border-b border-edge" data-testid={`isnt-${t.toLowerCase().replace(/[^a-z]/g,'-')}`}>
                <span className="tracked-label text-muted2 pt-1 w-40 shrink-0">{t}</span>
                <span className="text-white text-[15px] leading-relaxed">{d}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="divider-thin" />

      {/* CTA */}
      <section className="py-32">
        <div className="max-w-4xl mx-auto px-6 text-center">
          <NotchedBar progress={0.62} notches={40} className="justify-center mb-10" />
          <h2 className="font-display text-white text-4xl md:text-6xl leading-[1]">
            Pick up exactly<br/><span className="font-italic-display">where you left off.</span>
          </h2>
          <div className="mt-12 flex flex-wrap items-center justify-center gap-4">
            <StateCTA variant="primary" loggedOutLabel="Claim your 2 previews" testId="footer-cta-state" />
            <GetExtensionButton variant="secondary" testId="footer-cta-download" label="Download extension" />
            <Link to="/waitlist" className="btn-secondary" data-testid="footer-cta-waitlist">Join waitlist</Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
