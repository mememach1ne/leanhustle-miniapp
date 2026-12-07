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
  /** Sideways push from a finger / the mouse, fades out. */
  vx: number;
  /** Burst flakes fall faster and leave for good. */
  burst?: boolean;
}

/**
 * Slow snow over the app (New Year theme). One canvas, a few dozen dots,
 * ~30 fps on phones / Lite, paused while the tab is hidden, nothing at all
 * under «reduce motion». Scrolling shifts the snow (parallax), a finger or
 * the mouse blows it aside, `lh:celebrate` throws a short heavy snow burst.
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
        vx: 0,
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
      const target = Math.round(Math.min(130, (width * height) / (lite ? 12000 : 8500)));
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

    // Scrolling moves the snow a little (big flakes are «closer» — more).
    let lastScroll = window.scrollY;
    const onScroll = () => {
      const dy = window.scrollY - lastScroll;
      lastScroll = window.scrollY;
      if (Math.abs(dy) > 300) return;
      for (const f of flakes) f.y -= dy * (0.12 + f.r * 0.09);
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    // A finger / the mouse blows the snow away around it.
    let pointer: { x: number; y: number; at: number } | null = null;
    const onPointer = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY, at: performance.now() };
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });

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
      const push = pointer && t - pointer.at < 140 ? pointer : null;
      for (const f of flakes) {
        f.y += f.vy * step;
        f.phase += 0.012 * step;
        if (push) {
          const dx = f.x - push.x;
          const dy = f.y - push.y;
          const d = Math.hypot(dx, dy);
          if (d < 90 && d > 0.1) {
            const k = (1 - d / 90) * 2.4;
            f.vx += (dx / d) * k;
            f.y += (dy / d) * k * 0.6;
          }
        }
        if (f.vx) {
          f.x += f.vx * step;
          f.vx *= Math.pow(0.93, step);
          if (Math.abs(f.vx) < 0.02) f.vx = 0;
          if (f.x < -10) f.x += width + 20;
          else if (f.x > width + 10) f.x -= width + 20;
        }
        if (f.y < -40 && !f.burst) f.y += height + 40;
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
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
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
