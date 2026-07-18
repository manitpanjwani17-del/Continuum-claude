import React, { useEffect, useRef, useState } from "react";
import { Nav } from "@/components/continuum/Nav";
import { SplitHeadline, Eyebrow } from "@/components/continuum/Headline";
import { NotchedBar } from "@/components/continuum/Logo";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { toast } from "sonner";

const useCountUp = (target, duration = 1600) => {
  const [n, setN] = useState(0);
  const start = useRef(0);
  useEffect(() => {
    if (target == null) return;
    const t0 = performance.now();
    const from = start.current;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(from + (target - from) * eased));
      if (p < 1) requestAnimationFrame(step);
      else start.current = target;
    };
    requestAnimationFrame(step);
  }, [target, duration]);
  return n;
};

export default function Waitlist() {
  const [count, setCount] = useState(null);
  const [email, setEmail] = useState("");
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const shown = useCountUp(count ?? 0, 1800);

  useEffect(() => { (async () => {
    try { const { data } = await api.get("/waitlist/count"); setCount(data.count); }
    catch { setCount(0); }
  })(); }, []);

  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const { data } = await api.post("/waitlist", { email });
      setCount(data.count + 1847);
      setJoined(true);
      toast.success("You're on the list.");
    } catch (err) { toast.error(err?.response?.data?.detail || "Try again"); }
    finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen">
      <Nav />
      <section className="py-24">
        <div className="max-w-6xl mx-auto px-6">
          <SplitHeadline
            eyebrow="Waitlist · Season 1 opens in waves"
            boldPart={<>You'll be part of</>}
            italicPart="the first season."
            testId="waitlist-headline"
          />
          <p className="mt-8 text-body text-lg max-w-2xl">
            Continuum opens in waves. Every wave gets <span className="text-white font-semibold">full access</span> — unlimited sessions, unlimited recaps, the whole cinematic loop.
          </p>

          <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 md:row-span-2 card-panel p-10 flex flex-col justify-between min-h-[340px]" data-testid="waitlist-counter-card">
              <div className="tracked-label text-muted2">Live count · updates on join</div>
              <div>
                <div className="font-display text-white text-[104px] md:text-[152px] leading-none tracking-tight" data-testid="waitlist-counter">
                  {shown.toLocaleString()}
                </div>
                <div className="font-display italic text-muted2 mt-2 text-lg">students already listed</div>
              </div>
              <NotchedBar progress={Math.min(0.85, (shown % 5000) / 5000)} notches={60} />
            </div>
            <div className="card-panel p-6" data-testid="waitlist-perk-1">
              <div className="tracked-label accent">Perk · 01</div>
              <div className="mt-3 font-display text-white text-xl">Unlimited recaps</div>
              <p className="mt-2 text-body text-sm">Every study day, narrated. No caps.</p>
            </div>
            <div className="card-panel p-6" data-testid="waitlist-perk-2">
              <div className="tracked-label accent">Perk · 02</div>
              <div className="mt-3 font-display text-white text-xl">Private library</div>
              <p className="mt-2 text-body text-sm">Signed, expiring URLs. Your recaps stay yours.</p>
            </div>
            <div className="md:col-span-3 card-panel p-8" data-testid="waitlist-form-card">
              {joined ? (
                <div className="flex items-center justify-between flex-wrap gap-4">
                  <div>
                    <div className="tracked-label accent">You're in</div>
                    <div className="mt-2 font-display text-white text-2xl">See you when the wave opens.</div>
                  </div>
                  <NotchedBar progress={1} notches={30} />
                </div>
              ) : (
                <form onSubmit={submit} className="flex flex-col md:flex-row items-center gap-4">
                  <Input type="email" required placeholder="you@studio.edu" value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="bg-ink-900 border-edge h-12 text-white flex-1" data-testid="waitlist-email" />
                  <button type="submit" disabled={busy} className="btn-primary" data-testid="waitlist-submit">
                    {busy ? "…" : "Join waitlist"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
