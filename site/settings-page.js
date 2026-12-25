// The settings page: one of three example study files in the settings panel. The
// examples are files in settings/, each a study.yaml already read, as JSON.
(function () {
  const which = document.getElementById('which');
  const said = document.getElementById('said');
  const QUESTION = 'This study has changes that are not saved. Open the other and lose them?';
  let shown = null;
  let open = '';
  let asked = 0;
  let sure = '';

  /** On the page itself: a locked frame answers window.confirm with no, and tells no one. */
  const ask = (wanted) => {
    const button = (words, act) => {
      const made = document.createElement('button');
      made.type = 'button';
      made.className = 'button quiet';
      made.textContent = words;
      made.onclick = () => {
        said.textContent = '';
        which.focus();
        act();
      };
      return made;
    };
    const lose = () => {
      sure = wanted;
      window.location.hash = wanted;
    };
    said.replaceChildren(
      QUESTION,
      button('Open it and lose them', lose),
      button('Stay with this one', () => {})
    );
  };

  const fetched = async (address) => {
    // The examples are this site's own: one that is sent elsewhere is not taken.
    const answer = await fetch(address, { redirect: 'error' });
    if (!answer.ok) throw new Error('The example could not be fetched.');
    return answer.json();
  };

  const show = async () => {
    const id = decode(window.location.hash.slice(1));
    const known = [...which.options].some((option) => option.value === id);
    const wanted = known ? id : which.options[0].value;
    if (shown && wanted === open) {
      // Back before the other one had come.
      asked += 1;
      which.value = open;
      said.textContent = '';
      return;
    }
    if (shown && shown.state().unsaved && wanted !== sure) {
      which.value = open;
      window.history.replaceState(null, '', `#${open}`);
      ask(wanted);
      return;
    }
    sure = '';
    const turn = (asked += 1);
    which.value = wanted;
    try {
      const study = await fetched(`./settings/${which.value}.json`);
      const file = study.protocol && study.protocol.file;
      const protocol = file ? await fetched(`./protocols/${file}`) : null;
      if (turn !== asked) return;
      if (shown) shown.destroy();
      said.textContent = '';
      const can = { edit: true, simulate: true };
      shown = StudySettings.mountSettings('#settings', { document: study, protocol, ...can });
      open = wanted;
    } catch (error) {
      if (turn === asked) said.textContent = error.message;
    }
  };

  /** A malformed address opens the first example. */
  function decode(text) {
    try {
      return decodeURIComponent(text);
    } catch {
      return '';
    }
  }

  which.onchange = () => {
    window.location.hash = which.value;
  };
  window.addEventListener('hashchange', show);
  show();
})();
