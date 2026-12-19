// The routes for whole datasets. Each route is a verb of the registry:
//
// - GET /datasets lists them.
// - POST /datasets starts a new dataset with its first person, from `{ name,
//   given, surname, sex }`.
// - DELETE /datasets/<slug> deletes a dataset.
// - POST …/export saves its GEDZIP.
// - POST …/duplicate copies it whole under the new `{ name }`.
// - POST …/rename gives it the new `{ name }`.
//
// POST /import streams the import as newline-delimited ImportEvents: log lines,
// then done or error. The server sends the headers before the import runs. So a
// failure comes as an error event, not as an HTTP status. An import only makes
// a new dataset, because a person edits the tree in the app (ADR-0021). An
// import under a used name answers 409.
//
// A verb that the app refuses in words answers 404 or 409. Any other error is a
// bug, and the function throws it again.

import type { NewChange } from '@/server/changes/changes';
import { OutdatedDatasetError } from '@/server/common/database/db';
import { refusedName } from '@/server/persons/names';
import { slugFromFilename, withoutExtension } from '@/shared/slug';
import type { ImportEvent, Sex } from '@/shared/types';

import { DatasetExists, DatasetNotFound } from './registry';
import type { DatasetRegistry } from './registry';

const DATASET_RE =
  /^\/datasets\/(?<slug>[a-z0-9][a-z0-9_-]*)(?<verb>\/(?:export|duplicate|rename))?$/u;

function refused(err: unknown) {
  if (err instanceof DatasetNotFound) {
    return new Response(err.message, { status: 404 });
  }
  // Another request took the name after the check of the route.
  if (err instanceof DatasetExists) {
    return new Response(`There's a dataset named ${err.taken} already.`, {
      status: 409
    });
  }
  if (err instanceof OutdatedDatasetError) {
    return new Response(`This dataset was ${err.message}.`, { status: 409 });
  }
  throw err;
}

function notAllowed() {
  return new Response('method not allowed', { status: 405 });
}

async function importSource(file: File) {
  if (/\.gdz$/iu.test(file.name)) return { gedzip: await file.bytes() };
  if (/\.ged(?:com)?$/iu.test(file.name)) return { gedcom: await file.text() };
  return null;
}

async function readUpload(req: Request) {
  const form = await req.formData().catch(() => null);
  if (form === null) return 'expected multipart/form-data';
  const file = form.get('file');
  if (!(file instanceof File)) return 'missing file field';
  const nameField = form.get('name');
  const rawName =
    typeof nameField === 'string' && nameField.trim() !== ''
      ? nameField.trim()
      : file.name;
  const slug = slugFromFilename(rawName);
  if (slug === '') return 'The name needs a letter or a digit.';
  const source = await importSource(file);
  if (source === null) return 'expected a .ged, .gedcom or .gdz file';
  // The readable name keeps its accents and case for display. The slug comes
  // from it.
  return {
    source,
    displayName: withoutExtension(rawName).trim(),
    slug,
    sourceFilename: file.name
  };
}

// Reads `{ name, given, surname, sex }`, each a string, as a new dataset and
// its first person. Else the result is the reason in words.
async function readNew(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return 'expected JSON';
  const fields: Record<string, unknown> = { ...body };
  const { name, given, surname, sex } = fields;
  if (
    typeof name !== 'string' ||
    typeof given !== 'string' ||
    typeof surname !== 'string' ||
    typeof sex !== 'string'
  ) {
    return 'expected { name, given, surname, sex }';
  }
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- refusedName refuses a wrong sex
  const first = { given, surname, sex: sex as Sex };
  const displayName = name.trim();
  const slug = slugFromFilename(displayName);
  if (slug === '') return 'The name needs a letter or a digit.';
  return refusedName(first)?.rejected ?? { slug, displayName, first };
}

// Reads `{ name }` as the name of a dataset and its slug. Else the result is
// the reason in words.
async function readName(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  const name =
    typeof body === 'object' && body !== null && 'name' in body
      ? body.name
      : undefined;
  if (typeof name !== 'string') return 'expected { name }';
  const displayName = name.trim();
  const slug = slugFromFilename(displayName);
  if (slug === '') return 'The name needs a letter or a digit.';
  return { slug, displayName };
}

