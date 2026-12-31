import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import type { AppApi } from '@/client/common/data/dataset-api/app';
import { appApi } from '@/client/common/state';
import { valueOf } from '@/client/common/ui/event-target';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import type { SshyLoginStatus } from '@/shared/types';

import { knownOf } from './known';
import { secretRowStyles } from './secret-row-styles';

// The SSHY row of Settings. A member of SSHY signs in here, and then the app
// can show the church books that only SSHY has. The app tries the login at SSHY
// before it keeps it. The password goes to the credential store of the system
// and never shows again.
@customElement('sl-sshy-login')
class SshyLoginElement extends LitElement {
  static override styles = [
    focusRingStyles,
    secretRowStyles,
    css`
      form {
        display: grid;
        gap: 0.4rem;
      }
      /* The natural width of a field does not make the panel wider. */
      input {
        width: 0;
      }
      form > input {
        width: auto;
      }
    `
  ];

  @consume({ context: appApi }) private readonly app!: AppApi;

  private readonly asking = new Asking(this);

  @state() private status: SshyLoginStatus | null = null;
  @state() private user = '';
  @state() private password = '';

  override connectedCallback() {
    super.connectedCallback();
    this.status = knownOf(this.app).sshy ?? null;
    void this.ask(this.app.sshyLogin);
  }

  // Every request answers with the current status.
  private async ask(asked: () => Promise<SshyLoginStatus>) {
    await this.asking.run(async () => {
      const status = await asked();
      this.status = status;
      knownOf(this.app).sshy = status;
      this.password = '';
    });
  }

  private get complete() {
    return this.user.trim() !== '' && this.password !== '';
  }

  private readonly signIn = (e: Event) => {
    e.preventDefault();
    if (!this.complete) return;
    const { user, password } = this;
    void this.ask(async () => await this.app.setSshyLogin({ user, password }));
  };

  private renderError() {
    return this.asking.refused === null
      ? nothing
      : html`<span class="error">${this.asking.refused}</span>`;
  }

  private renderSignedIn(user: string) {
    return html`
      <div class="row">
        <span>Signed in as ${user}</span>
        <button
          ?disabled=${this.asking.busy}
          @click=${() => {
            void this.ask(this.app.removeSshyLogin);
          }}
        >
          Remove
        </button>
      </div>
      ${this.renderError()}
    `;
  }

  override render() {
    if (this.status === null) {
      return html`<span class="muted"
        >${this.asking.refused ?? 'Asking the app…'}</span
      >`;
    }
    if (this.status.user !== null) return this.renderSignedIn(this.status.user);
    return html`
      <form @submit=${this.signIn}>
        <input
          aria-label="SSHY username"
          placeholder="SSHY username"
          autocomplete="off"
          .value=${this.user}
          @input=${(e: Event) => {
            this.user = valueOf(e);
          }}
        />
        <div class="row">
          <input
            type="password"
            aria-label="SSHY password"
            placeholder="Password"
            autocomplete="off"
            .value=${this.password}
            @input=${(e: Event) => {
              this.password = valueOf(e);
            }}
          />
          <button type="submit" ?disabled=${this.asking.busy || !this.complete}>
            ${this.asking.busy ? 'Signing in…' : 'Sign in'}
          </button>
        </div>
      </form>
      <span class="muted hint"
        >Shows members' books that Astia hasn't digitized</span
      >
      ${this.renderError()}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-sshy-login': SshyLoginElement;
  }
}
