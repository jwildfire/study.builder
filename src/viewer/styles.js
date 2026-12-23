// study.viewer's look. Every color and font is a custom property on `.sv`,
// so a page that hosts it can set its own: `.sv { --sv-accent: … }`. The
// defaults are safety.viz's: warm paper and a plum accent. Text is in the
// page's own face; mono is kept for table and column names.
//
// Every rule is held under `.sv`, so it reaches nothing of the page around it
// (safety.viz has its own `.sv-rail`, `.sv-main`, `.sv-link` and `.sv-soft`).
//
// `.sv` is a query container named `sv`. A rule that depends on room asks how
// wide the viewer is (`@container sv (max-width: 44rem)`), not the page: in a
// narrow space the list of tables (`nav.sv-rail`) gives way to one drop-down
// (`label.sv-jump`), and a column's profile becomes a card. A container cannot
// restyle itself, so those rules only change what is inside `.sv`.

export const VIEWER_STYLE_ID = 'study-viewer-styles';

const DARK =
  '--sv-card:#1c2226;--sv-ink:#e8e6e1;--sv-soft:#9aa5ab;--sv-line:#3a4349;--sv-rule:#2f373c;--sv-accent:#d9a3dd;--sv-accent-soft:#33243a;--sv-on-accent:#1c2226;--sv-warn:#f0c674;--sv-warn-soft:#3a2f17;--sv-ok:#8fd3a6;--sv-ok-soft:#1d3326;--sv-sink:#232a2e';

