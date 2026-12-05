# SDTM tables from raw tables, made with sdtm.oak (pharmaverse).
#
# Three domains: DM (demographics), AE (adverse events) and LB (lab results).
# Each function takes a raw table and a `map` that names the raw columns, so
# the same code runs on gsm.datasim's raw tables (the default maps) and on
# pharmaverse's example raw data (`SdtmMapPharmaverse()`), which is how the
# result is checked against pharmaversesdtm.
#
# A light form: the variables a chart or an admiral ADaM needs. There are no
# supplemental qualifiers, no trial design domains and no define.xml.

# ---- Controlled terminology ----
# The few CDISC code lists used here, in the shape sdtm.oak reads: what was
# collected, and the submission value it becomes.
SdtmTerms <- function() {
  term <- function(codelist, value, collected) {
    data.frame(
      codelist_code = codelist, term_code = NA_character_, term_value = value,
      collected_value = collected, term_preferred_term = value, term_synonyms = NA_character_,
      stringsAsFactors = FALSE
    )
  }
  do.call(rbind, list(
    # C66731, Sex
    term("C66731", "F", c("F", "Female")), term("C66731", "M", c("M", "Male")),
    # C74457, Race
    term("C74457", "WHITE", c("White", "WHITE")),
    term("C74457", "ASIAN", c("Asian", "ASIAN")),
    term("C74457", "BLACK OR AFRICAN AMERICAN", c("Black", "Black or African American", "BLACK OR AFRICAN AMERICAN")),
    term("C74457", "AMERICAN INDIAN OR ALASKA NATIVE", c("American Indian or Alaska Native", "AMERICAN INDIAN OR ALASKA NATIVE")),
    term("C74457", "OTHER", c("Other", "OTHER")),
    # C66790, Ethnic group
    term("C66790", "HISPANIC OR LATINO", "Hispanic or Latino"),
    term("C66790", "NOT HISPANIC OR LATINO", "Not Hispanic or Latino"),
    # C66742, No Yes response
    term("C66742", "Y", c("Y", "Yes")), term("C66742", "N", c("N", "No")),
    # C66769, Severity
    term("C66769", "MILD", c("Mild", "Mild Adverse Event")),
    term("C66769", "MODERATE", c("Moderate", "Moderate Adverse Event")),
    term("C66769", "SEVERE", c("Severe", "Severe Adverse Event"))
  ))
}

# ---- Where each variable is in the raw table ----
# A map names a raw column for each SDTM variable. `usubjid` and `siteid` are
# functions of the raw table, since sources write them differently.
SdtmMapDatasim <- function() {
  list(
    DM = list(
      patient = "subjid", study = "studyid",
      usubjid = function(raw) as.character(raw$subjid),
      siteid = function(raw) as.character(raw$invid),
      AGE = "agerep", SEX = "sex", RACE = "race", COUNTRY = "country",
      ARM = "arm", ACTARM = "arm", first_dose = "firstdosedate", consent = "enrolldt",
      date_format = "y-m-d"
    ),
    AE = list(
      patient = "subjid", study = "studyid",
      usubjid = function(raw) as.character(raw$subjid),
      AETERM = "mdrpt_nsv", AEDECOD = "mdrpt_nsv", AEBODSYS = "mdrsoc_nsv",
      AESER = "aeser", AEREL = "aerel", AETOXGR = "aetoxgr",
      start = "aest_dt", end = "aeen_dt", ongoing = "aeongo", date_format = "y-m-d"
    ),
    LB = list(
      patient = "subjid", study = "studyid",
      usubjid = function(raw) as.character(raw$subjid),
      LBTEST = "lbtstnam", LBCAT = "battrnam", result = "lbresn", unit = "lbresu",
      low = "lbnrlo", high = "lbnrhi", LBTOXGR = "toxgrg_nsv", VISIT = "visnam",
      date = "lb_dt", date_format = "y-m-d"
    )
  )
}

