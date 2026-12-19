import { fieldsOf } from '@/shared/operations/read';
// Checks that a tool input fits its JSON schema, for the tools without `strict`
// (catalogue.ts). The result is the error, or null. It knows only the parts
// that the operation schemas use: types (one, or a list with null), enums,
// closed objects and arrays.

type Schema = Record<string, unknown>;

function typeOf(value: unknown) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function typeFits(type: unknown, value: unknown) {
  const actual = typeOf(value);
  const types: unknown[] = Array.isArray(type) ? type : [type];
  return types.some(
    (t) => t === actual || (t === 'number' && actual === 'integer')
  );
}

export function misfit(
  schema: Schema,
  value: unknown,
  at = 'input'
): string | null {
  if (schema.type !== undefined && !typeFits(schema.type, value)) {
    return `${at} should be ${JSON.stringify(schema.type)}`;
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    return `${at} should be one of ${schema.enum.join(', ')}`;
  }
  const items = fieldsOf(schema.items);
  if (Array.isArray(value) && items !== null) {
    return itemsMisfit(items, value, at);
  }
  const fields = fieldsOf(value);
  if (fields !== null && schema.properties !== undefined) {
    return objectMisfit(schema, fields, at);
  }
  return null;
}

function itemsMisfit(items: Schema, value: unknown[], at: string) {
  for (const [i, item] of value.entries()) {
    const wrong = misfit(items, item, `${at}[${i}]`);
    if (wrong !== null) return wrong;
  }
  return null;
}

function objectMisfit(
  schema: Schema,
  value: Record<string, unknown>,
  at: string
) {
  const properties = fieldsOf(schema.properties) ?? {};
  const required: unknown[] = Array.isArray(schema.required)
    ? schema.required
    : [];
  for (const key of required) {
    if (typeof key === 'string' && !(key in value)) {
      return `${at}.${key} is missing`;
    }
  }
  for (const [key, field] of Object.entries(value)) {
    const property = fieldsOf(properties[key]);
    if (property === null) {
      if (schema.additionalProperties === false) {
        return `${at}.${key} isn't asked for`;
      }
      continue;
    }
    const wrong = misfit(property, field, `${at}.${key}`);
    if (wrong !== null) return wrong;
  }
  return null;
}
