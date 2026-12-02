import { css } from 'lit';

import { styles as rendererStyles } from './renderer';

export const treeViewStyles = css`
  :host {
    /* The default timing of the Enter and Leave fades. The element replaces
       these on .canvas for the active Schedule, and they cascade into the
       svg. The Move timing is in JS (Web Animations), so it has no variables
       here. */
    --sl-enter-delay: 0ms;
    --sl-enter-duration: 200ms;
    --sl-enter-easing: ease-out;
    --sl-leave-delay: 0ms;
    --sl-leave-duration: 200ms;
    --sl-leave-easing: ease-in;
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100vh;
  }

  /* There is no bar above the chart. Search and Settings float in its
     top-right corner. So the chart and the details panel use the height of
     the window. */
  .corner {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    z-index: 5;
    display: flex;
    gap: 0.75rem;
  }

  /* The chart, and the details panel of the Selected person next to it. */
  .main {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  /* The chart, with the Scan viewer over it when open. */
  .chart-area {
    position: relative;
    flex: 1;
    display: flex;
    min-width: 0;
  }

  .canvas {
    flex: 1;
    overflow: hidden;
    background: var(--bg);
    position: relative;
    cursor: grab;
    touch-action: none;
    -webkit-user-select: none;
  }

  .canvas.dragging {
    cursor: grabbing;
  }

  .pan {
    position: absolute;
    top: 0;
    left: 0;
    /* The scale is around the top-left of the SVG, so the math of the
       viewport transform (screen = pan + scale * local) is correct. */
    transform-origin: 0 0;
    will-change: transform;
  }

  /* The viewBox and width change to the new extents at the commit of a
     relayout. But cards slide in from their old positions during the move.
     So there is no clip to the new box, which can be smaller, during the
     slide. .canvas still limits the view. */
  .pan svg {
    overflow: visible;
  }

  /* Departing items fade in a layer with the size of the canvas, under the
     chart. The SVG of the chart changes to the new extents, which can be
     much smaller. WebKit clips the overflow. */
  .ghost-layer {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }

  .empty {
    padding: 2rem;
    color: var(--muted);
    text-align: center;
  }

  ${rendererStyles}
`;