export const VIEWER_STYLES = `
.sv{--sv-card:#fff;--sv-ink:#1f2328;--sv-soft:#5b6470;--sv-line:#c9cdc8;--sv-rule:#e4e6e3;--sv-accent:#6c3270;--sv-accent-soft:#f1e8f2;--sv-on-accent:#fff;--sv-warn:#7a4b00;--sv-warn-soft:#fbf0d9;--sv-ok:#1c5a34;--sv-ok-soft:#dcefe2;--sv-sink:#f4f5f2;--sv-mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace;--sv-sans:inherit;container:sv/inline-size;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:flex-start;gap:1.25rem 2rem;min-width:0;color:var(--sv-ink);font-family:var(--sv-sans);font-size:.9375rem;line-height:1.45}
@media (prefers-color-scheme:dark){.sv:not([data-theme=light]){${DARK}}}
.sv[data-theme=dark]{${DARK}}
.sv *,.sv *::before,.sv *::after{box-sizing:border-box}
.sv :where(button){font:inherit;color:inherit;cursor:pointer}
.sv :focus-visible{outline:2px solid var(--sv-accent);outline-offset:2px}
.sv .sv-views :focus-visible,.sv .sv-rail :focus-visible{outline-offset:-2px}
.sv>.sv-sections{flex:1 1 100%;min-width:0}
.sv>.sv-jump{display:none}
.sv .sv-main{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:1rem}
.sv>.sv-empty{flex:1 1 100%}
.sv .sv-sections{display:flex;flex-wrap:wrap;align-items:center;gap:.75rem 1.25rem}
.sv .sv-views{flex:1 1 100%;display:flex;flex-wrap:nowrap;gap:1.25rem;min-width:0;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;box-shadow:inset 0 -1px 0 var(--sv-rule)}
.sv .sv-views::-webkit-scrollbar{display:none}
.sv .sv-view{flex:0 0 auto;display:inline-flex;align-items:center;min-height:2.5rem;padding:0 .25rem;border:0;border-bottom:2px solid transparent;border-radius:0;background:none;color:var(--sv-soft);font-size:1rem;font-weight:500;line-height:1.2;white-space:nowrap}
.sv .sv-view:hover{color:var(--sv-ink)}
.sv .sv-view[aria-selected=true]{border-bottom-color:var(--sv-accent);color:var(--sv-ink)}
.sv .sv-views.sv-subviews{flex:0 1 auto;gap:.125rem;padding:.1875rem;border:1px solid var(--sv-rule);border-radius:.5rem;background:var(--sv-card);box-shadow:none}
.sv .sv-subviews .sv-view{min-height:1.75rem;padding:0 .75rem;border:0;border-radius:.3125rem;font-size:.875rem}
.sv .sv-subviews .sv-view:hover{background:var(--sv-sink)}
.sv .sv-subviews .sv-view[aria-selected=true]{background:var(--sv-accent-soft);color:var(--sv-accent)}
.sv .sv-about{flex:1 1 18rem;min-width:0;margin:0;color:var(--sv-soft);font-size:.9375rem}
.sv .sv-rail{flex:0 0 14.5rem;min-width:0;display:flex;flex-direction:column;gap:2px;position:sticky;top:.75rem;max-height:calc(100vh - 1.5rem);overflow-y:auto;overscroll-behavior:contain}
.sv .sv-find{width:100%;margin:0 0 .5rem}
.sv .sv-group{display:flex;justify-content:space-between;align-items:center;gap:.5rem;width:100%;min-height:2rem;margin:.75rem 0 0;padding:0 .5rem;border:0;border-radius:.5rem;background:none;color:var(--sv-soft);font-size:.8125rem;font-weight:500;line-height:1.3;text-align:left}
.sv .sv-group:first-child,.sv .sv-find+.sv-group{margin-top:0}
.sv .sv-group span:last-child{font-variant-numeric:tabular-nums}
.sv .sv-fold{min-height:2.25rem;margin-top:.25rem}
.sv .sv-fold:hover{background:var(--sv-sink);color:var(--sv-ink)}
.sv .sv-fold[aria-expanded=true]{color:var(--sv-ink)}
.sv .sv-fold span:first-child::before{content:"";display:inline-block;width:.375rem;height:.375rem;margin:0 .625rem .125rem .125rem;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)}
.sv .sv-fold[aria-expanded=true] span:first-child::before{margin-bottom:.25rem;transform:rotate(45deg)}
.sv .sv-pick{display:flex;justify-content:space-between;align-items:center;gap:.75rem;width:100%;min-height:2.25rem;padding:.25rem .5rem;border:0;border-radius:.5rem;background:none;color:var(--sv-ink);font-size:.9375rem;line-height:1.3;text-align:left}
.sv .sv-fold~.sv-pick{padding-left:1.625rem}
.sv .sv-pick:hover{background:var(--sv-sink)}
.sv .sv-pick[aria-current=true]{background:var(--sv-accent-soft);color:var(--sv-accent);font-weight:600}
.sv .sv-pick-name{min-width:0;overflow-wrap:anywhere}
.sv .sv-pick-rows{flex:none;color:var(--sv-soft);font-size:.8125rem;font-weight:400;font-variant-numeric:tabular-nums}
.sv .sv-jump{align-items:center;gap:.625rem;min-width:0}
.sv .sv-jump-label{flex:none;color:var(--sv-soft);font-size:.875rem;font-weight:500}
.sv .sv-jump select{flex:1 1 auto;min-width:0;max-width:100%}
.sv .sv-button{display:inline-flex;align-items:center;justify-content:center;gap:.375rem;min-height:2.25rem;padding:0 .875rem;border:1px solid var(--sv-line);border-radius:.5rem;background:var(--sv-card);color:var(--sv-ink);font-size:.9375rem;font-weight:500;line-height:1.2;white-space:nowrap;text-decoration:none}
.sv .sv-button:hover{background:var(--sv-sink)}
.sv .sv-primary{background:var(--sv-accent);border-color:var(--sv-accent);color:var(--sv-on-accent);font-weight:600}
.sv .sv-primary:hover{background:color-mix(in srgb,var(--sv-accent) 86%,var(--sv-ink));border-color:transparent}
.sv .sv-todo{border-color:var(--sv-warn);color:var(--sv-warn)}
.sv .sv-todo:hover{background:var(--sv-warn-soft)}
.sv .sv-input,.sv .sv-find{min-height:2.25rem;padding:0 .625rem;border:1px solid var(--sv-line);border-radius:.5rem;background:var(--sv-card);color:var(--sv-ink);font:inherit;font-size:.9375rem}
.sv .sv-link{padding:0;border:0;background:none;color:var(--sv-accent);font:inherit;text-decoration:underline;text-underline-offset:.15em;cursor:pointer}
.sv .sv-link:hover{text-decoration-thickness:2px}
.sv .sv-tag{display:inline-flex;align-items:center;margin-left:.5rem;padding:.0625rem .375rem;border-radius:.375rem;background:var(--sv-sink);color:var(--sv-soft);font-size:.75rem;font-weight:500;line-height:1.4;white-space:nowrap;vertical-align:.0625rem}
.sv .sv-used{display:inline-flex;align-items:center;padding:.0625rem .4375rem;border-radius:.375rem;background:var(--sv-ok-soft);color:var(--sv-ok);font-size:.8125rem;font-weight:500;line-height:1.45}
.sv .sv-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:.75rem 1rem}
.sv .sv-head>div{flex:1 1 16rem;min-width:0}
.sv .sv-title{margin:0;font-size:1.125rem;font-weight:600;line-height:1.3;overflow-wrap:anywhere}
.sv .sv-title-about{margin-left:.5rem;color:var(--sv-soft);font-size:.9375rem;font-weight:400}
.sv .sv-meta{margin:0;color:var(--sv-soft);font-size:.8125rem;line-height:1.45}
.sv .sv-head .sv-meta{margin-top:.125rem}
.sv .sv-soft{color:var(--sv-soft)}
.sv .sv-note{display:inline-block;margin:.5rem 0 0;padding:.125rem .5rem;border-radius:.375rem;background:var(--sv-warn-soft);color:var(--sv-warn);font-size:.8125rem}
.sv .sv-label{color:var(--sv-soft);font-size:.875rem;font-weight:500}
.sv .sv-body{display:flex;flex-direction:column;gap:.75rem;min-width:0}
.sv .sv-filters{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}
.sv .sv-filters>.sv-label{margin-right:.25rem}
.sv .sv-chip{display:inline-flex;align-items:center;min-height:2.25rem;padding:0 .75rem;border:1px solid transparent;border-radius:.5rem;background:var(--sv-accent-soft);color:var(--sv-accent);font-size:.875rem;font-weight:500;white-space:nowrap}
.sv .sv-chip:hover{border-color:var(--sv-accent)}
.sv .sv-add{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;min-width:0}
.sv .sv-add .sv-input{flex:1 1 7.5rem;min-width:0;max-width:14rem}
.sv .sv-count{margin-left:auto}
.sv .sv-scroll{max-width:100%;max-height:min(75vh,46rem);overflow:auto;overscroll-behavior-x:contain;background:var(--sv-card);border:1px solid var(--sv-rule);border-radius:.5rem}
.sv .sv-grid{width:100%;border-collapse:separate;border-spacing:0;font-size:.875rem;line-height:1.35;font-variant-numeric:tabular-nums}
.sv .sv-grid th{position:sticky;top:0;z-index:1;padding:.5rem .75rem;border-bottom:1px solid var(--sv-line);background:var(--sv-card);color:var(--sv-soft);font-size:.8125rem;font-weight:500;text-align:left;white-space:nowrap;vertical-align:bottom}
.sv .sv-grid th small{display:block;margin-top:.0625rem;font-size:.75rem;font-weight:400}
.sv .sv-grid td{padding:.5rem .75rem;border-bottom:1px solid var(--sv-rule);white-space:nowrap;max-width:22rem;overflow:hidden;text-overflow:ellipsis}
.sv .sv-grid tbody tr:last-child td{border-bottom:0}
.sv .sv-grid tbody tr:hover td{background:var(--sv-sink)}
.sv .sv-grid .sv-num{text-align:right}
.sv .sv-sort{display:inline-flex;align-items:center;min-height:1.5rem;padding:0;border:0;background:none;color:inherit;font-family:var(--sv-mono);font-size:.8125rem;font-weight:500}
.sv .sv-sort:hover,.sv .sv-grid th[aria-sort] .sv-sort{color:var(--sv-ink)}
.sv .sv-foot{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.5rem 1rem}
.sv .sv-columns{background:var(--sv-card);border:1px solid var(--sv-rule);border-radius:.5rem;overflow-x:auto}
.sv .sv-column{display:grid;grid-template-columns:var(--sv-tracks);gap:1rem;align-items:center;min-width:52rem;padding:.625rem 1rem;border-top:1px solid var(--sv-rule)}
.sv .sv-column>*{min-width:0;overflow-wrap:anywhere}
.sv .sv-column-head{padding-block:.5rem;border-top:0;color:var(--sv-soft);font-size:.8125rem;font-weight:500}
.sv .sv-column-name b{font-family:var(--sv-mono);font-size:.8125rem;font-weight:600}
.sv .sv-bars{display:flex;align-items:flex-end;gap:2px;height:2rem}
.sv .sv-bar{flex:1;min-width:4px;height:100%;padding:0;border:0;border-radius:2px 2px 0 0;background:var(--sv-accent);opacity:.55}
.sv .sv-bar:hover,.sv .sv-bar:focus-visible{opacity:1}
.sv .sv-person{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}
.sv .sv-person-pick{flex:0 1 14rem;min-width:8rem;font-weight:600}
.sv .sv-person .sv-primary{margin-left:auto}
.sv .sv-step{width:2.25rem;padding:0;font-size:1.125rem}
.sv .sv-blocks{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,24rem),1fr));gap:1.25rem}
.sv .sv-block{min-width:0;display:flex;flex-direction:column;gap:.5rem}
.sv .sv-block-head{display:flex;justify-content:space-between;align-items:baseline;gap:.75rem}
.sv .sv-block-head .sv-link{font-weight:600}
.sv .sv-block-more{margin:0}
.sv .sv-roles{display:flex;flex-direction:column;gap:.5rem;padding:.75rem 1rem;background:var(--sv-card);border:1px solid var(--sv-rule);border-radius:.5rem}
.sv .sv-roles-head{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .75rem}
.sv .sv-roles-head .sv-note,.sv .sv-roles-head .sv-meta{margin:0}
.sv .sv-role{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .75rem}
.sv .sv-role-words{flex:1 1 14rem;min-width:0;display:flex;flex-direction:column}
.sv .sv-role-label{font-weight:600}
.sv .sv-role-words small{color:var(--sv-soft);font-size:.8125rem}
.sv .sv-role select{flex:0 1 16rem;min-width:9rem}
.sv .sv-roles-rest{display:flex;flex-direction:column;gap:.5rem}
.sv .sv-roles-rest summary{display:flex;align-items:center;min-height:2.25rem;color:var(--sv-soft);font-size:.875rem;cursor:pointer}
.sv .sv-roles-rest .sv-role{margin-top:.5rem}
.sv .sv-empty{margin:0;padding:1rem;border:1px dashed var(--sv-line);border-radius:.5rem;color:var(--sv-soft)}
@container sv (max-width:44rem){
.sv .sv-rail{display:none}
.sv>.sv-jump{display:flex;flex:1 1 100%}
.sv .sv-main{flex-basis:100%}
.sv .sv-views{gap:0 1rem;flex-wrap:wrap;overflow-x:visible}
.sv .sv-columns{overflow-x:visible}
.sv .sv-column.sv-column-head{display:none}
.sv .sv-column{display:flex;flex-wrap:wrap;align-items:baseline;gap:.25rem .875rem;min-width:0;padding:.75rem 1rem}
.sv .sv-column:nth-child(2){border-top:0}
.sv .sv-column>:empty{display:none}
.sv .sv-column>[data-head=Column]{flex:1 1 0;order:0}
.sv .sv-column>[data-head=Spread]{flex:0 0 6rem;order:1;align-self:center}
.sv .sv-column>[data-head=Label]{flex:1 1 100%;order:2}
.sv .sv-column>[data-head="Used as"]{flex:1 1 100%;order:3}
.sv .sv-column>[data-head=Kind],.sv .sv-column>[data-head=Filled],.sv .sv-column>[data-head=Values]{order:4;font-size:.875rem}
.sv .sv-column>[data-head=Kind]::before,.sv .sv-column>[data-head=Filled]::before,.sv .sv-column>[data-head=Values]::before{content:attr(data-head) " ";color:var(--sv-soft)}
.sv .sv-column>[data-head="Range or commonest"]{flex:1 1 100%;order:5;font-size:.875rem}
.sv .sv-person-pick{flex:1 1 8rem}
}
@media (pointer:coarse){
.sv .sv-button,.sv .sv-input,.sv .sv-find,.sv .sv-chip,.sv .sv-pick,.sv .sv-fold,.sv .sv-views:not(.sv-subviews) .sv-view{min-height:2.75rem}
.sv .sv-subviews .sv-view{min-height:2.25rem}
.sv .sv-step{width:2.75rem}
}
`;

/**
 * Put the viewer's styles in a document, once.
 * @param {Document} doc The document.
 * @returns {void}
 */
export function injectViewerStyles(doc) {
  if (doc.getElementById(VIEWER_STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = VIEWER_STYLE_ID;
  style.textContent = VIEWER_STYLES;
  doc.head.append(style);
}
