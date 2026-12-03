import { css } from 'lit';

// Focus rings show after the keyboard moves the focus with Tab. They go when
// the user uses the pointer. Keys that act on the view, such as the arrows of
// the Scan viewer, never show a ring. Each component with controls uses
// `focusRingStyles`. The rings of the document come from styles.css.
export const focusRingStyles = css`
  :focus-visible {
    outline: var(--focus-ring);
    outline-offset: 2px;
  }
`;

export function trackFocusRings() {
  const root = document.documentElement;
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Tab') root.toggleAttribute('data-focus-rings', true);
    },
    true
  );
  window.addEventListener(
    'pointerdown',
    () => {
      root.toggleAttribute('data-focus-rings', false);
    },
    true
  );
}
