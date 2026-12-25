// The study file as text, line by line: which part and which setting a line
// belongs to, and whether it is a planned deviation. The lines are what
// `yamlOf` writes, so together they are the file that is saved.

import { yamlOf } from '../engine/studyyaml.js';
import { isCovered, isLiver, keyOf } from './reading.js';

const TOP = [
  'SIMULATED DATA. Every raw table is made by sim.data from the seed below.',
  'No real participant, site or sponsor is represented.'
];
const COMMENTS = {
  protocol: 'What the protocol says',
  conduct: 'How we assume the trial goes',
  findings: 'Problems planted on purpose'
};

/** What a study file read into an object can hold, as text can: no empty values, dates as text. */
export function plain(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return value.map(plain);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, one]) => one !== null && one !== undefined)
      .map(([key, one]) => [key, plain(one)])
  );
}

/** The parts of the file; a protocol that was handed over read is named, not written out. */
function partsOf({ document, protocol }) {
  const parts = plain(document);
  if (protocol && typeof parts.protocol?.file !== 'string') {
    parts.protocol = { ...parts.protocol, file: `${parts.id}.protocol.json` };
  }
  return parts;
}

/** The parts other tools own: a name in them may be any text. */
const OTHERS = ['study', 'build', 'source'];
const written = (parts, comments) => yamlOf(parts, comments, { anyName: OTHERS });
const linesOf = (parts, comments) => written(parts, comments).trimEnd().split('\n');

/** The lines of one setting: a table's row by row, each marked on its own. */
function settingLines(part, key, value, row, marks) {
  const write = (one) => linesOf({ [part]: { [key]: one } }).slice(1);
  if (!Array.isArray(value) || !value.length) {
    return write(value).map((text) => ({ text, setting: key, marked: marks.has(key) }));
  }
  const [head] = write(value);
  return [
    { text: head, setting: key, marked: marks.has(key) },
    ...value.flatMap((one) =>
      write([one])
        .slice(1)
        .map((text) => ({
          text,
          setting: key,
          about: one,
          marked: marks.has(`${key}:${one?.[keyOf(row)]}`)
        }))
    )
  ];
}

/**
 * The study file, line by line.
 * @param {Object} study What `readStudy` returned.
 * @param {Object[]} [deviations] The planned deviations whose lines are marked: all, unless told.
 * @returns {{part: string, lines: {text: string, setting?: string, marked?: boolean}[]}[]} The parts of the file, in order. Throws a sentence for what a study.yaml cannot hold.
 */
export function fileParts(study, deviations = study.deviations) {
  const parts = partsOf(study);
  const marks = new Set(deviations.flatMap((one) => one.marks));
  const rows = Object.fromEntries(study.settings.map((row) => [row.name, row]));
  const top = { part: 'top', lines: [...TOP.map((line) => ({ text: `# ${line}` })), { text: '' }] };
  const rest = Object.entries(parts).map(([part, value]) => {
    if (!COMMENTS[part] || !Object.keys(value).length) {
      return { part, lines: linesOf({ [part]: value }).map((text) => ({ text })) };
    }
    const lines = Object.entries(value).flatMap(([key, one]) =>
      settingLines(part, key, one, rows[key], marks)
    );
    return { part, lines: [{ text: `# ${COMMENTS[part]}` }, { text: `${part}:` }, ...lines] };
  });
  return [top, ...rest];
}

/** The file as it is saved: every part, the planted problems too. */
export function fileText(study) {
  const comments = Object.fromEntries(
    Object.entries(COMMENTS).map(([part, words]) => [part, [words]])
  );
  return written(partsOf(study), { '': TOP, ...comments });
}

/** Which of the parts that hide nothing cannot be written, if one cannot. */
export const unwritten = (study) =>
  OTHERS.filter((part) => Object.hasOwn(study.document, part)).find((part) => {
    try {
      written({ [part]: plain(study.document[part]) });
      return false;
    } catch {
      return true;
    }
  });

/** The parts without a line that would tell what is planted. */
export function coveredParts(study) {
  const covered = new Set(study.settings.filter(isCovered).map((row) => row.name));
  // A mark for a planted effect would tell which arm it is on, by the arm's other lines.
  const open = study.deviations.filter((one) => !one.planted);
  const isPlanted = ({ setting, about }) => setting === 'arm_effects' && about && isLiver(about);
  return fileParts(study, open).map(({ part, lines }) => {
    const seen = lines.filter((line) => !covered.has(line.setting) && !isPlanted(line));
    const alone = !seen.some((line) => line.setting === 'arm_effects' && line.about);
    return {
      part,
      lines: alone ? seen.filter((line) => line.setting !== 'arm_effects') : seen
    };
  });
}
