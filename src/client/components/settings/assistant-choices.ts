import { SignalWatcher } from '@lit-labs/signals';
import { css, html, LitElement } from 'lit';
import { customElement } from 'lit/decorators.js';

import {
  answerStyle,
  assistantModel,
  includeLiving,
  setAnswerStyle,
  setAssistantModel,
  setIncludeLiving,
  setVisionModel,
  visionModel
} from '@/client/assistant-choices';
import { ANSWER_STYLES, CLAUDE_MODELS } from '@/common/assistant-choices';
import { priceWords } from '@/common/claude-prices';

import { OFF_ON, rowStyles, segmented } from './segmented';

const MODELS = CLAUDE_MODELS.map((m) => ({ value: m.id, label: m.label }));
const STYLES = ANSWER_STYLES.map((s) => ({ value: s.id, label: s.label }));

// The text under the choice that tells if Claude gets people who can be living.
function livingWords(on: boolean) {
  return on ? 'Sent to Anthropic too' : 'Left out, unless selected';
}

// The rows of Settings for the Assistant when it is on. They choose the Claude
// model for answers, with its cost, and the length of the answers. They choose
// if people who can be living go to Claude, and the Claude model for Vision
// Match of the scans (assistant-choices.ts). The rows join the Settings grid as
// its own rows.
@customElement('sl-assistant-choices')
class AssistantChoicesElement extends SignalWatcher(LitElement) {
  static override styles = [
    rowStyles,
    css`
      :host {
        display: contents;
      }
    `
  ];

  // eslint-disable-next-line @typescript-eslint/class-methods-use-this -- Lit's render hook
  override render() {
    const model = assistantModel.get();
    return html`
      <span class="label">Model</span>
      ${segmented('Model', MODELS, model, setAssistantModel)}
      <span></span>
      <span class="hint">${priceWords(model)}</span>
      <span class="label">Style</span>
      ${segmented('Style', STYLES, answerStyle.get(), setAnswerStyle)}
      <span class="label">Living people</span>
      ${segmented('Living people', OFF_ON, includeLiving.get(), setIncludeLiving)}
      <span></span>
      <span class="hint">${livingWords(includeLiving.get())}</span>
      <span class="label">Vision Match</span>
      ${segmented('Vision Match', MODELS, visionModel.get(), setVisionModel)}
      <span></span>
      <span class="hint">${priceWords(visionModel.get())}</span>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-assistant-choices': AssistantChoicesElement;
  }
}
