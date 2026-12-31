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
import { OFF_ON, rowStyles, segmented } from './segmented';

// The SSHY rows of Settings: a switch, and the login of a member when it is on.
// After the sign-in, the app can show the church books that only SSHY has. The
// app tries the login at SSHY before it keeps it. The password goes to the
// credential store of the system and never shows again. It stays there while
// the switch is off. The rows join the Settings grid as its own rows.
@customElement('sl-sshy-login')
class SshyLoginElement extends LitElement {
  static override styles = [
    focusRingStyles,
    secretRowStyles,
    rowStyles,
    css`
      :host {
        display: contents;
      }
      /* The switch is not a text link. */
      .segmented button:hover {
        text-decoration: none;
      }
      .login {
        display: grid;
        gap: 0.4rem;
        font-size: 0.85rem;
      }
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
    const { status } = this;
    if (status === null) {
      return html`<span class="label">SSHY</span
        ><span class="label"
          >${this.asking.refused ?? 'Asking the app…'}</span
        >`;
    }
    return html`
      <span class="label">SSHY</span>
      ${segmented(
        'SSHY',
        OFF_ON,
        status.on,
        (on) => {
          void this.ask(async () => await this.app.turnSshy({ on }));
        },
        this.asking.busy
      )}
      ${
        status.on
          ? html`<span></span>
              <div class="login">${this.renderLogin(status.user)}</div>`
          : this.renderRefusedSwitch()
      }
    `;
  }

  private renderRefusedSwitch() {
    return this.asking.refused === null
      ? nothing
      : html`<span></span>
          <div class="login">${this.renderError()}</div>`;
  }

  private renderLogin(user: string | null) {
    if (user !== null) return this.renderSignedIn(user);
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
      <span class="muted wraps"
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
