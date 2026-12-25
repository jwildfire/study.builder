# Copies

Everything here is copied from another repository, unedited here but for the lines noted below, with a `SOURCE.json` beside it that names the repository, the tag and the commit and gives each file's checksum. `npm run files:check` holds every copy to its record.

| Folder | What | From |
| --- | --- | --- |
| `gsm.datasim/` | The simulator's R source, evaluated as it is | A modified copy of gsm.datasim, kept at jwildfire/gsm.datasim (branch `safety-results-2.1`): Gilead-Public/gsm.datasim v2.1.0 with a study design, study options, a study profile and study results added (about 2,050 lines in 13 files). Changed and added files carry a notice at their top. Not raised with, reviewed by or endorsed by gsm.datasim's maintainers |
| `gsm.mapping-vitals/` | The vital signs mapping workflow, for its spec | Gilead-Public/gsm.mapping v1.3.0 |
| `gsm.kri/` | Its 32 metric workflows (15 by site, 15 by country, 1 by participant, the site risk score), and the four R files the score and the reporting need | Gilead-Public/gsm.kri v1.7.0; nine files by way of safety.viz |
| `gsm.qtl/` | The two study-level limits, and the one R file they need | Gilead-Public/gsm.qtl v1.4.0 |
| `gsm/` | The gsm manifest: every workflow of gsm.mapping 1.1.6, gsm.kri 1.7.0, gsm.reporting 1.1.7 and gsm.qtl 1.4.0, with an index | Cut by workr 1.1.0's `pkgManifest()`; see its README. Each file is its source plus the one line end workr adds |
| `gsm.reporting/` | The four reporting workflows | Gilead-Public/gsm.reporting v1.1.7, by way of safety.viz |
| `r-wasm/` | WebAssembly builds of workr, gsm.core, gsm.mapping and gsm.reporting | Built by safety.viz's workflow; see its README |
| `sim.data/` | sim.data's engine and its `engine.json`: the reader of a study file (`settingsOf` and what it needs), bundled into `study.settings.js` for the settings panel, and the simulation itself, fetched when a study is run | jwildfire/sim.data, by `npm run simdata`; v0.8.0, all at one commit. Not evaluated in R |
| `duckdb-wasm/` | The database sim.data runs on in a page: DuckDB-Wasm 1.32.0 (DuckDB 1.4.3), the newer of its two builds, fetched when a study is run | npm's `@duckdb/duckdb-wasm`, by way of jwildfire/sim.data at the same commit, by `npm run simdata`. `duckdb-browser.bundle.mjs` is built by sim.data, with apache-arrow, flatbuffers and tslib inside; their licenses are beside it. The copy script and the tests hold its three files of code to the checksums that were reviewed |

`cdisc-ddf-ra/` holds CDISC's five example study definitions (USDM 4.0.0) from cdisc-org/DDF-RA at commit `aa303cb`, unchanged, under CC-BY-4.0; its record has the attribution CDISC asks for.

Each folder of Gilead's R source has the Apache License 2.0's text beside it (`LICENSE.md`). In `gsm.kri/`, `gsm.qtl/`, `gsm.reporting/` and `gsm.mapping-vitals/` it was added here, the same text as gsm.datasim's own, and is not in those folders' records.

`gsm.kri/` and `gsm.reporting/` were copied from safety.viz's own copies (`site/vendor/`, at commit `3396b9f3`), records and all. Four of gsm.kri's workflows (`kri0008` to `kri0011`: query rate, delayed query resolution, delayed data entry and data change rate) were added in v0.8.0 straight from gsm.kri's own v1.7.0 commit, the one the record names; each is byte for byte gsm.kri's file. The rest of its metrics (`kri0013` to `kri0015`, `cou0001` to `cou0015`, `pat0015` and `srs0001`) and three R files were added the same way, from that commit, and gsm.qtl's files from its own v1.4.0 commit.

Seven lines differ from their source, each in the record of its folder, and each of the four files changed says so at its top. All seven are the same change: a function named without its package, because gsm.kri and gsm.qtl have no WebAssembly build and are not installed in browser R. The Results workflow names `FilterByLatestSnapshotDate` without `gsm.kri::`; the site risk score (`srs0001`) its four functions; and the two limits `Analyze_OneSideProp` without `gsm.qtl::`. The R files beside them, unchanged, define those functions and are evaluated in the packages' place.
