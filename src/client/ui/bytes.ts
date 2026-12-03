const MB = 1024 ** 2;
const GB = 1024 ** 3;

// A size as Settings and the Volumes tab show it: whole MB below a GB, then GB with one decimal,
// without a trailing .0.
export function formatBytes(bytes: number) {
  if (bytes < GB) return `${Math.round(bytes / MB)} MB`;
  return `${Number((bytes / GB).toFixed(1))} GB`;
}