# pharmaverse's example raw data (pharmaverseraw). It has no raw labs.
SdtmMapPharmaverse <- function() {
  list(
    DM = list(
      patient = "PATNUM", study = "STUDY",
      usubjid = function(raw) paste0("01-", raw$PATNUM),
      siteid = function(raw) sub("-.*$", "", raw$PATNUM),
      subjid = function(raw) sub("^.*-", "", raw$PATNUM),
      AGE = "IT.AGE", SEX = "IT.SEX", RACE = "IT.RACE", ETHNIC = "IT.ETHNIC", COUNTRY = "COUNTRY",
      ARM = "PLANNED_ARM", ARMCD = "PLANNED_ARMCD", ACTARM = "ACTUAL_ARM", ACTARMCD = "ACTUAL_ARMCD",
      collected = "COL_DT", consent = "IC_DT", date_format = "m/d/y"
    ),
    AE = list(
      patient = "PATNUM", study = "STUDY",
      usubjid = function(raw) paste0("01-", raw$PATNUM),
      AETERM = "IT.AETERM", AEDECOD = "AEDECOD", AEBODSYS = "AEBODSYS",
      AESER = "IT.AESER", AESEV = "IT.AESEV",
      start = "IT.AESTDAT", end = "IT.AEENDAT", date_format = c("m/d/y", "dd-mmm-yyyy", "mmm-yyyy", "yyyy")
    )
  )
}

# ---- Helpers ----
.sdtm_has <- function(raw, column) !is.null(column) && column %in% names(raw)

# Copy one raw column to one SDTM variable, with sdtm.oak, when the map names it.
.sdtm_assign <- function(tgt, raw, column, variable, codelist = NULL, terms = NULL) {
  if (!.sdtm_has(raw, column)) return(tgt)
  raw[[column]] <- as.character(raw[[column]])
  raw[[column]][!nzchar(raw[[column]])] <- NA_character_
  if (is.null(codelist)) {
    sdtm.oak::assign_no_ct(
      tgt_dat = tgt, raw_dat = raw, raw_var = column, tgt_var = variable, id_vars = sdtm.oak::oak_id_vars()
    )
  } else {
    sdtm.oak::assign_ct(
      tgt_dat = tgt, raw_dat = raw, raw_var = column, tgt_var = variable,
      ct_spec = terms, ct_clst = codelist, id_vars = sdtm.oak::oak_id_vars()
    )
  }
}

# A date column as ISO 8601 text.
.sdtm_date <- function(tgt, raw, column, variable, format) {
  if (!.sdtm_has(raw, column)) return(tgt)
  raw[[column]] <- as.character(raw[[column]])
  raw[[column]][!nzchar(raw[[column]])] <- NA_character_
  out <- suppressWarnings(sdtm.oak::assign_datetime(
    tgt_dat = tgt, raw_dat = raw, raw_var = column, tgt_var = variable,
    raw_fmt = list(as.list(format)), id_vars = sdtm.oak::oak_id_vars()
  ))
  out[[variable]] <- as.character(out[[variable]])
  out
}

# A date column as ISO 8601 text: a date or a date and time as it is written, and text that begins with
# a year, month and day. NA for anything else, so a date in another form is never guessed at.
.sdtm_iso_date <- function(x) {
  if (inherits(x, c("Date", "POSIXt"))) return(format(x, "%Y-%m-%d"))
  text <- substr(as.character(x), 1, 10)
  ifelse(grepl("^[0-9]{4}-[0-9]{2}-[0-9]{2}$", text), text, NA_character_)
}

# The date a lab sample was taken: the date the participant made the visit it was taken at, from the raw
# visits table (a participant's first date at that visit, as the light ADaM tables have it). The raw labs
# table's own date is kept only where the visits table has no such visit, or no date for it. It cannot be
# relied on: in a study built from settings the simulator gives a lab row the date of a snapshot, not
# of its visit. The visits table is read by the simulator's column names (subjid, visit, visit_dt); a
# visits table shaped otherwise leaves every raw date as it is.
.sdtm_lab_dates <- function(raw, dfVisit, map) {
  if (!is.data.frame(dfVisit) || !all(c("subjid", "visit", "visit_dt") %in% names(dfVisit))) return(raw)
  if (!.sdtm_has(raw, map$patient) || !.sdtm_has(raw, map$VISIT) || is.null(map$date)) return(raw)
  made <- data.frame(
    key = paste(as.character(dfVisit$subjid), as.character(dfVisit$visit), sep = "\r"),
    when = .sdtm_iso_date(dfVisit$visit_dt), stringsAsFactors = FALSE
  )
  made <- made[!is.na(made$when) & nzchar(made$when), , drop = FALSE]
  if (!nrow(made)) return(raw)
  first <- tapply(made$when, made$key, min)
  at <- unname(as.vector(first[paste(as.character(raw[[map$patient]]), as.character(raw[[map$VISIT]]), sep = "\r")]))
  own <- if (.sdtm_has(raw, map$date)) as.character(raw[[map$date]]) else rep(NA_character_, nrow(raw))
  raw[[map$date]] <- ifelse(is.na(at), own, at)
  raw
}

