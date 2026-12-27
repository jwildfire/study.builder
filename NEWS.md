# study.builder, upcoming (after v0.11.0)

A treatment-emergent flag in ADAE, reference ranges in ADVS, a content security policy on every page of the site, and a settings panel, which draws what a study file sets, lets it be changed, and makes its raw tables in the browser. In the studies built here every other column, and every other table, is as it was, but for AESEQ and the row order of events that start on one day. The hosted studies are rebuilt with the flag and the ranges.

## What's new

- **A study can have one site.** The fewest sites is now 1, not 2, on the page, in `readSettings` and in `r/builder.R`; the most is still 100, and no more than the participants. Each site metric measures a site against all of them, so with one site there are no site comparisons: each site metric holds one row, for that site measured against itself. The form says so under the number of sites when it is 1.
- **ADAE says which events are treatment emergent.** A new last column, `TRTEMFL`, is `Y` for an event that starts on or after the first dose, and empty otherwise, also for a participant who was never dosed. Every event stays in the table, and the adverse event summaries still count them all.
- **ADAE numbers events that start on one day the same way every time.** Two events of one participant that start on the same day had no fixed order, so `AESEQ` and the row order could differ from one run to the next. They are now ordered by term, end date, grade, seriousness and body system after the start date, so two that still tie are the same in every column. Events that start on different days keep their numbers.
- **Vital signs have reference ranges.** ADVS fills `STNRLO` and `STNRHI` for the two blood pressures, pulse, temperature and respiratory rate, which were empty. They are generic ranges for an adult at rest, written for simulation: one range for everybody, not taken from a cited source, and not for clinical use. Weight, height and body surface area have none.
- **Every page of the site has a content security policy.** Each carries it in a meta tag, first in its head, and runs no inline script: the four pages that had one load it from a file of the site, and the pharmaverse page's styles are in `site.css`. Scripts, styles, pictures and fetches come from the site itself, and fonts from Google's two font hosts; only the builder's page also runs R, from webr.r-wasm.org and repo.r-wasm.org, and it alone allows `'unsafe-eval'`, which webR 0.6.0 needs in its worker. The widgets' styles are now a style sheet the page adopts, which no policy blocks, where a browser can; elsewhere they are a `<style>` element as before. webR's files come only from the folder of its version, https://webr.r-wasm.org/v0.6.0/, not from the whole host. The settings page has a policy of its own: WebAssembly and a worker from the site or a `blob:`, and no host but the fonts'. A worker started from its own file on GitHub Pages is under no policy at all (measured), so a page's policy does not protect what a worker does or fetches.
- **A settings panel.** `StudySettings.mountSettings(target, { document, protocol })`, from a script of its own, `study.settings.js`, shows what one study file sets, on one drawing in its three sections: what the protocol says, how the trial is assumed to go, and the problems planted in it. A lock marks what comes from the protocol, a triangle a planned deviation: anything set on purpose that is not what the protocol says or, where the protocol says nothing, not what the study would have without it. So a value that is the simulator's default counts where it changes the study: 100 people screened under a protocol that needs 400, or a length of 12 months where the study would run to its last visit. A row taken out of a table counts too, and so do the same rows in another order where the simulator draws by it. Three things do not count, though they change the tables: the study's id, its start, and nobody let in against a criterion where the protocol has criteria, for that is what it asks. The simulator's own pick of unusual sites counts once, together with the sites a file keeps from it. An arm counts once in Conduct, and once more in Findings for a liver signal planted on it. A place in the drawing opens what it is, its value, where that comes from and what it was. A list and the file itself stand beside it.
- **The settings can be changed.** With `edit: true` the panel lets a reader change how the trial goes: a number, a choice, a date, a switch, or the rows of a table, such as the effects of each arm. The protocol is locked. Each planned deviation has a way back, each step can be undone, and the file as opened is one press away. What goes back has the line it had in the file that was opened, and a lab test stays worked out from the test of the same name. sim.data's own limits decide: a value it refuses stays in its field with its sentence, and a change that something else in the study stands in the way of says what to do first. The checks sim.data makes before a run are made in the panel too, so a study it will not run is named as one, with its reasons, where it is changed and beside Save. A new name of an arm, a visit, a score or a lab test is changed wherever it stands. The planted problems can be changed only after Show. Saving gives the changed study.yaml, for which the panel asks an id of its own, and leaving the page before that asks first. `onChange(document)` is given a copy after each change. Without `edit` the panel is only to be read, as it was.
- **Planted problems are covered until Show is pressed.** Until then the panel tells their number and nothing else. The simulator's own defaults are not counted, so 5% of participants let in against a criterion is none, and 10% is one. Covering is in the panel only: a saved study.yaml holds the planted problems in plain text, and the panel says so beside its buttons.
- **A settings page,** `settings.html`, with three made-up examples, and a link to it in every page's menu.
- **The panel is a bundle of its own.** `study.settings.js` defines `StudySettings`, and `study.settings.mjs` is the same as a module, but that it looks for its files beside the page: a page that imports it from another folder gives `base` itself. It has two functions, `mountSettings` and `runStudyFile`, and `version`. It is 331 KB, or 111 KB with gzip, with the viewer and sim.data's reader in it, and only a page with the panel loads it. For the panel `study.builder.js` grows by 319 bytes and stays at 246 KB, and `study.viewer.js` does not change.
- **sim.data's reader of study files is in that bundle.** The panel takes the settings, their labels and defaults from it. It is sim.data 0.8.0's, copied unedited into `vendor/sim.data/` with its record.
- **A whole number that starts with a zero.** The panel and `runStudyFile` take a study file already read, and no text. sim.data's R package refuses `seed: 012` in a file, since readers of YAML do not read it alike; a page that reads files should refuse it too, for the panel cannot see it. A file saved from the panel holds such a text in quotes.
- **The panel's styles are a sheet that the document adopts,** so a page whose policy allows no style elements has them too. A browser that cannot adopt one gets the element, as before. A page saved from the browser's menu does not hold an adopted sheet.
- **Simulate, on the settings page.** With `simulate: true` the settings panel has a button that makes the study's raw tables as it stands on the page, changes and all, and shows them under the panel in the viewer: rows, columns, one participant, each table to save as CSV, and a choice of the day where the file asks for more than one. Nothing is fetched before it is pressed.
  - It says how far it is and can be stopped, and the panel can be used meanwhile. After a change the tables stay and are marked as made before it. Why a study did not run is said in a sentence beside the button.
  - The tables are shown while the planted problems are covered, so a reader can look for them. The simulator's notes, the step it is at and a reason that may name a problem wait for Show. So does `event_id`, the simulator's own column of what made each row, which names a planted liver problem: until Show the tables on the page and the CSV files saved from it lack it, and each participant's rows are in the order in which they were entered. After Show they are the ones that `runStudyFile` and the R package make, byte for byte.
  - After another run, or on another day, the reader is at the same table, filter and participant as before, and a participant who is not in the study on that day is named as such.
  - Tables of more than 1,000,000 rows go when another run starts: in Chrome on a Mac with 8 GB, two of the largest studies at once took 6.4 GB. With the first let go, the second run of 5,000 participants took up to 5.2 GB at its peak, and the first 3.1 GB.
  - The example with a protocol takes 6 to 8 seconds in Chrome on that Mac and 30 to 75 in Firefox. Safari was not tried.
  - In a locked frame, one without an origin, a browser saves no file and tells the page nothing. The panel then saves neither a table nor study.yaml, says so in a sentence, and counts the study as not saved. Copy still gives its text. A page that hands the panel a `save` of its own is not affected.
