// The calls of the screens to the app outside a dataset, which all screens
// share (common/operations/app.ts). They are about the parishes of the install,
// the church books of a parish and their downloads, Storage, and the key of the
// assistant. The lifecycle adapter (lifecycle.ts) handles whole datasets.

import { APP_OPERATIONS } from '@/common/operations';
import type { AppOperations } from '@/common/operations';

import { clientOf } from './ask';
import type { ClientOf, FetchOptions } from './ask';

// One method for each operation, by its name.
export type AppApi = ClientOf<AppOperations>;

export function openAppApi({
  fetch: send = async (req) => await fetch(req),
  origin = ''
}: FetchOptions = {}): AppApi {
  return clientOf(APP_OPERATIONS, send, `${origin}/api`);
}
