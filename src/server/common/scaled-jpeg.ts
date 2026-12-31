const JPEG_QUALITY = 80;

// The picture as a JPEG with this short edge, or its own size if it is smaller.
// The result is null when Bun.Image cannot read the picture.
export async function scaledJpeg(source: string, shortEdge: number) {
  try {
    const { width, height } = await new Bun.Image(source).metadata();
    const scale = Math.min(1, shortEdge / Math.min(width, height));
    return await new Bun.Image(source)
      .resize(
        Math.max(1, Math.round(width * scale)),
        Math.max(1, Math.round(height * scale))
      )
      .jpeg({ quality: JPEG_QUALITY })
      .bytes();
  } catch {
    return null;
  }
}
