import type { AppApi } from '@/client/common/data/dataset-api/app';
import { assistantOn } from '@/client/common/data/prefs/assistant-flag';
import type {
  AssistantKeyStatus,
  LinkBrowser,
  OffloadFolder,
  SshyLoginStatus,
  StorageStatus
} from '@/shared/types';

// The last answers of the app to the rows of Settings. They stay after the
// popover closes. So each open draws the rows at their last state and full
// size, while the rows ask again in the background. Each is unset until its
// first answer.
interface Known {
  storage?: StorageStatus;
  folder?: OffloadFolder | null;
  key?: AssistantKeyStatus;
  sshy?: SshyLoginStatus;
  browser?: LinkBrowser;
}

const known = new WeakMap<AppApi, Known>();

export function knownOf(app: AppApi): Known {
  let k = known.get(app);
  if (k === undefined) {
    k = {};
    known.set(app, k);
  }
  return k;
}

// Keeps an early answer, if the app gives one. The row shows a refusal when it
// asks.
function keep<T>(asked: Promise<T>, set: (value: T) => void) {
  void asked.then(set).catch(() => undefined);
}

// Asks for the rows of Settings when the page opens. So the first open of the
// popover can show them. It asks for the key only while the Assistant is on,
// because its row draws only then. An earlier answer from a row stays.
export function preloadSettings(app: AppApi) {
  const k = knownOf(app);
  keep(app.storage(), (s) => {
    k.storage ??= s;
  });
  keep(app.offloadFolder(), (f) => {
    if (k.folder === undefined) k.folder = f;
  });
  keep(app.linkBrowser(), (b) => {
    k.browser ??= b;
  });
  keep(app.sshyLogin(), (s) => {
    k.sshy ??= s;
  });
  if (assistantOn.get()) {
    keep(app.assistantKey(), (s) => {
      k.key ??= s;
    });
  }
}
