# ADaM tables from SDTM tables, made with admiral (pharmaverse).
#
# ADSL, ADAE, ADLB and ADLBHY (Hy's Law). Each function follows admiral's own
# template for its table, cut down to what three SDTM domains (DM, AE, LB) can
# feed: there is no exposure, disposition or death data here, so the variables
# admiral derives from those are left out. `AdmiralADLBHY` is admiral's Hy's
# Law template (inst/templates/ad_adlbhy.R, admiral 1.5.0) with only its input
# and its last line changed.
#
# admiral is Copyright 2021 F. Hoffmann-La Roche AG and GlaxoSmithKline LLC,
# licensed under the Apache License, Version 2.0:
# https://github.com/pharmaverse/admiral/blob/main/LICENSE.md. The lines between
# the two marks in `AdmiralADLBHY` are copied from that template; the changes
# to it are the ones named above.
#
# The same functions run on pharmaversesdtm, which is how they are checked
# against pharmaverseadam.

#' ADSL: one row per participant in DM.
#' @param dfDM The SDTM DM table.
AdmiralADSL <- function(dfDM) {
  exprs <- rlang::exprs
  dm <- admiral::convert_blanks_to_na(as.data.frame(dfDM, stringsAsFactors = FALSE))
  dm$DOMAIN <- NULL
  adsl <- dm |>
    dplyr::mutate(TRT01P = ARM, TRT01A = ACTARM) |>
    # Day one: the date of first exposure, which DM carries as RFXSTDTC.
    admiral::derive_vars_dt(new_vars_prefix = "TRTS", dtc = RFXSTDTC) |>
    dplyr::mutate(
      SAFFL = dplyr::if_else(!is.na(TRTSDT), "Y", "N"),
      AGEGR1 = dplyr::case_when(AGE < 18 ~ "<18", AGE < 65 ~ "18-64", AGE >= 65 ~ ">64")
    )
  if ("RFICDTC" %in% names(adsl)) adsl <- admiral::derive_vars_dt(adsl, new_vars_prefix = "RFIC", dtc = RFICDTC)
  as.data.frame(adsl, stringsAsFactors = FALSE)
}

#' ADAE: one row per adverse event.
#' @param dfAE The SDTM AE table.
#' @param dfADSL ADSL.
AdmiralADAE <- function(dfAE, dfADSL) {
  exprs <- rlang::exprs
  ae <- admiral::convert_blanks_to_na(as.data.frame(dfAE, stringsAsFactors = FALSE))
  adsl_vars <- exprs(TRTSDT, TRT01P, TRT01A, SAFFL, SITEID, AGE, SEX, RACE, ARM, ACTARM)
  adsl_vars <- adsl_vars[vapply(adsl_vars, function(v) as.character(v) %in% names(dfADSL), logical(1))]
  adae <- ae |>
    admiral::derive_vars_merged(dataset_add = dfADSL, new_vars = adsl_vars, by_vars = exprs(USUBJID)) |>
    admiral::derive_vars_dt(new_vars_prefix = "AST", dtc = AESTDTC, highest_imputation = "M") |>
    admiral::derive_vars_dt(new_vars_prefix = "AEN", dtc = AEENDTC, highest_imputation = "M", date_imputation = "last") |>
    admiral::derive_vars_dy(reference_date = TRTSDT, source_vars = exprs(ASTDT, AENDT)) |>
    admiral::derive_vars_duration(new_var = ADURN, new_var_unit = ADURU, start_date = ASTDT, end_date = AENDT) |>
    # Treatment emergent: the event began on or after day one.
    admiral::derive_var_trtemfl(start_date = ASTDT, end_date = AENDT, trt_start_date = TRTSDT)
  if ("AESEV" %in% names(adae)) {
    adae <- dplyr::mutate(adae, ASEV = AESEV, ASEVN = as.integer(factor(AESEV, levels = c("MILD", "MODERATE", "SEVERE"))))
  }
  if ("AETOXGR" %in% names(adae)) adae <- dplyr::mutate(adae, ATOXGR = AETOXGR)
  # The first occurrence of each event for a participant, among treatment emergent events.
  adae <- admiral::restrict_derivation(
    adae,
    derivation = admiral::derive_var_extreme_flag,
    args = admiral::params(
      by_vars = exprs(USUBJID, AEDECOD), order = exprs(ASTDT, AESEQ), new_var = AOCCPFL, mode = "first"
    ),
    filter = TRTEMFL == "Y"
  )
  as.data.frame(adae, stringsAsFactors = FALSE)
}

