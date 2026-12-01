// What the screens ask the app outside any dataset, shared by them all
// (common/operations/app.ts): the install's parishes, a parish's church
// books and their downloads, Storage, and the assistant's key.
// The datasets as a whole are asked by the lifecycle adapter
// (lifecycle.ts).

import { APP_OPERATIONS } from '@/common/operations';
import type { AppOperations } from '@/common/operations';

import { clientOf } from './ask';
import type { ClientOf, FetchOptions } from './ask';

// One method for each of the operations, by its name.
export type AppApi = ClientOf<AppOperations>;

export function openAppApi({
  fetch: send = async (req) => await fetch(req),
  origin = ''
}: FetchOptions = {}): AppApi {
  return clientOf(APP_OPERATIONS, send, `${origin}/api`);
}
