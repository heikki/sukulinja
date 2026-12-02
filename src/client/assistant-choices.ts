// The choices in Settings for the assistant: its model, its answer style, and
// the choice to send the living to it. Also the model that Vision Match reads
// the scans with (ADR-0029). Each is in a cookie, for the reason in
// appearance.ts.

import { signal } from '@lit-labs/signals';

import {
  DEFAULT_MODEL,
  DEFAULT_STYLE,
  isAnswerStyle,
  isClaudeModel
} from '@/common/assistant-choices';
import type { AnswerStyle, ClaudeModel } from '@/common/assistant-choices';

const MODEL_COOKIE = 'sl-assistant-model';
const STYLE_COOKIE = 'sl-assistant-style';
const LIVING_COOKIE = 'sl-assistant-living';
const VISION_COOKIE = 'sl-vision-model';
const YEAR_S = 365 * 24 * 60 * 60;

function cookie(name: string) {
  const prefix = `${name}=`;
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith(prefix))
    ?.slice(prefix.length);
}

function keep(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=${YEAR_S}; samesite=lax`;
}

function storedModel(name: string) {
  const value = cookie(name);
  return isClaudeModel(value) ? value : DEFAULT_MODEL;
}

function storedStyle() {
  const value = cookie(STYLE_COOKIE);
  return isAnswerStyle(value) ? value : DEFAULT_STYLE;
}

export const assistantModel = signal<ClaudeModel>(storedModel(MODEL_COOKIE));
export const visionModel = signal<ClaudeModel>(storedModel(VISION_COOKIE));
// Off unless the user turned it on.
export const includeLiving = signal(cookie(LIVING_COOKIE) === 'on');
export const answerStyle = signal<AnswerStyle>(storedStyle());

export function setAssistantModel(model: ClaudeModel) {
  keep(MODEL_COOKIE, model);
  assistantModel.set(model);
}

export function setVisionModel(model: ClaudeModel) {
  keep(VISION_COOKIE, model);
  visionModel.set(model);
}

export function setAnswerStyle(style: AnswerStyle) {
  keep(STYLE_COOKIE, style);
  answerStyle.set(style);
}

export function setIncludeLiving(on: boolean) {
  keep(LIVING_COOKIE, on ? 'on' : 'off');
  includeLiving.set(on);
}
