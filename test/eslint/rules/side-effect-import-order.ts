// The formatter sorts the imports of a file in groups. A side-effect import,
// such as "import './chart'", stops the sort. The order of side effects can
// matter, so the formatter does not move an import over it. An "@/" import or
// a package import after a side-effect import thus starts a second group. Put
// the side-effect imports after the "@/" imports and before the relative
// imports.

import { createRule } from '../source.ts';

export default createRule({
  name: 'side-effect-import-order',
  meta: {
    type: 'suggestion',
    docs: {
      description: 'No "@/" or package import comes after a side-effect import.'
    },
    messages: {
      late:
        'Put the "@/" and package imports before the side-effect imports. ' +
        'The formatter does not move an import over a side-effect import.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    let sideEffect = false;
    return {
      ImportDeclaration(node) {
        // "import {} from 'x'" has no names too, but it has no side effect.
        const bare = !context.sourceCode.getText(node).includes('{');
        if (node.specifiers.length === 0 && bare) sideEffect = true;
        else if (sideEffect && !node.source.value.startsWith('.')) {
          context.report({ node: node.source, messageId: 'late' });
        }
      }
    };
  }
});
