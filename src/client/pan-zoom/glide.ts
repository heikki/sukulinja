// A pan with easing over a fixed time, as the details dock slides. It moves a
// selected card into view while the dock opens next to it.

export function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

export function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface GlideHandle {
  cancel: () => void;
}

interface GlideHandlers {
  // Gets a call at each frame with the part of the pan for that frame.
  onTick: (dx: number, dy: number) => void;
  // Gets a call after the full pan. A cancel does not call it.
  onEnd: () => void;
}

export function startGlide(
  dx: number,
  dy: number,
  ms: number,
  handlers: GlideHandlers
): GlideHandle {
  let raf: number | null = null;
  const start = performance.now();
  let done = 0;
  function step(now: number) {
    const t = Math.min(1, (now - start) / ms);
    const at = easeOutCubic(t);
    handlers.onTick(dx * (at - done), dy * (at - done));
    done = at;
    if (t < 1) {
      raf = requestAnimationFrame(step);
      return;
    }
    raf = null;
    handlers.onEnd();
  }
  raf = requestAnimationFrame(step);
  return {
    cancel: () => {
      if (raf !== null) cancelAnimationFrame(raf);
      raf = null;
    }
  };
}