.sdtm_start <- function(raw, map, source) {
  raw <- as.data.frame(raw, stringsAsFactors = FALSE)
  raw <- sdtm.oak::generate_oak_id_vars(raw, pat_var = map$patient, raw_src = source)
  list(raw = raw, tgt = raw[, sdtm.oak::oak_id_vars(), drop = FALSE])
}

.sdtm_finish <- function(tgt, columns) {
  tgt <- as.data.frame(tgt, stringsAsFactors = FALSE)
  # A date is kept as ISO 8601 text, as SDTM has it; sdtm.oak's study day step leaves a Date.
  for (column in names(tgt)) if (inherits(tgt[[column]], "Date")) tgt[[column]] <- format(tgt[[column]], "%Y-%m-%d")
  rownames(tgt) <- NULL
  tgt[, intersect(columns, names(tgt)), drop = FALSE]
}

# An arm's short code: the map's own, or the arm's capitals and digits.
.sdtm_armcd <- function(arm) {
  code <- toupper(gsub("[^A-Za-z0-9]", "", vapply(strsplit(arm, " +"), function(words) {
    paste(substr(words, 1, ifelse(nchar(words) > 4, 4, nchar(words))), collapse = "")
  }, character(1))))
  code <- substr(code, 1, 8)
  code[is.na(arm)] <- NA_character_
  code
}

# ---- DM ----
#' Demographics: one row per participant, screened or enrolled.
#' @param dfRaw The raw participants table.
#' @param map Where each variable is in it; gsm.datasim's by default.
SdtmDM <- function(dfRaw, map = SdtmMapDatasim()$DM) {
  terms <- SdtmTerms()
  start <- .sdtm_start(dfRaw, map, "dm")
  raw <- start$raw
  dm <- start$tgt
  dm <- .sdtm_assign(dm, raw, map$study, "STUDYID")
  dm <- .sdtm_assign(dm, raw, map$AGE, "AGE")
  dm <- .sdtm_assign(dm, raw, map$SEX, "SEX", "C66731", terms)
  dm <- .sdtm_assign(dm, raw, map$RACE, "RACE", "C74457", terms)
  dm <- .sdtm_assign(dm, raw, map$ETHNIC, "ETHNIC", "C66790", terms)
  dm <- .sdtm_assign(dm, raw, map$COUNTRY, "COUNTRY")
  dm <- .sdtm_assign(dm, raw, map$ARM, "ARM")
  dm <- .sdtm_assign(dm, raw, map$ARMCD, "ARMCD")
  dm <- .sdtm_assign(dm, raw, map$ACTARM, "ACTARM")
  dm <- .sdtm_assign(dm, raw, map$ACTARMCD, "ACTARMCD")
  dm <- .sdtm_date(dm, raw, map$first_dose, "RFXSTDTC", map$date_format)
  dm <- .sdtm_date(dm, raw, map$consent, "RFICDTC", map$date_format)
  dm <- .sdtm_date(dm, raw, map$collected, "DMDTC", map$date_format)
  dm <- as.data.frame(dm, stringsAsFactors = FALSE)
  dm <- dm[order(dm$oak_id), , drop = FALSE]
  raw <- raw[order(raw$oak_id), , drop = FALSE]
  dm$DOMAIN <- "DM"
  dm$USUBJID <- map$usubjid(raw)
  dm$SUBJID <- if (is.null(map$subjid)) as.character(raw[[map$patient]]) else map$subjid(raw)
  dm$SITEID <- map$siteid(raw)
  dm$AGE <- suppressWarnings(as.integer(dm$AGE))
  dm$AGEU <- ifelse(is.na(dm$AGE), NA_character_, "YEARS")
  # A participant with no arm was screened and not enrolled.
  if (is.null(map$ARMCD)) {
    dm$ARMCD <- .sdtm_armcd(dm$ARM)
    dm$ARMCD[is.na(dm$ARM)] <- "SCRNFAIL"
    dm$ARM[is.na(dm$ARM)] <- "Screen Failure"
  }
  if (is.null(map$ACTARMCD)) {
    # The actual arm is the planned one for a participant who was dosed.
    dosed <- !is.na(dm$RFXSTDTC)
    dm$ACTARM <- ifelse(dosed, dm$ARM, ifelse(dm$ARMCD == "SCRNFAIL", "Screen Failure", "Not Treated"))
    dm$ACTARMCD <- ifelse(dosed, dm$ARMCD, ifelse(dm$ARMCD == "SCRNFAIL", "SCRNFAIL", "NOTTRT"))
  }
  # The reference start is the first dose: study days count from it.
  if ("RFXSTDTC" %in% names(dm)) dm$RFSTDTC <- dm$RFXSTDTC
  .sdtm_finish(dm, c(
    "STUDYID", "DOMAIN", "USUBJID", "SUBJID", "RFSTDTC", "RFXSTDTC", "RFICDTC", "SITEID", "AGE", "AGEU",
    "SEX", "RACE", "ETHNIC", "ARMCD", "ARM", "ACTARMCD", "ACTARM", "COUNTRY", "DMDTC"
  ))
}

