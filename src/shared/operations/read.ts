// Each reader gives the value, or null for a value that is not valid. The
// `read` functions of the operations share them.

import type { Box } from '@/shared/types';

export type Fields = Record<string, unknown>;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function fieldsOf(value: unknown): Fields | null {
  return isFields(value) ? value : null;
}

export function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

export function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function isName(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

export function isIdOrNull(value: unknown): value is number | null {
  return value === null || isInteger(value);
}

// The result is the string, or null when the value is left out or null. Any
// other value gives undefined.
export function optionalString(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

export function boxOf(value: unknown): Box | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const { left, top, width, height } = fields;
  if (typeof left !== 'number' || typeof top !== 'number') return null;
  if (typeof width !== 'number' || typeof height !== 'number') return null;
  return { left, top, width, height };
}

// Reads each item of a list. The result is null when the value is not a list,
// or when an item is not valid.
export function listOf<T>(value: unknown, read: (v: unknown) => T | null) {
  if (!Array.isArray(value)) return null;
  const items = value.map(read);
  return items.every((v): v is T => v !== null) ? items : null;
}
