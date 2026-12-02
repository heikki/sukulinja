import type { UrlView } from '@/client/state';

import type { Point } from './emit';

export interface ParsedView {
  rootId: number | null;
  // The person of the dock, when not Root.
  selectedId: number | null;
  pan: Point | null;
  zoom: number | null;
}

export interface Bounds {
  minZoom: number;
  maxZoom: number;
}

interface BuildView {
  rootId: number;
  // The URL has it only when it is not Root.
  selectedId?: number | null;
  pan: Point | null;
  zoom: number | null;
}

const ROOT_HASH_RE = /^#\/person\/(?<id>\d+)(?:\?(?<query>.*))?$/u;
const INT_RE = /^-?\d+$/u;
const FLOAT_RE = /^-?\d+(?:\.\d+)?$/u;
const EMPTY: ParsedView = {
  rootId: null,
  selectedId: null,
  pan: null,
  zoom: null
};

function clamp(n: number, lo: number, hi: number) {
  return n < lo ? lo : n > hi ? hi : n;
}

function parseZoom(
  raw: string | null,
  minZoom: number,
  maxZoom: number
): number | null {
  if (raw === null || !FLOAT_RE.test(raw)) return null;
  return clamp(parseFloat(raw), minZoom, maxZoom);
}

// Two decimals, without trailing zeros: 1 → "1", 1.5 → "1.5", 0.875 → "0.88".
function formatZoom(z: number): string {
  return z.toFixed(2).replace(/\.?0+$/u, '');
}

function parseId(raw: string | null) {
  return raw === null || !/^\d+$/u.test(raw) ? null : parseInt(raw, 10);
}

function parsePan(raw: string | null): Point | null {
  if (raw === null) return null;
  const parts = raw.split(',');
  if (parts.length !== 2) return null;
  const [xs, ys] = parts as [string, string];
  if (!INT_RE.test(xs) || !INT_RE.test(ys)) return null;
  return { x: parseInt(xs, 10), y: parseInt(ys, 10) };
}

function formatPan(p: Point): string {
  return `${Math.round(p.x)},${Math.round(p.y)}`;
}

export function parseHashView(hash: string, bounds: Bounds): ParsedView {
  const m = ROOT_HASH_RE.exec(hash);
  if (m === null) return { ...EMPTY };
  const rootId = parseInt(m.groups!.id!, 10);
  const params = new URLSearchParams(m.groups?.query ?? '');
  return {
    rootId,
    selectedId: parseId(params.get('sel')),
    pan: parsePan(params.get('pan')),
    zoom: parseZoom(params.get('zoom'), bounds.minZoom, bounds.maxZoom)
  };
}

// The string is built by hand (not with URLSearchParams), so the comma in
// `pan=x,y` of slice 03 stays as a comma. A comma in a hash query is correct
// for the RFC, and it is much easier to read than `%2C`.
export function buildHash(view: BuildView): string {
  const parts: string[] = [];
  const sel = view.selectedId ?? view.rootId;
  if (sel !== view.rootId) parts.push(`sel=${sel}`);
  if (view.pan !== null) parts.push(`pan=${formatPan(view.pan)}`);
  if (view.zoom !== null) parts.push(`zoom=${formatZoom(view.zoom)}`);
  return parts.length === 0
    ? `#/person/${view.rootId}`
    : `#/person/${view.rootId}?${parts.join('&')}`;
}

// Root and the Selected person from the URL.
export function urlView(parsed: ParsedView): UrlView {
  return {
    rootId: parsed.rootId,
    selectedId: parsed.selectedId,
    panned: parsed.pan !== null
  };
}
