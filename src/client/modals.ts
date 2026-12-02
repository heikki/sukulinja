import type { ReactiveController, ReactiveControllerHost } from 'lit';

// Every open modal over the window. A shortcut for the view under them, such as
// the ⌘F search, waits until they are gone.
const up = new Set<Modal>();

export function modalUp() {
  return up.size > 0;
}

// Marks `host` as a modal while `shown`. By default, this is while it is on the
// page.
export function markModal(
  host: ReactiveControllerHost,
  shown: () => boolean = () => true
) {
  host.addController(new Modal(shown));
}

class Modal implements ReactiveController {
  // An update can still come after the host is gone, for example after a load.
  // That update must not add it back.
  private connected = false;

  constructor(private readonly shown: () => boolean) {}

  hostConnected() {
    this.connected = true;
    this.hostUpdated();
  }

  hostUpdated() {
    if (this.connected && this.shown()) up.add(this);
    else up.delete(this);
  }

  hostDisconnected() {
    this.connected = false;
    up.delete(this);
  }
}
