# The gsm manifest: every workflow the gsm packages offer at the versions
# study.builder uses, in one folder, with an index that says what each one
# reads, what it writes, and whether browser R can run it.
#
#   Rscript scripts/gsm-manifest.R           cut it again from GitHub, then index it
#   Rscript scripts/gsm-manifest.R --index   index what is on disk; no network
#
# The cut is workr's own: `pkgManifest()` resolves each package to a commit and
# writes vendor/gsm/manifest.csv, vendor/gsm/rproject.toml and one merged
# vendor/gsm/workflows/ folder (mappings, metrics, reporting, modules). Nothing
# of that is written here. This file names the packages, keeps a note of which
# package each file came from (vendor/gsm/cut.json), and writes the index
# (vendor/gsm/index.json), which workr does not.
#
# workr need not be installed. When it is not, set WORKR_SOURCE to a checkout
# of Gilead-Public/workr and the four R files that hold pkgManifest() are
# evaluated from it. The cut asks GitHub for each file in turn, about 150
# requests: set GITHUB_PAT to a token, or GitHub's limit for unsigned requests
# (60 an hour) stops it. Needs the R packages gh, base64enc, yaml, jsonlite.
#
# tests/gsm-manifest.test.js holds the folder to the index, and the copies in
# vendor/gsm.kri and vendor/gsm.reporting to the folder.