# ---- AE ----
#' Adverse events: one row per event.
#' @param dfRaw The raw adverse events table.
#' @param dfDM The DM table, for each participant's reference start.
#' @param map Where each variable is in the raw table.
SdtmAE <- function(dfRaw, dfDM, map = SdtmMapDatasim()$AE) {
  terms <- SdtmTerms()
  start <- .sdtm_start(dfRaw, map, "ae")
  raw <- start$raw
  ae <- start$tgt
  ae <- .sdtm_assign(ae, raw, map$study, "STUDYID")
  ae <- .sdtm_assign(ae, raw, map$AETERM, "AETERM")
  ae <- .sdtm_assign(ae, raw, map$AEDECOD, "AEDECOD")
  ae <- .sdtm_assign(ae, raw, map$AEBODSYS, "AEBODSYS")
  ae <- .sdtm_assign(ae, raw, map$AESEV, "AESEV", "C66769", terms)
  ae <- .sdtm_assign(ae, raw, map$AESER, "AESER", "C66742", terms)
  ae <- .sdtm_assign(ae, raw, map$AEREL, "AEREL")
  ae <- .sdtm_assign(ae, raw, map$AETOXGR, "AETOXGR")
  ae <- .sdtm_date(ae, raw, map$start, "AESTDTC", map$date_format)
  ae <- .sdtm_date(ae, raw, map$end, "AEENDTC", map$date_format)
  ae <- as.data.frame(ae, stringsAsFactors = FALSE)
  ae <- ae[order(ae$oak_id), , drop = FALSE]
  raw <- raw[order(raw$oak_id), , drop = FALSE]
  ae$DOMAIN <- "AE"
  ae$USUBJID <- map$usubjid(raw)
  if ("AETERM" %in% names(ae) && identical(map$AETERM, "IT.AETERM")) ae$AETERM <- toupper(ae$AETERM)
  # An event still going on has no end date, whatever the raw table holds, and is marked as ongoing.
  if (.sdtm_has(raw, map$ongoing)) {
    going <- raw[[map$ongoing]] %in% c("Y", "Yes")
    if ("AEENDTC" %in% names(ae)) ae$AEENDTC[going] <- NA_character_
    ae$AEENRTPT <- ifelse(going, "ONGOING", NA_character_)
  }
  ae <- sdtm.oak::derive_seq(
    tgt_dat = ae, tgt_var = "AESEQ",
    rec_vars = intersect(c("USUBJID", "AESTDTC", "AETERM", "AEENDTC"), names(ae))
  )
  for (pair in list(c("AESTDTC", "AESTDY"), c("AEENDTC", "AEENDY"))) {
    if (!(pair[1] %in% names(ae)) || !("RFSTDTC" %in% names(dfDM))) next
    ae <- sdtm.oak::derive_study_day(
      sdtm_in = ae, dm_domain = dfDM, tgdt = pair[1], refdt = "RFSTDTC", study_day_var = pair[2]
    )
  }
  .sdtm_finish(ae, c(
    "STUDYID", "DOMAIN", "USUBJID", "AESEQ", "AETERM", "AEDECOD", "AEBODSYS", "AESEV", "AESER", "AEREL",
    "AETOXGR", "AESTDTC", "AEENDTC", "AESTDY", "AEENDY", "AEENRTPT"
  ))
}

