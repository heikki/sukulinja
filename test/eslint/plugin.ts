// This plugin holds the project rules on where code goes. The rules also say
// how files import each other. Each rule checks one file, so the editor shows
// each problem. test/folder-cycles.test.ts checks the cycles, because that
// check needs all the files.

import clientParts from './client-parts.ts';
import clientServerApart from './client-server-apart.ts';
import contextEntryPoint from './context-entry-point.ts';
import noParentImport from './no-parent-import.ts';
import relativeImportDown from './relative-import-down.ts';
import sideEffectImportOrder from './side-effect-import-order.ts';

export default {
  meta: { name: 'sukulinja' },
  rules: {
    'client-parts': clientParts,
    'client-server-apart': clientServerApart,
    'context-entry-point': contextEntryPoint,
    'no-parent-import': noParentImport,
    'relative-import-down': relativeImportDown,
    'side-effect-import-order': sideEffectImportOrder
  }
};
