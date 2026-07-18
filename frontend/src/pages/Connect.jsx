import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Nav } from "@/components/continuum/Nav";
import { SplitHeadline } from "@/components/continuum/Headline";
import { NotchedBar } from "@/components/continuum/Logo";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

export default function Connect() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const { refresh } = useAuth();
  const nav = useNavigate();

  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api.post("/pair/confirm", { code: code.toUpperCase().trim() });
      toast.success("Extension paired. Welcome to Continuum.");
      await refresh();
      nav("/account");
    } catch (err) { toast.error(err?.response?.data?.detail || "Invalid code"); }
    finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen">
      <Nav />
      <div className="max-w-2xl mx-auto px-6 py-24">
        <SplitHeadline
          eyebrow="Pair device · 6-char code"
          boldPart={<>Connect the</>}
          italicPart="extension."
          testId="connect-headline"
        />
        <p className="mt-8 text-body text-lg max-w-lg">
          Open the Continuum extension in Chrome. It shows a <span className="text-white font-semibold">6-character code</span>. Type it below to link this account to your browser.
        </p>
        <form onSubmit={submit} className="mt-12 space-y-6" data-testid="connect-form">
          <div>
            <label className="tracked-label text-muted2">Pairing code</label>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
              maxLength={6}
              placeholder="XXXXXX"
              className="mt-3 bg-ink-900 border-edge h-16 font-mono text-3xl tracking-[0.5em] text-white text-center"
              data-testid="connect-code"
              required
            />
          </div>
          <button type="submit" disabled={busy || code.length !== 6} className="btn-primary w-full justify-center" data-testid="connect-submit">
            {busy ? "…" : "Pair extension"}
          </button>
        </form>
        <div className="mt-12">
          <NotchedBar progress={0.5} notches={30} />
          <p className="tracked-label text-muted2 mt-4 normal-case tracking-normal text-xs">
            Don't have the extension yet? Load it from <span className="text-white">/app/extension</span> as an unpacked developer extension in <span className="text-white">chrome://extensions</span>.
          </p>
        </div>
      </div>
    </div>
  );
}
