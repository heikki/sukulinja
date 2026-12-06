import { ASSISTANT_OPERATIONS } from './assistant';
import { BOOK_OPERATIONS } from './books';
import { CHANGE_OPERATIONS } from './changes';
import { CITATION_OPERATIONS } from './citations';
import { DATASET_OPERATIONS } from './datasets';
import { FACT_OPERATIONS } from './facts';
import { NOTE_OPERATIONS } from './notes';
import { PHOTO_OPERATIONS } from './photos';
import { REMINDER_OPERATIONS } from './reminders';
import { SYNC_OPERATIONS } from './sync';
import { TREE_OPERATIONS } from './tree';

export const OPERATIONS = {
  ...TREE_OPERATIONS,
  ...FACT_OPERATIONS,
  ...NOTE_OPERATIONS,
  ...CITATION_OPERATIONS,
  ...BOOK_OPERATIONS,
  ...PHOTO_OPERATIONS,
  ...REMINDER_OPERATIONS,
  ...CHANGE_OPERATIONS,
  ...DATASET_OPERATIONS,
  ...SYNC_OPERATIONS,
  ...ASSISTANT_OPERATIONS
};

export type Operations = typeof OPERATIONS;
export type OperationName = keyof Operations;

export type { BoxAt, ConversionTarget } from './citations';
export type {
  EntryAsked,
  EntryAt,
  EntryEdit,
  EntryLines,
  EntryPlacing,
  EntryTarget
} from './entries';
export { APP_OPERATIONS } from './app';
export type { AppOperations } from './app';
export type {
  AnyOperation,
  InputOf,
  Nothing,
  OutputOf,
  Shown
} from './operation';
