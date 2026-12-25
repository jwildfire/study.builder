// builder-page.js: the builder page, moved out of builder.html so the page
// runs no inline script (its content security policy allows none).
// The form alone. The address may name whose settings to start from:
// `preset:<id>` or `shelf:<id>`, with `&build` to build at once, or a
// ready-made protocol to put in the form: `protocol:<id>`.
(async () => {
  const said = document.getElementById('said');
  // An address that is not well formed, such as one ending "#%E0",
  // names nothing: the page opens the empty form.
  let address = '';
  try {
    address = decodeURIComponent(window.location.hash.slice(1));
  } catch {
    address = '';
  }
  const [asked, ...rest] = address.split('&');
  const shelf = StudyBuilder.createShelf();
  let settings = null;
  try {
    if (asked.startsWith('preset:')) {
      const presets = await StudyBuilder.fetchPresets('./presets/index.json');
      const found = presets.find((preset) => 'preset:' + preset.id === asked);
      settings = found ? found.settings : null;
    } else if (asked.startsWith('shelf:') && shelf.available) {
      settings = (await shelf.open(asked.slice(6))).settings;
    }
  } catch (error) {
    said.textContent = error && error.message ? error.message : String(error);
  }
  const handle = StudyBuilder.mount('#builder', {
    screen: 'describe',
    presets: false,
    shelf,
    ...(settings ? { settings } : {}),
    // The way back to the list is this site's study list page.
    links: { portfolio: () => window.location.assign('./studies.html') }
  });
  window.__studyBuilder = handle;
  // A ready-made protocol named in the address is put in the form.
  if (asked.startsWith('protocol:')) {
    try {
      const name = asked.slice(9).replace(/[^A-Za-z0-9-]/g, '');
      const response = await fetch('./protocols/' + name + '.protocol.json');
      if (!response.ok) throw new Error('That protocol could not be fetched from this page.');
      await handle.open(await response.json());
    } catch (error) {
      said.textContent = error && error.message ? error.message : String(error);
    }
  }
  if (settings && rest.includes('build')) handle.build();
})();
