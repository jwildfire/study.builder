// pharmaverse-page.js: the pharmaverse check page, moved out of
// pharmaverse.html so the page runs no inline script (its content security
// policy allows none).
(async () => {
  const host = document.getElementById('pharmaverse');
  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const table = (head, rows) => {
    const wrap = el('div', undefined, 'scroll'),
      t = el('table'),
      h = el('tr');
    head.forEach((c) => h.append(el('th', c.label, c.n ? 'n' : '')));
    t.append(h);
    rows.forEach((r) => {
      const tr = el('tr');
      r.forEach((v, i) => tr.append(el('td', String(v), head[i].n ? 'n' : '')));
      t.append(tr);
    });
    wrap.append(t);
    return wrap;
  };
  let report;
  try {
    report = await (await fetch('./pharmaverse-check.json')).json();
  } catch (e) {
    host.replaceChildren(el('p', 'The check could not be read.'));
    return;
  }
  host.replaceChildren();
  host.append(el('h3', 'At a glance'));
  host.append(
    table(
      [
        { label: 'Table' },
        { label: 'Made by' },
        { label: 'Compared with' },
        { label: 'Rows compared', n: 1 },
        { label: 'Variables compared', n: 1 },
        { label: 'The same on every row', n: 1 },
        { label: 'Differ', n: 1 }
      ],
      report.tables.map((t) => {
        const d = t.variables.filter((v) => v.differ > 0).length;
        return [
          t.id,
          t.made_by,
          t.against,
          t.rows_compared.toLocaleString('en-US'),
          t.variables.length,
          t.variables.length - d,
          d
        ];
      })
    )
  );
  host.append(
    el(
      'p',
      'Made with ' + report.packages.map((p) => p.name + ' ' + p.version).join(', ') + '.',
      'soft'
    )
  );
  for (const t of report.tables) {
    host.append(el('h3', t.id));
    const said = [
      t.made_by + ', compared with ' + t.against + '.',
      'Rows: ' +
        t.rows_mine.toLocaleString('en-US') +
        ' made here, ' +
        t.rows_theirs.toLocaleString('en-US') +
        ' in pharmaverse’s, ' +
        t.rows_compared.toLocaleString('en-US') +
        ' matched on ' +
        t.keys.join(', ') +
        '.'
    ];
    if (t.rows_only_mine || t.rows_only_theirs)
      said.push(
        t.rows_only_mine.toLocaleString('en-US') +
          ' made here have no match, and ' +
          t.rows_only_theirs.toLocaleString('en-US') +
          ' of pharmaverse’s have none.'
      );
    if (t.note) said.push(t.note);
    host.append(el('p', said.join(' ')));
    const differing = t.variables.filter((v) => v.differ > 0);
    if (differing.length)
      host.append(
        table(
          [
            { label: 'Variable that differs' },
            { label: 'Rows', n: 1 },
            { label: 'Why' },
            { label: 'An example' }
          ],
          differing.map((v) => [
            v.variable,
            v.differ.toLocaleString('en-US') + ' of ' + v.rows.toLocaleString('en-US'),
            v.why || 'Not explained',
            v.example
          ])
        )
      );
    else host.append(el('p', 'No variable differs.'));
    const same = el('details');
    same.append(
      el('summary', t.variables.length - differing.length + ' variables the same on every row')
    );
    same.append(
      el(
        'p',
        t.variables
          .filter((v) => !v.differ)
          .map((v) => v.variable)
          .join(', ')
      )
    );
    host.append(same);
    if (t.not_made_here.length) {
      const not = el('details');
      not.append(
        el('summary', t.not_made_here.length + ' variables pharmaverse has that are not made here')
      );
      not.append(el('p', t.not_made_here.join(', ')));
      host.append(not);
    }
  }
  host.append(el('h3', 'What is not checked'));
  const ul = el('ul');
  [
    'LB at the SDTM step: pharmaverse’s raw example data has no labs. The lab tables are checked from SDTM onward.',
    'A study’s own tables: the check is of the code, on pharmaverse’s data. A simulated study has fewer variables than pharmaverse’s, since the simulator has no exposure, disposition or death data.',
    'define.xml, transport files, supplemental qualifiers, tables and listings: none is made.'
  ].forEach((x) => ul.append(el('li', x)));
  host.append(ul);
})();
