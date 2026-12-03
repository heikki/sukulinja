// The registry copies the people. A Change in the new dataset tells their
// origin.

import type { NewChange } from '@/server/changes/changes';
import { Refusal } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { DATASET_OPERATIONS } from '@/shared/operations/datasets';
import { slugFromFilename } from '@/shared/slug';

import { copyRefused } from './copy';
import type { DatasetRegistry } from './registry';

interface CopyFrom {
  registry: DatasetRegistry;
  slug: string;
  tree: Parameters<typeof copyRefused>[0];
  changed: (slug: string, change: NewChange) => void;
}

export function copyOperations({
  registry,
  slug,
  tree,
  changed
}: CopyFrom): Handlers<typeof DATASET_OPERATIONS> {
  return {
    async copyToNewDataset({ name, personIds }) {
      const displayName = name.trim();
      const to = slugFromFilename(displayName);
      if (to === '') {
        throw new Refusal(400, 'The name needs a letter or a digit.');
      }
      if (registry.has(to)) {
        const taken = registry.info(to)?.displayName ?? displayName;
        throw new Refusal(409, `There's a dataset named ${taken} already.`);
      }
      const refused = copyRefused(tree, personIds);
      if (refused !== null) throw new Refusal(400, refused);
      const info = await registry.copy({
        from: slug,
        personIds,
        slug: to,
        displayName
      });
      changed(to, {
        on: null,
        what: {
          kind: 'new-dataset',
          copied: {
            from: registry.info(slug)?.displayName ?? slug,
            people: info.personCount
          }
        }
      });
      return info;
    }
  };
}
