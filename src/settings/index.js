// study.settings: the settings panel of a study.yaml, and the run of one in the
// browser. It is a bundle of its own beside study.builder's, since it brings
// sim.data's reader and no page of the builder needs that.
//
//   StudySettings.mountSettings(target, options) the settings of a study.yaml, as a drawing
//   StudySettings.runStudyFile(options)          the raw tables of a study.yaml, by sim.data on DuckDB
//   StudySettings.version                        study.builder's version
//
// The database that a run uses is no page's business: DuckDB started here would
// run any SQL it is given, and only sim.data's and study.builder's own may run.
// That holds while `base` is study.builder's own folder. sim.data's files there
// are taken as they are, with no checksum, and given the database: a page that
// names a folder with other files in it, on its own site, has those run instead.

import { runStudyFile as run } from '../engine/simdata.js';
import { withBase } from '../shared/base.js';
import { mountSettings as mountSettingsAt } from './widget.js';

/* global __STUDY_BUILDER_VERSION__ */

/** study.builder's version. */
export const version =
  typeof __STUDY_BUILDER_VERSION__ === 'string' ? __STUDY_BUILDER_VERSION__ : 'dev';

/** Draw the settings of a study.yaml, to read or to change; see widget.js. */
export const mountSettings = (target, options) => mountSettingsAt(target, withBase(options));

/** Make the raw tables of a study.yaml in this browser; see engine/simdata.js. */
export const runStudyFile = (options) => run(withBase(options));
