# The ADaM workflows on tables small enough to read: every kind of event start
# for the treatment-emergent flag, and one of each vital sign for the reference
# ranges. The workflows are run as they are written, by workr and DuckDB. It
# answers with a line a check: ok or not, what was checked, and what was seen,
# with tabs between.
#
# scripts/real-r.mjs runs it in the R it has started. Any R with workr, duckdb,
# dplyr and yaml runs it too, from the repository's folder, with no download:
#
#   Rscript scripts/real-r-adam.R
local({
  in_page <- identical(R.version$os, "emscripten")
  folder <- if (in_page) "/study.builder/workflows/adam" else "workflows/adam"
  build <- function(id, data) {
    workflow <- yaml::read_yaml(file.path(folder, paste0(id, ".yaml")))
    as.data.frame(suppressMessages(workr::RunWorkflow(workflow, data)))
  }
  lines <- character(0)
  check <- function(what, ok, seen = "") {
    lines <<- c(lines, paste(if (isTRUE(ok)) "ok" else "not ok", what, paste(seen, collapse = " "), sep = "\t"))
  }

  # DOSED had a first dose four days after enrolling, NEVER was enrolled and
  # not dosed, SCREENED was not enrolled.
  raw <- list(
    Raw_SUBJ = data.frame(
      subjid = c("DOSED", "NEVER", "SCREENED"), invid = "SITE1", enrollyn = c("Y", "Y", "N"),
      arm = c("Active", "Placebo", NA), sex = "F", race = "Other", timeonstudy = c(90L, 90L, NA),
      firstdosedate = as.Date(c("2025-01-10", NA, NA)), enrolldt = as.Date(c("2025-01-06", "2025-01-06", NA)),
      stringsAsFactors = FALSE
    ),
    Raw_AE = data.frame(
      subjid = c("DOSED", "DOSED", "DOSED", "DOSED", "DOSED", "NEVER", "NEVER", "NEVER", "SCREENED"),
      mdrsoc_nsv = "Class",
      mdrpt_nsv = c(
        "before", "on", "after", "no start", "no dates", "before enrolling", "after enrolling", "no start", "screened"
      ),
      aetoxgr = 1L, aeser = "N",
      aest_dt = as.Date(c(
        "2025-01-09", "2025-01-10", "2025-01-11", NA, NA, "2025-01-05", "2025-01-08", NA, "2025-01-11"
      )),
      # The first event ends after the first dose: it is its start that counts.
      aeen_dt = as.Date(c(
        "2025-01-20", "2025-01-12", NA, "2025-01-20", NA, "2025-01-20", "2025-01-20", "2025-01-20", "2025-01-12"
      )),
      stringsAsFactors = FALSE
    ),
    Raw_VISIT = data.frame(
      subjid = c("DOSED", "NEVER"), visit = "Baseline", visit_dt = as.Date("2025-01-10"), stringsAsFactors = FALSE
    ),
    Raw_VS = data.frame(
      subjid = c("DOSED", "NEVER"), visit = "Baseline", vs_dt = as.Date("2025-01-10"), weight = c(70, 80),
      height = c(170, 180), bsa = c(1.8, 2), sysbp = c(120, 150), diabp = c(80, 95), pulse = c(70, 110),
      temp = c(36.6, NA), resp = c(16, 22), stringsAsFactors = FALSE
    ),
    Raw_LB = data.frame(
      subjid = "DOSED", visnam = "Baseline", lbtstnam = "Creatinine", lbresn = 1, lbresu = "mg/dL",
      lbnrlo = 0.6, lbnrhi = 1.2, lb_dt = as.Date("2025-01-10"), battrnam = "CHEMISTRY", toxgrg_nsv = 0L,
      stringsAsFactors = FALSE
    )
  )
  raw$ADaM_ADSL <- build("ADSL", raw)

  # ---- The treatment-emergent flag ----
  adae <- build("ADAE", raw)
  flag <- function(who, term) adae$TRTEMFL[adae$USUBJID == who & adae$AEDECOD == term]
  day <- function(who, term) adae$ASTDY[adae$USUBJID == who & adae$AEDECOD == term]
  check(
    "an event that starts before the first dose is not flagged, though it ends after it",
    identical(flag("DOSED", "before"), NA_character_) && day("DOSED", "before") == -1, flag("DOSED", "before")
  )
  check("an event that starts on the day of the first dose is flagged Y", identical(flag("DOSED", "on"), "Y"))
  check("an event that starts after the first dose is flagged Y", identical(flag("DOSED", "after"), "Y"))
  check(
    "an event with no start date is not flagged, with an end date or without",
    identical(c(flag("DOSED", "no start"), flag("DOSED", "no dates")), c(NA_character_, NA_character_))
  )
  never <- adae[adae$USUBJID == "NEVER", ]
  check(
    "a participant never dosed has no flagged event, though ADSL's day one is the enrollment and a study day may be 3",
    nrow(never) == 3 && all(is.na(never$TRTEMFL)) && day("NEVER", "after enrolling") == 3, never$TRTEMFL
  )
  check(
    "every event of an enrolled participant stays in ADAE, and TRTEMFL is its last column",
    nrow(adae) == 8 && !anyDuplicated(adae[c("USUBJID", "AESEQ")]) && names(adae)[ncol(adae)] == "TRTEMFL",
    c(nrow(adae), names(adae))
  )
  nobody <- raw
  nobody$Raw_SUBJ$firstdosedate <- as.Date(NA)
  nobody$ADaM_ADSL <- build("ADSL", nobody)
  empty <- build("ADAE", nobody)
  check(
    "with nobody dosed the column is there, as text, and empty",
    nrow(empty) == 8 && is.character(empty$TRTEMFL) && all(is.na(empty$TRTEMFL)), class(empty$TRTEMFL)
  )

  # ---- The reference ranges ----
  advs <- build("ADVS", raw)
  ranges <- list(
    "Systolic blood pressure" = list("mmHg", 90, 140),
    "Diastolic blood pressure" = list("mmHg", 60, 90),
    "Pulse" = list("beats/min", 60, 100),
    "Temperature" = list("C", 36.1, 37.2),
    "Respiratory rate" = list("breaths/min", 12, 20),
    "Weight" = list("kg", NA_real_, NA_real_),
    "Height" = list("cm", NA_real_, NA_real_),
    "Body surface area" = list("m2", NA_real_, NA_real_)
  )
  for (test in names(ranges)) {
    rows <- unique(advs[advs$TEST == test, c("STRESU", "STNRLO", "STNRHI")])
    range <- ranges[[test]]
    check(
      paste0(
        test, if (is.na(range[[2]])) " has no range" else paste0(" has the range ", range[[2]], " to ", range[[3]]),
        ", in ", range[[1]], ", for everybody"
      ),
      nrow(rows) == 1 && identical(unname(as.list(rows)), range), unlist(rows)
    )
  }
  check(
    "a vital sign that was not taken has no row, and no other test is there",
    nrow(advs) == 15 && setequal(advs$TEST, names(ranges)), nrow(advs)
  )
  adlb <- build("ADLB", raw)
  check(
    "ADLB and ADVS have the same columns, in the same order and of the same types, so they stack",
    nrow(adlb) == 1 && identical(lapply(adlb, class), lapply(advs, class)), names(advs)
  )

  if (!in_page) {
    cat(lines, sep = "\n")
    quit(status = if (all(startsWith(lines, "ok"))) 0 else 1)
  }
  paste(lines, collapse = "\n")
})
