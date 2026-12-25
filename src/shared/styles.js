// The look of the portfolio, the builder and the study view. Every color and
// font is a custom property on `.sb`, so a page that hosts it can set its own:
// `.sb { --sb-accent: … }`. Warm paper, one plum accent for the main action,
// the selected state and links; grey for everything else; green, amber and
// red only for a status. The serif and the mono are rainbow-hex's (Instrument
// Serif, IBM Plex Mono), named first and loaded by the page, never by the
// widget: a page without them gets the faces after them. Text is in the page's
// own face.
//
// `.sb` is a query container named `sb`: a rule that depends on room asks how
// wide the widget is (`@container sb (max-width: …)`), not the page.
//
// The row that opens (`domOf(doc).more`): `.sb-more`, its `.sb-more-head`
// (`.sb-more-label`, `.sb-more-now`, `.sb-more-mark`) and its `.sb-more-body`.
// Buttons come in three weights: `.sb-primary` (main), plain, and
// `.sb-quiet` (text only); `.sb-link` is a link in a line of text.

export const STYLE_ID = 'study-builder-styles';

const DARK =
  '--sb-card:#1c2226;--sb-ink:#e8e6e1;--sb-soft:#a0aab0;--sb-line:#465057;--sb-rule:#30383d;--sb-accent:#d9a3dd;--sb-accent-soft:#33243a;--sb-on-accent:#1c2226;--sb-warn:#f0c674;--sb-warn-soft:#3a2f17;--sb-bad:#f09a9a;--sb-ok:#8fd3a6;--sb-ok-soft:#1d3326;--sb-blue:#8cc4e6;--sb-blue-soft:#1b2f3b;--sb-sink:#252c30';

