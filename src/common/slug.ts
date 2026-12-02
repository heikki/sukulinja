// The file name of a GEDCOM or a GEDZIP without its extension.
export function withoutExtension(name: string) {
  return name.replace(/\.(?:ged(?:com)?|gdz)$/iu, '');
}

// Makes a dataset slug from a file name or a typed name. The import on the
// server and the import dialog on the client share this function. Thus the
// preview shows the same slug that the server stores.
export function slugFromFilename(name: string): string {
  return (
    withoutExtension(name)
      // Split each accented letter into its base letter and a combining mark.
      .normalize('NFD')
      // Remove the marks: ä -> a, ö -> o, å -> a, é -> e.
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/gu, '-')
      // A slug starts with a letter or a digit.
      .replace(/^[-_]+|-+$/gu, '')
  );
}