- **Treatment codes that are held stay held.** Where a study file has `build.treatment_codes: held`, `runStudyFile` writes every arm in `Raw_Randomization` as `Blinded`, as study.portfolio does. `released`, or nothing, leaves the tables as made; anything else is refused. So is a study whose tables say an arm's name in any other place, which only a later sim.data would do, or an arm named like some other word in them (`Active`, for one); the sentence says that an arm with a name of its own avoids this.
- **A study file run in the browser, for pages that call it.** `StudySettings.runStudyFile({ studyFile, protocol })` makes the raw tables of a study.yaml with sim.data on DuckDB, in the reader's browser, and gives each as CSV text. It starts the database for a run and ends it after; a page is not given the database, and one that a page hands over is refused. `base` is to be study.builder's own folder: sim.data's files under it are run as they are, on that database.
  - It fetches about 8 MB, from the page's own site and only when called. Where the site does not compress its files it is 36 MB, and where it lets the browser keep none (`no-store`), as much for every run. In a locked frame DuckDB's engine may be fetched twice, once by the page and once by its worker: up to 16 MB, or 70 MB, and in Chrome, which keeps nothing there, for every run. Each file is given two minutes to come, so a site that compresses nothing needs a line of 2.5 Mbit/s or more, and DuckDB is given two more to start. The panel says when a file is late, and when only opening the page again can help. Nothing is sent anywhere or kept.
  - On a page with an origin DuckDB's engine is checked against its checksum before it is used, and one that is not the copied file is not started. Its worker is given that copy from memory and fetches nothing itself. In a locked frame the page checks a first copy; its worker then fetches the engine again, and that second copy is not checked. A site that sends a content security policy with its files must allow `connect-src blob:` for the worker's file.
  - It needs a page on https (or this computer's own address), for the tables' checksums.
  - At most 5,000 participants are screened, and participants × planned visits × snapshot days is at most 96,000, which is 5,000 on the default 8 visits and 2 days. Long studies and high rates make more rows, so a run also ends above 2,000,000 rows, or 5,000,000 over its days.
  - In Chrome on a Mac with 8 GB of memory, 5,000 participants with the default settings took 35 to 50 seconds and up to 3.5 GB; 1,700 on a plan of 51 visits took 33 seconds and 4.3 GB. The page stood still for 5 to 7 seconds while the largest table was written. A signal stops a run.
  - Cells in the CSV that start with `=`, `+`, `-` or `@` are written as they are. A spreadsheet may read them as formulas.
  - The repository grows by 35 MB, for DuckDB's files.

## Tests

- `scripts/real-r-adam.R`, new, runs the ADaM workflows on tables small enough to read: each kind of event start for `TRTEMFL`, and each vital sign's range. `npm run test:r` runs it, and so does `Rscript scripts/real-r-adam.R` with workr, duckdb, dplyr and yaml installed, with no download.
- A new test holds every page of the site to its policy: the tag first in its head, no inline script, event handler or style, and no host the policy does not name. Another fails if a script the site ships (`dist/*.js`, `dist/*.mjs`, `site/*.js`) holds `eval(`, `new Function(` or a `setTimeout` or `setInterval` given a string.
- New tests of the run of a study file, with stand-ins for DuckDB's worker: where files may come from, redirects, a changed engine, a file or a module that does not come, the locks, stopping, one study to a database, and the size limits; and of the CSV against what R wrote.
- `npm run test:duckdb` runs a small study in a real browser and compares every raw table with the R package's, with treatment codes released and held. Then it goes through the settings page by its buttons, under the page's own content security policy, and listens on the page and in its workers for anything that policy refuses, which is nothing: a changed study, Stop, a second run and refusals. DuckDB's files and sim.data's are redirected to another host one at a time, under that policy and with its tag taken out. **CI does not run it**: it is run by hand, with an installed Playwright.
- New tests of the bundles: the public names of `study.builder.js` and `study.settings.js`, that each looks for its files beside its own script and not beside the page, and that the two on one page give their elements different ids.
- New tests of Simulate on the panel, with stand-ins for DuckDB and sim.data's run: nothing fetched before a press, stopping, older tables, a second run at the same place, leaving the page, a locked frame, and nothing planted told by a run that is done, stopped or refused, nor by its tables.
- New tests of the settings panel: what counts, that nothing planted is told before Show anywhere in the page or its state, hostile texts, very large and empty studies, the page's examples against sim.data's reader, and the copy of sim.data by checksum.
- New tests of changing settings: each kind of setting changed, refused and gone back; a thousand random series of changes with undo and redo, each file read by sim.data and each series back at the opened file, byte for byte; the same file covered and shown; and nothing planted told after a change or a refusal.
- New tests that the panel says of a study's tables what sim.data's own checks say in DuckDB, each of the 69.

# study.builder v0.11.0

Three things: gsm's full set of metrics (by country, by participant and for the study, and the site risk score, beside the twelve site metrics); more of a CDISC USDM protocol read and shown; and Save study.yaml, the study as one file for study.portfolio and sim.data. Every table a study had before is as it was; the reporting tables gain rows. The hosted protocols and studies are rebuilt with the new metrics and the new protocol fields.

## What's new

- **Every metric gsm.kri and gsm.qtl have.** By id and kind: site metrics `kri0001` to `kri0015`, with `kri0013` to `kri0015` new; the site risk score `srs0001`; country metrics `cou0001` to `cou0015`; the participant metric `pat0015`; and the study-level limits `qtl0001` and `qtl0002`. Their workflows are copied from gsm.kri 1.7.0 and gsm.qtl 1.4.0, each folder with its record of where it came from.
- **What was there stays as it was.** Every table a study had keeps its rows and their order. Results and Bounds gain rows after the old ones. Metrics gains rows after the old ones, and up to five columns that new metrics bring: `ScoreCol`, `WindowDays`, `Priority`, `nPropRate` and `nNumDeviations`. A new column comes before the last one, `MetricID`, and one a study already has (`Priority`, most often) stays where it was.
- **A new mapped table.** A study with eligibility (IE) and protocol deviations (PD) gains the raw.rbqm table `Mapped_EXCLUSION`, which `kri0014`, `cou0014` and `qtl0001` read.
- **A metric that cannot run says why.** One whose tables a study lacks is named in the study's notes, with the table it lacks.
- **The RBQM view is unchanged.** It shows the same twelve site metrics, `kri0001` to `kri0012`.
- **Country scores with few countries.** A country's score from a normal approximation can be no larger than the square root of the number of countries, so with three countries or fewer it never reaches 2: no country gets an upper flag on those metrics. The low flag at -1 on `cou0001` and `cou0002` can still be reached, and `cou0013` to `cou0015`, which flag on the value itself, are unaffected.
- **The site risk score.** It weighs each site's flags on the site metrics that ran in that study and carry weights, as a share of the most they could weigh, and is empty when none carry weights. It has no flag of its own.
- **More of a USDM protocol is read.** The title is the one marked official, or else public, and no longer the first in the file, which is often the acronym. New, each only where the file has it: the acronym, the short title, the therapeutic area in the file's own words, the investigational product, the planned age, and the eligibility criteria as plain text, with powers (10⁹) and table rows kept apart, an old document's dashes read as dashes, and struck-out text left out and counted. The study's Design view shows them. None of them changes a simulated row.
- **What was not read is said.** After the notes there were, a protocol now lists what else its file holds that a study could use: the study type when it is not interventional, cohorts, doses, devices, procedures, the sponsor, sites, amendments and so on, with how many. The Design view has them under "Notes on reading the protocol file". A planned number below 0 is left out, with a note, from a protocol file too. A file of a later USDM 4 version is read with a note that names its version.
- **The texts read of one file have a limit,** said in a note when it is met, and what a text refers to is read once, so a file made of texts that refer to each other does not hold up the page. A file with thousands of visits that share one name is still slow to read, as it was before.
- **An arm may carry a weight.** `{ name, weight }` beside a plain name, for the randomization ratio a person adds. It is kept in files, settings and studies, and shown; it is not simulated yet. `StudyBuilder.armNames` and `StudyBuilder.ageSaid` are new.
- **A weight is a number.** An arm's weight must be a number above 0, or a plain decimal number in quotes; `true`, `[3]` and `0x10` are refused, as the schema says. An arm with no weight is shown by its name alone. A file whose parts are shared, or that loops, is read in time.
- **The protocol format is written down.** `protocols/protocol.schema.json` is a JSON Schema of `study.builder/protocol/1`, with two made-up examples. Every file saved before is still one, and opens as it did. A study.builder before this one passes over the new fields, and drops an arm that carries a weight.
- **An objective's and an endpoint's text is read as plain text,** as the eligibility criteria are, with what it refers to filled in. Before, whatever stood between a `<` and the next `>` was dropped. Two texts in CDISC's examples are whole again: the Alexion protocol's safety endpoint, five list items that ran together and now each start with a dash, and the observational example's second objective, which ended "over the age of" and now ends with the reference the file gives, `[min_age]`, in square brackets since the file gives no value for it. A `<` in a design kept in a file stays as typed.
- **The hosted protocols and studies are rebuilt.** The five protocol files hold the official title and the new fields, and their `notes` say more. The protocols' studies and the hosted ready-made studies carry every gsm metric their tables allow, and a note names the rest.
- **No two studies in the list have the same name.** CDISC's pilot and its copy with devices have one title, so in `studies/index.json` each now says which file it is from: "…(CDISC PILOT - LZZT, from CDISC_Pilot_Study.json)" and "…(CDISC PILOT - LZZT, from devices.json)". `npm run studies` stops if two names are equal.
- **Save study.yaml.** Beside the ways to keep the form's settings: the study as one file for study.portfolio, which owns its layout, and sim.data, which reads it from 0.5.0 (`ds_run(config = "study.yaml")` in R, `runStudy(db, engine, { config })` in the browser). With a protocol it is a zip of the file and the protocol it points to. It holds only what the form and sim.data both have and mean the same by; the screen names what is left out (outliers, drug-type adverse events, raw domains and layers), and the README goes through every setting. The efficacy score in the file needs sim.data 0.7.0 or later; 0.5.0 refuses it. A protocol without arms does not run, since sim.data needs at least one arm; the screen says so after saving. The studies built here are not made from the file yet, and no table changes. `StudyBuilder.studyYamlOf`, `studyPartsOf`, `yamlOf`, `COUNTERPARTS` and `STUDY_YAML_FORMAT` are new.

## Tests

- New tests of `study.yaml`: with and without a protocol, for all five; against a copy of study.portfolio's schema; names and texts made to break it, and numbers and dates at their edges, read back by the rules of YAML 1.1 and 1.2.
- New tests of what is read of each of CDISC's five files, field by field against values read by hand; of damaged and hostile files; of arms in both forms through the form, the settings, the views and saved files; of files saved before; and of the format's schema.
- As before, `npm run test:r` holds a hosted preset to its key: the study its settings build in R today is the one hosted, with the same key.
- New tests that the two repaired texts of the design are whole, and that a `<` in a design is kept.
- `npm run presets` writes `presets/index.json` the way `npm run format:check` wants it, so a rebuild needs no second step. The file itself is unchanged.

# study.builder v0.10.0

Fixes to the phone layout and to two page faults, a picture for shared links, and a clearer failure for a page's own part of the Overview. The data, the R code and the saved studies are unchanged from v0.9.1.

## What's new

- **Every section tab is in sight on a phone.** At phone width the viewer's rows of tabs now wrap onto a second line, so Reporting is no longer off the edge until the row is swiped.
- **A malformed address no longer stops a page.** An address such as one ending `#%E0` stopped the study page and the builder page loading, with no message. The study page now opens its first study, and the builder page the empty form.
- **`overviewTop` says when it fails, and can clean up.** If the page's own part of the Overview throws, its place now says so and the error goes to the console; before, it vanished silently. It is called each time the Overview is drawn, and may return a function, which is called before the Overview is drawn again, when another view opens and when the study view is destroyed. It is an option of `mountStudy` only. Views of a page's own passed to the viewer may likewise return a function from `render`.
- **Boxes that scroll sideways stop watching their size.** Each redraw used to start new size watchers that were never stopped. They are now stopped before a view is drawn again and when the study view is destroyed.
- **A picture for shared links.** Every page now carries a description and link-share tags (Open Graph and a large Twitter card) that point at `share.png`, a 1200 by 630 picture of the site's name, its one-line description and the three modules' icons. `npm run share` draws it again from `scripts/share/share.html`, with a Playwright already installed.
- **The two redirect pages have no icon.** `protocols.html` and `portfolio.html` only send a visitor on to the study list. They have no header, so they have no GitHub icon.
- **Known small thing.** The demo video on the home page and its poster still show v0.8.1.

## Tests

- Nine new tests: the two pages with a malformed address, `overviewTop` drawn, stopped and failing, the size watchers stopped, and the share tags on every page with the picture's size.
- The header test now fails for any page that has neither the GitHub icon link nor the marks of a redirect page.

# study.builder v0.9.1

The header's link to the repository is now a GitHub icon at the right end of the header on every page that has one. Its accessible name is "study.builder on GitHub".

## What's new

- **A GitHub icon in the header.** It replaces the text link, sits at the right end of the header on every page that has one, and takes the page's light or dark colors.
- **Nothing else changed.** The data, the R code, the modules and the saved studies are as in v0.9.0.

## Tests

- A new test checks that every page with a header has exactly one link to the repository there, with an icon and an accessible name.

# study.builder v0.9.0

**See it move:** [the site](https://jwildfire.github.io/study.builder/), redesigned: open the new home page, then try each module on its own page.

A redesign of the site and of the three modules: Studies, Builder and Viewer. The data, the R code and the saved studies are unchanged from v0.8.1.

## What's new

- **A shorter home page.** It opens with what study.builder is and two buttons, Open a study and Build your own. Below that are a demo video and a How it works section. A link leads to a new About page.
- **An About page.** It explains the stack from top to bottom, where the simulation happens, what each part is built on and which R packages are used.
- **An icon for each module.** Studies, Builder and Viewer each have their own icon, used on the home page and on the module pages. The site has a new tab icon too.
- **Each module's demo has its own page, with notes.** The study list, the builder and the viewer are each live on their own page. Notes sit in a sidebar beside the part, and numbered markers on the part show what each note describes. A button at the top of the sidebar hides the notes, and the part then takes the whole width.
- **The modules look different inside.** The list of studies is now short lists, not a table and cards. The builder's form groups its options, with some rows that open and close. The viewer's sections and views are laid out afresh, with a table drop-down on narrow screens and a list of tables beside the table on wide ones. The save, download and file buttons moved into labeled groups, so the README's wording for them changed too.
- **Two small additions for pages that embed a module.** The builder takes an `opened` option: the option rows that start open, by key. The viewer takes `overviewTop(box, study)`, which draws the page's own part above the Overview.
- **If you embed the viewer or the builder, check your styles.** Markup and class names changed. Custom CSS or scripts that target the old class names need updating. Among the names that are gone: `sb-cards`, `sb-card` and its parts, `sb-item`, `sb-protocol-ask`, `sb-studies-table`, `sb-item-words` and `sb-study-data`. `sb-warn` became `sb-note`. The viewer's tab rows now sit inside a `sv-sections` box, and its table list is `sv-rail`. New class names include `sb-study-top` on the open study, and `sb-study-main` and `sb-study-facts` on the rows of the study list.
- **If you embed a module, five things changed by default.**
  - The builder's option rows start closed. To have some open, name them: `opened: ['layers', 'domains']`.
  - The viewer shows its list of tables only in the Tables and Columns views, and the Data section opens on Tables, not on Pipeline.
  - Some buttons have new words: "Save" is now "Save in this browser", inside a "Save or download" group, and the study list and the open study use "Open", "Customize", "Customize and rebuild" and "Download". A script that finds a button by its text needs updating.
  - A box that scrolls sideways, such as a wide table, can now take keyboard focus. Each one adds a Tab stop to the page.
  - The base text size went from .95rem to 1rem, and the `sb` box is now a size container (`container: sb / inline-size`).
- **Known small things.**
  - On a phone-width screen (390 px) the top menu wraps to two lines.
  - The Switch study menu clips long names when notes are showing.
  - On a phone-width screen the viewer's last section tab, Reporting, is off the edge until the tab row is swiped sideways.
  - After a build, the builder page's notes still describe the form.
  - The Overview's box for a Sim Study picture is a placeholder.
  - The demo video on the home page was recorded just before the release, so its header reads v0.8.1.

## Tests and provenance

The data, the R code, the simulator copy, the protocols, the presets and the saved studies are unchanged from v0.8.1: same keys, same tables. The build tests were extended for the new pages and notes.

# study.builder v0.8.1

**See it move:** [the builder](https://jwildfire.github.io/study.builder/), live: press SDTM, build a study and open LB.

A fix to lab dates in the SDTM and admiral layers of a study built from settings. No saved study, raw table or light ADaM table changed.

## What's new

- **A lab result in SDTM is dated by its visit.** LB's date (`LBDTC`) is now the date the participant made the visit the sample was taken at, from the raw visits table. Before, in a study built from settings, every lab result had a snapshot's date, not its visit's, because the raw labs table holds that there. The study day (`LBDY`) and sequence number follow.
- **admiral's lab tables follow.** ADLB's analysis date and day, its baseline, change from baseline and on-treatment flag, and ADLBHY's 14-day window all start from `LBDTC`. In such a study they stood on snapshot dates; they now stand on the visits' dates.
- **What was right all along.** A study made from a protocol: its raw lab dates were already its visits' dates, and its tables come out the same as before. The light ADaM tables and the site metrics do not read the raw lab date, and none of the eleven saved studies has an SDTM or admiral layer.
- **The raw labs table is as it was.** In a study built from settings `Raw_LB.lb_dt` still holds a snapshot's date on every row. That belongs to the simulator and is not changed here. Read a lab's date from its visit.
- **A study built from settings is still not lifelike in its dates.** The simulator dates most of its visits after the last snapshot, and gives some participants more than one result for a test at a visit. Lab dates now agree with the visits table, so most fall after the last snapshot too: 11,565 of 18,000 in the check's study. Those are the simulator's as well.

## Tests and provenance

`npm run test:r:pharmaverse` has five new checks. Four are on a study built from settings: every SDTM lab result carries its visit's date; a participant has a lab date for each visit, later at each later visit; and every result in ADLB, and every ALT, AST and bilirubin result in ADLBHY, has its visit's date as its analysis date. The fifth runs the rule on a hand-made table. Run without the fix, all five fail.

# study.builder v0.8.0

gsm's four data quality metrics, and a ready-made study that holds them. No other saved study changed: same keys, same checksums.

- **Twelve site metrics, where there were eight.** Query rate, delayed query resolution, delayed data entry and data change rate are added (`kri0008` to `kri0011`). They are gsm.kri v1.7.0's own workflow files, copied byte for byte. A metric runs when the study has the tables it reads, so these four run only in a study built with data queries, data entry and data changes; any other study still gets eight.
- **A study for monitoring (`cdisc-pilot-monitoring`).** The CDISC pilot protocol's design and seed, with those three tables: 7,072 queries, 28,288 data entry rows and 113,152 data changes. All twelve metrics run at each of its 7 monthly snapshots. The file is 5.8 MB, against 2.3 MB for the pilot protocol study.
- **It is not the pilot protocol study with tables added.** The extra tables change what the simulator draws, so its sites and participants are different ones. Anything that names the pilot protocol study by its key is unaffected.
- **A manifest of gsm's workflows (`vendor/gsm`).** Every workflow the gsm packages offer at the versions used here: 67 files (mappings, site and country metrics, study-level limits, reporting tables and report modules), cut by workr's `pkgManifest()`, with an index that says what each one reads and writes and whether R in the browser can run it. The index is a reading of each file, not a run. A test fails when a workflow copied elsewhere in `vendor/` no longer agrees with it. Nothing that study.builder builds or runs changes; the folder adds 232 KB to the site.
- **Read this before using the four new metrics.** The simulator makes these three tables alike at every site: the query rate is exactly 6.25% everywhere, and no site is flagged on any of the four at any snapshot. They show that the workflows run. They do not yet show a site that stands out, and their levels are not lifelike (about three queries in four are counted as open over 30 days).

# study.builder v0.7.2

The ten ready-made studies, built again. No row, column or key changed.

- **One note inside each study.** ADSL's first-dose date said it fell back on "the enrolment date". The workflow was fixed in v0.7.1; the saved studies now say "enrollment" too. Compared value by value with the studies they replace, nothing else differs but the seconds each took to build.
- **Same keys, new checksums.** A study's key is unchanged, so anything that names a study by its key still opens it. Each file's checksum in `studies/index.json` is new, so a copy kept elsewhere should be fetched again.
- **The real R check has 25 minutes**, up from 15. It ran out once on v0.7.1 with no check failing.

# study.builder v0.7.1

Spelling and two notes of credit. No table, column or file changed.

- **Enrollment, with two L's.** The raw table list said "Enrolment", and two column labels said "Enrolment date". The Randomization table's label and the License fact on a protocol are American spelling too, as are the pages' footers.
- **admiral's license.** `workflows/admiral/Admiral.R` says that the Hy's Law lines copied from admiral's template are under the Apache License 2.0, and links to it.
- **Whose example data.** The Pharmaverse check page says the values it shows are pharmaverse's public example data.

# study.builder v0.7.0

Two new layers, made with pharmaverse packages and only when a study asks for them: SDTM by sdtm.oak, and ADaM by admiral off that SDTM. Nothing changed in the layers there were, in the feed or in any saved study.

- **SDTM (`sdtm`).** DM, AE and LB, from the raw tables, by [sdtm.oak](https://pharmaverse.github.io/sdtm.oak/) 0.2.0. Sex, race and the yes or no answers are mapped to CDISC's code lists; dates are ISO 8601 text; sequence numbers and study days are sdtm.oak's.
- **ADaM by admiral (`adam.admiral`).** ADSL, ADAE, ADLB and ADLBHY, by [admiral](https://pharmaverse.github.io/admiral/) 1.5.0. ADLBHY is admiral's own Hy's Law template: each ALT, AST and bilirubin result with its flag, and one row a participant saying whether an enzyme rise was followed within 14 days by a bilirubin rise.
- **Beside the ADaM layer, not in place of it.** The light ADaM tables (`adam`) are as they were, column for column. A page or chart that reads them needs no change.
- **Only when asked for.** Press SDTM or ADaM (admiral) in the builder, or name them in `layers`. The first such build fetches the two packages, about 10 MB more; any other study fetches nothing more.
- **Checked against pharmaverse's data.** `npm run test:r:pharmaverse` runs the same functions on pharmaverseraw and pharmaversesdtm and compares with pharmaversesdtm and pharmaverseadam, using diffdf. The site has the result on a page, [Pharmaverse check](https://jwildfire.github.io/study.builder/pharmaverse.html): every variable that differs, on how many rows, and why. The Hy's Law flags agree on every row compared.
- **A workflow each, with one step.** `workflows/sdtm/` and `workflows/admiral/` hold a YAML file a table and one R file of functions. A step calls a function, since admiral and sdtm.oak take expressions a YAML file cannot carry.

## What it is not

- Three domains. There is no exposure, disposition or death data in the simulator, so admiral's variables from those are not made.
- No define.xml, transport file or supplemental qualifier, and no tables or listings.
- The ready-made studies were not rebuilt: none has these layers yet.
- No one has reviewed the tables for a submission. Every row is synthetic.

## For a page that copied v0.6.1

- Nothing a host uses changed. Copy `dist/` again to offer the two layers in the builder.
- `LAYERS` has two more entries, each marked `standard: false`; `DEFAULT_LAYERS` is unchanged.

# study.builder v0.6.1

Names on the site. Nothing changed in the app's functions, the feed or any study.

- **Study list.** The Portfolio page is called the Study list, at `studies.html`. The old address, `portfolio.html`, takes a reader there and keeps the part after the `#`.
- **Study viewer.** The Study view page is called the Study viewer. Its address is unchanged (`study.html`).
- **Order.** The menu and the home page read Study list, Study builder, Study viewer.
- In code nothing is renamed: `mount`'s `links.portfolio`, the `src/portfolio` folder and `mountPicker` are as they were.

## For a page that copied v0.6.0

- Copy `dist/` again only if you want one sentence the app says to read "from the study list". Nothing else a host uses changed.
- A link to `portfolio.html` on study.builder's site still works.

# study.builder v0.6.0

Every ready-made study now has its data saved: all five example protocols, and the two presets that were settings only. Nothing changed in how a study is built, and the three studies saved before keep their files, checksums and keys.

- **A saved study for each example protocol.** Each of CDISC's five example protocols has a study built on its schedule and kept beside it (`protocols/<id>.study.json.gz`), so its row in the portfolio says "Data ready" and opens at once, as well as opening in the builder. Each is what the builder's form builds after it takes the protocol, at a size chosen to fetch quickly, with every monthly snapshot:

  | Protocol                         | Saved study            | Simulated                            | File   |
  | -------------------------------- | ---------------------- | ------------------------------------ | ------ |
  | CDISC pilot (LZZT)               | `SIM-CDISC-PILOT-LZZT` | 120 participants, 12 sites, 7 months | 2.4 MB |
  | CDISC pilot with devices         | `SIM-LZZT-DEVICES`     | 120 participants, 12 sites, 7 months | 2.4 MB |
  | Wilson disease (ALXN1840-WD-204) | `SIM-ALXN1840-WD-204`  | 20 participants, 2 sites, 3 months   | 0.3 MB |
  | Nasal glucagon (LY900018)        | `SIM-LY900018`         | 75 participants, 8 sites, 3 months   | 0.7 MB |
  | Observational (SCOPE1)           | `SIM-SCOPE1`           | 120 participants, 12 sites, 3 months | 0.6 MB |

- **Their names start SIM-.** A saved protocol study's id, in its tables and its downloads, starts `SIM-`, so no file carries a real trial's identifier alone. A study a reader builds from a protocol in the form still takes the protocol's own name (see the known faults).
- **The two presets that were settings only.** "Phase 2 virology, many outliers" is saved with every monthly snapshot (8.1 MB) and "Phase 3, large" with its last snapshot only (4.3 MB; every month would be several times that).
- **The feed.** Each protocol's entry in `studies/index.json` has a `build` (file, checksum, key), `facts.study` names the saved study, and `about` says what was simulated. All ten entries now have a build.
- **The study page** opens a protocol's saved study at `study.html#protocol:<id>`.
- **How they are made.** `protocols/builds.json` is the hand-written list; `npm run protocols:build` builds each with real R and writes `protocols/built.json`; `npm run protocols:build:check` holds the files to it, and runs in CI. `npm run presets -- <id>` builds only the presets named and keeps the others' files as they are.

## For a page that copied v0.5.2

- Copy `dist/` again, `studies/index.json`, `presets/index.json` with the two new study files, and `protocols/` (five new study files, `builds.json`, `built.json`; the protocol files are unchanged).
- **`openListed` on a protocol entry now opens its saved study**, since the entry has a build. A page that wants the protocol itself, to build on, asks for `openListed(entry, { as: 'config' })`.
- A list kept to `built: true` now holds all ten entries; one kept to `built: false` holds none.
- A page that mounts the portfolio and serves `protocols/built.json` gets an Overview button on each protocol's row; without that file nothing changes.

## Not right in the saved studies

- Each protocol study says "Oncology": the simulator names three therapeutic areas and none fits these protocols, so the builder's usual one is used and it shapes the results a little.
- Three schedules end within two months (day 54, 34 and 43); the simulator follows a study for 3 months at least, so those studies run 3.
- The other known faults are listed in the repository's issue "Known faults in v0.5.2".

# study.builder v0.5.2

Wording again: v0.5.1 left the simulator's plain name in every study's own notes. No table changes.

- **A study's notes name the simulator for what it is.** Five sentences that every built study carries in `notes`, and shows in the Overview under "What a study built here is, and is not", credited gsm.datasim with the study results, the study profile, the study design and the two things it is asked to do differently. Those are additions of the modified copy, not in Gilead's gsm.datasim 2.1.0, and the sentences now say so.
- **Who made a raw table.** A raw table's `made.workflow`, in a study file and in a downloaded study's manifest, is `gsm.datasim (modified copy)` where it was `gsm.datasim`.
- **CDISC's attribution where a protocol's schedule is shown.** The schedule grid, in the builder's form and in the study view's Schedule, ends with the attribution its protocol carries. The builder's list of ready-made protocols says whose they are. Both are in the widget itself, so a page that mounts it shows them with no footer of its own. A list of protocols a host passes in shows an attribution only where an entry has one (`attribution`).
- **The build form keeps your place.** Changing a field and moving to the next, by Tab or by a click, drew the form again under the reader: focus was thrown off, and what was typed next went nowhere (30 participants then 7 sites left Sites at 20). The form is now drawn again once focus has landed and focus is put back on the same field. Found by a reviewer, whom it cost two builds.
- **A changed file says it is changed.** `vendor/gsm.reporting/workflow/3_reporting/Results.yaml` differs from gsm.reporting v1.1.7 by one name; it now carries a notice of change at its top (Apache License 2.0, section 4(b)). `SOURCE.json` had the change already.

## For a page that copied v0.5.1

- Copy `dist/` again, `r/builder.R`, and `vendor/gsm.reporting/` (one file changed, a comment only) with `src/engine/files.js` or its built form.
- Copy the three ready-made study files with `presets/index.json` and `studies/index.json`: the files are new bytes with new checksums, since their notes changed. Each keeps the key it had in v0.5.0 and v0.5.1: no table changed.
- A page that reads a raw table's `made.workflow` will find `gsm.datasim (modified copy)`.
- Nothing changed in `protocols/` or `vendor/gsm.datasim/`.

## Not fixed here

- A study built from an example protocol takes the real trial's identifier as its name, and real arm names; nothing on a host's chart tabs says it is simulated. A default name that starts `SIM-` would change every such study's tables and key, so it waits for a version that is not wording only.
- The copy of gsm.datasim's `DESCRIPTION` carries its three authors' email addresses, as Gilead published them. Removing them would leave the copy with no maintainer address, which R requires of a package; it waits on Jeremy's answer about the author list.
- Two from v0.5.1's list: the pilot labelled "Inflammation", and the builder saying R must be downloaded after a host has started R.
- A snapshot of the pilot protocol study "as it stood" on a date holds some later dates; the study view says "1 countries"; lists say "40 participants" where 29 are enrolled.

# study.builder v0.5.1

Notices and wording. No change to what a study holds: the same settings give the same tables and the same key as v0.5.0.

- **The simulator is named for what it is.** The app, the site and these notes said studies were made by gsm.datasim 2.1.0. What is copied in is a modified copy: Gilead's v2.1.0 with a study design, study options, a study profile and study results added, about 2,050 lines in 13 files, kept at jwildfire/gsm.datasim (branch `safety-results-2.1`). The additions have not been raised with, reviewed by or endorsed by gsm.datasim's maintainers. The study view, the builder, the pipeline, every page's footer and the README now say "a modified copy of gsm.datasim". Where the notes below say gsm.datasim made something new, they mean that copy.
- **The copy says so itself.** Its `DESCRIPTION` says it is modified and by whom, each changed file carries a notice of change and each added file a notice that it is not part of gsm.datasim 2.1.0 (Apache License 2.0, section 4(b)). Comments and package metadata only: no code changed. `vendor/gsm.datasim/SOURCE.json` records the new commit and says the copy is modified.
- **CDISC's attribution travels with the protocols.** Each of the five example protocols (`protocols/*.protocol.json`) now carries in its `source` the attribution CDISC's DDF-RA asks for, the licence (CC-BY-4.0) and its address, the repository, commit and path it was read from, and a statement that it is changed from CDISC's file. `protocols/index.json` and the studies feed carry the attribution for each protocol too (`license`, `attribution`), the study view's Protocol view shows it, and every page's footer has it. The record in `vendor/cdisc-ddf-ra/SOURCE.json` names the licence plainly.
- **What is sent.** The pages said "Nothing is sent anywhere." A build downloads R and its packages from webr.r-wasm.org and repo.r-wasm.org. They now say no study data is sent, and name the two hosts.
- **How long.** A first build is "about a minute", not "about half a minute": it was measured at 61 to 78 seconds.
- **Adverse event terms.** They are a short hand-written list, not coded with MedDRA or taken from its files; the notes now say the body-system names are the familiar ones MedDRA also uses.
- **Licence text.** The copies of gsm.kri, gsm.reporting and the gsm.mapping vital signs workflow have the Apache License's text beside them.
- **README.** Its status line named v0.4.0 as the latest release at the v0.5.0 tag. Fixed.

## For a page that copied v0.5.0

- Copy `dist/` again, and `vendor/gsm.datasim/` (eight files changed, comments only, so their checksums changed) with `src/engine/files.js` or its built form.
- Copy `protocols/` and `studies/index.json` again: every protocol file has a new checksum, and the feed names them.
- A ready-made study has the same key as in v0.5.0. The three study files were built again and are new bytes (their checksums in `presets/index.json` and the feed changed; the files now say "a modified copy" in their own description), so a page that checks a study file against a checksum should copy the file and the list together.
- New, optional: `license` and `attribution` on a feed entry and on what `listStudies` and `describeStudy` return. Show the attribution wherever a protocol's content is shown.

## Not fixed here

- The build form redraws when a field changes and can lose the reader's place.
- The ready-made CDISC pilot study says its therapeutic area is Inflammation; the protocol is Alzheimer's disease. The simulator names three areas and that is the nearest.
- After a host page has started R for its own use, the builder still says R must be downloaded.

# study.builder v0.5.0

Released 26 November 2026. The sizes by which phase and therapeutic area shape the data are guesses at what is believable, not fitted to data, and have not been reviewed by a clinician.

- **The study view is in five sections.** Overview; Design (Protocol and Schedule); Data (Pipeline, Tables, Columns); Operations (RBQM, Safety, One participant); Reporting (Efficacy, Adverse events). A section's views are a second row of tabs under it. Protocol takes the place of the Design tab and shows the protocol in full: what it is and where it was read from, arms by epochs, objectives with endpoints and estimands, every scheduled activity with whether it is simulated, and what the reader left out. RBQM is sites by metrics, a cell the flag and score {gsm} gave. Safety is adverse events with no arm named: totals, the commonest terms, and counts by body system. Adverse events, under Reporting, is participants with each term by arm. All four are drawn from tables the workflows made; no chart library is loaded. A page with charts of its own passes `operations: false` to `mountStudy` or `mount`, and RBQM and Safety are left out. study.viewer takes `sections`; with none it is one row of tabs as before. An address that names the view `design` opens Protocol.
- **Every row of the portfolio is a study's configuration.** The ready-made protocols are rows of the studies list, where they were a page of cards; the Protocols page points there. Every row has Open in builder. A row whose build is kept (it has data) also has Overview. Build, Edit and Use are gone from the list.
- **One studies feed.** `studies/index.json` lists every study a reader can have in one array: each entry a configuration (`kind`: `settings` or `protocol`) with the facts to draw a line, and a `build` on those whose data is kept, with a checksum for every file. Its format is written down in `studies/studies.schema.json`; an id is never used again. The presets and protocols lists stay as they are. `npm run studies`, `npm run studies:check`.
- **Four functions with no page**, plain JSON in and out: `listStudies(url, { kinds, built })`, `describeStudy(entry or study)`, `openListed(entry)`, which refuses a file that is not the one the feed names, and `readTable(study, layer, id)`. Building is `buildStudy`, as before.
- **A picker.** `StudyBuilder.mountPicker(target, { onPick })` draws the feed a line a study: name, facts, a mark for ready data or protocol. It picks and does nothing else; the page decides what a pick does.

- **Phase and therapeutic area shape the data.** They were labels. gsm.datasim's staging copy now has a study profile, written in one place (`study_profile(phase, therapeutic_area)`), and the study results follow it. Phase 1: labs spread less (on sodium about 0.9% of results out of range where Phase 2 has about 2.5%), 30% of serious adverse events are not serious, and 20% of events are a grade lower. Phase 3 and 4: labs spread a little more (about 4.3% out of range at Phase 3). Oncology: gastrointestinal, general and nutrition events are 1.4 to 1.5 times as common, 8% more events are serious and 15% a grade higher, and liver and kidney rises are 1.5 times as common. Virology: infections 1.5 times as common, twice as many participants with raised liver tests from the start. Inflammation: musculoskeletal, infection and skin events 1.3 to 1.4 times as common. The study table says an indication that fits the area, or the protocol's own. Nothing else moves: the number of participants, visits and events, vital signs, ECGs, scores and who leaves early are as before. Every number is a guess at a believable size, not fitted to data. A study's notes say what its profile changed. `PROFILE_SAID`, `profileSaid`.
- **Every example protocol CDISC publishes reads and builds.** The reader was held to one protocol, the pilot. It now reads all five USDM 4 examples in CDISC's reference set: the pilot, the pilot with devices, a single-arm study with 51 visits and a decision point, a crossover with several visits on one day, and an observational study. Each builds a study in real R on its own schedule. A file of a USDM version before 4 is refused in a sentence. `protocol.notes` says what a protocol holds that is not simulated: other timelines, decision points, visits that share a day, activities timed within a visit. Two wrong readings are fixed: an endpoint is no longer tied to a lab by a loose word, and the efficacy score offered is an estimand's or a primary endpoint only. The form offers all five, and the site has a Protocols page. `READY_PROTOCOLS`, `npm run protocols:all`, `npm run test:r:protocols`.
- **The builder makes no data.** The last of the builder's own data-making R is gone: vital signs, site ids, the study table's phase and area, and gsm's column names are now gsm.datasim's to make (its staging copy: `specs`, `site_id_prefix`, `phase`, `therapeutic_area`, `column_names`). The fenced block in `r/builder.R` is empty and a test holds it empty. Every raw table but vital signs is the same as before, byte for byte. Vital signs are now the same in every snapshot that holds the visit. On a protocol, a lab's toxicity grade differs from v0.4.0, because the schedule is applied once and not twice.

<!-- goal 3: a trial that behaves like a trial -->

- **Adverse events follow the arm, and have terms.** Adverse events carry a preferred term and a system organ class from a short list of gsm.datasim's own (about 40 terms in 12 classes; it is not MedDRA). A term typical of a study drug is 1.5 times as common on an active arm, or as many times as the study says. A participant with a simulated rise in liver tests, in creatinine or in QTc usually has an event that says so. A serious event is grade 3 or more and one that is not is 3 or less. No event is added, removed or moved: who had an event, when, and whether it was serious are as before, so every site metric is unchanged.
- **Participants can leave early.** A study may say what share of enrolled participants leave by its last visit (`assumptions.dropout`, and `dropoutByArm` for an arm that differs). After a participant's last day they have no visits, labs, vital signs, ECGs, scores, deviations or new adverse events, and the study completion and treatment completion tables say who left, when and why, and who finished. The form has the field under Assumptions; none leave unless asked.
- **A model of the efficacy score.** The Efficacy summary workflow gains a model: at the last visit, change from baseline by arm with the baseline score as covariate. Each arm that is not the reference arm gets an adjusted difference, its standard error, a 95% interval and a p-value, as more rows of the same one-row-a-result table, and the Efficacy tab shows them under the chart. The model is fitted by `EfficacyModel()`, in an R file beside the workflow that calls it by name (`workflows/analysis/EfficacyModel.R`), since a query cannot fit it; the builder's own R derives nothing.
- **Adverse events by arm.** A new analysis table, by workflow: events, serious events and participants with an event, by arm, body system and term, with the arm's share.
- `readAssumptions`, `ASSUMED`, `DEFAULT_ARMS`; `builder_run(assumptions = )`; gsm.datasim's staging copy: `results$events`, `results$dropout`, and `apply_study_results(snapshot_date = )`.

<!-- end goal 3 -->

# study.builder v0.4.0

Released 26 November 2026.

- **A Pipeline view.** The study view has a Pipeline tab. On top is the study's config: what it was asked to be (size, seed, snapshots kept, domains, layers, protocol, efficacy score), what built it and its key, with a Settings file button. Under it is every table in columns by layer, a card for each raw table and for each workflow. Pick a card and what it was built from and what is built from it are marked, however far, and the workflow is shown as it is written: what it says of itself, the columns it needs, and its steps in order with what each is told, queries included. Open the table goes to it in Tables. The layout follows workr's own workflow explorer. R hands each workflow back with the table it made (`table.definition`); nothing is run or changed for it. `pipelineOf`.
- **A home page with pictures.** The site's home page shows how a study is made as six stages in a row, from what you describe to the page it is handed to, each marked with one hue of the spectrum, and each of the three parts has a small picture of itself.
- **The look is rainbow-hex's.** The site's pages load Instrument Serif, Instrument Sans and IBM Plex Mono and carry the seven-hue hex strip under the header (rainbow-hex 1.0). The widgets name the serif and the mono first and load nothing: a page without them gets the faces after them, as before.

# study.builder v0.3.1

Released 25 November 2026.

- **The viewer no longer restyles the page it is in.** Four of study.viewer's style rules were for class names safety.viz also uses (`.sv-rail`, `.sv-main`, `.sv-link`, `.sv-soft`) and were not held under the viewer's own element. Once a study view had been shown in safety.viz, its participant panel was capped at 16rem wide, expanded or not. Each of those rules is now under `.sv`, and a test holds it.

# study.builder v0.3.0

Released 25 November 2026. A study comes in layers, opens without waiting once it is saved or ready-made, and is looked through with study.viewer. v0.2.0 was never released: everything under it is here.

- **A study can follow a protocol's schedule of activities.** Open a CDISC USDM study definition, the data form of an ICH M11 protocol, and the form shows its schedule as a grid: a column a visit, a row an activity. Change a visit's day, add or remove a visit, tick an activity on or off, then build. Visits, vital signs and labs are made on that schedule: each visit on its planned day within its window, vitals only where they are taken, and each lab panel with the tests the protocol lists. A study built this way keeps its protocol and shows it as a Schedule view. The CDISC pilot study's protocol comes ready-made. Arms, branching timelines and activities of no domain the simulator makes are read and shown, and simulate nothing yet. M11's own specification leaves the schedule as a table or an image, so it is USDM that is read. `StudyBuilder.readUsdm`, `readProtocol`, `planOf`, `protocolSettings`.
- **Arms, lab results and ECGs.** A study has treatment arms (a protocol's own, or Placebo and Active), a result, unit and normal range for every lab, and ECGs (QTcF, QTcB and heart rate), all made by gsm.datasim's staging copy (`results`). A few participants on an active arm have a rise in ALT and AST, in bilirubin or in creatinine, and QTc is a little longer. ADaM gains ADLB and ADEG, by workflow, and ADSL, ADAE and ADVS carry the arm. ADaM now holds enrolled participants only. `study.files().standard` hands labs and vital signs over as one file (adlb-advs.csv), since a page that reads standard files takes one per domain. With these, every chart of safety.viz has the data it needs.
- **A widget matches the page it is in.** The loader and the viewer are light on a light page and dark on a dark one, read from what is painted behind them, and follow the page if it changes. Before, they followed the reader's computer, so a page that is always light got dark panels on a computer set to dark. `theme` still names one outright.
- **The protocol study comes ready-made.** PILOT-PROTOCOL, the study on the CDISC pilot protocol's schedule of activities, is hosted with its data, ECGs included, so it opens at once and a page that lists ready-made studies lists it.
- **Lab names a chart can find.** ADLB drops the ending 'in Serum/Plasma' or 'Concentration in Serum/Plasma' that a protocol's lab list writes, so ALT is 'Alanine Aminotransferase'. The ready-made protocol study adds bilirubin to its chemistry panel, which the protocol file's list leaves out. With both, the hepatic charts of safety.viz have what they need.
- **Raw.RBQM no longer repeats raw.** A mapped table that comes out the same as its raw table, row for row and column for column, is dropped: the site metrics are fed the raw table and say so in what they were built from. Raw.RBQM keeps only what gsm.mapping changes: the enrolled participants, and the site, study and country tables shaped for reporting, with visits and vital signs where they differ. gsm's workflows are run as they are.
- **Three modules, and the study view alone.** study.builder is a portfolio (the list of studies), a study view and a study builder; the README and ARCHITECTURE.md say what each holds. `StudyBuilder.mountStudy(target, { study })` draws the study view alone, its facts, Overview, Schedule and tables, for a page with its own list of studies.
- **A site with a page for each part.** study.builder's site opens on what it is, and has a page for each of its three parts: the portfolio, the study view and the study builder, linked by one menu. Open on the portfolio page goes to the study view page; Build, Edit and New study go to the builder page. A page that shows a study or the form elsewhere tells `mount` so with `links`.
- **An efficacy score, simulated by arm.** A study that follows a protocol can simulate the score the protocol's estimand points at. The form gains a section, Efficacy: what the simulator assumes: for each arm its mean difference from the reference arm at the last visit, with the baseline mean, the standard deviation of the change and the change on the reference arm, and a line of arithmetic saying about how likely each difference is to be seen. The protocol says which score and where it is measured; the numbers are the builder's settings (`efficacy`), sent to the simulator beside the protocol, and every difference starts at 0. gsm.datasim's staging copy makes the scores (`results$scores`, the raw QS table); ADQS is built from it by workflow, and the analysis layer gains an Efficacy summary, one row a result (n, mean, standard deviation, difference from the reference arm) in the manner of CDISC's Analysis Results Standard. The study view shows it in an Efficacy tab: the mean change by arm over the visits, the numbers, and what the simulator was told. It is a summary: no model is fitted. `readEfficacy`, `efficacyOf`, `referenceArm`. The ready-made CDISC pilot protocol study simulates ADAS-Cog (11).
- **A Design view, from the protocol.** A study that followed a protocol has a Design tab after Schedule. It shows what the protocol file says and adds nothing: what each arm gets in each epoch, as a grid; the population; and the objectives, each with its endpoints, with an estimand under the endpoint it is of. A pill on an endpoint says whether its activity is on the schedule and whether its data is simulated; that reading goes by name, since the file does not join the two. The reader keeps arm types, elements, study cells, objectives, endpoints, estimands and the population, which it dropped before (`protocol.design`, `designSaid`, `endpointLink`). None of it is simulated yet: this is step 1 of the efficacy and statistics section.
- **Snapshots.** A study can keep every monthly snapshot gsm.datasim makes, and not only the last. Choose Every month under Snapshots kept (`snapshots: 'all'`), and the study view gains a snapshot picker beside the study's facts: pick a month and the overview, every layer's tables, the columns and the participants are the study as it stood then. The overview shows how the study grew, snapshot by snapshot. Each earlier snapshot is put through the same workflows as the last; one whose workflows cannot run is listed and says why. A saved study and the download keep them (`snapshots/<date>/` in the zip), and the study's key covers them. `study.history`, `study.at(date)`, `StudyBuilder.SNAPSHOTS`, `growthOf`. The last only is still the default. Vital signs are drawn afresh for each snapshot until gsm.datasim makes them as a domain, so they differ between snapshots. The ready-made Phase 1 study and the CDISC pilot protocol study keep every month.
- **A folder for each module.** The portfolio, the study view and the study builder are `src/portfolio/`, `src/study/` and `src/builder/`, with `src/app/` joining them on a page; before, they were three screens in one file. A test holds what each may read. The study view alone (`mountStudy`) no longer makes a builder it never uses, so it cannot start R. Nothing a reader sees has changed.
- **One table of studies.** The library lists every study in one table, and a Data column says which have their data ready (Open) and which are settings only (Build).
- **The schedule is gsm.datasim's.** study.builder is to make no data. Its own code that remade visits, vital signs and labs on a protocol's schedule is gone: a staging copy of gsm.datasim takes a study design and does it, in every snapshot. What else the builder's R still changes is fenced and listed in `r/builder.R`, and a test holds the fence.
- **Three modules.** The engine (make and keep a study), the viewer (look through any study) and the loader (the screens) are separate folders with boundaries a test holds. `ARCHITECTURE.md` has the picture.
- **A library first.** The loader opens on the studies you can have at once, ready-made or saved, with the form behind New study. With nothing to list it opens on the form.
- **Describe a study.** Phase, area and outliers are pressed, not chosen from a menu; the layers are drawn as the pipeline they are; the raw domains are chips; and a summary says what building will give, then each step as R takes it.
- **The study that is open.** Its name, how it was made, its key and its settings in a line, with Save, Study file, Download all and the page's own button; and study.viewer under it, opening on the overview.
- **Mapping in the viewer.** A table may carry roles, what a page reads from it; the viewer's Columns view shows them and tells the page when one is set.

## What's new

- **Layers.** Raw is the root. Raw.RBQM is raw under gsm's names, by gsm.mapping's own workflows (the tables gsm calls Mapped). ADaM is the tables charts of participants read. `study.layers` lists them, `study.table(layer, id)` returns one, and the widget has a tab for each.
- **Every table says what made it.** `table.made` names the workflow and the tables it read. The widget says it on each card.
- **ADaM by workflow.** ADSL, ADAE and ADVS are written by three workr workflows in `workflows/adam/`, in place of the R code that wrote v0.1.0's three standard files. Each workflow says, column by column, where its table came from.
- **A manifest.** `study.manifest` has a checksum for every table, the versions of the packages that built the study, its settings, and one key. The same seed and settings give the same key. It is in the zip as `manifest.json`.
- **Analysis and Reporting layers.** Analysis has gsm's eight site metrics, run by gsm.kri's own workflows on Raw.RBQM, each as a summary by site and the participant-level input it counted from, and an adverse event summary by body system and term, run by a study.builder workflow on ADaM. Reporting has gsm.reporting's Results, Bounds, Groups and Metrics over every metric that ran. Neither layer belongs to one domain.
- **A metadata layer.** `study.metadata` has a spec for every table: what it is, what made it, its key, and each column's label, type and what it joins to. `study.spec(layer, id)` returns one. The viewer's Columns tab shows it, and it is in the zip as `metadata.json`.
- **Choose the layers.** The `layers` setting, and ticks in the widget, leave a layer out.
- **A study overview.** A built study opens on an overview: what the trial is, its headline counts, sites and participants by country, and what each layer holds. `StudyBuilder.overviewOf(study)` returns the same for another page to draw.
- **A table viewer.** Each layer is a short list of its tables beside the open one. The viewer shows its first rows with each column's type, a summary of every column (how full, how many different values, its range or commonest values), and where an ADaM table's columns came from. `StudyBuilder.columnsOf(table)` returns the column summary.
- **Save a study and open it again with no wait.** A built study can be saved in the browser (Save study) or as a file (Study file). Opening either shows the same study at once: the same tables, metadata, manifest and key, with no R started. `StudyBuilder.savedOf(study)` makes the document and `StudyBuilder.openStudy(document)` opens it; the key it was saved with is checked.
- **Save settings.** The form's settings can be saved in the browser or as a file, and opened to fill the form; Build then makes the study. `StudyBuilder.configOf(settings)`.
- **Presets, with and without data.** A page offers ready-made starts from `presets/index.json`: some are settings only, and some host the study itself, which opens at once. Two hosted studies and two settings-only presets come with study.builder; `npm run presets` builds the hosted ones with real R and `npm run presets:check` holds them. A page passes `presets` to offer its own, or `false` for none.
- **study.viewer, a module of its own.** `study.viewer.js` defines `StudyViewer`: give it any study's tables, simulated or not, and it shows a rail of the tables and three views. Tables has the rows, with filters and sorting. Columns profiles every column (kind, how full, range or commonest values, a spread) and a bar filters the rows to it. One participant follows a person across every table that names them. `StudyViewer.fromBuilt(study)` hands it a study.builder study, listed by layer with what built each table. It lives in `src/viewer/` and reads nothing of the builder, so it can be lifted out later. The study.builder page shows it under the builder.
- **The trial and the layers come first.** The raw domains are one folded line with a compact tick list.

## Changed

- ADSL gains `TRTSDT`, each participant's day one, which the other ADaM tables count study days from.
- The zip has a folder for each layer: `raw/`, `raw.rbqm/`, `adam/`.
- `study.domains`, `study.standard` and `study.files()`'s `raw` and `standard` still work as in v0.1.0. `study.standard[].from` now names the tables read, such as `AE` and `ADSL`.

## Fixed

- Asking for a study with no layer but raw no longer fails on the way to R.

# study.builder v0.1.0

**Try it:** https://jwildfire.github.io/study.builder/

The first release. study.builder began as a tab on a branch of safety.viz's demo app and is now a tool of its own that any page can use.

## What's new

- **Build a study on a page.** A form for the trial and a card for each of 19 domains. gsm.datasim v2.1.0 simulates the study with R in the browser, in a few seconds once R has started.
- **See what each domain holds.** Rows, columns and their types, the first rows, and a download, for every domain; the whole study as one zip.
- **Standard files that say where they came from.** Subject-level, adverse events and vital signs files, each with a line per column: the raw column it was copied from, or how it was derived.
- **Load simulated data from another package.** `StudyBuilder.buildStudy(settings)` returns the study with no page; `mount(target, { onStudy })` hands it over from the widget.
- **Share an R.** A page that already runs R in the browser hands over its own way of making a connection, so R starts once. study.builder never closes an R it did not start.

## What a study built here is not

- Real: every row is synthetic.
- Shaped by phase or therapeutic area: both are labels.
- Complete: gsm.datasim makes no lab results, treatment arms or ECGs, and its adverse event terms are placeholders.

## Checks

- 41 unit tests with a stand-in for R, and 13 checks that build studies with real R (webR under Node). Both run on every push.
- The widget has not been tested in a real browser by a test; it was run by hand.