# ---- LB ----
# A lab test's short name: CDISC's own for a test whose name one of these
# patterns fits, tried in order. For any other test it is the capitals and
# digits of its name, eight at most, and LBTEST says which test it is. A test
# whose raw name ends "in Urine" is a urine test and has a U before its code.
# Two tests are never given one code: the second keeps a code made from its name.
.sdtm_lab_codes <- c(
  "^(alt\\b|alanine aminotransferase)" = "ALT",
  "^(ast\\b|aspartate aminotransferase)" = "AST",
  "^direct bili" = "BILDIR",
  "^indirect bili" = "BILIND",
  "^(total )?bilirubin" = "BILI",
  "^(alp\\b|alkaline phosphatase)" = "ALP",
  "^(ggt\\b|gamma.glutamyl)" = "GGT",
  "^(ldh\\b|lactate dehydrogenase)" = "LDH",
  "^albumin" = "ALB",
  "^globulin" = "GLOBUL",
  "^total protein" = "PROT",
  "^creatine kinase" = "CK",
  "^creatinine" = "CREAT",
  "^(urea nitrogen|bun\\b)" = "BUN",
  "^(serum )?uric acid" = "URATE",
  "^glucose" = "GLUC",
  "^cholesterol" = "CHOL",
  "^triglycerides" = "TRIG",
  "^calcium corrected" = "CACR",
  "^calcium" = "CA",
  "^magnesium" = "MG",
  "^phosph" = "PHOS",
  "^(serum )?potassium" = "K",
  "^(serum )?sodium" = "SODIUM",
  "^(serum )?chloride" = "CL",
  "^(serum )?bicarbonate" = "BICARB",
  "^hemoglobin a1c" = "HBA1C",
  "^basophils \\(%\\)" = "BASOLE", "^basophils" = "BASO",
  "^eosinophils \\(%\\)" = "EOSLE", "^eosinophils" = "EOS",
  "^lymphocytes \\(%\\)" = "LYMLE", "^lymphocytes" = "LYM",
  "^monocytes \\(%\\)" = "MONOLE", "^monocytes" = "MONO",
  "^neutrophils \\(%\\)" = "NEUTLE", "^neutrophils" = "NEUT",
  "^hematocrit" = "HCT", "^hemoglobin" = "HGB", "^mchc" = "MCHC", "^mch" = "MCH", "^mcv" = "MCV",
  "^platelets" = "PLAT", "^rbc" = "RBC", "^wbc" = "WBC"
)

SdtmLabCode <- function(test) {
  tests <- sort(unique(test[!is.na(test)]))
  made <- function(name) substr(toupper(gsub("[^A-Za-z0-9]", "", name)), 1, 8)
  codes <- vapply(tests, function(name) {
    fits <- which(vapply(names(.sdtm_lab_codes), function(pattern) grepl(pattern, name, ignore.case = TRUE), logical(1)))
    if (!length(fits)) return(made(name))
    code <- unname(.sdtm_lab_codes[fits[1]])
    if (grepl(" in Urine$", name, ignore.case = TRUE)) code <- substr(paste0("U", code), 1, 8)
    code
  }, character(1))
  # A code two tests would share is kept by the first, by name.
  again <- duplicated(codes)
  codes[again] <- vapply(tests[again], made, character(1))
  unname(codes[match(test, tests)])
}

