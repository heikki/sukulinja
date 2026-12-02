// The transcription of a MyHeritage record as the text of an Entry. A
// Conversion of its reference saves this text (ADR-0026).

import type { RecordView } from './types';

// The name, the fields, then the rows of the household, as plain lines.
export function plainRecord({ name, fields, household }: RecordView) {
  const rows = household.map((m) =>
    [m.relation, m.name, m.born].filter((x) => x !== null).join('; ')
  );
  const lines = [name, ...fields.map((f) => `${f.label}: ${f.value}`), ...rows];
  const text = lines.filter((l) => l !== '').join('\n');
  return text === '' ? null : text;
}
