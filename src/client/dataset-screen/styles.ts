import { css } from 'lit';

export const datasetScreenStyles = css`
  :host {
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

  /* The frame of a drop is over the corner too. */
  .drop-hint {
    z-index: 6;
  }

  .main {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  /* The collapsed dock shows the years after the name, with a wide gap. The
     rail text is vertical, so the gap is on the inline start. */
  .rail-years {
    margin-inline-start: 0.75em;
    font-weight: 400;
  }

  /* The browser draws the cross upright in vertical text. The rail turns the
     text around, so the cross is then upside down. It turns with the letters
     instead. */
  .rail-years .cross {
    font-size: 1.15em;
    text-orientation: sideways;
  }

  .chart-area {
    position: relative;
    flex: 1;
    display: flex;
    min-width: 0;
  }
`;
