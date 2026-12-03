// The choices in Settings for the assistant: its model, its answer style, and
// the choice to send the living to it. Also the model that Vision Match reads
// the scans with (ADR-0029). A cookie keeps each
// (cookie.ts).

import { signal } from '@lit-labs/signals';

import {
  DEFAULT_MODEL,
  DEFAULT_STYLE,
  isAnswerStyle,
  isClaudeModel
} from '@/shared/assistant-choices';
import type { AnswerStyle, ClaudeModel } from '@/shared/assistant-choices';

import { keepCookie, readCookie } from './cookie';

const MODEL_COOKIE = 'sl-assistant-model';
const STYLE_COOKIE = 'sl-assistant-style';
const LIVING_COOKIE = 'sl-assistant-living';
const VISION_COOKIE = 'sl-vision-model';

function storedModel(name: string) {
  const value = readCookie(name);
  return isClaudeModel(value) ? value : DEFAULT_MODEL;
}

function storedStyle() {
  const value = readCookie(STYLE_COOKIE);
  return isAnswerStyle(value) ? value : DEFAULT_STYLE;
}

export const assistantModel = signal<ClaudeModel>(storedModel(MODEL_COOKIE));
export const visionModel = signal<ClaudeModel>(storedModel(VISION_COOKIE));
// Off unless the user turned it on.
export const includeLiving = signal(readCookie(LIVING_COOKIE) === 'on');
export const answerStyle = signal<AnswerStyle>(storedStyle());

export function setAssistantModel(model: ClaudeModel) {
  keepCookie(MODEL_COOKIE, model);
  assistantModel.set(model);
}

export function setVisionModel(model: ClaudeModel) {
  keepCookie(VISION_COOKIE, model);
  visionModel.set(model);
}

export function setAnswerStyle(style: AnswerStyle) {
  keepCookie(STYLE_COOKIE, style);
  answerStyle.set(style);
}

export function setIncludeLiving(on: boolean) {
  keepCookie(LIVING_COOKIE, on ? 'on' : 'off');
  includeLiving.set(on);
}
