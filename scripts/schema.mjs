// Checks a document against a JSON Schema, for the schemas kept here and no
// others: it knows the few keywords they use, and refuses a schema that uses
// one it does not know, so that no rule is passed over in silence.

/** Keywords that say something to a reader and check nothing. */
const SAID = new Set(['$schema', '$id', '$defs', 'title', 'description', 'examples', 'default']);

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const TYPES = {
  object: isRecord,
  array: Array.isArray,
  string: (value) => typeof value === 'string',
  number: (value) => typeof value === 'number' && Number.isFinite(value),
  integer: Number.isInteger,
  boolean: (value) => typeof value === 'boolean',
  null: (value) => value === null
};

/** Each keyword: what is wrong with the value by it, or nothing. */
const CHECKS = {
  type: (rule, value) =>
    [rule].flat().some((type) => TYPES[type](value)) ? '' : `is not ${[rule].flat().join(' or ')}`,
  const: (rule, value) => (same(rule, value) ? '' : `is not ${JSON.stringify(rule)}`),
  enum: (rule, value) =>
    rule.some((one) => same(one, value)) ? '' : `is none of ${JSON.stringify(rule)}`,
  required: (rule, value) =>
    isRecord(value)
      ? rule
          .filter((key) => !own(value, key))
          .map((key) => `has no ${key}`)
          .join('; ')
      : '',
  minLength: (rule, value) =>
    typeof value === 'string' && [...value].length < rule ? `is shorter than ${rule}` : '',
  maxLength: (rule, value) =>
    typeof value === 'string' && [...value].length > rule ? `is longer than ${rule}` : '',
  minItems: (rule, value) =>
    Array.isArray(value) && value.length < rule ? `has fewer than ${rule} items` : '',
  maxItems: (rule, value) =>
    Array.isArray(value) && value.length > rule ? `has more than ${rule} items` : '',
  minimum: (rule, value) => (typeof value === 'number' && value < rule ? `is below ${rule}` : ''),
  exclusiveMinimum: (rule, value) =>
    typeof value === 'number' && value <= rule ? `is not above ${rule}` : ''
};
/** Keywords that hold schemas of their own. */
const WITHIN = new Set(['$ref', 'properties', 'additionalProperties', 'items', 'anyOf', 'not']);

/**
 * What is wrong with a document by a schema.
 * @param {Object} schema The schema.
 * @param {*} document The document.
 * @param {{named?: boolean}} [options] `named`: also every property the schema does not name, which the schema itself allows.
 * @returns {string[]} A line for each fault, with where it is; none when the document is what the schema says.
 */
export function schemaProblems(schema, document, { named = false } = {}) {
  const check = (given, value, where) => {
    const problems = [];
    for (const key of Object.keys(given)) {
      if (!SAID.has(key) && !WITHIN.has(key) && !own(CHECKS, key)) {
        throw new Error(`The schema uses ${key}, which scripts/schema.mjs does not know.`);
      }
      const problem = own(CHECKS, key) ? CHECKS[key](given[key], value) : '';
      if (problem) problems.push(`${where} ${problem}`);
    }
    if (given.$ref !== undefined) {
      const name = /^#\/\$defs\/(\w+)$/.exec(given.$ref);
      if (!name || !own(schema.$defs, name[1])) throw new Error(`No ${given.$ref} in the schema.`);
      problems.push(...check(schema.$defs[name[1]], value, where));
    }
    if (given.anyOf && !given.anyOf.some((one) => !check(one, value, where).length)) {
      problems.push(`${where} is none of the kinds it may be`);
    }
    if (given.not && !check(given.not, value, where).length) {
      problems.push(`${where} is what it may not be: ${JSON.stringify(given.not)}`);
    }
    if (given.items && Array.isArray(value)) {
      value.forEach((one, at) => problems.push(...check(given.items, one, `${where}[${at}]`)));
    }
    if ((given.properties || given.additionalProperties) && isRecord(value)) {
      for (const [key, one] of Object.entries(value)) {
        const at = `${where}.${key}`;
        if (given.properties && own(given.properties, key)) {
          problems.push(...check(given.properties[key], one, at));
        } else if (given.additionalProperties === false || (named && !given.additionalProperties)) {
          problems.push(`${at} is not a property the schema names`);
        } else if (isRecord(given.additionalProperties)) {
          problems.push(...check(given.additionalProperties, one, at));
        }
      }
    }
    return problems;
  };
  return check(schema, document, 'protocol');
}
