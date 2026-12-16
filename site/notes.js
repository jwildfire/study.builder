/* notes.js: numbered notes beside a module's own page. Loaded with a script
   tag after annotate.js, on the page of each module: the study list
   (studies.html), the builder (builder.html) and the viewer (study.html).

   The page marks the part with .demo-body[data-demo="list|builder|viewer"],
   holding a .demo-frame (the live part) and an aside.demo-side with a
   .notes-toggle button and an ol.demo-notes. The notes are pinned over the
   part by annotate.js; the button hides them, and the part takes the whole
   width. Whether they are shown is kept for this visit, in this tab only. */
(() => {
  // What the notes point at. `target` is the part a note is about;
  // `go` is what its "Show me" button presses first.
  const NOTES = {
    viewer: [
      {
        target: ['[data-own="overview"] .sb-tiles', '[data-own="overview"]'],
        go: ['[data-section="overview"]'],
        title: 'The study at a glance',
        text: "The headline numbers, counted from the study's own tables."
      },
      {
        target: ['.sv-views:not(.sv-subviews)', '.sv-sections'],
        title: 'Sections, opened in place',
        text: 'Overview, Data, Operations and Reporting. A study that follows a protocol adds Design.'
      },
      {
        // A drop-down of tables on a narrow page, a list beside the table on a wide one.
        target: ['.sv-jump', '.sv-rail'],
        go: ['[data-section="data"]', '[data-view="tables"]'],
        title: 'Every table, one press away',
        text: 'Data opens on the tables, raw to reporting. Pick one, then sort it, filter it, or follow one participant.'
      },
      {
        target: ['[data-own="rbqm"]', '[data-own="safety"]', '[data-own="participant"]'],
        go: ['[data-section="operations"]'],
        title: 'Sites that stand out',
        text: 'Operations opens on RBQM: eight risk metrics flag the sites that differ from the rest. Safety and One participant are beside it.'
      },
      {
        target: ['[data-own="efficacy"]', '[data-own="adverse"]'],
        go: ['[data-section="reporting"]'],
        title: 'Results by arm',
        text: 'Reporting sets out adverse events by treatment arm and, where the study has one, an efficacy score.'
      },
      {
        target: ['.switch select', '.switch'],
        title: 'Switch the study',
        text: 'Try a small Phase 1 study that kept a snapshot each month, to see it as it stood then, or one simulated on a real CDISC protocol.'
      }
    ],
    list: [
      {
        target: ['[data-list="ready"]', '[data-data="ready"]', '.sb-studies-table', '.sb-screen'],
        title: 'Ready-made studies',
        text: 'Simulated ahead of time, so one opens at once and nothing is built.'
      },
      {
        target: '[data-action="open"]',
        title: 'Open',
        text: 'Opens the study in the study viewer, on a page of its own.'
      },
      {
        target: '[data-action="configure"]',
        title: 'Customize',
        text: "Takes the study's settings to the builder, to change before you build."
      },
      {
        target: '[data-action="details"]',
        go: ['[data-action="details"]'],
        title: 'Details',
        text: 'Where the study came from and how much data it holds, shown in its row.'
      },
      {
        target: '[data-list="protocols"]',
        show: true,
        title: 'From real protocols',
        text: 'Each of these comes with a study simulated on the schedule of an example protocol.'
      },
      {
        target: '[data-action="new"]',
        title: 'New study',
        text: 'Starts a study of your own in the builder.'
      }
    ],
    builder: [
      {
        target: 'form.sb-trial',
        title: 'Describe the trial',
        text: 'Name, phase, therapeutic area, and how many participants, sites and months. Choosing a phase fills in a typical size.'
      },
      {
        target: '[data-action="build"]',
        title: 'Build the study',
        text: 'R starts in this page and simulates the study: about a minute the first time, seconds after. No study data is sent anywhere.'
      },
      {
        target: '.sb-facts',
        title: 'What you will get',
        text: 'Participants, sites, months, snapshots, raw domains and layers, counted again as you choose.'
      },
      {
        target: ['.sb-more[data-more="protocol"]', '[data-more="protocol"]'],
        go: [['.sb-more[data-more="protocol"] .sb-more-head', 'button[data-more="protocol"]']],
        title: 'Start from a real protocol',
        text: 'Under Protocol, open a CDISC protocol file or try a ready-made one, and the study follows its schedule of activities.'
      },
      {
        target: ['.sb-more[data-more="layers"]', '[data-more="layers"]', '.sb-options'],
        go: [['.sb-more[data-more="layers"] .sb-more-head', 'button[data-more="layers"]']],
        title: 'Options, when you want them',
        text: 'Layers, Raw domains, Assumptions and Run settings start at sensible defaults. Each row opens when you want to change it.'
      }
    ]
  };

  // Whether a module's notes are shown is kept for this visit to the site, in
  // this tab only. Where the browser will not keep it, the notes start shown.
  const KEPT = 'study.builder.notes.';
  const keptShown = (name) => {
    try {
      return window.sessionStorage.getItem(KEPT + name) !== 'hidden';
    } catch {
      return true;
    }
  };
  const keep = (name, shown) => {
    try {
      window.sessionStorage.setItem(KEPT + name, shown ? 'shown' : 'hidden');
    } catch {
      // Not kept: the notes start shown next time.
    }
  };

  if (!window.annotate) return;
  for (const body of document.querySelectorAll('.demo-body[data-demo]')) {
    const name = body.dataset.demo;
    const notes = NOTES[name];
    const frame = body.querySelector('.demo-frame');
    const side = body.querySelector('.demo-side');
    const list = body.querySelector('.demo-notes');
    if (!notes || !frame || !side || !list) continue;
    side.hidden = false;
    window.annotate(frame, notes, list, {
      toggle: side.querySelector('.notes-toggle'),
      shown: keptShown(name),
      onToggle(shown) {
        body.dataset.notes = shown ? 'shown' : 'hidden';
        keep(name, shown);
      }
    });
  }
})();
