// Readers for the body of a request. Each reader gives the value, or null for a
// value that is not valid. The `read` functions of the operations share them.

import type { Box } from '@/common/types';

export type Fields = Record<string, unknown>;

// The fields of an object, or null for any other value.
export function fieldsOf(value: unknown): Fields | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : null;
}

// The id of a row: a whole number above 0.
export function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

export function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

// A string that is not empty, for example an Astia id or a label.
export function isName(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

// An integer, or null for no id.
export function isIdOrNull(value: unknown): value is number | null {
  return value === null || isInteger(value);
}

// An optional string. The result is the string, or null when the value is left
// out or null. Any other value gives undefined.
export function optionalString(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

// The four numbers of a Box, or null for any other value.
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
  return items.some((v) => v === null) ? null : (items as T[]);
}