#' Lab results: one row per participant, visit and test.
#' @param dfRaw The raw lab results table.
#' @param dfDM The DM table, for each participant's reference start.
#' @param dfVisit The raw visits table, for the order of visits and the date of each; may be NULL.
#' @param map Where each variable is in the raw table.
SdtmLB <- function(dfRaw, dfDM, dfVisit = NULL, map = SdtmMapDatasim()$LB) {
  start <- .sdtm_start(dfRaw, map, "lb")
  raw <- start$raw
  lb <- start$tgt
  lb <- .sdtm_assign(lb, raw, map$study, "STUDYID")
  lb <- .sdtm_assign(lb, raw, map$LBTEST, "LBTEST")
  lb <- .sdtm_assign(lb, raw, map$LBCAT, "LBCAT")
  lb <- .sdtm_assign(lb, raw, map$result, "LBORRES")
  lb <- .sdtm_assign(lb, raw, map$unit, "LBORRESU")
  lb <- .sdtm_assign(lb, raw, map$low, "LBORNRLO")
  lb <- .sdtm_assign(lb, raw, map$high, "LBORNRHI")
  lb <- .sdtm_assign(lb, raw, map$LBTOXGR, "LBTOXGR")
  lb <- .sdtm_assign(lb, raw, map$VISIT, "VISIT")
  raw <- .sdtm_lab_dates(raw, dfVisit, map)
  lb <- .sdtm_date(lb, raw, map$date, "LBDTC", map$date_format)
  lb <- as.data.frame(lb, stringsAsFactors = FALSE)
  lb <- lb[order(lb$oak_id), , drop = FALSE]
  raw <- raw[order(raw$oak_id), , drop = FALSE]
  lb$DOMAIN <- "LB"
  lb$USUBJID <- map$usubjid(raw)
  lb$LBTESTCD <- SdtmLabCode(lb$LBTEST)
  # The simulator reports in one unit, so the standard result is the result as it was reported.
  lb$LBSTRESC <- lb$LBORRES
  lb$LBSTRESN <- suppressWarnings(as.numeric(lb$LBORRES))
  lb$LBSTRESU <- lb$LBORRESU
  lb$LBSTNRLO <- suppressWarnings(as.numeric(lb$LBORNRLO))
  lb$LBSTNRHI <- suppressWarnings(as.numeric(lb$LBORNRHI))
  lb$LBNRIND <- ifelse(
    is.na(lb$LBSTRESN), NA_character_,
    ifelse(!is.na(lb$LBSTNRLO) & lb$LBSTRESN < lb$LBSTNRLO, "LOW",
      ifelse(!is.na(lb$LBSTNRHI) & lb$LBSTRESN > lb$LBSTNRHI, "HIGH",
        ifelse(is.na(lb$LBSTNRLO) & is.na(lb$LBSTNRHI), NA_character_, "NORMAL")
      )
    )
  )
  # A visit's number is its place in the order of first visit dates across the study.
  dated <- if (is.data.frame(dfVisit) && all(c("visit", "visit_dt") %in% names(dfVisit))) {
    data.frame(VISIT = as.character(dfVisit$visit), when = as.character(dfVisit$visit_dt), stringsAsFactors = FALSE)
  } else {
    data.frame(VISIT = lb$VISIT, when = lb$LBDTC, stringsAsFactors = FALSE)
  }
  dated <- dated[!is.na(dated$VISIT) & !is.na(dated$when) & nzchar(dated$when), , drop = FALSE]
  first <- tapply(dated$when, dated$VISIT, min)
  first <- first[order(unname(first), names(first))]
  lb$VISITNUM <- unname(match(lb$VISIT, names(first)) - 1L)
  lb <- lb[!is.na(lb$LBSTRESN), , drop = FALSE]
  lb <- sdtm.oak::derive_seq(
    tgt_dat = lb, tgt_var = "LBSEQ", rec_vars = c("USUBJID", "LBTESTCD", "LBDTC", "VISITNUM")
  )
  if ("RFSTDTC" %in% names(dfDM)) {
    lb <- sdtm.oak::derive_study_day(
      sdtm_in = lb, dm_domain = dfDM, tgdt = "LBDTC", refdt = "RFSTDTC", study_day_var = "LBDY"
    )
  }
  .sdtm_finish(lb, c(
    "STUDYID", "DOMAIN", "USUBJID", "LBSEQ", "LBTESTCD", "LBTEST", "LBCAT", "LBORRES", "LBORRESU", "LBORNRLO",
    "LBORNRHI", "LBSTRESC", "LBSTRESN", "LBSTRESU", "LBSTNRLO", "LBSTNRHI", "LBNRIND", "LBTOXGR", "VISITNUM",
    "VISIT", "LBDTC", "LBDY"
  ))
}
