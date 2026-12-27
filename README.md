# study.builder

Simulate a clinical trial in the browser, look at every domain, and hand the data to any page.

You describe a trial: its phase, therapeutic area, participants, sites, months and the domains you want. A modified copy of [gsm.datasim](https://github.com/Gilead-Public/gsm.datasim) 2.1.0 simulates it with R running in your browser. Nothing is installed and no study data is sent anywhere; R and its packages are downloaded from webr.r-wasm.org and repo.r-wasm.org when a study is built.

The simulator is not Gilead's release. It is their v2.1.0 with study designs, study options, a study profile and study results added, about 2,050 lines in 13 files, kept at [jwildfire/gsm.datasim](https://github.com/jwildfire/gsm.datasim/tree/safety-results-2.1). The additions have not been raised with, reviewed by or endorsed by gsm.datasim's maintainers. Where this page says gsm.datasim, it means that copy.

Try it: https://jwildfire.github.io/study.builder/

Status: experimental. v0.11.0 is the latest release. Every row is synthetic.

## Three modules

study.builder is three things a reader uses, each with its parts. A page takes all three together, or one alone.

| Module        | What it is                       | Its parts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | On a page                                                                                                 |
| ------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Study list    | The list of studies you can have | Ready-made studies with their data; studies saved in this browser; settings only, which Build makes; opening a study or settings file                                                                                                                                                                                                                                                                                                                                                                          | The first screen of `StudyBuilder.mount`. A page with its own list reads `fetchPresets` and `createShelf` |
| Study builder | A study described, and built     | The trial (phase, area, size, seed); a protocol's schedule of activities, edited as a grid; the layers and raw domains; what building gives, and the build                                                                                                                                                                                                                                                                                                                                                     | The form of `StudyBuilder.mount`; `buildStudy` and `createBuilder` with no page                           |
| Study viewer  | One study, looked through        | Its facts in a line, then five sections: Overview; Design (Protocol and Schedule, when it followed a protocol); Data (Tables, Columns, Pipeline); Operations (RBQM, Safety, One participant); Reporting (Efficacy and Adverse events, by arm). `operations: false` leaves RBQM and Safety to the page around it; `overviewTop(box, study)` (an option of `mountStudy` only) draws the page's own part above the Overview, each time the Overview is drawn; it may return a function that stops what it started | `StudyBuilder.mountStudy(target, { study })`                                                              |

- **The settings panel**, `StudySettings.mountSettings(target, { document, protocol })`, from a script of its own, `study.settings.js`: what one study file sets, drawn on one picture, with a list and the file beside it. With `edit: true` the reader can change how the trial goes and, once they are shown, the planted problems, undo each step, and save the changed file; `onChange(document)` is given a copy of it after each change. A protocol is locked. Without `edit` the panel is only to be read. With `simulate: true` it has a button that makes the study's raw tables in the reader's browser, with sim.data on DuckDB, and shows them under the panel, each to save as CSV; `base` is where study.builder's `vendor/` folder is served, beside the script unless told (a page that imports `study.settings.mjs` from another folder than its own gives `base` itself, since a module looks beside the page), and nothing is fetched before the button is pressed. `document` is the study file as an object, `protocol` the protocol it points to, read. It takes no text, so it cannot tell that a file said `seed: 012`, which one reader of YAML takes for 12, another for 10, and sim.data's R package refuses: the page that reads the file refuses such a number, or has it in quotes. A file saved from the panel has such texts in quotes. `theme` is as elsewhere; `onView(state)` is called when a reader opens something; `save(name, text, type)` takes the place of a download. Planted problems are covered until Show is pressed (`shown: true` opens them), and only their number is told; what the simulator does by default is not counted. Covering is in the panel only: a saved study.yaml holds them in plain text. It has [a page](https://jwildfire.github.io/study.builder/settings.html) with three examples. `StudySettings.runStudyFile({ studyFile, protocol })` makes a study's raw tables with no panel.
- Planned, not built: a **program builder**, which describes and builds several studies together.
- **Snapshots.** gsm.datasim makes a study as a snapshot a month. Ask for every month (`snapshots: 'all'`, or Snapshots kept in the form) and the study view has a snapshot picker: the study as it stood at any month, through every layer, and a table of how it grew. `study.history` lists them and `study.at(date)` returns one. The last only is kept unless asked, since every month is several times the work and the size.
- Each has its own folder under `src/`: `portfolio`, `study` and `builder`.
- Each has a page of its own on the site: [study list](https://jwildfire.github.io/study.builder/studies.html), [study viewer](https://jwildfire.github.io/study.builder/study.html) and [study builder](https://jwildfire.github.io/study.builder/builder.html).
- Under all three is one engine (settings, the build in R, layers, metadata, saving and opening) that has no page. [ARCHITECTURE.md](ARCHITECTURE.md) has how the code is laid out.

## What it gives you

- **A study in layers.** Raw is the root: what the modified copy of gsm.datasim simulates. Every other layer is built off it by workflows, and every table says which workflow made it and what that workflow read.
- **A plain function.** Settings in, data out, with no page at all. This is how another package loads simulated data.
- **Assumptions you can set.** How many participants leave early, how adverse events follow the arm, and what an efficacy score does by arm. gsm.datasim makes the data; the settings travel with the study.
- **A manifest.** A checksum for every table and one key for the whole study. The same tables always give the same key.

## Layers

| Layer          | Id             | What it is                                                                                                                                                                                                                          | Built by                                                                        |
| -------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Raw            | `raw`          | One table per domain, as a study database gives them                                                                                                                                                                                | A modified copy of gsm.datasim 2.1.0                                            |
| Raw.RBQM       | `raw.rbqm`     | The mapped tables that differ from raw; a copy of a raw table is dropped and the metrics read raw                                                                                                                                   | gsm.mapping's own workflows                                                     |
| ADaM           | `adam`         | Analysis-ready tables for charts of participants: ADSL, ADAE, ADVS                                                                                                                                                                  | study.builder's workflows, in `workflows/adam/`                                 |
| SDTM           | `sdtm`         | Tabulation tables, a light form: DM, AE and LB. Made only when asked for                                                                                                                                                            | [sdtm.oak](https://pharmaverse.github.io/sdtm.oak/), through `workflows/sdtm/`  |
| ADaM (admiral) | `adam.admiral` | Analysis tables off that SDTM: ADSL, ADAE, ADLB and ADLBHY (Hy's Law). Made only when asked for                                                                                                                                     | [admiral](https://pharmaverse.github.io/admiral/), through `workflows/admiral/` |
| Analysis       | `analysis`     | Statistics worked out from a data layer: gsm's metrics from Raw.RBQM, by site, by country, by participant and for the study, as many as a study's domains allow (18 by default, 34 at most); and an adverse event summary from ADaM | gsm.kri's and gsm.qtl's workflows, and `workflows/analysis/`                    |
| Reporting      | `reporting`    | Results in the shape a chart reads: gsm's Results, Bounds, Groups and Metrics, over every metric that ran; `GroupLevel` says whose result a row is                                                                                  | gsm.reporting's workflows                                                       |

A layer made from another brings it: reporting brings analysis, and analysis brings Raw.RBQM and ADaM. ADaM (admiral) brings SDTM.

- Every step off raw is a [workr](https://github.com/Gilead-Public/workr) workflow: a YAML file with a spec (the tables and columns it reads) and steps. No table is derived by hand-written code.
- A workflow runs only when every table it reads is there, so a study with no adverse events has no ADAE and nothing fails.
- Each ADaM workflow has a `columns` block that says where every column it writes came from. That is the mapping the widget shows, and where custom column transformers will be edited.
- The ADaM tables are a light form: enough for charts, not a submission.
- ADAE holds every event. `TRTEMFL` is `Y` for one that starts on or after the first dose. It is empty for one that starts before it, for one with no start date, and for a participant who was never dosed. Study days (`ASTDY`) count from enrollment for that participant, so use the flag, and not `ASTDY`, to pick treatment-emergent events. The adverse event summaries count every event.
- ADVS has a reference range (`STNRLO`, `STNRHI`) for the two blood pressures, pulse, temperature and respiratory rate: generic values for an adult at rest, written for this simulation, the same for everybody. They come from no cited source and are not for clinical use. Weight, height and body surface area have none.
- The two pharmaverse layers are left out unless a study asks for them (`layers: ['raw.rbqm', 'adam', 'adam.admiral']`, or press them in the builder). They sit beside the ADaM layer and change nothing in it: a chart that reads `adam` reads what it read before.
  - Each of their workflows has one step, which calls a function in the R file beside it (`Sdtm.R`, `Admiral.R`). The functions name every sdtm.oak and admiral call they make; `AdmiralADLBHY` is admiral's own Hy's Law template.
  - The first build with them fetches sdtm.oak and admiral, about 10 MB more. A study that does not ask for them fetches nothing more.
  - Three domains only. The simulator has no exposure, disposition or death data, so the variables admiral derives from those are not made. There is no define.xml, no transport file and no supplemental qualifier.
  - The code is checked against pharmaverse's own example data: see [the pharmaverse check](https://jwildfire.github.io/study.builder/pharmaverse.html), which lists every variable that differs and why.
  - The ready-made studies do not have these layers yet.
- Analysis and Reporting belong to no one domain. The analysis layer already reads two data layers: gsm's metrics read Raw.RBQM, and the adverse event summary reads ADaM.
- gsm's metrics, by level. A metric runs when the tables it reads are there; one that does not run is named in the study's notes, with the table it lacks.
  - Site: `kri0001` to `kri0015`, and the site risk score `srs0001`, worked out from the flags of the others. The score has no flag of its own.
  - Country: `cou0001` to `cou0015`, the same fifteen metrics.
  - Participant (gsm's `Subject`): `pat0015`, death within 90 days.
  - Study: `qtl0001` (ineligibility) and `qtl0002` (leaving the study), gsm.qtl's two quality tolerance limits.
  - `kri0013` needs PK, `kri0014` and `qtl0001` need eligibility and protocol deviations, `kri0015` and `pat0015` need deaths. None of those but deviations is on by default.
  - A reader of Results or Metrics that wants sites alone filters on `GroupLevel`: `Site`. The study view's Operations section shows the first twelve site metrics.
  - A study with eligibility and protocol deviations has the Raw.RBQM table `Mapped_EXCLUSION`, which `kri0014`, `cou0014` and `qtl0001` read.
  - Metrics has a row for every metric that ran, and up to five columns the new metrics bring, before `MetricID`: `ScoreCol`, `WindowDays`, `Priority`, `nPropRate` and `nNumDeviations`.
  - A country's normal-approximation score can be no larger than the square root of the number of countries. With three countries or fewer it never reaches 2, so no country gets an upper flag on those metrics.
  - The site risk score covers the site metrics that ran in that study and carry weights. It is empty when none carry weights.
  - A study of one site has no site comparisons: each site metric measures a site against all of them, so the one site is measured against itself, in one row for each metric. Its country metrics have one country too.

## Metadata

Every study carries a spec for every table, in `study.metadata`, and `study.spec(layer, id)` returns one.

- A spec has the table's label, what it is, what made it, its key, and for each column its label, its type and what it joins to.
- Types are R's. A table built by one of study.builder's workflows takes its labels and its key from the workflow file.
- gsm's raw and mapped tables carry no labels of their own. Theirs are study.builder's reading of gsm's column names (`StudyBuilder.RAW_LABELS`), not gsm's dictionary; a column it does not list has no label.
- A raw column that gsm.datasim named otherwise says what it was called (`was`).
- `npm run test:r` holds every key to the data: one row for each of its values.

## Use it on a page

```html
<script src="https://jwildfire.github.io/study.builder/study.builder.js"></script>
<div id="builder"></div>
<script>
  StudyBuilder.mount('#builder', {
    // Called when the reader presses "Use this study".
    onStudy(study) {
      const { raw, standard } = study.files(); // each a list of { name, text }
      myApp.loadRaw(raw);
      myApp.loadFiles(standard);
    }
  });
</script>
```

Options of `mount(target, options)`:

| Option       | What it does                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `settings`   | What the form opens on (see Settings).                                                                                    |
| `onStudy`    | Called with the study when the reader hands it over. With none, there is no such button.                                  |
| `onBuilt`    | Called with each study as it is built.                                                                                    |
| `useLabel`   | The hand-over button's words. Default: "Use this study".                                                                  |
| `base`       | Where study.builder's `r/` and `vendor/` folders are served. Default: beside the script; for the `.mjs`, beside the page. |
| `connection` | A connection to R your page already has, so R is started once (see Sharing R).                                            |
| `theme`      | `light` or `dark`. Default: it matches the page behind it, light or dark.                                                 |
| `opened`     | The option rows that start open, by key: `['layers', 'domains']`. Default: none.                                          |

It returns a handle: `build()`, `study()`, `settings()`, `state()` and `destroy()`.

## Use it with no page

```js
const study = await StudyBuilder.buildStudy({
  participants: 200,
  sites: 15,
  months: 6,
  domains: ['AE', 'LB', 'VS']
});

study.layers; // raw first, then each layer built off it, each with its tables
study.table('adam', 'ADAE'); // one table: rows, columns, text (CSV), made, mapping
study.spec('adam', 'ADAE'); // its key, and each column's label, type and joins
study.metadata; // what the study is, and a spec for every table
study.manifest; // a checksum per table, the package versions, the settings, one key
StudyBuilder.overviewOf(study); // the trial, its counts, its countries, what each layer holds
StudyBuilder.columnsOf(study.table('raw', 'AE')); // each column: how full, how many values, its range
study.files(); // { raw, standard, layers }: each a list of { name, text }, layers by id

// The v0.1 names still work: the raw layer and the ADaM layer.
study.domains;
study.standard;
```

To build more than one study, keep a builder so R starts once:

```js
const builder = StudyBuilder.createBuilder();
const small = await builder.build({ phase: 'P1', participants: 40, sites: 4, months: 6 });
const large = await builder.build({ phase: 'P3', participants: 500, sites: 60, months: 12 });
```

A build that cannot be made rejects with a `StudyBuilderError` whose message is a sentence you can show, and whose `problems` lists each one.

## Saving, opening and presets

A study takes seconds to build after R has started, and about a minute the first time. A saved study opens with no R at all.

- **On the page.** It opens on the study list: the page's ready-made studies and what the reader saved in this browser, each a press from open, with the form behind New study. Save in this browser keeps the open study (under Save or download) or the form's settings (under Keep these settings) in the browser (IndexedDB; nothing is sent anywhere). Study file and Download save them as files, and Open a file reads either back.
- **With no page.**

```js
const document = StudyBuilder.savedOf(study); // settings, and what R returned
const again = await StudyBuilder.openStudy(document); // the same study, no R
again.manifest.key === study.manifest.key; // true: the key is checked on opening

const config = StudyBuilder.configOf({ participants: 80, sites: 8, seed: 5 });
const built = await StudyBuilder.buildStudy(config.settings);
```

- **Presets.** `presets/presets.json` lists them, by hand. One marked `hosted` has its study built by `npm run presets` and kept gzipped beside the list; a page opens it at once. The others are settings only. The widget reads `presets/index.json` under its base; pass `presets: 'https://…/index.json'`, a list of your own, or `false`.
- **A study for each example protocol.** `protocols/builds.json` lists them, by hand. `npm run protocols:build` builds each with real R and keeps it gzipped beside its protocol, named `SIM-…`; the studies feed gives the protocol's entry its `build`.

| Format                    | What it is                                                                     |
| ------------------------- | ------------------------------------------------------------------------------ |
| `study.builder/config/1`  | Settings: building makes the study                                             |
| `study.builder/study/1`   | Settings, the key, and what R returned for them                                |
| `study.builder/presets/1` | A list of presets: each one settings, and for some the address of a study file |

## study.yaml

Save study.yaml, beside the ways to keep the form's settings, writes the study as one file for other packages: study.portfolio, which owns its layout (`study.portfolio/study/1`), and sim.data, a simulator of its own. sim.data reads the file from version 0.5.0, by itself: `ds_run(config = "study.yaml")` in R, `runStudy(db, engine, { config })` in the browser. It takes the id, seed, protocol, conduct and findings. **study.builder's own studies are not built from it yet**: they are gsm.datasim's, made from the settings themselves, and the two simulators give other rows for one seed.

- **What is saved.** `study.yaml`; with a protocol, a zip of `study.yaml` and the protocol file it points to (`protocol.file`), for one folder named by the study's id.
- **What is in it.** What the form holds and sim.data has a setting for that means the same, under sim.data's own names. Nothing is made up: a setting without one is left out and named on the screen, and where a line is missing sim.data uses its own value. There is no `findings` part, since the form holds nothing that means the same there, so sim.data's own findings settings hold.
- **Three lines nobody typed.** `conduct.start_dt`, since the snapshot dates need it; a drawn `seed` when the form has none; and `build.treatment_codes: held`, with which study.portfolio hides the arms, though a study built here shows them. The screen says each once the file is saved.
- **No package is named**: study.builder does not know which versions a study is to run on.
- **Arms with weights.** They stay in the protocol file, where sim.data reads them.
- **Which sim.data.** The efficacy score (`conduct.scores`, and `conduct.arm_effects` for its effect by arm) needs sim.data 0.7.0 or later; 0.5.0 refuses a file that holds either. ECGs, too, are made from 0.7.0 on. A protocol with no arms does not run: sim.data needs at least one arm. The screen says each after saving.
- **With no page.** `studyYamlOf(settings)` gives `text`, `parts`, `files` (each a name and a text), `left` and `notes`. `yamlOf(parts)` is the writer: names, lists, text, numbers, true and false, with a text in quotes unless it is plain words, read back to the same values by YAML 1.1 and 1.2. It refuses what it cannot write so. `yamlOf(parts, comments, { anyName: ['build'] })` lets a part that is another tool's hold any names, in quotes where they need them.

```js
const { files, left, notes } = StudyBuilder.studyYamlOf({ name: 'Demo 301', seed: 301 });
```

Every setting of the form beside sim.data's (`StudyBuilder.COUNTERPARTS`):

| Setting here                                | In sim.data                   | Where                                                          | What to know                                                                                                                                                           |
| ------------------------------------------- | ----------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name                                        | The same                      | id, and study.title with no protocol                           | The id is the name in lower case, with a hyphen for anything but a letter or a digit.                                                                                  |
| Phase                                       | The same                      | study.phase, and protocol.phase where no protocol file says it | The phase on the study record. In sim.data it is a label; here it also shapes the results a little.                                                                    |
| Therapeutic area                            | The same                      | study.area and protocol.therapeutic_area, with no protocol     | A label in sim.data, as the phase is. With a protocol, only the area the protocol names is written: the form offers three, and one is always chosen.                   |
| Participants                                | The same                      | conduct.n_participants                                         | Both count the participants screened; about three in four are enrolled.                                                                                                |
| Sites                                       | The same                      | conduct.n_sites                                                |                                                                                                                                                                        |
| Months                                      | The same                      | conduct.months, with conduct.start_dt                          | The form has no start date. Every study built here counts its months from January 2012, so that is written: the snapshot dates need it.                                |
| Seed                                        | The same                      | seed                                                           | The file needs one, so one is drawn, and said, when the form has none. The same seed does not give the same rows in the two simulators.                                |
| Snapshots kept                              | The same                      | build.snapshots                                                | The last day of each month, or of the last month alone.                                                                                                                |
| Protocol                                    | The same                      | protocol.file, and the facts study holds                       | A file beside study.yaml. Its visits, arms and tests are not copied out of it.                                                                                         |
| Share who leave early                       | The same                      | conduct.dropout_rate                                           | Always written, as the form shows it. It starts at 0: nobody leaves early. With no line, sim.data would use its own share.                                             |
| Efficacy score                              | The same                      | conduct.scores and conduct.arm_effects                         | Written when its numbers were changed from the ones the form starts with, and sim.data would measure it at the same visits.                                            |
| Whether a lower or a higher score is better | None: left out                |                                                                | It changes how a result is read here, and no row.                                                                                                                      |
| Outliers                                    | Close, not the same: left out | conduct.outliers                                               | Here it is how often odd values turn up at any site. In sim.data it is how many sites are made to stand out.                                                           |
| Drug-type adverse events                    | Close, not the same: left out | conduct.arm_effects on ae                                      | Here it changes which events an active arm has, not how many. In sim.data it changes how many.                                                                         |
| A share who leave early for one arm         | Close, not the same: left out | conduct.arm_effects on dropout                                 | A share here; in sim.data, times the study’s own share. The form has no field for it: only a settings file can hold it.                                                |
| Raw domains                                 | Close, not the same: left out | protocol.visit_ecgs, for ECGs alone                            | What is ticked here has no say in sim.data. It makes its raw tables itself, and ECGs only at the visits a protocol or visit_ecgs gives them; the form names no visits. |
| Layers                                      | None: left out                |                                                                | sim.data makes raw tables alone; what is built from them is for the package that builds them.                                                                          |

## study.viewer

A second, separate module in this repository: a viewer for any study's tables. It knows nothing of the builder or of R.

```html
<script src="https://jwildfire.github.io/study.builder/study.viewer.js"></script>
<div id="viewer"></div>
<script>
  StudyViewer.mount('#viewer', {
    study: {
      name: 'My files',
      tables: [
        { id: 'dm.csv', text: dmCsvText },
        { id: 'ae.csv', records: aeRows, group: 'Clinical' }
      ]
    }
  });
  // A study.builder study, listed by layer, with what built each table:
  // StudyViewer.mount('#viewer', { study: StudyViewer.fromBuilt(study) });
</script>
```

- **Tables**: the open table's rows, filtered (`is`, `is not`, `contains`, `at least`, `at most`) and sorted by a header.
- **Columns**: each column's kind, how full it is, its range or commonest values and a spread. Pressing a bar filters the rows to it. A column may carry `used` (what a page uses it as) or `todo` (a button, for a page that maps columns; `onColumn` is told).
- **One participant**: one person's rows in every table that names them, found by a column called `USUBJID`, `SUBJID`, `SubjectID` or the like, or one given `role: 'participant'`.

With no page: `viewerStudy`, `rowsOf`, `filterRows`, `sortRows`, `profileOf`, `participantsOf`, `participantOf`.

## A protocol's schedule of activities

A study can be built on a protocol's schedule in place of the simulator's own eight visits.

```js
const protocol = StudyBuilder.readUsdm(usdmJson); // a CDISC USDM study definition
const { settings } = StudyBuilder.protocolSettings(protocol, StudyBuilder.LIMITS);
const study = await StudyBuilder.buildStudy({ ...settings, protocol });
study.protocol.visits; // the schedule the build followed
```

- **What is read.** The first design's main timeline: each visit's name, epoch, study day and window; the activities; which activity is at which visit; and what an activity collects, where the protocol lists it. Also the phase, planned participants, arms and indication.
- **What is read to be shown.** The official title, or else the public one, or else the first; the acronym and the short title; the therapeutic area in the file's own words (often a disease, and mapped to nothing); the investigational product's name; the planned age; and the eligibility criteria as plain text, inclusion and exclusion apart. A criterion's references to other parts of the file are filled in, and one that cannot be is named in square brackets. A table's row is a line with bars between its cells, and a power stays apart from its number (10⁹, or `10^x` where Unicode has no raised character). An image is its alternative text or `[image]`. Struck-out text (by its element or its styling), comments and elements a page shows no text of are left out, with a space where they stood and a count in the notes; what is not markup beyond doubt stays as typed. A protocol that lacks one of these has no field for it. The design's texts (objectives, endpoints, arms, epochs, estimands and populations) are read the same way, each on one line.
- **What is not read.** `protocol.notes` says it in sentences, and the study's Design view lists them: other timelines and designs, decision points, cohorts, doses, devices, procedures, sites, amendments and so on, each with how many there are.
- **How much is read.** A text is kept up to 10,000 characters, a kind of criterion up to 1,000, and at most 10 million characters are read for markup in a file's titles, its eligibility criteria, its design and what they refer to, however often the file points at them. What a limit leaves out is in `protocol.notes`.
- **An arm** is a name, or `{ name, weight }` where a person adds the randomization ratio: no USDM file holds one. Weights are kept and shown, and not simulated yet. `StudyBuilder.armNames(protocol.arms)` gives the names of either form.
- **The format** is written down in `protocols/protocol.schema.json`, with a minimal and a full example, both made up, in `protocols/examples/`. `npm run protocols:check` holds the reader and the files to it.
- **What a build does with it.** Visits, vital signs and labs follow the schedule. An activity stands for a domain by its name (`ACTIVITY_DOMAINS`); a page may set `activity.domain` itself.
- **What it does not do yet.** Sub-timelines and branching are not read. Eligibility, the planned age and endpoints other than one efficacy score are kept and shown, and simulate nothing. Arms are simulated. FHIR is not read, and a protocol is not written back as USDM.
- **Why USDM.** ICH M11's technical specification leaves the schedule of activities as a table, text or image. CDISC's USDM is the model that carries it as data.
- **The example.** `vendor/cdisc-ddf-ra/` holds CDISC's pilot study as a USDM file, from [DDF-RA](https://github.com/cdisc-org/DDF-RA) under CC-BY-4.0, with its record. `npm run protocols` reads it into `protocols/cdisc-pilot.protocol.json`.

### The hosted protocols and studies

The five files in `protocols/`, the studies built on them and the ready-made studies in `presets/` are rebuilt together, since each hosted study holds the protocol it was built on: a protocol file is not changed without its study.

```sh
npm run protocols && npm run protocols:build && npm run presets && npm run studies
```

- **What the protocol files hold.** All the reader reads today: the official title, and where the CDISC file has them the acronym, short title, therapeutic area, product, planned age and eligibility criteria, with the longer notes. `npm run protocols:check` holds each file to the reader, letter for letter.
- **What the hosted studies hold.** Every gsm metric the study's tables allow: site metrics of the fifteen, the site risk score, country and participant metrics and the study-level limits. A study's notes name the metrics not run for want of a table.
- **Run it again** when the reader, `r/builder.R`, a workflow or a copied package changes. `npm run protocols:build:check`, `npm run presets:check` and `npm run studies:check` say, with no R, whether the files and lists agree; `npm run test:r` builds a hosted preset again in R and holds it to its key.

## How it is put together

The portfolio, the study view and the study builder each have a folder, over two more with no screens of their own: the engine makes and keeps a study, and the viewer looks through any study. A test holds what each may read. See [ARCHITECTURE.md](ARCHITECTURE.md).

## Settings

| Setting        | Values                                       | Default                                                 |
| -------------- | -------------------------------------------- | ------------------------------------------------------- |
| `name`         | Any text                                     | `BUILT-001`                                             |
| `phase`        | `P1`, `P2`, `P3`, `P4`                       | `P2`                                                    |
| `area`         | `Oncology`, `Virology`, `Inflammation`       | `Oncology`                                              |
| `participants` | 20 to 500                                    | 150                                                     |
| `sites`        | 1 to 100, no more than the participants      | 20                                                      |
| `months`       | 3 to 12                                      | 9                                                       |
| `outliers`     | `few`, `typical`, `many`                     | `typical`                                               |
| `seed`         | A whole number, or left out                  | None: each build differs                                |
| `domains`      | A list of domain ids (see below)             | Visits, AE, labs, vitals, PD, the two completion tables |
| `layers`       | The layers built off raw: `raw.rbqm`, `adam` | Both                                                    |

## Domains

Four are in every study: `STUDY`, `SITE`, `SUBJ` and `ENROLL`.

The rest are optional: `VISIT`, `AE`, `LB`, `VS`, `PD`, `STUDCOMP`, `SDRGCOMP`, `IE`, `PK`, `Randomization`, `OverallResponse`, `Death`, `QUERY`, `DATAENT` and `DATACHG`.

- A domain that is made from another brings it: vital signs and overall response bring visits, and deaths bring study completion.
- `LB`, `QUERY`, `DATAENT` and `DATACHG` grow fast. A 500-participant, 12-month study with the default domains and both layers is about 65 MB of text; leave a layer out with `layers` when you do not need it.

`StudyBuilder.DOMAINS` lists every domain with its label and what one row is.

## What a study built here is, and is not

- Every row is synthetic, made by a modified copy of gsm.datasim 2.1.0: Gilead's simulator with study designs, study results and a study profile added for study.builder. The additions are not Gilead's and have not been reviewed by the simulator's authors. No real participant or site is in it.
- Phase and therapeutic area shape the study results a little, by the modified copy's study profile (`?study_profile` there lists every number): how often a lab is out of range, which adverse events are commoner, and how many are serious and severe. The sizes are guesses at what is believable, not fitted to data. They do not change how many participants, visits or events a study has.
- Only the study's last monthly snapshot is kept, unless every month is asked for.
- Arms, lab results and ECGs are simulated: a few participants on an active arm have a rise in liver tests, creatinine or QTc. A lab's toxicity grade is not worked out from its result.
- Adverse event terms are a short list written by hand for the modified copy of gsm.datasim. They are not coded with MedDRA or taken from its files; the body-system names are the familiar ones MedDRA also uses. Terms typical of a study drug are more common on an active arm; how many events a participant has does not follow the arm.
- Nobody leaves the study early unless a share is asked for.

Nothing is changed in the raw tables after the simulation: the builder makes no data. gsm.datasim is asked for three things it would otherwise do differently, and every study says so in `study.notes`:

- Columns under gsm's names, as gsm.mapping's own specs say, where it would name them as the source system does.
- Site ids that begin `SITE`, where it would write `0X1234`, which R would read back from a file as a number.
- A study table whose phase and therapeutic area are what was asked for.

Vital signs are gsm.datasim's own too, made in every snapshot: a participant's vital signs at a visit are the same in every snapshot that holds them.

## Sharing R

Starting R downloads about 55 MB the first time. A page that already runs R in the browser can have study.builder use the same one, so the reader pays once. There are two ways.

Hand over the page's own way of making a connection. study.builder calls it on the first build, with what R is to be given, so nothing is fetched until the reader presses Build:

```js
StudyBuilder.mount('#builder', {
  createConnection: (options) => myPage.createRConnection(options),
  base: './study.builder/', // where the page serves study.builder's r/ and vendor/ folders
  repository: './r-wasm' // where the page already serves gsm's packages, if it does
});
```

Or hand over a connection that is already made:

```js
StudyBuilder.mount('#builder', { connection: myConnection });
```

A connection is anything with `run(name, { args })` that resolves to `{ status: 'ok', value }`, `{ status: 'unavailable', message }` or `{ status: 'error', message }`, where `value` is R's answer as plain values. A connection handed over ready-made must have been given what `StudyBuilder.rOptions(base)` lists: the packages, the files and the R source to evaluate. study.builder never closes an R it did not start.

## How it works

- `r/builder.R` is the whole of the R. It evaluates gsm.datasim's own source, asks it for the study, runs the workflows that build each layer, and writes every table out.
- `workflows/adam/` holds study.builder's own workflows. Raw.RBQM uses the mapping workflows installed with gsm.mapping.
- gsm.datasim has no WebAssembly build, and it is plain R, so its source is copied from its release tag into `vendor/gsm.datasim/` and evaluated as it is. Nothing in it is edited.
- Vital signs come from gsm.datasim's own generator, given the spec of gsm.mapping v1.3.0's `VS.yaml`, copied into `vendor/gsm.mapping-vitals/`.
- `vendor/r-wasm/` holds WebAssembly builds of workr, gsm.core, gsm.mapping and gsm.reporting, built by [safety.viz](https://github.com/jwildfire/safety.viz)'s workflow and copied from it with their record.
- Every copy has a `SOURCE.json` beside it naming the repository, tag and commit it came from and each file's checksum. `npm run files:check` holds the copies to their records.

## Develop

```sh
npm install
npm test          # unit tests, with a stand-in for R
npm run test:r    # builds studies with real R (webR under Node); downloads about 55 MB
Rscript scripts/real-r-adam.R  # the ADaM workflows on small tables, in an R that has workr, duckdb, dplyr and yaml
npm run test:r:pharmaverse  # builds the SDTM and admiral layers with real R, and compares with pharmaverse's data
npm run serve     # build _site/ and serve it at http://127.0.0.1:8650/
npm run format
```

`npm run build` writes `dist/` (the three bundles) and `_site/`: `study.builder.js` (defines the global `StudyBuilder`), `study.viewer.js` (`StudyViewer`) and `study.settings.js` (`StudySettings`), each also as a module (`.mjs`), the files they fetch, and the site's pages. A module looks for those files beside the page, not beside itself: a page that imports one from another folder gives `base`.

The unit tests use a stand-in for R. `npm run test:r` builds studies with real R, and CI runs both. `dist/` is committed so a page or a package can take the bundle from a release tag; `npm run build:check` fails when it is not what `src/` builds to.

## Not done yet

- More SDTM domains than DM, AE and LB (exposure and disposition first, which need the simulator to make them), the charts reading admiral's tables, and more analysis and reporting workflows than the two sets here.
- Custom column transformers: letting a user edit how a column is made. The workflows' `columns` blocks and the mapping view are where they will live.
- An R wrapper (an htmlwidget).
- Tests of the widget in a real browser. Real R is tested without one.
- Moving the staging copy's changes (arms, lab results, ECGs, scores, events, the study profile) into gsm.datasim itself.

## License

Apache-2.0 for study.builder's own code.

- **Gilead's packages.** gsm.datasim, gsm.mapping, gsm.kri, gsm.qtl, gsm.core, gsm.reporting and workr are Gilead Sciences' work under the Apache License 2.0. Each copy in `vendor/` carries a record of where it came from and, for the R source, the licence's text. The gsm.datasim copy is modified, as said at the top; its changed files carry a notice.
- **CDISC's example protocols.** Content based on [DDF-RA (GitHub)](https://github.com/cdisc-org/DDF-RA), used under the [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/) licence. `vendor/cdisc-ddf-ra/` holds CDISC's five files unchanged, at commit `aa303cb`. The files in `protocols/` are changed from them: read by study.builder's reader and cut down to what a simulated study follows. Each carries this attribution in its `source`, and so do `protocols/index.json` and the studies feed. Two of the five name a sponsor's study (Alexion, Eli Lilly); neither CDISC nor either sponsor endorses what is made from them here. A page that copies a protocol should show the attribution with it.