type Upload = Exclude<Awaited<ReturnType<typeof readUpload>>, string>;

interface LifecycleOptions {
  // By default, it is the Downloads folder of the user.
  exportDir?: string;
  changed?: (slug: string, change: NewChange) => void;
}

export function lifecycleRoutes(
  registry: DatasetRegistry,
  { exportDir, changed = () => undefined }: LifecycleOptions = {}
) {
  function handleImport(upload: Upload) {
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const enc = new TextEncoder();
        function send(event: ImportEvent) {
          controller.enqueue(enc.encode(`${JSON.stringify(event)}\n`));
        }
        try {
          const outcome = await registry.import({
            ...upload,
            log: (message) => {
              send({ type: 'log', message });
            }
          });
          changed(upload.slug, {
            on: null,
            what: {
              kind: 'import',
              file: upload.sourceFilename
            }
          });
          send({ type: 'done', info: outcome.info });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'import failed';
          send({ type: 'error', message });
        } finally {
          controller.close();
        }
      }
    });
    return new Response(stream, {
      headers: { 'content-type': 'application/x-ndjson' }
    });
  }

  async function routeImport(req: Request, pathname: string) {
    if (pathname !== '/import') return null;
    if (req.method !== 'POST') return notAllowed();
    const upload = await readUpload(req);
    if (typeof upload === 'string') {
      return new Response(upload, { status: 400 });
    }
    if (registry.has(upload.slug)) {
      return new Response(new DatasetExists(upload.displayName).message, {
        status: 409
      });
    }
    return handleImport(upload);
  }

  async function handleCreate(req: Request) {
    const read = await readNew(req);
    if (typeof read === 'string') return new Response(read, { status: 400 });
    if (registry.has(read.slug)) {
      const taken = registry.info(read.slug)?.displayName ?? read.displayName;
      return new Response(`There's a dataset named ${taken} already.`, {
        status: 409
      });
    }
    const { personId, info } = await registry.create(read);
    changed(read.slug, {
      on: { personId },
      what: { kind: 'new-dataset' }
    });
    return Response.json(info, { status: 201 });
  }

  // A rename can keep the slug of the dataset itself. So `self` is that slug,
  // or null for a duplicate. Any other dataset with the slug refuses the name.
  function nameTaken(self: string | null, to: { slug: string }) {
    if (to.slug === self || !registry.has(to.slug)) return null;
    const taken = registry.info(to.slug)?.displayName ?? to.slug;
    return new Response(`There's a dataset named ${taken} already.`, {
      status: 409
    });
  }

  async function renamed(req: Request, slug: string, verb: string) {
    const to = await readName(req);
    if (typeof to === 'string') return new Response(to, { status: 400 });
    const taken = nameTaken(verb === '/rename' ? slug : null, to);
    if (taken !== null) return taken;
    if (verb === '/rename') {
      return Response.json(registry.rename(slug, to));
    }
    const info = await registry.duplicate(slug, to);
    changed(to.slug, {
      on: null,
      what: {
        kind: 'new-dataset',
        copied: {
          from: registry.info(slug)?.displayName ?? slug,
          people: info.personCount
        }
      }
    });
    return Response.json(info, { status: 201 });
  }

  async function onDataset(
    req: Request,
    slug: string,
    verb: string | undefined
  ) {
    if (verb === undefined) {
      return (await registry.delete(slug))
        ? new Response(null, { status: 204 })
        : new Response('dataset not found', { status: 404 });
    }
    if (verb === '/export') {
      return Response.json(await registry.export(slug, { dir: exportDir }));
    }
    return await renamed(req, slug, verb);
  }

  return async function routeLifecycle(req: Request, pathname: string) {
    if (pathname === '/datasets') {
      if (req.method === 'POST') return await handleCreate(req);
      if (req.method !== 'GET') return notAllowed();
      return Response.json(await registry.list());
    }
    const m = DATASET_RE.exec(pathname);
    if (m === null) return await routeImport(req, pathname);
    const { slug, verb } = m.groups!;
    if (req.method !== (verb === undefined ? 'DELETE' : 'POST')) {
      return notAllowed();
    }
    return await onDataset(req, slug!, verb).catch(refused);
  };
}
