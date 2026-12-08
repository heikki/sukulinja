// The sizes of a Photo as the person reads them, for its Details.

export function pixelSize({
  width,
  height
}: {
  width: number;
  height: number;
}) {
  return `${width} × ${height} px`;
}

// "850 kB" or "2.4 MB".
export function fileSize(bytes: number) {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} kB`;
  const mb = bytes / 1_000_000;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
