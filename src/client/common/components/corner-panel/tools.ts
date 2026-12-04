import { css, html, nothing, svg } from 'lit';

export const TRASH_ICON = svg`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M6 7l1 13h10l1-13" /><path d="M9 7V4h6v3" /></svg>`;

// A small square button with an icon, for an action on one row. Its label is
// for screen readers, and its title shows on hover.
export function actButton(
  label: string,
  icon: unknown,
  run: () => void,
  {
    title = label,
    disabled = false,
    pressed = null,
    kind = '',
    onHint
  }: {
    title?: string;
    disabled?: boolean;
    pressed?: boolean | null;
    kind?: string;
    // Gets a call before its title shows, on hover or focus.
    onHint?: () => void;
  } = {}
) {
  return html`<button
    class="act ${kind}"
    aria-label=${label}
    aria-pressed=${pressed === null ? nothing : String(pressed)}
    title=${title}
    ?disabled=${disabled}
    @click=${run}
    @mouseenter=${onHint}
    @focus=${onHint}
  >
    ${icon}
  </button>`;
}

interface Mode {
  label: string;
  pressed: boolean;
  pick: () => void;
}

// Two or more buttons in one frame. One of them is pressed, and it chooses
// which rows the list shows.
export function modeSwitch(label: string, modes: Mode[], disabled = false) {
  return html`<div class="modes" role="group" aria-label=${label}>
    ${modes.map(
      (m) =>
        html`<button
          aria-pressed=${m.pressed ? 'true' : 'false'}
          ?disabled=${disabled}
          @click=${m.pick}
        >
          ${m.label}
        </button>`
    )}
  </div>`;
}

// The bar above a list in a tab of the corner panel: the mode switch, a filter
// field and the add button. Also the icon buttons of its rows. An icon button
// gets the colour of its action only on hover or focus. A removal has the
// danger colour, and every other action has the accent.
export const cornerToolStyles = css`
  .bar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0.35rem 0 0.85rem;
  }

  .bar input {
    flex: 1;
    min-width: 0;
    padding: 0.3rem 0.5rem;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    color: var(--fg);
    font: inherit;
    font-size: 0.85rem;
  }

  .modes {
    flex: none;
    display: flex;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  .modes button {
    padding: 0.2rem 0.65rem;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--muted);
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }

  .modes button[aria-pressed='true'] {
    background: var(--border);
    color: var(--fg);
  }

  button.add {
    flex: none;
    padding: 0.3rem 0.65rem;
    border: 1px solid var(--accent);
    border-radius: 6px;
    background: none;
    color: var(--accent);
    font-size: 0.85rem;
  }

  button.act {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.6rem;
    height: 1.6rem;
    padding: 0;
    vertical-align: middle;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: none;
    color: var(--fg);
    font-size: 0.8rem;
  }

  button.act[aria-pressed='true'] {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent);
  }

  button.act:hover,
  button.add:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  button.act.remove:is(:hover, :focus-visible) {
    border-color: var(--danger);
    color: var(--danger);
  }

  button.act:disabled {
    opacity: 0.35;
    cursor: default;
  }

  button.act:disabled:hover {
    border-color: var(--border);
    color: var(--fg);
  }
`;
