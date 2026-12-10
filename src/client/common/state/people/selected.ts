import { computed, signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type {
  BoxAt,
  ConversionTarget,
  DatasetApi,
  EntryPlacing
} from '@/client/common/data/dataset-api';
import type { Readable } from '@/client/common/state/store';
import type {
  CitationLinks,
  LinkResolution,
  PersonDetails
} from '@/shared/types';

import { groupSources } from './sources';
import type { SourceGroup } from './sources';

// All show together after all of them come.
export interface Selected {
  id: Readable<number | null>;
  // The details of the last person stay until the details of the new person
  // come with their Links, or until `grace` ends. So the panel changes one
  // time, not with each Link in the stream.
  details: Readable<PersonDetails | null>;
  error: Readable<string | null>;
  // By citation id.
  links: Readable<Map<number, LinkResolution>>;
  pending: Readable<boolean>;
  sources: Readable<SourceGroup[]>;
  // For the current Selected person, it resolves after their data comes.
  select: (id: number) => Promise<void>;
  // Saves a Conversion and gives the new Links of the reference. With `entry`,
  // the Entry also gets the data of the Entry pane. It throws ApiError for a
  // refusal.
  convert: (
    citationId: number,
    at: ConversionTarget,
    entry?: EntryPlacing
  ) => Promise<CitationLinks>;
  discard: (citationId: number, at: BoxAt) => Promise<CitationLinks>;
  // Deletes one of their Citations and reads their details again. It throws
  // ApiError for a refusal.
  uncite: (citationId: number) => Promise<void>;
  // Writes the text of one of their Citations and reads their details again. It
  // throws ApiError for a refusal.
  retext: (citationId: number, text: string | null) => Promise<void>;
  // It resolves after the Links come.
  relink: () => Promise<void>;
  // The shown data stays until the new data comes. The result is the new
  // details, or null when none came.
  refresh: () => Promise<PersonDetails | null>;
}

// The grace time. It is long enough for Links that the server resolved before.
// Links that need a request to Astia come together after it.
const GRACE_MS = 250;

export function openSelected(
  api: DatasetApi,
  { grace = GRACE_MS }: { grace?: number } = {}
): Selected {
  const id = signal<number | null>(null);
  const details = signal<PersonDetails | null>(null);
  const error = signal<string | null>(null);
  const links = signal(new Map<number, LinkResolution>());
  const pending = signal(false);
  const sources = computed(() => {
    const d = details.get();
    return d === null
      ? []
      : groupSources(d.citations, links.get(), pending.get());
  });

  // Each new request aborts the last.
  let detailsAbort: AbortController | null = null;
  let linksAbort: AbortController | null = null;

  function setLinks(line: CitationLinks) {
    const { citationId, ...resolution } = line;
    links.set(new Map(links.get()).set(citationId, resolution));
  }

  // One stream at a time. The state gathers its Links and shows all of them at
  // the end of the stream. So a source does not change its name or move under
  // another archive with each Link. With `arrived`, the details of the new
  // person, the Links that came before `grace` show with the details, and the
  // others are pending. Without it, the known Links stay until the new Links
  // come.
  async function loadLinks(person: number, arrived: PersonDetails | null) {
    linksAbort?.abort();
    const abort = new AbortController();
    linksAbort = abort;
    const gathered = new Map<number, LinkResolution>();
    let shown = arrived === null;
    function show() {
      if (shown || abort.signal.aborted) return;
      shown = true;
      details.set(arrived);
      error.set(null);
      links.set(new Map(gathered));
      pending.set(true);
    }
    if (shown) pending.set(true);
    const timer = shown ? undefined : setTimeout(show, grace);
    try {
      for await (const line of api.personLinks(
        { personId: person },
        abort.signal
      )) {
        const { citationId, ...resolution } = line;
        gathered.set(citationId, resolution);
      }
    } catch (err) {
      // Unresolved references show as unavailable after the pending state
      // clears.
      if (!abort.signal.aborted && !(err instanceof ApiError)) throw err;
    } finally {
      clearTimeout(timer);
      if (!abort.signal.aborted) {
        show();
        links.set(new Map([...links.get(), ...gathered]));
        pending.set(false);
      }
    }
  }

  let loading: Promise<void> = Promise.resolve();

  async function select(next: number) {
    if (next === id.get()) {
      await loading;
      return;
    }
    loading = load(next);
    await loading;
  }

  async function load(next: number) {
    id.set(next);
    detailsAbort?.abort();
    linksAbort?.abort();
    const abort = new AbortController();
    detailsAbort = abort;
    const arrived = await api
      .person({ personId: next }, abort.signal)
      .catch((err: unknown) => {
        if (abort.signal.aborted) return null;
        if (!(err instanceof ApiError)) throw err;
        error.set(err.message);
        return null;
      });
    if (arrived !== null) await loadLinks(next, arrived);
  }

  // A Page pin can also move the other references of the person in the Volume.
  // A removed Record pin can move their references that cite the record. So
  // their Links reload. A Conversion changes the reference to a Citation of its
  // Image (ADR-0016), so their details also reload.
  async function settled(saving: Promise<CitationLinks>) {
    const resolved = await saving;
    setLinks(resolved);
    void refresh();
    return resolved;
  }

  // With `entry`, the operation names the details of the person, so they read
  // again (ADR-0042).
  async function convert(
    citationId: number,
    at: ConversionTarget,
    entry?: EntryPlacing
  ) {
    if (entry === undefined) {
      return await settled(api.convert({ citationId, at }));
    }
    const resolved = await api.placeEntry({ citationId, at, entry });
    setLinks(resolved);
    return resolved;
  }

  async function discard(citationId: number, at: BoxAt) {
    return await settled(api.discard({ citationId, at }));
  }

  async function uncite(citationId: number) {
    await api.uncite({ citationId });
    void refresh();
  }

  async function retext(citationId: number, text: string | null) {
    await api.retext({ citationId, text });
    await refresh();
  }

  async function refresh() {
    const person = id.get();
    if (person === null) return null;
    detailsAbort?.abort();
    const abort = new AbortController();
    detailsAbort = abort;
    const arrived = await api
      .person({ personId: person }, abort.signal)
      .catch((err: unknown) => {
        if (abort.signal.aborted || err instanceof ApiError) return null;
        throw err;
      });
    if (arrived === null) return null;
    await loadLinks(person, arrived);
    return arrived;
  }

  async function relink() {
    const person = id.get();
    if (person !== null) await loadLinks(person, null);
  }

  return {
    id,
    details,
    error,
    links,
    pending,
    sources,
    select,
    convert,
    discard,
    uncite,
    retext,
    relink,
    refresh
  };
}
