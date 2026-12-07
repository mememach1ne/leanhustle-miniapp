'use client';

import { useEffect, useRef } from 'react';

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  sway: number;
  phase: number;
  alpha: number;
  /** Burst flakes fall faster and leave for good. */
  burst?: boolean;
}

/**
 * Slow snow over the app (New Year theme). One canvas, a few dozen dots,
 * ~30 fps on phones / Lite, paused while the tab is hidden, nothing at all
 * under «reduce motion». `lh:celebrate` throws a short heavy snow burst.
 */
export function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const lite = document.documentElement.classList.contains('lite');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];

    const make = (anywhere: boolean, burst = false): Flake => {
      const r = burst ? 1.6 + Math.random() * 2.6 : 0.7 + Math.random() * Math.random() * 2.2;
      return {
        x: Math.random() * width,
        y: anywhere ? Math.random() * height : -10 - Math.random() * (burst ? height * 0.6 : 40),
        r,
        vy: burst ? 1.6 + Math.random() * 1.8 : 0.25 + r * 0.22,
        sway: 0.3 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        alpha: burst ? 0.9 : 0.35 + Math.random() * 0.5,
        burst,
      };
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.round(Math.min(70, (width * height) / (lite ? 26000 : 17000)));
      const calm = flakes.filter((f) => !f.burst);
      while (calm.length < target) calm.push(make(true));
      flakes = [...calm.slice(0, target), ...flakes.filter((f) => f.burst)];
    };
    resize();
    window.addEventListener('resize', resize);

    const onCelebrate = () => {
      for (let i = 0; i < (lite ? 60 : 110); i++) flakes.push(make(false, true));
    };
    window.addEventListener('lh:celebrate', onCelebrate);

    let raf = 0;
    let last = 0;
    const frameGap = lite ? 1000 / 30 : 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || t - last < frameGap) return;
      const step = last ? Math.min(3, (t - last) / 16.7) : 1;
      last = t;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#ffffff';
      const keep: Flake[] = [];
      for (const f of flakes) {
        f.y += f.vy * step;
        f.phase += 0.012 * step;
        const x = f.x + Math.sin(f.phase) * f.sway * 6;
        if (f.y > height + 8) {
          if (f.burst) continue;
          Object.assign(f, make(false));
        }
        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
        keep.push(f);
      }
      flakes = keep;
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('lh:celebrate', onCelebrate);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[15]"
      style={{ width: '100vw', height: '100vh' }}
    />
  );
}