// Made in a function marked pure, so a bundle that takes only adoptStyles from
// this file (study.viewer's) leaves the sheet out.
export const STYLES = /* @__PURE__ */ (() => `
.sb{--sb-card:#fff;--sb-ink:#1f2328;--sb-soft:#59626e;--sb-line:#c4c9c3;--sb-rule:#e4e6e3;--sb-accent:#6c3270;--sb-accent-soft:#f1e8f2;--sb-on-accent:#fff;--sb-warn:#7a4b00;--sb-warn-soft:#fbf0d9;--sb-bad:#a12a2a;--sb-ok:#1c5a34;--sb-ok-soft:#dcefe2;--sb-blue:#1d5a80;--sb-blue-soft:#e3eef5;--sb-sink:#f1f2ee;--sb-mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace;--sb-serif:"Instrument Serif",Georgia,"Iowan Old Style",serif;--sb-sans:inherit;container:sb/inline-size;box-sizing:border-box;color:var(--sb-ink);font-family:var(--sb-sans);font-size:1rem;line-height:1.5}
.sb.sb-picker{container-type:normal}
@media (prefers-color-scheme:dark){.sb:not([data-theme=light]){${DARK}}}
.sb[data-theme=dark]{${DARK}}
.sb *,.sb *::before,.sb *::after{box-sizing:border-box}
.sb :where(button){font:inherit;color:inherit;cursor:pointer}
.sb button:disabled{cursor:default}
.sb [hidden]{display:none!important}
.sb :focus-visible{outline:2px solid var(--sb-accent);outline-offset:2px}
.sb h2{margin:0;font-family:var(--sb-serif);font-size:1.75rem;font-weight:400;line-height:1.15}
.sb h3{margin:1.5rem 0 .5rem;font-size:1.0625rem;font-weight:600;line-height:1.35;color:var(--sb-ink)}
.sb h4{margin:0 0 .5rem;font-size:.9375rem;font-weight:600}
.sb p{margin:0}
.sb code,.sb-key{font-family:var(--sb-mono);font-size:.875em}
.sb-screen{display:flex;flex-direction:column;gap:1.5rem;min-width:0}
.sb .sb-lede{margin-top:.25rem;color:var(--sb-soft)}
.sb-soft{color:var(--sb-soft);font-size:.875rem;line-height:1.45}
.sb .sb-foot{font-size:.8125rem}
.sb-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:.75rem 1.5rem}
.sb-row,.sb-actions{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}
.sb-button{display:inline-flex;align-items:center;justify-content:center;gap:.375rem;min-height:2.25rem;padding:0 .875rem;border:1px solid var(--sb-line);border-radius:.5rem;background:var(--sb-card);font-size:.9375rem;font-weight:500;line-height:1.2;white-space:nowrap;text-decoration:none}
.sb-button:hover:not(:disabled){background:var(--sb-sink)}
.sb-button:disabled{opacity:.5}
.sb-primary{background:var(--sb-accent);border-color:var(--sb-accent);color:var(--sb-on-accent);font-weight:600}
.sb-primary:hover:not(:disabled){background:color-mix(in srgb,var(--sb-accent) 86%,var(--sb-ink));border-color:transparent}
.sb-quiet{border-color:transparent;background:none;padding:0 .625rem}
.sb-link{display:inline-flex;align-items:center;min-height:2.25rem;padding:0;border:0;border-radius:0;background:none;color:var(--sb-accent);font-weight:500;text-decoration:underline;text-underline-offset:.15em}
.sb-link:hover:not(:disabled){background:none;text-decoration-thickness:2px}
.sb a{color:var(--sb-accent)}
.sb-file{display:inline-flex}
.sb-said{padding:.5rem .75rem;border-radius:.5rem;background:var(--sb-sink);font-size:.9375rem}
.sb-said[data-kind=problem]{background:none;border:1px solid var(--sb-bad);color:var(--sb-bad)}
.sb-note{padding:.125rem 0 .125rem .75rem;border-left:2px solid var(--sb-line);color:var(--sb-soft);font-size:.875rem;line-height:1.45}
.sb-pill,.sb-data{display:inline-flex;align-items:center;align-self:flex-start;padding:.0625rem .4375rem;border-radius:.375rem;background:var(--sb-sink);color:var(--sb-soft);font-size:.8125rem;font-weight:500;line-height:1.45;white-space:nowrap}
.sb-pill[data-kind=none]{background:none;box-shadow:inset 0 0 0 1px var(--sb-rule)}
.sb-data[data-data=ready]{background:var(--sb-ok-soft);color:var(--sb-ok)}
.sb-more{border-top:1px solid var(--sb-rule)}
.sb-more:last-child{border-bottom:1px solid var(--sb-rule)}
.sb .sb-more-head{position:relative;display:flex;flex-wrap:wrap;align-items:baseline;gap:.125rem .75rem;width:100%;min-height:3rem;padding:.75rem 2.5rem .75rem .5rem;border:0;background:none;color:var(--sb-ink);text-align:left;line-height:1.5}
.sb .sb-more-head:hover{background:var(--sb-sink)}
.sb .sb-more-head:focus-visible{outline-offset:-2px}
.sb-more-label{font-weight:600}
.sb-more-now{min-width:0;color:var(--sb-soft);font-size:.9375rem;overflow-wrap:anywhere}
.sb-more-mark{display:inline-block;flex:none;width:.5rem;height:.5rem;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:translateY(-.125rem) rotate(45deg)}
[aria-expanded=true]>.sb-more-mark{transform:translateY(.125rem) rotate(-135deg)}
.sb-more-head>.sb-more-mark{position:absolute;right:1rem;top:1.25rem;color:var(--sb-soft)}
.sb-more-head[aria-expanded=true]>.sb-more-mark{top:1.5rem}
.sb-more-body{display:flex;flex-direction:column;gap:.75rem;min-width:0;padding:.25rem .5rem 1.5rem 1.25rem}
@container sb (max-width:30rem){.sb-more-now{flex-basis:100%}.sb-more-body{padding-left:.5rem}}
.sb-list{display:flex;flex-direction:column;gap:.5rem;min-width:0}
.sb .sb-list h3{margin:0;display:flex;align-items:baseline;gap:.5rem}
.sb-list-count{color:var(--sb-soft);font-size:.9375rem;font-weight:400}
.sb-list>.sb-soft{margin-top:-.25rem}
.sb-studies{margin:.25rem 0 0;padding:0;list-style:none;background:var(--sb-card);border:1px solid var(--sb-rule);border-radius:.5rem}
.sb-study{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:.5rem 1.5rem;padding:.75rem 1rem}
.sb-study+.sb-study{border-top:1px solid var(--sb-rule)}
.sb-study-main{min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:.125rem .5rem}
.sb-study-name{font-weight:600;overflow-wrap:anywhere}
.sb-study-size{order:2;flex-basis:100%;color:var(--sb-soft);font-size:.9375rem}
.sb-study-act{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:.25rem}
.sb-study-act .sb-primary{padding:0 .75rem}
.sb-study-act .sb-more-mark{color:var(--sb-soft);margin-left:.125rem}
.sb-study-more{grid-column:1/-1;display:flex;flex-direction:column;gap:.75rem;min-width:0;margin-top:.25rem;padding:.75rem 0 .25rem;border-top:1px dashed var(--sb-rule)}
.sb-study-about{max-width:42rem;font-size:.9375rem}
.sb-study-facts{margin:0;display:grid;grid-template-columns:max-content minmax(0,1fr);align-items:baseline;gap:.5rem 1rem;font-size:.9375rem}
.sb-study-facts dt{color:var(--sb-soft);font-size:.875rem}
.sb-study-facts dd{margin:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:.25rem .5rem;min-width:0}
.sb-study-more .sb-row{margin-left:-.625rem}
@container sb (max-width:36rem){.sb-study{grid-template-columns:minmax(0,1fr);padding:.75rem}.sb-study-act{justify-content:flex-start}.sb-study-act>:first-child.sb-quiet{margin-left:-.625rem}}
@container sb (max-width:24rem){.sb-study-facts{grid-template-columns:minmax(0,1fr);gap:.125rem}.sb-study-facts dd+dt{margin-top:.5rem}}
.sb-picker-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:.375rem}
.sb .sb-pick{display:flex;align-items:center;justify-content:space-between;gap:.75rem;width:100%;min-height:3rem;padding:.5rem .75rem;border:1px solid var(--sb-rule);border-radius:.5rem;background:var(--sb-card);color:var(--sb-ink);text-align:left;font:inherit;cursor:pointer}
.sb .sb-pick:hover{border-color:var(--sb-line);background:var(--sb-sink)}
.sb .sb-pick[aria-pressed=true]{border-color:var(--sb-accent);box-shadow:inset 3px 0 0 var(--sb-accent);background:var(--sb-accent-soft)}
.sb-pick-words{display:flex;flex-direction:column;min-width:0}
.sb-pick-words strong{font-size:.9375rem;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sb-pick-words .sb-soft{font-size:.8125rem}
.sb-describe{display:grid;grid-template-columns:minmax(0,1fr) 19rem;align-items:start;gap:1.5rem 2.5rem}
.sb-describe-main{container:sbmain/inline-size;min-width:0;display:flex;flex-direction:column;gap:1.5rem}
.sb-describe-main>.sb-said{align-self:flex-start}
.sb-summary{position:sticky;top:1rem;align-self:start;min-width:0;display:flex;flex-direction:column;gap:1rem;padding:1.25rem;background:var(--sb-card);border:1px solid var(--sb-rule);border-radius:.5rem}
.sb .sb-summary h3{margin:0}
.sb-trial{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.5fr);grid-template-areas:"name phase area" "participants sites months";gap:1.25rem 1.25rem;align-items:start}
.sb-trial>.sb-field{flex:none}
.sb-trial>[data-field=name]{grid-area:name}
.sb-trial>[data-field=phase]{grid-area:phase}
.sb-trial>[data-field=area]{grid-area:area}
.sb-trial>[data-field=participants]{grid-area:participants}
.sb-trial>[data-field=sites]{grid-area:sites}
.sb-trial>[data-field=months]{grid-area:months}
@container sbmain (max-width:44rem){.sb-trial{grid-template-columns:repeat(6,minmax(0,1fr));grid-template-areas:"name name name phase phase phase" "area area area area area area" "participants participants sites sites months months"}}
@container sbmain (max-width:30rem){.sb-trial{gap:1rem .75rem;grid-template-areas:"name name name name name name" "phase phase phase phase phase phase" "area area area area area area" "participants participants sites sites months months"}}
.sb-fields{display:flex;flex-wrap:wrap;gap:1rem 1.25rem;align-items:flex-end}
.sb-fields.sb-run{align-items:flex-start}
.sb-field{flex:1 1 8rem;min-width:0;display:flex;flex-direction:column;gap:.375rem}
.sb-label{color:var(--sb-soft);font-size:.8125rem;font-weight:500;line-height:1.3}
.sb-hint{color:var(--sb-soft);font-size:.75rem;line-height:1.35}
.sb-describe .sb-input{min-height:2.5rem}
.sb-describe .sb-seg button{flex:1 1 auto;min-height:calc(2.5rem - 2px);padding:0 .625rem}
.sb-optional{display:flex;flex-direction:column;gap:.25rem;margin-top:.5rem}
.sb .sb-optional h3{margin:0}
.sb-options{margin-top:.75rem}
.sb-options .sb-more-body{gap:1rem}
.sb .sb-options h4{margin:.5rem 0 0}
.sb-options .sb-more-body>.sb-soft{max-width:42rem}
.sb-ready{display:flex;flex-direction:column;gap:.375rem}
.sb-input{width:100%;min-height:2.25rem;padding:0 .625rem;border:1px solid var(--sb-line);border-radius:.5rem;background:var(--sb-card);color:var(--sb-ink);font:inherit;font-size:1rem}
.sb-seg{display:flex;border:1px solid var(--sb-line);border-radius:.5rem;overflow:hidden;background:var(--sb-card)}
.sb-seg button{flex:1;min-height:2.25rem;padding:0 .5rem;font-size:.9375rem;border:0;border-left:1px solid var(--sb-rule);background:none;font-weight:500;white-space:nowrap}
.sb-seg button:first-child{border-left:0}
.sb-seg button:hover:not(:disabled):not([aria-pressed=true]){background:var(--sb-sink)}
.sb-seg button[aria-pressed=true]{background:var(--sb-accent);color:var(--sb-on-accent)}
.sb-seg button:focus-visible{outline-offset:-2px}
.sb-pipe{display:flex;flex-wrap:wrap;align-items:stretch;gap:.5rem}
.sb-pipe-pair{display:flex;flex-direction:column;gap:.5rem}
.sb-layer{display:flex;flex-direction:column;justify-content:center;gap:.125rem;width:8.25rem;min-height:3.5rem;padding:.5rem .75rem;border:1px solid var(--sb-line);border-radius:.5rem;background:var(--sb-card);text-align:left}
.sb-layer[aria-pressed=true]{border-color:var(--sb-accent);box-shadow:inset 0 0 0 1px var(--sb-accent)}
.sb-layer[aria-pressed=false]{opacity:.6;border-style:dashed}
.sb-layer strong{font-size:.9375rem}
.sb-arrow{align-self:center;color:var(--sb-soft);font-size:1.25rem}
.sb-chips{display:flex;flex-wrap:wrap;gap:.5rem}
.sb-chip{min-height:2.25rem;padding:0 .75rem;border:1px solid var(--sb-line);border-radius:.5rem;background:var(--sb-card);font-size:.875rem;font-weight:500}
.sb-chip[aria-pressed=true]{background:var(--sb-accent-soft);border-color:var(--sb-accent);color:var(--sb-accent)}
.sb-chip:disabled[aria-pressed=true]{background:var(--sb-sink);border-color:var(--sb-sink);color:var(--sb-soft)}
.sb-protocol{display:flex;flex-direction:column;gap:.75rem;min-width:0}
@container sbmain (max-width:30rem){.sb-pipe{flex-direction:column;align-items:stretch}.sb-pipe>.sb-layer,.sb-pipe-pair .sb-layer{width:auto;flex:1 1 0}.sb-pipe-pair{flex-direction:row}.sb-arrow{align-self:flex-start;margin-left:1.25rem;line-height:1;transform:rotate(90deg)}}
.sb-schedule{overflow-x:auto;max-width:100%;background:var(--sb-card);border:1px solid var(--sb-rule);border-radius:.5rem}
.sb-grid{border-collapse:collapse;font-size:.8125rem}
.sb-grid th,.sb-grid td{padding:.375rem .5rem;border-bottom:1px solid var(--sb-rule);border-right:1px solid var(--sb-rule);text-align:center;vertical-align:top}
.sb-grid thead th{min-width:5.5rem;font-weight:600;background:var(--sb-sink)}
.sb-grid th small{display:block;font-weight:400;color:var(--sb-soft);font-size:.75rem}
.sb-grid tbody th,.sb-grid thead th:first-child{position:sticky;left:0;z-index:1;min-width:13rem;text-align:left;background:var(--sb-card)}
.sb-grid thead th:first-child{background:var(--sb-sink)}
@container sb (max-width:30rem){.sb-describe .sb-grid tbody th,.sb-describe .sb-grid thead th:first-child{min-width:9.5rem}}
.sb-grid tbody th{font-weight:500;display:flex;flex-wrap:wrap;align-items:center;gap:.25rem .5rem;border-right:1px solid var(--sb-rule)}
.sb-grid tr[data-simulated=false] th span:first-child,.sb-grid tr[data-simulated=false] td{color:var(--sb-soft)}
.sb-grid td{color:var(--sb-accent)}
.sb-grid input[type=checkbox]{width:1.125rem;height:1.125rem;accent-color:var(--sb-accent)}
.sb-grid-visit{display:block}
.sb-grid-day{width:4.25rem;min-height:2rem;margin:.25rem 0;padding:0 .25rem;border:1px solid var(--sb-line);border-radius:.375rem;background:var(--sb-card);color:var(--sb-ink);font:inherit;text-align:center}
.sb-grid-remove{display:block;margin:0 auto;min-width:2rem;min-height:2rem;border:0;border-radius:.375rem;background:none;color:var(--sb-soft)!important}
.sb-grid-remove:hover{background:var(--sb-sink)}
.sb-facts{margin:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem .75rem}
.sb-facts>div{display:flex;flex-direction:column;justify-content:flex-end;gap:.125rem;min-width:0}
.sb-facts dt{color:var(--sb-soft);font-size:.75rem;line-height:1.3}
.sb-facts dd{margin:0;font-size:1.25rem;font-weight:600;line-height:1.2;font-variant-numeric:tabular-nums;white-space:nowrap}
.sb-dock{display:flex;flex-direction:column;gap:.75rem}
.sb-dock-go{display:flex;flex-direction:column;gap:.5rem}
.sb-dock-line{display:none}
.sb-dock .sb-primary{width:100%;min-height:2.75rem;font-size:1rem}
.sb-keep{display:flex;flex-direction:column;gap:.125rem}
.sb-keep .sb-row{margin-left:-.625rem;gap:0}
.sb-keep .sb-note{margin-top:.5rem}
.sb-summary>.sb-link{align-self:flex-start}
.sb-spin{flex:none;width:.875rem;height:.875rem;border-radius:50%;border:2px solid var(--sb-accent);border-top-color:transparent;animation:sb-spin .8s linear infinite}
@container sb (max-width:52rem){.sb-describe{grid-template-columns:minmax(0,1fr);gap:1rem}.sb-summary{display:contents}.sb .sb-summary>h3{margin-top:1.5rem}.sb-facts{grid-template-columns:repeat(auto-fill,minmax(6.5rem,1fr))}.sb-dock{position:sticky;bottom:.5rem;z-index:2;margin:0 -.25rem;padding:.625rem .75rem;background:var(--sb-card);border:1px solid var(--sb-rule);border-radius:.75rem;box-shadow:0 .25rem 1.25rem rgb(0 0 0/.14)}.sb-dock-go{flex-direction:row;align-items:center;justify-content:space-between;gap:.75rem}.sb-dock-line{display:flex;align-items:center;gap:.5rem;min-width:0;color:var(--sb-soft);font-size:.875rem;line-height:1.35;text-wrap:balance}.sb-dock .sb-primary{width:auto;flex:none}.sb-dock .sb-problems{max-height:30vh;overflow:auto}}
.sb-warn{padding:.5rem .75rem;border-radius:.5rem;background:var(--sb-warn-soft);color:var(--sb-warn);font-size:.875rem}
.sb-problems{margin:0;padding:.5rem .75rem .5rem 1.5rem;border:1px solid var(--sb-bad);border-radius:.5rem;color:var(--sb-bad);font-size:.875rem}
p.sb-problems{padding-left:.75rem}
.sb-steps{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:.5rem;font-size:.9375rem}
.sb-steps li{display:flex;align-items:center;gap:.625rem;color:var(--sb-soft)}
.sb-steps li::before{content:"";width:.875rem;height:.875rem;border-radius:50%;border:2px solid var(--sb-line);flex:none}
.sb-steps li[data-step=done]::before{background:var(--sb-ok);border-color:var(--sb-ok)}
.sb-steps li[data-step=now]{color:var(--sb-ink);font-weight:600}
.sb-steps li[data-step=now]::before{border-color:var(--sb-accent);border-top-color:transparent;animation:sb-spin .8s linear infinite}
@keyframes sb-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.sb-steps li[data-step=now]::before,.sb-spin{animation:none;background:var(--sb-accent)}}
.sb-title{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .75rem}
.sb-title .sb-pill{align-self:center}
.sb-facts-row{display:flex;flex-wrap:wrap;align-items:center;gap:.375rem}
.sb-fact{padding:.125rem .5rem;border-radius:.375rem;background:var(--sb-sink);font-size:.875rem}
.sb-snapshot{display:inline-flex;align-items:center;gap:.375rem;background:var(--sb-accent-soft);color:var(--sb-accent)}
.sb-snapshot select{font:inherit;color:var(--sb-ink);background:var(--sb-card);border:1px solid var(--sb-line);border-radius:.375rem;padding:.125rem .375rem}
.sb-study-top{display:flex;flex-direction:column;gap:.75rem;min-width:0}
.sb-study-actions{justify-content:flex-end}
.sb-study-actions .sb-more-mark{color:var(--sb-soft);margin-left:.125rem}
.sb-files{display:flex;flex-direction:column;gap:.875rem;padding:1rem 1.125rem;background:var(--sb-card);border:1px solid var(--sb-rule);border-radius:.5rem}
.sb-files-choices{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:1rem 1.5rem}
.sb-files-choice{display:flex;flex-direction:column;align-items:flex-start;gap:.375rem;min-width:0}
.sb .sb-files-key{padding-top:.75rem;border-top:1px solid var(--sb-rule);overflow-wrap:anywhere}
.sb-files-key .sb-key{color:var(--sb-ink)}
@container sb (max-width:34rem){.sb-study-actions{width:100%;justify-content:stretch}.sb-study-actions>.sb-button{flex:1 1 auto}.sb-study-actions>.sb-primary{order:-1;flex-basis:100%}}
.sb .sb-design-head{margin:1rem 0 .5rem}
.sb-arms td{text-align:left;color:var(--sb-ink)}
.sb-element{display:block;padding:.25rem .5rem;border-radius:.375rem;background:var(--sb-accent-soft);font-weight:500}
.sb-element+.sb-element{margin-top:.25rem}
.sb-element small{display:block;font-weight:400;color:var(--sb-soft);font-size:.75rem;max-width:14rem}
.sb .sb-design-people{margin:.5rem 0 0}
.sb-objectives{display:flex;flex-direction:column;gap:.5rem}
.sb-objective{display:flex;flex-direction:column;gap:.5rem;padding:.75rem 1rem;background:var(--sb-card);border:1px solid var(--sb-rule);border-radius:.5rem}
.sb-objective[data-level=primary]{border-left:3px solid var(--sb-accent)}
.sb-objective p{margin:0;max-width:75ch}
.sb-endpoints{margin:0;padding:0 0 0 1rem;list-style:none;display:flex;flex-direction:column;gap:.375rem;border-left:1px solid var(--sb-rule)}
.sb-endpoint{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem .5rem;font-size:.9375rem}
.sb-endpoint .sb-pill{align-self:center}
.sb-estimand{margin:0 0 .25rem 1rem;padding:.5rem .75rem;display:grid;grid-template-columns:minmax(8rem,auto) 1fr;gap:.25rem .75rem;background:var(--sb-sink);border-radius:.5rem;font-size:.875rem}
.sb-estimand dt{font-size:.8125rem;font-weight:600;color:var(--sb-soft)}
.sb-estimand dd{margin:0}
@container sb (max-width:34rem){.sb-estimand{grid-template-columns:1fr}}
.sb-efficacy{background:var(--sb-card);border:1px solid var(--sb-rule);border-radius:.5rem;padding:.5rem;overflow-x:auto}
.sb-efficacy-chart{display:block;width:100%;min-width:30rem;height:auto}
.sb-efficacy-chart text{font-family:inherit}
.sb-efficacy[role=region]{background:linear-gradient(to right,var(--sb-card) 30%,transparent) left center/2rem 100% no-repeat local,linear-gradient(to left,var(--sb-card) 30%,transparent) right center/2rem 100% no-repeat local,radial-gradient(farthest-side at 0 50%,var(--sb-line),transparent) left center/.75rem 100% no-repeat scroll,radial-gradient(farthest-side at 100% 50%,var(--sb-line),transparent) right center/.75rem 100% no-repeat scroll,var(--sb-card)}
.sb .sb-efficacy-wide{display:none;margin:-.375rem 0 0;font-size:.8125rem}
@container sv (max-width:34rem){.sb .sb-efficacy-wide{display:block}}
.sb-efficacy-table td,.sb-efficacy-model td{white-space:nowrap}
.sb .sb-efficacy-said{margin:-.25rem 0 0}
.sb .sb-efficacy-told{margin:.5rem 0 0}
.sb-efficacy-form{display:flex;flex-direction:column;gap:.75rem}
.sb-efficacy-form>.sb-seg{align-self:flex-start;min-width:min(100%,18rem)}
.sb-efficacy-form p{margin:0}
.sb-efficacy-arms .sb-input{max-width:8rem}
.sb-config{background:var(--sb-card);border:1px solid var(--sb-rule);border-radius:.5rem;padding:.5rem 1rem}
.sb-config summary{cursor:pointer;font-weight:600;min-height:2.25rem;line-height:2.25rem}
.sb-config .sb-row{margin-top:.5rem}
.sb-config-facts{margin:.5rem 0 0;display:grid;grid-template-columns:minmax(8rem,max-content) 1fr;gap:.25rem 1rem;font-size:.875rem}
.sb-config-facts dt{font-family:var(--sb-mono);font-size:.8125rem;color:var(--sb-soft)}
.sb-config-facts dd{margin:0;overflow-wrap:anywhere}
@container sb (max-width:34rem){.sb-config-facts{grid-template-columns:1fr}}
.sb-pipeline-scroll{overflow-x:auto;padding-bottom:.25rem}
.sb-pipeline{display:flex;align-items:flex-start;gap:.75rem;min-width:max-content}
.sb-lane{display:flex;flex-direction:column;gap:.375rem;width:11.5rem;padding:.5rem;background:var(--sb-sink);border-radius:.5rem}
.sb-lane-head{display:flex;flex-direction:column;padding:.125rem .25rem .25rem;font-size:.875rem}
.sb-lane-head strong{font-size:.9375rem;font-weight:600}
.sb .sb-node{display:flex;flex-direction:column;align-items:flex-start;gap:.0625rem;width:100%;padding:.375rem .5rem;border:1px solid var(--sb-rule);border-left:3px solid var(--sb-line);border-radius:.375rem;background:var(--sb-card);text-align:left;font-size:.875rem}
.sb .sb-node strong{font-weight:600;overflow-wrap:anywhere}
.sb .sb-node:hover{border-color:var(--sb-accent)}
.sb .sb-node[data-role=picked]{border-color:var(--sb-accent);border-left-color:var(--sb-accent);background:var(--sb-accent-soft)}
.sb .sb-node[data-role=reads]{border-left-color:var(--sb-blue);background:var(--sb-blue-soft)}
.sb .sb-node[data-role=feeds]{border-left-color:var(--sb-ok);background:var(--sb-ok-soft)}
.sb .sb-node[data-role=other]{opacity:.45}
.sb .sb-pipeline-legend{display:flex;flex-wrap:wrap;gap:.375rem;margin:.5rem 0 0}
.sb-node-key{padding:.125rem .5rem;border-radius:.375rem;border-left:3px solid var(--sb-line);font-size:.8125rem}
.sb-node-key[data-role=picked]{background:var(--sb-accent-soft);border-left-color:var(--sb-accent)}
.sb-node-key[data-role=reads]{background:var(--sb-blue-soft);border-left-color:var(--sb-blue)}
.sb-node-key[data-role=feeds]{background:var(--sb-ok-soft);border-left-color:var(--sb-ok)}
.sb-workflow:empty{display:none}
.sb-workflow{margin-top:.75rem;padding:.75rem 1rem;background:var(--sb-card);border:1px solid var(--sb-accent);border-radius:.5rem;display:flex;flex-direction:column;gap:.75rem}
.sb-workflow-head{display:flex;justify-content:space-between;align-items:flex-start;gap:.75rem}
.sb .sb-workflow-head h4{margin:0;font-size:1.0625rem;overflow-wrap:anywhere}
.sb .sb-workflow-head p{margin:.25rem 0 0}
.sb-workflow-layer{font-size:.8125rem;font-weight:600;color:var(--sb-accent)}
.sb-workflow-section h5{margin:0 0 .25rem;font-size:.8125rem;font-weight:600;color:var(--sb-soft)}
.sb-workflow-tables,.sb-workflow-reads{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:.25rem 1rem;font-size:.875rem}
.sb-workflow-tables li{display:flex;flex-wrap:wrap;align-items:baseline;gap:.375rem}
.sb-workflow-reads li{font-family:var(--sb-mono);font-size:.8125rem;padding:.125rem .5rem;border-radius:.375rem;background:var(--sb-blue-soft)}
.sb-workflow code{font-family:var(--sb-mono);font-size:.8125rem}
.sb .sb-workflow-spec{margin:0 0 .375rem;display:flex;flex-wrap:wrap;align-items:center;gap:.25rem}
.sb-workflow-steps{margin:0;padding-left:1.5rem;display:flex;flex-direction:column;gap:.5rem;font-size:.875rem}
.sb-workflow-step{display:flex;flex-wrap:wrap;gap:.375rem;align-items:baseline}
.sb-workflow-step code:first-child{font-weight:600}
.sb .sb-workflow-param{margin:.125rem 0 0;display:flex;flex-wrap:wrap;gap:.375rem;align-items:baseline}
.sb-workflow-param pre{flex:1 1 100%;margin:.125rem 0 0;padding:.5rem .625rem;background:var(--sb-sink);border-radius:.375rem;font:.8125rem/1.45 var(--sb-mono);white-space:pre-wrap;overflow-wrap:anywhere}
.sb-growth tr[aria-current=true] td{font-weight:600;background:var(--sb-accent-soft)}
.sb-growth td{white-space:nowrap}
.sb-viewer{min-width:0}
.sb-viewer .sv{--sv-accent:var(--sb-accent);--sv-accent-soft:var(--sb-accent-soft);--sv-on-accent:var(--sb-on-accent);--sv-card:var(--sb-card);--sv-ink:var(--sb-ink);--sv-soft:var(--sb-soft);--sv-rule:var(--sb-rule);--sv-line:var(--sb-line);--sv-sink:var(--sb-sink)}
.sb-tiles{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(9rem,1fr));gap:.5rem}
.sb-tile{display:flex;flex-direction:column;padding:.75rem;background:var(--sb-card);border:1px solid var(--sb-rule);border-radius:.5rem}
.sb-tile-value{font-size:1.5rem;font-weight:600;line-height:1.1;font-variant-numeric:tabular-nums}
.sb-tile-label{font-size:.875rem}
.sb-over-lower{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:1.25rem 1.5rem}
@container sv (max-width:40rem){.sb-over-lower{grid-template-columns:minmax(0,1fr)}}
.sb-over{min-width:0;overflow-x:auto}
.sb-growth{grid-column:1/-1}
.sb-table td>.sb-link{min-height:1.5rem}
.sb-table td.sb-num{white-space:nowrap}
.sb-next,.sb-over-lower{margin-top:.5rem}
.sb-next-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:.5rem}
.sb .sb-next-card{display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:.25rem;width:100%;min-height:4.75rem;padding:.875rem 1rem;border:1px solid var(--sb-rule);border-radius:.5rem;background:var(--sb-card);color:var(--sb-ink);text-align:left}
.sb .sb-next-card:hover{border-color:var(--sb-accent);background:var(--sb-accent-soft)}
.sb-next-title{font-weight:600;color:var(--sb-accent)}
.sb-next-line{font-size:.875rem;line-height:1.4;color:var(--sb-soft)}
@container sv (max-width:30rem){.sv-own .sb-grid tbody th,.sv-own .sb-grid thead th:first-child{min-width:9.5rem}}
.sb .sb-protocol-name{margin-top:.25rem}
.sb-protocol-facts{margin:.25rem 0 .5rem;display:grid;grid-template-columns:minmax(8rem,max-content) 1fr;gap:.25rem 1rem;font-size:.9375rem}
.sb-protocol-facts dt{color:var(--sb-soft)}
.sb-protocol-facts dd{margin:0;min-width:0;overflow-wrap:anywhere}
.sb-activities{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr));gap:.375rem 1rem;font-size:.875rem}
.sb-activity{display:flex;align-items:center;gap:.5rem;min-width:0}
.sb-activity .sb-pill{align-self:center}
.sb-protocol-notes{margin:0;padding-left:1.25rem;font-size:.875rem;color:var(--sb-soft)}
.sb-criteria{padding-left:2rem;color:var(--sb-ink)}
.sb-criteria li{margin-bottom:.25rem;white-space:pre-wrap;overflow-wrap:anywhere}
.sb-flags td,.sb-flags th{text-align:center}
.sb-flags td:first-child,.sb-flags th:first-child{text-align:left}
.sb-flag{display:inline-block;min-width:3.25rem;padding:.125rem .375rem;border-radius:.375rem;font-size:.8125rem;font-variant-numeric:tabular-nums;border-left:4px solid transparent}
.sb-flag[data-flag=green]{background:var(--sb-ok-soft);border-left-color:var(--sb-ok);color:var(--sb-ok)}
.sb-flag[data-flag=amber]{background:var(--sb-warn-soft);border-left-color:var(--sb-warn);color:var(--sb-warn);font-weight:600}
.sb-flag[data-flag=red]{background:var(--sb-bad);border-left-color:var(--sb-bad);color:var(--sb-card);font-weight:700}
.sb-flag[data-flag=none]{background:var(--sb-sink);color:var(--sb-soft);font-size:.75rem}
.sb-flag-key{display:flex;flex-wrap:wrap;align-items:center;gap:.375rem .5rem}
.sb-flag-key .sb-flag{min-width:1.375rem;min-height:1.125rem;margin-left:.625rem}
.sb-bars{margin:0;padding:0;list-style:none;display:grid;gap:.25rem;font-size:.875rem}
.sb-bar{display:grid;grid-template-columns:minmax(7rem,14rem) 1fr 6.5rem;align-items:center;gap:.625rem}
.sb-bar-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sb-bar-track{height:.75rem;border-radius:.25rem;background:var(--sb-sink)}
.sb-bar-fill{display:block;height:100%;border-radius:.25rem;background:var(--sb-accent)}
.sb-bar-value{font-variant-numeric:tabular-nums;color:var(--sb-soft)}
.sb-table{border-collapse:separate;border-spacing:0;width:100%;font-size:.9375rem;background:var(--sb-card);border:1px solid var(--sb-rule);border-radius:.5rem}
.sb-table th,.sb-table td{padding:.5rem .75rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--sb-rule)}
.sb-table thead th{font-size:.8125rem;font-weight:500;color:var(--sb-soft);vertical-align:bottom}
.sb-table tbody th{font-weight:500}
.sb-table tbody tr:last-child>*{border-bottom:0}
.sb-table td{font-variant-numeric:tabular-nums}
.sb-table .sb-num{text-align:right}
.sb-caveats{font-size:.875rem;color:var(--sb-soft)}
.sb-caveats summary{cursor:pointer;min-height:2.25rem;line-height:2.25rem;text-decoration:underline}
.sb-caveats ul{margin:.25rem 0 0;padding-left:1.25rem}
@media (pointer:coarse){.sb-button,.sb-link,.sb-input,.sb-seg button,.sb-chip,.sb-config summary,.sb-caveats summary{min-height:2.75rem}.sb-config summary,.sb-caveats summary{line-height:2.75rem}.sb .sb-more-head{min-height:3.25rem}.sb-describe .sb-input{min-height:calc(2.75rem + 2px)}.sb-describe .sb-seg button{min-height:2.75rem}}
`)();

