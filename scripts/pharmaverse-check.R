# A check of study.builder's SDTM and admiral steps against pharmaverse's own
# example data, with diffdf.
#
# The same functions that build a study's SDTM and ADaM tables are run on
# pharmaverse's inputs, and what comes out is compared with what pharmaverse
# publishes:
#
#   pharmaverseraw  -> SdtmDM, SdtmAE          compared with pharmaversesdtm
#   pharmaversesdtm -> AdmiralADSL, ADAE, ADLB compared with pharmaverseadam
#   that ADLB       -> AdmiralADLBHY           compared with pharmaverseadam
#
# Only the variables both tables have are compared, on the rows both have.
# Nothing is hidden: a variable that differs is listed with how many rows
# differ and an example. pharmaverseraw has no raw labs, so LB is not checked.

# Compare two tables on their shared keys and shared columns with diffdf.
.check_one <- function(id, mine, theirs, keys, made_by, against, note = "") {
  mine <- as.data.frame(mine, stringsAsFactors = FALSE)
  theirs <- as.data.frame(theirs, stringsAsFactors = FALSE)
  key_of <- function(table) do.call(paste, c(lapply(keys, function(key) as.character(table[[key]])), sep = "\r"))
  mine$.key <- key_of(mine)
  theirs$.key <- key_of(theirs)
  # A key held twice on either side cannot be matched row to row, and is left out and counted.
  twice <- union(mine$.key[duplicated(mine$.key)], theirs$.key[duplicated(theirs$.key)])
  shared <- setdiff(intersect(mine$.key, theirs$.key), twice)
  columns <- setdiff(intersect(names(mine), names(theirs)), c(keys, ".key"))
  a <- mine[match(shared, mine$.key), c(keys, columns), drop = FALSE]
  b <- theirs[match(shared, theirs$.key), c(keys, columns), drop = FALSE]
  for (column in columns) {
    # Labels and classes are not what is being checked: values are.
    attributes(a[[column]]) <- attributes(a[[column]])[intersect(names(attributes(a[[column]])), "class")]
    attributes(b[[column]]) <- attributes(b[[column]])[intersect(names(attributes(b[[column]])), "class")]
    if (inherits(a[[column]], "Date") || inherits(b[[column]], "Date")) {
      a[[column]] <- as.character(a[[column]])
      b[[column]] <- as.character(b[[column]])
    } else if (is.numeric(a[[column]]) && is.numeric(b[[column]])) {
      a[[column]] <- as.numeric(a[[column]])
      b[[column]] <- as.numeric(b[[column]])
    } else {
      a[[column]] <- as.character(a[[column]])
      b[[column]] <- as.character(b[[column]])
    }
  }
  rownames(a) <- NULL
  rownames(b) <- NULL
  found <- suppressWarnings(suppressMessages(diffdf::diffdf(
    base = b, compare = a, keys = keys, suppress_warnings = TRUE, tolerance = 1e-8
  )))
  variables <- lapply(columns, function(column) {
    differing <- found[[paste0("VarDiff_", column)]]
    count <- if (is.null(differing)) 0L else nrow(differing)
    example <- if (count) {
      first <- differing[1, , drop = FALSE]
      paste0(
        "pharmaverse has ", format(first$BASE[[1]]), ", this has ", format(first$COMPARE[[1]]),
        " (", paste(vapply(keys, function(key) paste0(key, " ", format(first[[key]][[1]])), character(1)), collapse = ", "), ")"
      )
    } else {
      ""
    }
    list(variable = column, rows = length(shared), differ = count, example = example)
  })
  list(
    id = id, made_by = made_by, against = against, keys = as.list(keys), note = note,
    rows_mine = nrow(mine), rows_theirs = nrow(theirs), rows_compared = length(shared),
    rows_only_mine = length(setdiff(mine$.key, theirs$.key)),
    rows_only_theirs = length(setdiff(theirs$.key, mine$.key)),
    keys_held_twice = length(twice),
    not_in_theirs = as.list(setdiff(names(mine), c(names(theirs), ".key"))),
    not_made_here = as.list(setdiff(names(theirs), c(names(mine), ".key"))),
    variables = variables
  )
}

