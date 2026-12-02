# The gsm manifest

Every workflow the gsm packages offer, at the versions study.builder uses, in one folder, with an index that says what each one reads, what it writes and whether R in the browser can run it.

It was cut on 1 December 2026 by [workr](https://github.com/Gilead-Public/workr)'s own `pkgManifest()` (workr 1.1.0). `scripts/gsm-manifest.R` names the packages, calls it, and writes the index.

## What is here

| File | Whose | What it is |
| --- | --- | --- |
| `manifest.csv` | workr's | Each package, its version and the commit it was read at |
| `rproject.toml` | workr's | The same packages as a dependency file for [rv](https://github.com/A2-ai/rv) |
| `workflows/` | workr's | The packages' workflow files, merged into one folder by phase |
| `cut.json` | ours | When the cut was made, with which workr, and which package each file came from |
| `index.json` | ours | A row for every workflow file |
| `LICENSE.md` | Apache's | The licence the workflow files are under |

| Package | Version | Workflows |
| --- | --- | --- |
| gsm.core | 1.3.1 | None of its own |
| gsm.mapping | 1.1.6 | 23 mappings |
| gsm.kri | 1.7.0 | 32 metrics (15 by site, 15 by country, 1 by participant, 1 site risk score) and 4 report modules |
| gsm.reporting | 1.1.7 | 4 reporting tables |
| gsm.qtl | 1.4.0 | 2 study-level limits, 1 report module, 1 list of discontinuation reasons |

67 files in all. gsm.core, gsm.mapping and gsm.reporting are at the versions built for R in the browser (`vendor/r-wasm`); gsm.kri is at the version its copied metric workflows name (`vendor/gsm.kri`). gsm.qtl is not used yet: its workflows are here so the index can say what they need.

## A row of the index

| Field | Meaning |
| --- | --- |
| `file`, `phase` | Where the file is under `workflows/`: `1_mappings`, `2_metrics`, `3_reporting`, `4_modules` or `0_other` |
| `package`, `version` | The package it came from |
| `id`, `type`, `name`, `abbreviation` | From the workflow's own `meta` |
| `level` | `Site`, `Country`, `Study` or `Subject` for a metric; nothing for the rest |
| `active` | False when the workflow's own `meta` switches it off |
| `reads` | The tables its `spec` names, each with the columns it names |
| `raw` | The raw tables it stands on, followed back through every mapping between |
| `writes` | The table it makes: its `meta` type and id, as workr names a result |
| `calls` | Each function its steps name, and whose it is. A function named without its package and not base R's has no package here: R finds it in gsm.core, which is attached |
| `browser_r` | `yes`, `with a copied file` or `no`, and why when it is not `yes` |
| `sha256`, `bytes` | The file as it is here |
| `source_sha256`, `source_bytes` | The file as it is in its package: see the note below |

`browser_r` is read from the functions a workflow names. It is not a run. `yes` means every function it names is in base R, in a package built for browser R, or in a package gsm.core brings with it. It says nothing about whether a study has the tables: `raw` is for that.

As cut: 57 read `yes`; 1 reads `with a copied file` (the Results table, as study.builder already runs it); 9 read `no` (the five report modules, the two study-level limits, the site risk score, and one mapping that calls a package that is not public).

## Three things to know

- workr writes each file with one more line end than its source has. So a file here is one byte longer than the package's, and its checksum differs. The index gives both checksums, and the check compares copies with the source's.
- workr does not evaluate anything. One file (`4_modules/report_qtl.yaml`) holds an R expression; the index reads it as text.
- The copy of the vital signs mapping in `vendor/gsm.mapping-vitals` is from gsm.mapping 1.3.0, because that mapping does not exist at 1.1.6. The index lists it under `outside`, with that reason.

## The check

`tests/gsm-manifest.test.js` runs with the other tests and needs no network. It fails when:

- a file under `workflows/` has no row in the index, or a row's checksum is not the file's;
- a gsm package built for browser R is at another commit than the manifest's;
- a workflow file in `vendor/gsm.kri` or `vendor/gsm.reporting` is not the manifest's file of that name, apart from a change its own `SOURCE.json` records;
- a workflow file is added to either folder with no line in its record;
- any other folder under `vendor/` holds a gsm workflow that the index does not list under `outside`;
- the packages built for browser R, or the copied R files, have changed since the index was written.

## Cutting it again

```
GITHUB_PAT=<a token> Rscript scripts/gsm-manifest.R
```

It needs desktop R with gh, base64enc, yaml and jsonlite, and either workr installed or `WORKR_SOURCE` set to a checkout of it. It makes about 150 requests to GitHub, more than GitHub allows unsigned in an hour, so it needs a token; any token that can read public repositories will do.

To move a package to another version, change its line in `scripts/gsm-manifest.R` and cut again. The check then names every copy that no longer agrees.

After a change to `vendor/r-wasm` or to a copied R file, the index alone can be written again, with no network:

```
Rscript scripts/gsm-manifest.R --index
```

## Licence

The workflow files are Gilead Sciences' work, from the five packages above, each under the Apache License 2.0, whose text is in `LICENSE.md` here (the same text as beside study.builder's other gsm copies). No file here is edited: each differs from its source only by the line end workr adds.
