import React, { useEffect, useRef } from "react";

// Lighter ambient background — 4 blobs at 1x DPR to reduce lag.
// Still very visible (bright hues, additive blend). Respects reduced motion.
export const AmbientBackground = () => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    // Lock DPR to 1 for perf — visuals are big soft blobs so subpixel doesn't matter
    const resize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = Math.floor(w);
      canvas.height = Math.floor(h);
    };
    resize();
    window.addEventListener("resize", resize);

    const rand = (a, b) => a + Math.random() * (b - a);
    const blobs = Array.from({ length: 4 }).map((_, i) => ({
      x: rand(0.1, 0.9), y: rand(0.1, 0.9),
      vx: rand(-0.00018, 0.00018) || 0.0001,
      vy: rand(-0.00018, 0.00018) || 0.0001,
      r: rand(340, 560),
      hue: [352, 5, 340, 12][i],
      alpha: rand(0.35, 0.48),
      phase: rand(0, Math.PI * 2),
      speed: rand(0.35, 0.7),
    }));

    let last = performance.now();
    let raf = 0;

    const draw = (now) => {
      const w = canvas.width;
      const h = canvas.height;
      const dt = Math.min(50, now - last); last = now;
      ctx.fillStyle = "#080810";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      const t = now / 1000;
      for (let i = 0; i < blobs.length; i++) {
        const b = blobs[i];
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.x < -0.2) b.x = 1.2; if (b.x > 1.2) b.x = -0.2;
        if (b.y < -0.2) b.y = 1.2; if (b.y > 1.2) b.y = -0.2;
        const wobX = Math.sin(t * b.speed + b.phase) * 40;
        const wobY = Math.cos(t * (b.speed * 0.7) + b.phase) * 30;
        const cx = b.x * w + wobX;
        const cy = b.y * h + wobY;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, b.r);
        g.addColorStop(0, `hsla(${b.hue}, 92%, 48%, ${b.alpha})`);
        g.addColorStop(0.55, `hsla(${b.hue}, 92%, 32%, ${b.alpha * 0.35})`);
        g.addColorStop(1, "hsla(0,0%,0%,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
      raf = requestAnimationFrame(draw);
    };

    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) draw(performance.now());
    else raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);

  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none overflow-hidden">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
};
