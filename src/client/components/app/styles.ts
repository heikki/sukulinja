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
     chart (tree-view styles). The title of the window names the app. */
  sl-settings {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
  }
  .center {
    width: 100%;
    max-width: 32rem;
    box-sizing: border-box;
    margin: auto;
    padding: 1.5rem 1.5rem calc(1.5rem + 20vh);
    text-align: center;
  }
  .center h2 {
    margin: 0 0 0.5rem;
    font-size: 1.3rem;
  }
  .center p {
    color: var(--muted);
    margin: 0 0 1.5rem;
  }
  /* Padding, not margin, gives the space. Auto margins centre the list and
     become zero when the list is taller than the window. The extra bottom
     padding moves it above the true centre, where it looks centred. */
  .page {
    width: 100%;
    max-width: 32rem;
    box-sizing: border-box;
    margin: auto;
    padding: 3rem 1.5rem calc(3rem + 20vh);
  }
  .page-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }
  .page-head h2 {
    margin: 0;
    font-size: 1.3rem;
    letter-spacing: -0.01em;
  }
  .import-actions {
    display: flex;
    justify-content: center;
    gap: 0.5rem;
  }
  ul.chooser {
    list-style: none;
    padding: 0;
    margin: 0;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--card);
    overflow: hidden;
  }
  /* The buttons stay on one line. When there is no room next to the name,
     they go under it together. */
  ul.chooser li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
  }
  ul.chooser .row-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-left: auto;
    padding: 0.4rem 0.6rem 0.4rem 1rem;
  }
  ul.chooser .row-actions button {
    margin: 0;
    white-space: nowrap;
  }
  ul.chooser li + li {
    border-top: 1px solid var(--border);
  }
  ul.chooser li:hover {
    background: color-mix(in srgb, var(--accent) 8%, var(--card));
  }
  ul.chooser a,
  ul.chooser .outdated {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    flex: 1 1 10rem;
    min-width: 0;
    padding: 0.8rem 1rem;
    color: var(--fg);
    text-decoration: none;
  }
  ul.chooser .name {
    font-weight: 600;
  }
  ul.chooser .outdated {
    color: var(--muted);
  }
  .export-note {
    margin: 0 0 0.8rem;
    color: var(--muted);
    font-size: 0.9rem;
    overflow-wrap: anywhere;
  }
  .muted {
    color: var(--muted);
    font-size: 0.85em;
  }
  button.import {
    padding: 0.4rem 0.85rem;
    background: var(--card);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 6px;
    font: inherit;
    font-size: 0.9rem;
    cursor: pointer;
  }
  button.import:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }
  button.import:disabled {
    opacity: 0.6;
    cursor: default;
  }
  button.icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    padding: 0;
    background: none;
    color: var(--muted);
    border: 1px solid transparent;
    border-radius: 6px;
    cursor: pointer;
  }
  button.icon svg {
    width: 1rem;
    height: 1rem;
  }
  button.icon:hover,
  button.icon[aria-expanded='true'] {
    color: var(--accent);
    border-color: var(--accent);
  }
  button.delete {
    margin-right: 0.6rem;
  }
  button.delete:hover {
    color: var(--danger);
    border-color: var(--danger);
  }
  .dialog .muted {
    color: var(--muted);
  }
  .error {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    margin: 0 0 1rem;
    padding: 0.65rem 0.85rem;
    background: color-mix(in srgb, var(--danger) 10%, var(--card));
    border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--card));
    border-radius: 8px;
    font-size: 0.85rem;
  }
  .error strong {
    color: var(--danger);
    font-weight: 600;
  }
  .center .error {
    margin: 1.25rem 0 0;
    text-align: left;
  }
  .error .message {
    max-height: 6.5rem;
    overflow-y: auto;
    overflow-wrap: anywhere;
    color: var(--fg);
    -webkit-user-select: text;
  }
  .dialog .field {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin: 0.3rem 0 1.2rem;
    font-weight: 500;
    color: var(--muted);
  }
  .dialog .field input {
    -webkit-user-select: text;
    padding: 0.4rem 0.6rem;
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 6px;
    font: inherit;
    font-weight: 400;
  }
  .dialog .field input:focus {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 25%, transparent);
  }
  .dialog .hint {
    font-weight: 400;
  }
  .dialog .hint strong {
    color: var(--fg);
  }
  .import-dialog {
    max-width: 32rem;
  }
  /* Names the picked file. An ellipsis keeps a long name on one line. */
  .import-dialog h2 {
    margin-bottom: 1.25rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* One line, so the dialog keeps its height while progress messages come. */
  .import-dialog .status {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    font-size: 0.85rem;
  }
  .import-dialog .actions {
    margin-top: 1.5rem;
  }
`;
