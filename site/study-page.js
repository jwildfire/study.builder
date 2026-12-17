// study-page.js: the viewer page, moved out of study.html.
// The study view alone. The address names the study: `preset:<id>` for a
// ready-made one, `protocol:<id>` for the one saved for an example
// protocol, `shelf:<id>` for one saved in this browser. The page's
// title is the name of the study on show.
(async () => {
  const said = document.getElementById('said');
  const which = document.getElementById('which');
  const title = document.getElementById('title');
  const FIRST = 'preset:cdisc-pilot-protocol';
  const shelf = StudyBuilder.createShelf();
  const presets = (await StudyBuilder.fetchPresets('./presets/index.json')).filter(
    (preset) => preset.study
  );
  let saved = [];
  try {
    saved = shelf.available ? (await shelf.list()).filter((entry) => entry.kind === 'study') : [];
  } catch {
    saved = [];
  }
  // The studies saved for the example protocols, from the studies feed.
  let followed = [];
  try {
    followed = (
      await StudyBuilder.listStudies('./studies/index.json', {
        kinds: ['protocol'],
        built: true
      })
    ).map((entry) => ({
      id: entry.id,
      name: entry.name + ' (simulated on this protocol)',
      listed: entry
    }));
  } catch {
    followed = [];
  }
  const choices = [
    ...presets.map((preset) => ({ id: 'preset:' + preset.id, name: preset.name, preset })),
    ...followed,
    ...saved.map((entry) => ({
      id: 'shelf:' + entry.id,
      name: entry.name + ' (saved in this browser)',
      entry
    }))
  ];
  which.replaceChildren(
    ...choices.map((choice) => {
      const option = document.createElement('option');
      option.value = choice.id;
      option.textContent = choice.name;
      return option;
    })
  );
  which.disabled = false;
  let shown = null;
  // An address that is not well formed, such as one ending "#%E0", names no
  // study: the page opens the first one, not nothing.
  const addressed = () => {
    try {
      return decodeURIComponent(window.location.hash.slice(1));
    } catch {
      return '';
    }
  };
  const show = async () => {
    const asked = addressed();
    const choice =
      choices.find((one) => one.id === asked) ||
      choices.find((one) => one.id === FIRST) ||
      choices[0];
    if (shown) shown.destroy();
    shown = null;
    title.textContent = 'Study viewer';
    if (!choice) {
      said.textContent = 'No study could be fetched from this page.';
      return;
    }
    which.value = choice.id;
    said.textContent = 'Opening ' + choice.name + '…';
    try {
      const study = choice.preset
        ? (await StudyBuilder.openPreset(choice.preset)).study
        : choice.listed
          ? (await StudyBuilder.openListed(choice.listed)).study
          : await StudyBuilder.openStudy(await shelf.open(choice.entry.id));
      said.textContent = '';
      shown = StudyBuilder.mountStudy('#study', {
        study,
        overviewTop: window.simSummary
      });
      title.textContent = choice.name;
    } catch (error) {
      said.textContent = error && error.message ? error.message : String(error);
    }
  };
  which.onchange = () => {
    window.location.hash = encodeURIComponent(which.value);
  };
  window.addEventListener('hashchange', show);
  show();
})();
