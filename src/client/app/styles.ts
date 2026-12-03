import { css } from 'lit';

export const appStyles = css`
  /* A full-height column, so the chooser and empty screens can be in the
     centre while their content is short. */
  :host {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }
  /* There is no bar. Settings floats in the top-right corner, as on the
     chart (dataset-screen styles). The title of the window names the app. */
  sl-settings {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
  }
  /* The list fills the column, so that its content can be in the centre. */
  sl-dataset-list {
    display: flex;
    flex: 1;
    flex-direction: column;
  }
`;
