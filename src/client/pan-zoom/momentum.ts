// Momentum pan. A velocity with exponential decay drives a RAF loop. The loop
// calls onTick with the pan delta of each frame. The result is null when the
// release velocity is below the minimum, because a slow release has no glide.
// Else the result is a handle that stops the animation, for a new drag, a wheel
// or a re-root.

export interface MomentumOptions {
  tauMs: number;
  minV: number;
  minReleaseV: number;
}

export interface MomentumHandle {
  cancel: () => void;
}

interface MomentumHandlers {
  // Gets a call at each RAF with the pan delta of the frame.
  onTick: (dx: number, dy: number) => void;
  // Gets a call when the velocity decays below minV. A cancel does not call it,
  // because the new gesture sends its own settle event.
  onEnd: () => void;
}

export function startMomentumPan(
  vx: number,
  vy: number,
  options: MomentumOptions,
  handlers: MomentumHandlers
): MomentumHandle | null {
  if (Math.hypot(vx, vy) < options.minReleaseV) return null;
  let raf: number | null = null;
  // The handle cancelled it, possibly from onTick.
  let stopped = false;
  let lastT = performance.now();
  let velX = vx;
  let velY = vy;
  function step(now: number) {
    const dt = now - lastT;
    lastT = now;
    handlers.onTick(velX * dt, velY * dt);
    if (stopped) return;
    const decay = Math.exp(-dt / options.tauMs);
    velX *= decay;
    velY *= decay;
    if (Math.hypot(velX, velY) < options.minV) {
      raf = null;
      handlers.onEnd();
      return;
    }
    raf = requestAnimationFrame(step);
  }
  raf = requestAnimationFrame(step);
  return {
    cancel: () => {
      stopped = true;
      if (raf !== null) cancelAnimationFrame(raf);
      raf = null;
    }
  };
}
