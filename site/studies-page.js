// studies-page.js: the study list page, moved out of studies.html so the
// page runs no inline script (its content security policy allows none).
// The study list alone: where it would open a study or the form, this
// page goes to the page of that part, naming the row in the address.
StudyBuilder.mount('#portfolio', {
  links: {
    study: (id) => window.location.assign('./study.html#' + encodeURIComponent(id)),
    builder: (id, how) =>
      window.location.assign(
        './builder.html' +
          (id ? '#' + encodeURIComponent(id) + (how && how.build ? '&build' : '') : '')
      )
  }
});
