// The steps of changing one study: as it was opened, each study since, which
// of them is on the page and which was saved. It keeps the planted
// problems as they are while they are covered.

import { changed, holdsOf, isSameFile, plantedIn } from './change.js';
import { readStudy } from './reading.js';

/** The same whatever is planted and wherever, and true of a row there that changes nothing. */
function inTheWay() {
  const words =
    'Something in Findings may stand in the way of this, and it is covered. Show it to see what.';
  return Object.assign(new Error(words), { planted: true });
}

/**
 * @param {Object} given A study.yaml, read. It is copied, and never changed.
 * @param {?Object} protocol The protocol it follows.
 * @returns {Object} The study now, `study`, and the ways to another: each takes whether the planted problems are shown, and throws a sentence when it cannot be done, with `planted` set when showing them may help.
 */
export function stepsOf(given, protocol) {
  const opened = structuredClone(given);
  const read = (document) => readStudy(document, protocol);
  const first = read(opened);
  const studies = [first];
  let at = 0;
  let study = first;
  let saved = opened;
  let holds = holdsOf(study);

  /** While covered, a change may take away nothing that a planted problem could hold on to. */
  const isFree = (next) => {
    const { sites, arms } = holdsOf(next);
    const isLess = sites < holds.sites || holds.arms.some((name) => !arms.includes(name));
    if ((holds.any && isLess) || plantedIn(next) !== plantedIn(study)) throw inTheWay();
  };
  /** To a study that was there before. */
  const back = (next, shown) => {
    if (!shown && plantedIn(next) !== plantedIn(study)) throw inTheWay();
    study = next;
    // What was planted was so in that study too, so it holds on to no more than is there.
    const { sites, arms } = holdsOf(study);
    holds.sites = Math.min(holds.sites, sites);
    holds.arms = holds.arms.filter((name) => arms.includes(name));
  };
  const walk = (to, shown) => {
    back(studies[to], shown);
    at = to;
  };
  const add = () => {
    at += 1;
    studies.splice(at, studies.length, study);
  };

  return {
    get study() {
      return study;
    },
    get canUndo() {
      return at > 0;
    },
    get canRedo() {
      return at < studies.length - 1;
    },
    get isOpened() {
      return isSameFile(study.document, opened);
    },
    get isSaved() {
      return isSameFile(study.document, saved);
    },
    /** A changed study that has still the id of the one that was opened. */
    get needsId() {
      return !this.isOpened && study.document.id === opened.id;
    },
    /** `make` is given the study, and the one that was opened, and says what to set, as the functions of change.js do. */
    change(make, shown) {
      const check = shown ? undefined : isFree;
      const next = changed(study, first, read, make(study, first), { shown, check });
      if (isSameFile(next.document, study.document)) return;
      study = next;
      add();
    },
    undo: (shown) => walk(at - 1, shown),
    redo: (shown) => walk(at + 1, shown),
    /** Back to the file as opened. It is a step too, and can be undone. */
    restore(shown) {
      if (this.isOpened) return;
      back(first, shown);
      add();
    },
    /** The planted problems are covered from here on. */
    cover() {
      holds = holdsOf(study);
    },
    save() {
      saved = study.document;
    }
  };
}
