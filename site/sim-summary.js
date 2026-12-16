// sim-summary.js: a framed place at the top of the study view's Overview for
// sim.study's picture of the study (a small city, replayed day by day).
//
// It is a placeholder. sim.study draws that picture on a canvas from its own
// page state (ui.js draw(), the city layout, and built.js's day-by-day replay
// of a built study), so it cannot be dropped in as a component yet. Source
// looked at: jwildfire/sim.study at a637968 (v0.7.2), read only.
//
// The pages hand this to StudyBuilder.mountStudy as `overviewTop`.
(function () {
  function make(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  window.simSummary = function simSummary(box, study) {
    const frame = make('figure', 'widget sim-summary');
    const bar = make('figcaption', 'widget-bar');
    const name = make('span', 'widget-name', 'Study summary');
    name.append(make('span', 'widget-from', 'from sim.study · placeholder'));
    bar.append(name, make('code', 'widget-call', 'sim.study city view (not wired yet)'));
    const well = make('div', 'widget-well sim-summary-well');
    well.append(
      make(
        'p',
        null,
        'sim.study draws a built study as a small city: sites as buildings, participants ' +
          'arriving and leaving, the study locked and analyzed at the end. Its picture of ' +
          (study && study.name ? study.name : 'this study') +
          ' will go here.'
      ),
      make(
        'p',
        'sim-summary-note',
        'Not shown yet: sim.study draws it from its own page, not from a part this page can call.'
      )
    );
    frame.append(bar, well);
    box.append(frame);
  };
})();