#' ADLB: one row per participant, visit and lab test.
#' @param dfLB The SDTM LB table.
#' @param dfADSL ADSL.
AdmiralADLB <- function(dfLB, dfADSL) {
  exprs <- rlang::exprs
  lb <- admiral::convert_blanks_to_na(as.data.frame(dfLB, stringsAsFactors = FALSE))
  adsl_vars <- exprs(TRTSDT, TRT01P, TRT01A, SAFFL, SITEID, AGE, SEX, RACE, ARM, ACTARM)
  adsl_vars <- adsl_vars[vapply(adsl_vars, function(v) as.character(v) %in% names(dfADSL), logical(1))]
  adlb <- lb |>
    admiral::derive_vars_merged(dataset_add = dfADSL, new_vars = adsl_vars, by_vars = exprs(USUBJID)) |>
    admiral::derive_vars_dt(new_vars_prefix = "A", dtc = LBDTC) |>
    admiral::derive_vars_dy(reference_date = TRTSDT, source_vars = exprs(ADT)) |>
    dplyr::mutate(
      PARAMCD = LBTESTCD,
      PARAM = dplyr::if_else(is.na(LBSTRESU) | LBSTRESU == "", LBTEST, paste0(LBTEST, " (", LBSTRESU, ")")),
      PARCAT1 = if ("LBCAT" %in% names(lb)) LBCAT else NA_character_,
      AVAL = LBSTRESN,
      # A result that is a number has no character value, as admiral's template has it.
      AVALC = dplyr::if_else(is.na(LBSTRESN), LBSTRESC, NA_character_), ANRLO = LBSTNRLO, ANRHI = LBSTNRHI,
      AVISIT = VISIT, AVISITN = VISITNUM, TRTP = TRT01P, TRTA = TRT01A,
      DTYPE = NA_character_
    ) |>
    admiral::derive_var_anrind() |>
    # Baseline: the last result on or before day one.
    admiral::restrict_derivation(
      derivation = admiral::derive_var_extreme_flag,
      args = admiral::params(
        by_vars = exprs(USUBJID, PARAMCD), order = exprs(ADT, AVISITN, LBSEQ), new_var = ABLFL, mode = "last"
      ),
      filter = !is.na(AVAL) & !is.na(TRTSDT) & ADT <= TRTSDT
    ) |>
    admiral::derive_var_base(by_vars = exprs(USUBJID, PARAMCD), source_var = AVAL, new_var = BASE) |>
    admiral::derive_var_base(by_vars = exprs(USUBJID, PARAMCD), source_var = ANRIND, new_var = BNRIND) |>
    # Change from baseline, for a result after day one, as admiral's template has it.
    admiral::restrict_derivation(derivation = admiral::derive_var_chg, filter = !is.na(TRTSDT) & ADT > TRTSDT) |>
    admiral::restrict_derivation(derivation = admiral::derive_var_pchg, filter = !is.na(TRTSDT) & ADT > TRTSDT) |>
    # Times the upper limit of normal, which the Hepatic Safety Explorer plots.
    admiral::derive_var_analysis_ratio(numer_var = AVAL, denom_var = ANRHI) |>
    dplyr::mutate(ONTRTFL = dplyr::if_else(!is.na(TRTSDT) & ADT >= TRTSDT, "Y", NA_character_))
  as.data.frame(adlb, stringsAsFactors = FALSE)
}

