// The Schedule is the timing policy of the Transition, and the only place of
// *when*. The Move is an eased slide with a length that scales with the travel.
// Leave and Enter are CSS fades, which the element drives from these values
// through custom properties. It is separate from the *what* of the Planner
// (ADR-0006). So a change of the choreography here does not touch the geometry.

export interface PhaseTiming {
  delay: number; // ms before the phase starts
  duration: number; // ms the phase runs
  easing: string; // any CSS <easing-function>
}

export interface Schedule {
  leave: PhaseTiming;
  move: PhaseTiming;
  enter: PhaseTiming;
}

const FADE_IN_EASING = 'ease-out';
const FADE_OUT_EASING = 'ease-in';
// A quick slide that slows down, with no overshoot.
const MOVE_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

const LEAVE: PhaseTiming = { delay: 0, duration: 180, easing: FADE_OUT_EASING };
const MOVE_DELAY = 120;
const ENTER_DURATION = 220;

// The length of the slide grows with the travel of the farthest survivor
// (screen px). So a long Move looks like a glide, not a snap. It has a minimum
// for short moves, a linear ramp, then a maximum, so a jump across the chart
// stays quick.
const MOVE_MIN_MS = 320;
const MOVE_MAX_MS = 600;
const MOVE_BASE_MS = 200;
const MOVE_MS_PER_PX = 0.5;

function moveDuration(travelPx: number) {
  const ms = MOVE_BASE_MS + travelPx * MOVE_MS_PER_PX;
  return Math.min(MOVE_MAX_MS, Math.max(MOVE_MIN_MS, ms));
}

// A staggered "fade out → slide → fade in". Ghosts leave, then survivors slide,
// then new items come. The Enter fade waits for the whole Move (delay +
// duration) before it starts, with a plain CSS animation-delay. So new items
// appear only after the slide ends, for any slide length. The Move is longer
// than the Leave fade, so the ghosts also go first.
export function transitionSchedule(travelPx: number): Schedule {
  const move: PhaseTiming = {
    delay: MOVE_DELAY,
    duration: moveDuration(travelPx),
    easing: MOVE_EASING
  };
  return {
    leave: LEAVE,
    move,
    enter: {
      delay: move.delay + move.duration,
      duration: ENTER_DURATION,
      easing: FADE_IN_EASING
    }
  };
}
