import { css, svg } from 'lit';

import type { PersonRow } from '@/common/types';

import { edgePath } from './connectors';
import type { Box, Dims, DrawnLine } from './emit';
import { silhouette, silhouetteStyles } from './silhouette';

const NAME_MAX_CHARS = 14;

export function formatName(p: PersonRow) {
  const given = (p.given ?? '').trim();
  const surname = (p.surname ?? '').trim();
  const joined = [given, surname].filter((s) => s.length > 0).join(' ');
  return joined.length > 0 ? joined : '—';
}

// A death without a year: a Latin cross. Its text presentation selector stops
// macOS from drawing it as an emoji. It draws one size larger (`.cross`),
// because at the size of the dates it looks like a dot.
export const CROSS = '\u271D\uFE0E';

// Birth and death years: "1890 – 1943", and only "1990" for the living. A death
// without a year is a cross. So "1890 –" does not look like a living person, as
// it often does in other apps. An unknown birth is not shown: "– 1943". With
// neither year, it is "Deceased".
export function formatDates(p: PersonRow) {
  const born = p.birth_year === null ? '' : String(p.birth_year);
  if (!p.died) return born;
  if (p.death_year !== null) return `${born} – ${p.death_year}`.trim();
  return born === '' ? 'Deceased' : `${born} – ${CROSS}`;
}

// Dates as the card draws them. The cross at the end is one size larger.
function crossed(dates: string) {
  if (!dates.endsWith(CROSS)) return dates;
  return svg`${dates.slice(0, -CROSS.length)}<tspan class="cross">${CROSS}</tspan>`;
}

// A manual split, so the wrap can use SVG <tspan>. foreignObject HTML
// rasterizes at the pixel scale of the SVG and looks blurry under the fit scale
// of the viewport. <text> and <tspan> stay vector through the pipeline.
function wrapName(name: string): string[] {
  if (name.length <= NAME_MAX_CHARS) return [name];
  const words = name.split(' ');
  if (words.length === 1) {
    return [`${name.slice(0, NAME_MAX_CHARS - 1)}…`];
  }
  let bestSplit = 1;
  let bestMaxLen = Infinity;
  for (let i = 1; i < words.length; i++) {
    const left = words.slice(0, i).join(' ').length;
    const right = words.slice(i).join(' ').length;
    const maxLen = Math.max(left, right);
    if (maxLen < bestMaxLen) {
      bestMaxLen = maxLen;
      bestSplit = i;
    }
  }
  const line1 = words.slice(0, bestSplit).join(' ');
  const line2Raw = words.slice(bestSplit).join(' ');
  const line2 =
    line2Raw.length > NAME_MAX_CHARS
      ? `${line2Raw.slice(0, NAME_MAX_CHARS - 1)}…`
      : line2Raw;
  return [line1, line2];
}

function photoAvatar(href: string, cx: number, cy: number, r: number) {
  return svg`
    <image
      class="avatar-img"
      href=${href}
      x=${cx - r}
      y=${cy - r}
      width=${r * 2}
      height=${r * 2}
      preserveAspectRatio="xMidYMid slice"
    />
  `;
}

// An entering item fades in through .enter. The fade waits for the enter delay
// of the Schedule. So new items appear only after the Move ends.
function enterClass(isNew: boolean) {
  return isNew ? 'enter' : '';
}

export function renderEdge(line: DrawnLine, isNew: boolean, ghost = false) {
  return svg`<path
    class="edge ${line.kind} ${enterClass(isNew)} ${ghost ? 'ghost' : ''}"
    data-edge-key=${line.key}
    d=${edgePath(line.kind, line.points)}
  />`;
}

// This is in paint, because the dimensions are paint choices. emit gets them as
// a parameter, and does not import them from here.
export const card = { boxW: 110, boxH: 140 };

// The size of the card and the gaps and line offsets of the chart, in px.
export const dims: Readonly<Dims> = {
  ...card,
  // Between two cards side by side, and between the two cards of a Couple.
  gapX: 26,
  coupleGap: 16,
  // Between two rows of cards.
  gapY: 70,
  // The distance of a Tie above the bottom edge of the cards.
  tieLift: 28,
  // The distance between the Tie of a non-Primary spouse and the Primary Tie.
  tieOffset: 6
};

// Half the size of a card, in each direction from its centre.
export const cardHalf = { x: card.boxW / 2, y: card.boxH / 2 };

const avatarR = 28;
const AVATAR_TOP_INSET = 14;
const NAME_LINE_HEIGHT = 14;
const DATES_GAP = 4;
const DATES_BASELINE_OFFSET = 9;