local({
  out <- file.path("vendor", "gsm")

  # The versions in use: gsm.core, gsm.mapping and gsm.reporting are the ones
  # built for browser R (vendor/r-wasm), gsm.kri is the one its copied metric
  # workflows name (vendor/gsm.kri). gsm.qtl is not used yet; its workflows are
  # here so the index can say why.
  packages <- c(
    "Gilead-Public/gsm.core@v1.3.1",
    "Gilead-Public/gsm.mapping@v1.1.6",
    "Gilead-Public/gsm.kri@v1.7.0",
    "Gilead-Public/gsm.reporting@v1.1.7",
    "Gilead-Public/gsm.qtl@v1.4.0"
  )

  # Copies of a workflow kept from another version than the manifest's, each
  # with its reason. The test lets these, and only these, differ.
  outside <- list(
    list(
      copy = "vendor/gsm.mapping-vitals/workflow/1_mappings/VS.yaml",
      from = "gsm.mapping v1.3.0",
      why = paste(
        "The vital signs mapping first appears in gsm.mapping 1.2.0;",
        "the manifest's gsm.mapping is 1.1.6, the one built for browser R."
      )
    )
  )

  # Packages a workflow may name a function of in browser R besides the ones
  # built for it: base R, and what gsm.core brings from the public webR index.
  with_r <- c("base", "stats", "utils", "methods")
  with_gsm_core <- c("dplyr", "tidyr", "purrr")

  args <- commandArgs(trailingOnly = TRUE)
  sha256 <- function(bytes) {
    file <- tempfile()
    on.exit(unlink(file))
    writeBin(bytes, file)
    unname(tools::sha256sum(file))
  }
  read_bytes <- function(file) readBin(file, "raw", file.info(file)$size)

  # ---- The cut -------------------------------------------------------------
  if (!"--index" %in% args) {
    if (requireNamespace("workr", quietly = TRUE)) {
      cut_with <- list(
        package = "workr", version = as.character(utils::packageVersion("workr")),
        how = "installed"
      )
      pkgManifest <- workr::pkgManifest
    } else {
      source_dir <- Sys.getenv("WORKR_SOURCE")
      if (!nzchar(source_dir) || !file.exists(file.path(source_dir, "R", "snapshot.R"))) {
        stop("workr is not installed: set WORKR_SOURCE to a checkout of Gilead-Public/workr.")
      }
      workr_env <- new.env(parent = globalenv())
      for (file in c("utils-github.R", "utils-toml.R", "utils-workflows.R", "snapshot.R")) {
        sys.source(file.path(source_dir, "R", file), envir = workr_env)
      }
      description <- read.dcf(file.path(source_dir, "DESCRIPTION"))
      cut_with <- list(
        package = "workr", version = unname(description[1, "Version"]),
        how = "R/snapshot.R, R/utils-github.R, R/utils-toml.R and R/utils-workflows.R evaluated from a checkout; workr was not installed"
      )
      pkgManifest <- workr_env$pkgManifest
    }

    # A file dropped upstream must not linger: the folder is made afresh.
    unlink(file.path(out, "workflows"), recursive = TRUE)
    dir.create(out, recursive = TRUE, showWarnings = FALSE)

    # workr says where each file came from as it pulls it, and nowhere else.
    came_from <- list()
    withCallingHandlers(
      pkgManifest(path = out, packageList = packages),
      message = function(m) {
        said <- regmatches(
          conditionMessage(m),
          regexec("Pulled (\\S+) from (\\S+)", conditionMessage(m))
        )[[1]]
        if (length(said) == 3) {
          came_from[[said[2]]] <<- union(came_from[[said[2]]], said[3])
        }
      }
    )
    twice <- names(came_from)[lengths(came_from) > 1]
    if (length(twice)) {
      stop("Two packages have a workflow file of one name: ", paste(twice, collapse = ", "))
    }
    jsonlite::write_json(
      list(
        cut = format(Sys.Date()),
        with = cut_with,
        asked = packages,
        came_from = came_from[order(names(came_from))]
      ),
      file.path(out, "cut.json"),
      auto_unbox = TRUE, pretty = TRUE
    )
  }

  # ---- The index -----------------------------------------------------------
  cut <- jsonlite::read_json(file.path(out, "cut.json"))
  manifest <- utils::read.csv(file.path(out, "manifest.csv"), stringsAsFactors = FALSE)
  version_of <- stats::setNames(manifest$version, manifest$package)

  built <- jsonlite::read_json(file.path("vendor", "r-wasm", "SOURCE.json"))$built
  built <- stats::setNames(
    vapply(built, function(one) one$version, ""),
    vapply(built, function(one) one$package, "")
  )

  files <- sort(list.files(file.path(out, "workflows"), pattern = "\\.ya?ml$", recursive = TRUE))
  read <- lapply(files, function(file) yaml::read_yaml(file.path(out, "workflows", file), eval.expr = FALSE))
  names(read) <- files
  made_by <- function(workflow) paste0(workflow$meta$Type, "_", workflow$meta$ID)
  maker <- stats::setNames(files, vapply(read, made_by, ""))

  # R files of a package the workflows call that is not built for browser R,
  # copied to be evaluated in its place: the functions each file defines.
  called_packages <- unique(unlist(lapply(read, function(workflow) {
    names <- unlist(lapply(workflow$steps, function(step) step$name))
    sub("::.*", "", names[grepl("::", names, fixed = TRUE)])
  })))
  copied_r <- list()
  copied_files <- list()
  for (package in sort(setdiff(called_packages, names(built)))) {
    for (file in list.files(file.path("vendor", package, "R"), pattern = "\\.R$", full.names = TRUE)) {
      lines <- readLines(file, warn = FALSE)
      defined <- regmatches(
        lines,
        regexec("^(`[^`]+`|[A-Za-z.][A-Za-z0-9._]*)\\s*<-\\s*function", lines)
      )
      defined <- gsub("`", "", unlist(lapply(defined, function(hit) hit[2])))
      for (name in defined[!is.na(defined)]) copied_r[[paste0(package, "::", name)]] <- file
      copied_files[[length(copied_files) + 1]] <- list(file = file, sha256 = sha256(read_bytes(file)))
    }
  }

  # The raw tables a workflow stands on, through every mapping between.
  raw_under <- function(tables, seen = character()) {
    raw <- character()
    for (table in setdiff(tables, seen)) {
      seen <- c(seen, table)
      if (grepl("^Raw_", table)) {
        raw <- c(raw, table)
      } else if (!is.na(maker[table])) {
        raw <- c(raw, raw_under(names(read[[maker[table]]]$spec), seen))
      }
    }
    sort(unique(raw))
  }

  rows <- lapply(files, function(file) {
    workflow <- read[[file]]
    meta <- workflow$meta
    bytes <- read_bytes(file.path(out, "workflows", file))
    # workr writes each file with writeLines(), which ends it with one more
    # line end than its source has. The source's checksum is the file's
    # without that last byte.
    source_bytes <- if (length(bytes) && bytes[length(bytes)] == as.raw(10L)) {
      bytes[-length(bytes)]
    } else {
      bytes
    }
    package <- sub("^[^/]+/", "", unlist(cut$came_from[[basename(file)]]))

    called <- unique(unlist(lapply(workflow$steps, function(step) step$name)))
    calls <- lapply(called, function(name) {
      parts <- strsplit(name, "::", fixed = TRUE)[[1]]
      if (length(parts) == 2) {
        list(`function` = parts[2], package = parts[1])
      } else if (exists(name, envir = baseenv(), inherits = TRUE)) {
        list(`function` = name, package = "base")
      } else {
        list(`function` = name, package = NULL)
      }
    })

    # Whether browser R can run it, read from the functions it names. A
    # reading of the file, not a run.
    lacking <- character()
    stand_in <- character()
    for (call in calls) {
      if (is.null(call$package)) next
      if (call$package %in% c(names(built), with_r, with_gsm_core)) next
      full <- paste0(call$package, "::", call[["function"]])
      if (!is.null(copied_r[[full]])) {
        stand_in <- c(stand_in, paste0(full, " (", copied_r[[full]], ")"))
      } else {
        lacking <- c(lacking, full)
      }
    }
    browser <- if (length(lacking)) {
      list(
        runs = "no",
        why = paste0(
          "It calls ", paste(lacking, collapse = ", "), ". ",
          paste(unique(sub("::.*", "", lacking)), collapse = " and "),
          if (length(unique(sub("::.*", "", lacking))) > 1) " are" else " is",
          " not built for browser R."
        )
      )
    } else if (length(stand_in)) {
      list(
        runs = "with a copied file",
        why = paste0(
          "It calls ", paste(stand_in, collapse = ", "),
          ": the package is not built for browser R, and the copied file is evaluated in its place, the function named without its package."
        )
      )
    } else {
      list(runs = "yes", why = NULL)
    }

    list(
      file = file,
      phase = dirname(file),
      package = package,
      version = unname(version_of[package]),
      id = meta$ID,
      type = meta$Type,
      level = meta$GroupLevel,
      name = if (!is.null(meta$Metric)) meta$Metric else if (!is.null(meta$Name)) meta$Name else meta$Description,
      abbreviation = meta$Abbreviation,
      active = if (is.null(meta$Active)) TRUE else isTRUE(meta$Active),
      reads = lapply(names(workflow$spec), function(table) {
        list(table = table, columns = as.list(setdiff(names(workflow$spec[[table]]), "_all")))
      }),
      raw = as.list(raw_under(names(workflow$spec))),
      writes = made_by(workflow),
      calls = calls,
      browser_r = browser,
      sha256 = sha256(bytes),
      bytes = length(bytes),
      source_sha256 = sha256(source_bytes),
      source_bytes = length(source_bytes)
    )
  })

  jsonlite::write_json(
    list(
      about = paste(
        "Every workflow in vendor/gsm/workflows, one row each. Written by",
        "scripts/gsm-manifest.R; do not edit. browser_r is read from the functions a",
        "workflow names, not from a run."
      ),
      cut = cut$cut,
      with = cut$with,
      packages = lapply(seq_len(nrow(manifest)), function(i) as.list(manifest[i, ])),
      read_for_browser_r = list(
        built = lapply(names(built), function(name) list(package = name, version = unname(built[name]))),
        with_r = as.list(with_r),
        with_gsm_core = as.list(with_gsm_core),
        copied_r = copied_files
      ),
      outside = outside,
      workflows = rows
    ),
    file.path(out, "index.json"),
    auto_unbox = TRUE, pretty = TRUE, null = "null"
  )
  by_phase <- table(vapply(rows, function(row) row$phase, ""))
  message(
    "vendor/gsm/index.json: ", length(rows), " workflows (",
    paste0(by_phase, " in ", names(by_phase), collapse = ", "), ")"
  )
})
