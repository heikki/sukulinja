// This plugin holds the project rules on where code goes. The rules also say
// how files import each other. Each rule checks one file, so the editor shows
// each problem. test/folder-cycles.test.ts checks the cycles, because that
// check needs all the files.

import clientParts from './rules/client-parts';
import clientServerApart from './rules/client-server-apart';
import contextEntryPoint from './rules/context-entry-point';
import noParentImport from './rules/no-parent-import';
import relativeImportDown from './rules/relative-import-down';
import sideEffectImportOrder from './rules/side-effect-import-order';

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
