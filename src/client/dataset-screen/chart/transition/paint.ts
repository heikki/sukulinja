import { nothing, svg } from 'lit';

import { avatarHref } from '@/client/common/ui/avatars/cache';
import { renderBox, renderEdge } from '@/client/dataset-screen/chart/renderer';
import type { PersonRow } from '@/shared/types';

import type { TransitionController } from './controller';
import type { Schedule } from './schedule';

// Copies the Enter and Leave timing of the active Schedule into the CSS custom
// properties of the fade animations. The Move timing applies in JS. It is set
// on .canvas, so it cascades into .node, .edge and .ghosts of the svg.
export function scheduleVars(schedule: Schedule) {
  const { enter, leave } = schedule;
  return [
    `--sl-enter-delay:${enter.delay}ms`,
    `--sl-enter-duration:${enter.duration}ms`,
    `--sl-enter-easing:${enter.easing}`,
    `--sl-leave-delay:${leave.delay}ms`,
    `--sl-leave-duration:${leave.duration}ms`,
    `--sl-leave-easing:${leave.easing}`
  ].join(';');
}

// Departing boxes and edges, drawn through the normal renderers, so they look
// the same as live cards. They are in a non-interactive overlay that holds each
// at its last screen position while it fades out.
export function renderGhosts(
  leaving: TransitionController['leaving'],
  persons: Map<number, PersonRow>,
  mediaUrl: (storedPath: string) => string
) {
  if (leaving.boxes.length === 0 && leaving.edges.length === 0) {
    return nothing;
  }
  const { x, y } = leaving.origin;
  // An overlay with the size of the canvas, under the chart. The ghosts stay at
  // their last screen position for all extents of the new chart. Chart 0,0 goes
  // to the recorded origin. The old scale keeps them at their old size.
  return svg`
    <svg class="ghost-layer">
      <g
        class="ghosts"
        style="transform: translate(${x}px, ${y}px) scale(${leaving.scale}); transform-origin: 0 0"
      >
        ${leaving.edges.map((l) => renderEdge(l, false, true))}
        ${leaving.boxes.map((b) => {
          const person = persons.get(b.personId);
          if (person === undefined) return nothing;
          return renderBox(b, person, {
            photo: avatarHref(person, mediaUrl),
            entering: false,
            ghost: true
          });
        })}
      </g>
    </svg>
  `;
}

// The paint order of the cards.
//
// - Entering cards render as a stable block at the end, which the sort never
//   changes. A new order of an SVG node starts its CSS fade again. So a sorted
//   entering card would flash at each start and end of a Move.
// - The other cards sort with the sliders first, painted behind. So stationary
//   cards stay on top while movers go under them. These cards have no fade.
//   Movers slide through Web Animations, which continue after a new order under
//   the same parent.
// - A stable sort keeps the order in each group.
export function paintOrder<T extends { key: string }>(
  boxes: T[],
  moving: ReadonlySet<string>,
  entering: ReadonlySet<string>
) {
  const fading = boxes.filter((b) => entering.has(b.key));
  const rest = boxes.filter((b) => !entering.has(b.key));
  const sorted =
    moving.size === 0
      ? rest
      : [...rest].sort(
          (a, b) => (moving.has(a.key) ? 0 : 1) - (moving.has(b.key) ? 0 : 1)
        );
  return [...sorted, ...fading];
}