export function renderBox(
  box: Box,
  person: PersonRow,
  // The image from the avatar cache. The browser makes a cropped face, so it
  // renders sharp and the crop stays adjustable. Until it is ready, the
  // silhouette shows, not the whole uncropped photo.
  state: {
    photo: string | null;
    selected?: boolean;
    entering: boolean;
    ghost?: boolean;
  },
  on?: {
    click: (e: MouseEvent) => void;
    contextmenu: (e: MouseEvent) => void;
  }
) {
  const { photo, selected = false, entering, ghost = false } = state;
  const { boxW, boxH } = card;
  const tx = box.pos.x - boxW / 2;
  const ty = box.pos.y - boxH / 2;
  const cx = boxW / 2;
  const avatarCy = AVATAR_TOP_INSET + avatarR;
  const lines = wrapName(formatName(person));
  const dates = formatDates(person);
  const textRegionTop = avatarCy + avatarR + 10;
  const textRegionBottom = boxH - 14;
  const textRegionCenter = (textRegionTop + textRegionBottom) / 2;
  const blockHeight = lines.length * NAME_LINE_HEIGHT + DATES_GAP + 12;
  const blockTop = textRegionCenter - blockHeight / 2;
  const firstLineY = blockTop + 10;
  const datesY =
    blockTop +
    lines.length * NAME_LINE_HEIGHT +
    DATES_GAP +
    DATES_BASELINE_OFFSET;
  return svg`
    <g
      class="node ${selected ? 'selected' : ''} ${enterClass(entering)} ${ghost ? 'ghost' : ''}"
      data-box-key=${box.key}
      style="transform: translate(${tx}px, ${ty}px)"
      @click=${on?.click}
      @contextmenu=${on?.contextmenu}
    >
      <rect class="box" x="0" y="0" width=${boxW} height=${boxH} rx="6" />
      ${
        photo === null
          ? silhouette(person.sex, cx, avatarCy, avatarR)
          : photoAvatar(photo, cx, avatarCy, avatarR)
      }
      <text class="name" x=${cx} y=${firstLineY}>
        ${lines.map(
          (line, i) =>
            svg`<tspan x=${cx} dy=${i === 0 ? 0 : NAME_LINE_HEIGHT}>${line}</tspan>`
        )}
      </text>
      <text class="dates" x=${cx} y=${datesY}>${crossed(dates)}</text>
      <rect class="hit" x="0" y="0" width=${boxW} height=${boxH} rx="6" />
    </g>
  `;
}

export const styles = css`
  .avatar-img {
    clip-path: circle(50%);
    image-rendering: -webkit-optimize-contrast;
  }
  ${silhouetteStyles}

  .node .box {
    fill: var(--card);
    stroke: var(--card-border);
    stroke-width: 1.5;
  }
  /* The Selected box. Root needs no mark, because the layout places Root. */
  .node.selected .box {
    stroke: var(--selected-card);
    stroke-width: 2;
  }
  .node .hit {
    fill: transparent;
    cursor: pointer;
  }

  .node .name {
    fill: var(--fg);
    font-size: 12px;
    font-weight: 500;
    text-anchor: middle;
    text-rendering: optimizeLegibility;
  }
  .node .dates {
    fill: var(--muted);
    font-size: 11px;
    text-anchor: middle;
    text-rendering: optimizeLegibility;
  }
  .node .dates .cross {
    font-size: 13px;
  }

  .edge {
    stroke: var(--line);
    stroke-width: 1.2;
    fill: none;
    vector-effect: non-scaling-stroke;
  }

  /* A change of Root snaps. Only nodes and edges that are new on the screen
     get the .enter class and fade in. Cards that stay across the snap stay
     in place (the Pin keeps the card of Root fixed). Existing cards must not
     fade in or out. The fade is only for new cards. */
  .node.enter,
  .edge.enter {
    animation: sl-enter var(--sl-enter-duration) var(--sl-enter-easing)
      var(--sl-enter-delay) both;
  }
  @keyframes sl-enter {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  /* The card slide and the edge cross-fade are Web Animations, which already
     stop under reduced motion. So this also removes the enter fade. */
  @media (prefers-reduced-motion: reduce) {
    .node.enter,
    .edge.enter {
      animation: none;
    }
  }

  /* Departing boxes and edges render again in a non-interactive ghost layer.
     It holds them at their last screen position and fades them out. So a
     relayout that drops items does not remove them suddenly. Under reduced
     motion, the controller skips the layer, and the items disappear. */
  .ghosts {
    pointer-events: none;
    animation: sl-leave var(--sl-leave-duration) var(--sl-leave-easing)
      var(--sl-leave-delay) both;
  }
  @keyframes sl-leave {
    from {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }
`;