#' ADLBHY: the lab results that bear on Hy's Law, and one row per participant
#' who had a qualifying liver enzyme rise saying whether bilirubin rose with it.
#' admiral's template, with its input and its last line changed.
#' @param dfADLB ADLB.
AdmiralADLBHY <- function(dfADLB) {
  exprs <- rlang::exprs
  `%>%` <- magrittr::`%>%`
  filter <- dplyr::filter
  select <- dplyr::select
  distinct <- dplyr::distinct
  bind_rows <- dplyr::bind_rows
  slice_derivation <- admiral::slice_derivation
  derive_vars_crit_flag <- admiral::derive_vars_crit_flag
  params <- admiral::params
  derivation_slice <- admiral::derivation_slice
  derive_vars_joined <- admiral::derive_vars_joined
  derive_param_exist_flag <- admiral::derive_param_exist_flag
  adlb <- as.data.frame(dfADLB, stringsAsFactors = FALSE)
  if (!("DTYPE" %in% names(adlb))) adlb$DTYPE <- NA_character_

  # ---- from here, admiral's template ----
  adlb_annotated <- adlb %>%
    filter(PARAMCD %in% c("AST", "ALT", "BILI") & is.na(DTYPE)) %>%
    # Assign flags for contribution to potential Hy's Law event
    slice_derivation(
      derive_vars_crit_flag,
      args = params(
        values_yn = TRUE
      ),
      derivation_slice(
        filter = PARAMCD %in% c("AST", "ALT"),
        args = params(
          condition = AVAL / ANRHI >= 3,
          description = paste(PARAMCD, ">=3xULN")
        )
      ),
      derivation_slice(
        filter = PARAMCD == "BILI",
        args = params(
          condition = AVAL / ANRHI >= 2,
          description = "BILI >= 2xULN"
        )
      )
    ) %>%
    select(STUDYID, USUBJID, TRT01A, PARAMCD, PARAM, LBSEQ, ADT, AVISIT, ADY, AVAL, ANRHI, CRIT1, CRIT1FL)

  # Subset Datasets
  altast_records <- adlb_annotated %>%
    filter(PARAMCD %in% c("AST", "ALT"))

  bili_records <- adlb_annotated %>%
    filter(PARAMCD %in% c("BILI"))

  # Flag elevated AST/ALT values with a BILI elevation within 14 days
  hylaw_records <- derive_vars_joined(
    dataset = altast_records,
    dataset_add = bili_records,
    by_vars = exprs(STUDYID, USUBJID),
    order = exprs(ADY),
    join_type = "all",
    filter_join = 0 <= ADT.join - ADT & ADT.join - ADT <= 14 & CRIT1FL == "Y" & CRIT1FL.join == "Y",
    new_vars = exprs(BILI_LBSEQ = LBSEQ, BILI_DT = ADT, BILI_CRITFL = CRIT1FL),
    mode = "first"
  )

  hylaw_records_pts_visits <- hylaw_records %>%
    select(STUDYID, USUBJID, TRT01A) %>% # add AVISIT, ADT for by visit
    distinct()

  hylaw_records_fls <- hylaw_records %>%
    select(STUDYID, USUBJID, TRT01A, CRIT1FL, BILI_CRITFL) %>% # add AVISIT, ADT for by visit
    distinct()

  # Create new parameters based on records that present potential case
  hylaw_params <- derive_param_exist_flag(
    dataset_ref = hylaw_records_pts_visits,
    dataset_add = hylaw_records_fls,
    condition = CRIT1FL == "Y" & BILI_CRITFL == "Y",
    false_value = "N",
    missing_value = "N",
    by_vars = exprs(STUDYID, USUBJID, TRT01A), # add AVISIT, ADT for by visit
    set_values_to = exprs(
      PARAMCD = "HYSLAW",
      PARAM = "ALT/AST >= 3xULN and BILI >= 2xULN"
    )
  )

  # Row bind back to relevant adlb-like dataset
  adlbhy <- adlb_annotated %>%
    bind_rows(hylaw_params)
  # ---- to here ----

  as.data.frame(adlbhy, stringsAsFactors = FALSE)
}
