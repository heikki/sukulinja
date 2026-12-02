import type { ReactiveController, ReactiveControllerHost } from 'lit';

import { ApiError } from '@/client/dataset-api';

// A component that calls the app. Only one call runs at a time (`busy`).
// `refused` keeps the reason for the last refusal, in the words of the app. Any
// other error is a bug, and the controller throws it again.
export class Asking implements ReactiveController {
  private running = false;
  private words: string | null = null;

  constructor(private readonly host: ReactiveControllerHost) {
    host.addController(this);
  }

  get busy() {
    return this.running;
  }

  get refused() {
    return this.words;
  }

  // A refusal goes with the host. When the host shows again, it starts with no
  // refusal.
  hostDisconnected() {
    this.words = null;
  }

  // Runs `ask` unless a call runs. The result is true when it is done. It is
  // false after a refusal, or when another call was running.
  async run(ask: () => Promise<unknown>) {
    if (this.running) return false;
    this.running = true;
    this.words = null;
    this.host.requestUpdate();
    try {
      await ask();
      return true;
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      this.words = err.message;
      return false;
    } finally {
      this.running = false;
      this.host.requestUpdate();
    }
  }

  // Forgets the reason for the last refusal.
  forget() {
    if (this.words === null) return;
    this.words = null;
    this.host.requestUpdate();
  }
}
