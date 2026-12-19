import { css } from 'lit';
import type { ReactiveController, ReactiveControllerHost } from 'lit';

// Names the corner popover that opened, so all others close.
const OPENED = 'corner-popover-open';

// The host of every corner popover on the page. So a press on the button of
// another popover goes to that button. Its click opens that popover. Through
// OPENED, it closes this popover at the same moment, not at the earlier press.
const hosts = new Set<HTMLElement>();

// Closes the open corner popover, as the open of the ⌘F search does. It drops
// the text in it, as a press outside does.
export function closeCornerPopovers() {
  window.dispatchEvent(new CustomEvent(OPENED, { detail: null }));
}

// Only one is open at a time. A press outside its host or Esc closes it. The
// popover sees the press before other elements can stop it, as in a corner
// panel. A
// press on the host of another corner popover waits for the open of that
// popover. `escape` can use Esc first for an open item inside it.
export class CornerPopover implements ReactiveController {
  private listening = false;
  private shown = false;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement,
    private readonly escape: () => void = () => {
      this.set(false);
    }
  ) {
    host.addController(this);
  }

  get open() {
    return this.shown;
  }

  set(open: boolean) {
    if (open === this.shown) return;
    this.shown = open;
    if (open) {
      window.dispatchEvent(new CustomEvent(OPENED, { detail: this.host }));
    }
    this.listen(open);
    this.host.requestUpdate();
  }

  hostConnected() {
    hosts.add(this.host);
    window.addEventListener(OPENED, this.onOpened);
  }

  hostDisconnected() {
    hosts.delete(this.host);
    window.removeEventListener(OPENED, this.onOpened);
    this.shown = false;
    this.listen(false);
  }

  private listen(on: boolean) {
    if (on === this.listening) return;
    this.listening = on;
    if (on) {
      document.addEventListener('pointerdown', this.onPointerDown, true);
      document.addEventListener('keydown', this.onKeyDown);
    } else {
      document.removeEventListener('pointerdown', this.onPointerDown, true);
      document.removeEventListener('keydown', this.onKeyDown);
    }
  }

  private readonly onOpened = (e: Event) => {
    if (!(e instanceof CustomEvent && e.detail === this.host)) this.set(false);
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    const path = e.composedPath();
    if (path.includes(this.host)) return;
    if (path.some((on) => on instanceof HTMLElement && hosts.has(on))) return;
    this.set(false);
  };

  // The popover is over everything else, also the Scan viewer. So only the
  // popover gets Esc. The popover gets it on the document and stops it before
  // the viewer gets it on the window. The popover marks it as handled. Else
  // WKWebView sends it to macOS, which beeps.
  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    this.escape();
  };
}

// It has the same right edge as the button. The host is positioned around the
// button.
export const popoverStyles = css`
  .popover {
    position: absolute;
    top: calc(100% + 0.6rem);
    right: 0;
    z-index: 20;
    padding: 1rem;
    background: var(--card);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: 0 8px 24px var(--shadow);
  }

  /* The arrow up to the button: a square turned 45° on the top edge, in
     the centre under the button. Only its two outer sides have the border,
     so it looks like a part of the outline of the popover. */
  .popover::before {
    content: '';
    position: absolute;
    top: -6px;
    right: calc(1rem - 5px);
    width: 10px;
    height: 10px;
    background: var(--card);
    border-top: 1px solid var(--border);
    border-left: 1px solid var(--border);
    transform: rotate(45deg);
  }
`;