#' Run the check. Needs sdtm.oak, admiral, diffdf, pharmaverseraw,
#' pharmaversesdtm and pharmaverseadam, and Sdtm.R and Admiral.R sourced.
#' @return A list: the versions used, and one entry per table compared.
PharmaverseCheck <- function() {
  map <- SdtmMapPharmaverse()
  version <- function(package) as.character(utils::packageVersion(package))
  packages <- c("sdtm.oak", "admiral", "diffdf", "pharmaverseraw", "pharmaversesdtm", "pharmaverseadam")

  dm <- SdtmDM(pharmaverseraw::dm_raw, map$DM)
  ae <- SdtmAE(pharmaverseraw::ae_raw, pharmaversesdtm::dm, map$AE)
  # pharmaverse numbers a participant's events in an order of its own, so events are matched on
  # who, what and when, and on which one it is when a participant has the same event twice on a day.
  nth <- function(table) {
    key <- paste(table$USUBJID, table$AEDECOD, table$AESTDTC, sep = "\r")
    stats::ave(seq_along(key), key, FUN = seq_along)
  }
  theirs_ae <- as.data.frame(pharmaversesdtm::ae, stringsAsFactors = FALSE)
  theirs_ae <- theirs_ae[order(theirs_ae$USUBJID, theirs_ae$AESEQ), ]
  ae <- ae[order(ae$USUBJID, ae$AESEQ), ]
  theirs_ae$NTH <- nth(theirs_ae)
  ae$NTH <- nth(ae)

  adsl <- AdmiralADSL(pharmaversesdtm::dm)
  adae <- AdmiralADAE(pharmaversesdtm::ae, adsl)
  adlb <- AdmiralADLB(pharmaversesdtm::lb, adsl)
  adlbhy <- AdmiralADLBHY(adlb)

  theirs_adlb <- as.data.frame(pharmaverseadam::adlb, stringsAsFactors = FALSE)
  theirs_adlb <- theirs_adlb[!is.na(theirs_adlb$LBSEQ) & is.na(theirs_adlb$DTYPE), ]
  theirs_hy <- as.data.frame(pharmaverseadam::adlbhy, stringsAsFactors = FALSE)
  hy_key <- function(table) ifelse(is.na(table$LBSEQ), 0, table$LBSEQ)
  theirs_hy$LBSEQ <- hy_key(theirs_hy)
  adlbhy$LBSEQ <- hy_key(adlbhy)

  list(
    packages = lapply(packages, function(package) list(name = package, version = version(package))),
    tables = list(
      .check_one(
        "DM", dm, pharmaversesdtm::dm, "USUBJID", "SdtmDM on pharmaverseraw::dm_raw", "pharmaversesdtm::dm",
        "The raw table has no dosing or end-of-study dates, so the reference dates (RFSTDTC and the rest) are not made and not compared."
      ),
      .check_one(
        "AE", ae, theirs_ae, c("USUBJID", "AEDECOD", "AESTDTC", "NTH"),
        "SdtmAE on pharmaverseraw::ae_raw", "pharmaversesdtm::ae",
        "Events are matched on participant, coded term and start date. AESEQ is compared, not used to match."
      ),
      .check_one(
        "ADSL", adsl, pharmaverseadam::adsl, "USUBJID", "AdmiralADSL on pharmaversesdtm::dm", "pharmaverseadam::adsl",
        "pharmaverse's ADSL is built from exposure, disposition and death data too; only what DM alone gives is made here."
      ),
      .check_one(
        "ADAE", adae, pharmaverseadam::adae, c("USUBJID", "AESEQ"),
        "AdmiralADAE on pharmaversesdtm::ae and that ADSL", "pharmaverseadam::adae"
      ),
      .check_one(
        "ADLB", adlb, theirs_adlb, c("USUBJID", "LBSEQ"),
        "AdmiralADLB on pharmaversesdtm::lb and that ADSL", "pharmaverseadam::adlb",
        "pharmaverse's rows that it derived (a DTYPE, or no LBSEQ) are left out: this makes one row per lab result."
      ),
      .check_one(
        "ADLBHY", adlbhy, theirs_hy, c("USUBJID", "PARAMCD", "LBSEQ"),
        "AdmiralADLBHY on that ADLB", "pharmaverseadam::adlbhy",
        "pharmaverse's table was made from a small sample of participants; the comparison is on the rows both have."
      )
    )
  )
}