/**
 * Put a style sheet in a document, once. Where the browser can, it is a
 * constructed style sheet the document adopts: a page whose content security
 * policy allows no inline style (no 'unsafe-inline' in style-src) still gets
 * it, since a policy does not govern a constructed sheet. Elsewhere (an older
 * browser, jsdom) it is a <style> element with the id `id`. A document that
 * already has an element of that id, such as a page's own <link>, or that has
 * adopted the sheet of that id, is left as it is. The mark of adoption is
 * `Symbol.for(id)`, so every copy of a bundle on a page shares it, as it
 * shares the element id.
 * @param {Document} doc The document.
 * @param {string} id The id of the <style> element, and the name of the mark.
 * @param {string} css The style sheet.
 * @returns {void}
 */
export function adoptStyles(doc, id, css) {
  const adopted = Symbol.for(id);
  if (doc[adopted] || doc.getElementById(id)) return;
  const Sheet = doc.defaultView && doc.defaultView.CSSStyleSheet;
  if (Sheet && Array.isArray(doc.adoptedStyleSheets)) {
    try {
      const sheet = new Sheet();
      sheet.replaceSync(css);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
      doc[adopted] = true;
      return;
    } catch {
      // A browser that cannot build or adopt one gets the <style> element.
    }
  }
  const style = doc.createElement('style');
  style.id = id;
  style.textContent = css;
  doc.head.append(style);
}

/**
 * Put their styles in a document, once (adoptStyles), with the id STYLE_ID
 * names.
 * @param {Document} doc The document.
 * @returns {void}
 */
export function injectStyles(doc) {
  adoptStyles(doc, STYLE_ID, STYLES);
}
