import { isAbsolute, relative } from 'node:path';

// True when `path` is `dir` or is under it, on all systems. A relative path
// that goes out starts with `..` and a separator (`/` or `\`). A path on
// another Windows drive comes back absolute.
export function isInside(dir: string, path: string) {
  const rel = relative(dir, path);
  return rel !== '..' && !/^\.\.[/\\]/u.test(rel) && !isAbsolute(rel);
}
