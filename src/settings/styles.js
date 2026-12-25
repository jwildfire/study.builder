// The look of the settings panel: three grounds in their own colors, one for
// each section, and everything else in study.builder's own (shared/styles.js).
// Every color is a custom property on `.st`.

import { adoptStyles } from '../shared/styles.js';

const STYLE_ID = 'study-builder-settings-styles';

const DARK =
  '--st-plan:#1b3159;--st-plan-ink:#fff;--st-plan-soft:#c5d1ea;--st-off:#33425f;--st-window:#6f93d6;--st-paper:#1d2327;--st-soil:#3b3325;--st-grain:#6d5f41;--st-grass:#5c8a5a;--st-box:#2a3136;--st-edge:#79828a;--st-ink:#eae7df;--st-soft:#b0b7bc;--st-ours:#f0a8e2;--st-tint:#46264a;--st-on:#2a0f26;--st-stream:#45606f;--st-failed:#333c42;--st-rim:#7d8a94;--st-hatch:#66737c;--st-hatch-back:#262d32;--st-event:#b9c6cf;--st-usual:#c3c9cd;--st-line:#a9c1f0;--st-short:#1d2327;--st-house:#4a4636;--st-stone:#6b5f44;--st-bar:#4a5258;--st-fill:#8fa9bb;--st-pick:#a9c1f0';

const STYLES = `
.st{--st-plan:#1f3a6e;--st-plan-ink:#fff;--st-plan-soft:#cfdaf0;--st-off:#3a4f78;--st-window:#8fb0ea;--st-paper:#f6f3ea;--st-soil:#e4d6ba;--st-grain:#a58f63;--st-grass:#3b5a3a;--st-box:#fbfaf6;--st-edge:#2a2d33;--st-ink:#15171a;--st-soft:#4e5157;--st-ours:#7d1d6c;--st-tint:#f3e3ef;--st-on:#fff;--st-stream:#b8c8d4;--st-failed:#d6dde2;--st-rim:#8b98a3;--st-hatch:#9aa5ae;--st-hatch-back:#eef0ee;--st-event:#4c5a66;--st-usual:#4e5157;--st-line:#1f3a6e;--st-short:#fff;--st-house:#e9e4d4;--st-stone:#cdbb92;--st-bar:#c9cdd2;--st-fill:#5d7488;--st-pick:#1f3a6e;display:flex;flex-direction:column;gap:.5rem;min-width:0}
@media (prefers-color-scheme:dark){.sb:not([data-theme=light]) .st{${DARK}}}
.sb[data-theme=dark] .st{${DARK}}
.st-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.st-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.25rem 1.5rem}
.st-name{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 .75rem;min-width:0}
.st-name p{overflow-wrap:anywhere}
.st-legend{display:flex;flex-wrap:wrap;gap:.25rem 1.25rem;margin:0;padding:0;list-style:none;font-size:.875rem}
.st-legend li{display:flex;align-items:center;gap:.375rem}
.st-key{display:inline-grid;place-items:center;width:1.375rem;height:1.125rem;border:1px solid var(--st-soft);background:var(--st-box)}
.st-key-lock{border-color:var(--st-plan);background:var(--st-plan);color:var(--st-plan-ink)}
.st-key-delta{border:2px solid var(--st-ours);background:var(--st-tint);color:var(--st-ours)}
.st-icon{flex:none;width:.75rem;height:.75rem;overflow:visible}
.st-solid{fill:currentColor}
.st-open{fill:none;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round}
.st-delta .st-open{fill:var(--st-box);stroke-width:1.9}
.st-jump,.st-brief{display:none}
.st-body{display:grid;grid-template-columns:minmax(0,1fr);min-width:0}
.st-picture{min-width:0;border:1px solid var(--sb-line);background:var(--st-paper);color:var(--st-ink)}
.st-picture>svg,.st-ground>svg,.st-phone-stream,.st-visits{display:block;width:100%;font-family:var(--sb-mono)}
.st-ground{position:relative;background:var(--st-soil)}
.st-credit{padding:.375rem .75rem;color:var(--st-soft);font-size:.75rem;line-height:1.4;overflow-wrap:anywhere}

.st svg text{fill:var(--st-ink);font-size:12px}
.st svg .st-s{font-size:11.5px}
.st svg .st-xs{font-size:11px}
.st svg .st-tight{font-size:11px;letter-spacing:-.4px}
.st svg .st-large{font-size:22px;font-weight:600}
.st svg .st-title{font-size:16px;font-weight:600}
.st svg .st-b{font-weight:600}
.st svg .st-soft{fill:var(--st-soft)}
.st svg text.st-ours{fill:var(--st-ours)}
.st svg .st-on{fill:var(--st-on)}
.st svg .st-plan{fill:var(--st-line)}
.st svg .st-blueprint text,.st svg.st-blueprint text{fill:var(--st-plan-ink)}
.st svg .st-blueprint .st-soft,.st svg.st-blueprint .st-soft{fill:var(--st-plan-soft)}
.st svg .st-blueprint text.st-number-in{fill:var(--st-plan)}
.st svg .st-number-in{fill:var(--st-paper)}
.st svg:not(.st-icon) .st-delta{color:var(--st-ours)}
.st svg:not(.st-icon) .st-blueprint .st-delta{color:#ffc4f3}
.st-blueprint .st-delta .st-open{fill:var(--st-plan)}
.st svg:not(.st-icon) .st-lock{color:var(--st-line)}
.st svg:not(.st-icon) .st-blueprint .st-lock{color:var(--st-plan-ink)}
.st svg:not(.st-icon) .st-flag{color:var(--st-ours)}
.st-number{fill:var(--st-ink)}
.st-blueprint .st-number{fill:var(--st-plan-ink)}
.st-line{fill:none}
.st-place,.st-shortcut{cursor:pointer}
.st-place{outline:none}
.st-shortcut:hover{opacity:.85}
.st-hit{fill:transparent;stroke:transparent;stroke-width:2}
.st-place:hover .st-hit{stroke:var(--st-pick);stroke-dasharray:3 2}
.st-blueprint .st-place:hover .st-hit{stroke:#fff}
.st-place[aria-current] .st-hit{stroke:var(--st-pick);stroke-width:2.5;stroke-dasharray:none}
.st-blueprint .st-place[aria-current] .st-hit{stroke:#ffe27a}
.st-place:focus-visible .st-hit{stroke:var(--st-ink);stroke-width:3.5;stroke-dasharray:none}
.st-blueprint .st-place:focus-visible .st-hit{stroke:#fff}

.st-plan-ground{fill:var(--st-plan)}
.st-grid{stroke:#fff;stroke-opacity:.07}
.st-plate{fill:var(--st-plan);stroke:#9fb4da}
.st-off{fill:var(--st-off);stroke-dasharray:4 3}
.st-way{stroke:var(--st-plan-ink);stroke-width:1.5}
.st-treated{stroke-width:2.4}
.st-after{stroke-dasharray:3 3}
.st-track{stroke-width:1.2}
.st-row{stroke:var(--st-plan-ink);stroke-width:.6;stroke-opacity:.35}
.st-visit,.st-done{fill:var(--st-plan-ink)}
.st-asked{fill:var(--st-plan);stroke:var(--st-plan-soft)}
.st-away{fill:var(--st-plan);stroke:var(--st-plan-ink);stroke-width:1.4}
.st-window{fill:var(--st-window)}

.st-paper{fill:var(--st-paper)}
.st-guide{stroke:var(--st-line);stroke-width:.7;stroke-dasharray:1 4;stroke-opacity:.5}
.st-box{fill:var(--st-box);stroke:var(--st-rim)}
.st-box.st-ours{fill:var(--st-tint);stroke:var(--st-ours);stroke-width:2}
.st-edge{stroke:var(--st-edge);stroke-width:2}
.st-stream{fill:var(--st-stream)}
.st-failed{fill:var(--st-failed);stroke:var(--st-rim);stroke-width:.8}
.st-gone{stroke:var(--st-rim);stroke-width:.8}
.st-hatch-back{fill:var(--st-hatch-back)}
.st-hatch{stroke:var(--st-hatch);stroke-width:1.3}
.st-event{fill:var(--st-event)}
.st-short{fill:var(--st-short);stroke:var(--st-line);stroke-dasharray:2 3}
.st-gap{stroke:var(--st-paper);stroke-width:5}
.st-wave{stroke:var(--st-soft)}
.st-planned{stroke:var(--st-line);stroke-width:2.2;stroke-dasharray:7 4}
.st-lead{stroke:var(--st-soft);stroke-width:1.4}
.st-score{stroke:var(--st-usual);stroke-width:2.2}
.st-score.st-ours{stroke:var(--st-ours)}
.st-measured{fill:var(--st-usual);stroke:var(--st-paper);stroke-width:1.5}
.st-measured.st-ours{fill:var(--st-ours)}
.st-none{fill:var(--st-paper);stroke:var(--st-soft);stroke-dasharray:4 3}
.st-band{fill:var(--st-box);stroke:var(--st-usual);stroke-width:1.6}
.st-band.st-ours{fill:var(--st-tint);stroke:var(--st-ours)}
.st-pole{stroke:var(--st-usual);stroke-width:2.2}
.st-pole.st-ours{stroke:var(--st-ours)}
.st-flag-on{fill:var(--st-usual)}
.st-flag-on.st-ours{fill:var(--st-ours)}
.st svg .st-shortcut .st-on{fill:var(--st-on)}
.st-year{fill:var(--st-bar)}
.st-enrolling{fill:var(--st-fill)}
.st-lag{stroke:var(--st-fill);stroke-width:2}
.st-house{fill:var(--st-house);stroke:var(--st-soft);stroke-width:1.2}
.st-door{fill:var(--st-soft)}
.st-soil{fill:var(--st-soil)}
.st-grass{fill:var(--st-grass)}
.st-crumbs{stroke:var(--st-grain);stroke-opacity:.55;stroke-width:1.4}
.st-stone{fill:var(--st-stone);stroke:var(--st-grain)}

.st-cover{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem;padding:.625rem 1rem;border:1px dashed var(--st-soft);background:var(--st-paper);color:var(--st-ink)}
.st-ground .st-cover{position:absolute;left:164px;right:1rem;top:29px;min-height:4.25rem}
.st-cover-count{font-size:1.0625rem;font-weight:600}
.st .st-again{border-color:var(--st-edge);background:var(--st-box);color:var(--st-ink)}
.st-ground .st-again{position:absolute;right:.375rem;bottom:.5rem;min-height:2rem;padding:0 .5rem;font-size:.8125rem}

.st-side{display:flex;flex-direction:column;min-width:0;border:1px solid var(--sb-line);background:var(--sb-card)}
.st-bar{display:flex;border-bottom:1px solid var(--sb-line);background:var(--sb-sink)}
.st-tabs{display:flex;flex:1 1 auto;min-width:0}
.st .st-close{display:none;min-width:2.75rem;min-height:2.75rem;padding:0;border-radius:0;font-size:1.25rem;line-height:1}
.st .st-tab{display:inline-flex;flex:1 1 auto;align-items:center;justify-content:center;gap:.375rem;min-height:2.5rem;padding:0 .5rem;border:0;border-bottom:3px solid transparent;background:none;font-size:.9375rem;font-weight:500;white-space:nowrap}
.st-tab[aria-selected=true]{border-bottom-color:var(--sb-accent);background:var(--sb-card);color:var(--sb-accent)}
.st-tab:focus-visible{outline-offset:-3px}
.st-count{display:inline-flex;align-items:center;gap:.25rem;color:var(--st-ours);font-weight:600}
.st-sheet{display:flex;flex-direction:column;gap:.625rem;min-height:0;padding:.875rem 1rem 1.25rem;overflow:auto;overflow-wrap:anywhere;font-size:.9375rem;line-height:1.45}
.st-sheet>*{flex:none;min-width:0}
.st-sheet:focus-visible{outline-offset:-3px}
.st .st-sheet h3{margin:0}
.st .st-place-title{font-size:1.1875rem}
.st .st-sheet h4{margin:0;font-size:.9375rem}
.st-crumb{display:flex;align-items:center;gap:.5rem;font-size:.8125rem;font-weight:600}
.st-number-box{display:inline-grid;place-items:center;width:1.375rem;height:1.375rem;border:1px solid var(--st-ink);font:600 .8125rem/1 var(--sb-mono)}
.st-protocol-ground{background:var(--st-plan);color:var(--st-plan-ink)}
.st-conduct-ground{background:var(--st-stream);color:var(--st-ink)}
.st-findings-ground{background:var(--st-soil);color:var(--st-ink)}
.st-setting{display:flex;flex-direction:column;gap:.375rem;padding-top:.75rem;border-top:1px solid var(--sb-rule)}
.st-value{font-size:1.0625rem;font-weight:600}
.st-source{display:flex;gap:.5rem;align-items:baseline;padding:.375rem .625rem;border-left:4px solid var(--sb-line);background:var(--sb-sink);font-size:.875rem}
.st-source .st-icon{transform:translateY(.0625rem)}
.st-from-lock{border-left-color:var(--st-line)}
.st-from-lock .st-icon{color:var(--st-line)}
.st-from-delta{border-left-color:var(--st-ours);background:var(--st-tint);color:var(--st-ink)}
.st-from-delta .st-icon,.st-item .st-delta,.st-gutter .st-delta,.st-status .st-delta,.st-count .st-delta,.st-jump .st-delta{color:var(--st-ours)}
.st .st-protocol-ground .st-delta,.st .st-part-protocol .st-delta{color:#ffc4f3}
.st-protocol-ground .st-delta .st-open,.st-part-protocol .st-delta .st-open{fill:var(--st-plan)}
.st-setting details{color:var(--sb-soft);font-size:.8125rem}
.st-setting details p{margin-top:.375rem}
.st summary{cursor:pointer}
.st-change{display:block}
.st-change:first-child{display:inline}
.st-table{overflow-x:auto}
.st-table table{border-collapse:collapse;font-size:.8125rem}
.st-table th,.st-table td{padding:.25rem .625rem .25rem 0;border-bottom:1px solid var(--sb-rule);text-align:left;vertical-align:top;overflow-wrap:normal;min-width:4rem;max-width:14rem}
.st-table th{color:var(--sb-soft);font-weight:500}
.st-criteria{margin:0;padding-left:1.75rem;font-size:.875rem}
.st-criteria li{white-space:pre-line}
.st-criteria li+li{margin-top:.375rem}
.st-facts{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.375rem 1rem;margin:0}
.st-facts dt{color:var(--sb-soft)}
.st-facts dd{margin:0;text-align:right}
.st-facts .st-has{color:var(--st-ours);font-weight:600}
.st-section{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.25rem .75rem;margin-top:.5rem;padding:.375rem .625rem}
.st .st-section .st-section-name{margin:0;display:flex;align-items:center;gap:.5rem;color:inherit;font-size:1rem}
.st-section .st-number-box{border-color:currentColor}
.st-status{display:inline-flex;align-items:center;gap:.375rem;font-size:.8125rem;font-weight:600}
.st-has{font-weight:600}
.st .st-item{display:grid;grid-template-columns:1rem minmax(0,1fr);gap:0 .5rem;width:100%;padding:.5rem .25rem;border:0;border-bottom:1px solid var(--sb-rule);background:none;text-align:left}
.st-item:hover{background:var(--sb-sink)}
.st-item .st-icon{margin-top:.25rem}
.st-item-title{grid-column:2;overflow-wrap:anywhere}
.st-item-was{grid-column:2;color:var(--sb-soft);font-size:.8125rem;overflow-wrap:anywhere}
.st-sheet .st-item{margin-top:-.625rem}
.st-sheet .st-item .st-lock{color:var(--st-line)}
.st-warning{padding:.375rem .625rem;border-left:4px solid var(--sb-warn);background:var(--sb-warn-soft);color:var(--sb-ink);font-size:.875rem}
.st-code{border:1px solid var(--sb-rule);font:.75rem/1.55 var(--sb-mono)}
.st-code>div{display:grid;grid-template-columns:1.25rem minmax(0,1fr);min-height:1.2em;padding-right:.25rem;white-space:pre-wrap}
.st-gutter{display:inline-grid;place-items:center}
.st-gutter .st-icon{width:.625rem;height:.625rem}
.st-line-set{background:var(--st-tint);box-shadow:inset 3px 0 0 var(--st-ours)}
.st-line-note{color:var(--sb-soft)}
.st-other{font-size:.8125rem;color:var(--sb-soft)}
.st-other .st-code{margin-top:.375rem;color:var(--sb-ink)}

.st-line-back{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:0 .5rem;border-bottom:1px solid var(--sb-rule)}
.st .st-line-back .st-item{border-bottom:0}
.st-sheet .st-line-back{margin-top:-.625rem}
.st-sheet .st-line-back .st-item{margin-top:0}
.st-line-back>.st-refused{grid-column:1/-1;margin-bottom:.5rem}
.st-line-back>[data-action=show-again]{grid-column:1/-1;justify-self:start;margin-bottom:.5rem}
.st .st-back{min-height:2.25rem;padding:0 .625rem;font-size:.8125rem}
.st-back .st-icon{color:var(--st-ours)}
.st-source:has(.st-back){flex-wrap:wrap;align-items:center}
.st-source:has(.st-back)>span{flex:1 1 12rem}
.st-source .st-back{margin-left:auto;flex:none;max-width:100%;white-space:normal}
.st-field{display:flex;flex-direction:column;align-items:flex-start;gap:.375rem;min-width:0}
.st-field-name{font-size:.875rem}
.st-control{display:flex;flex-wrap:wrap;align-items:center;gap:.375rem;max-width:100%}
.st-control input,.st-control select{min-width:0;max-width:100%;min-height:2.25rem;padding:0 .625rem;border:1px solid var(--sb-line);border-radius:.5rem;background:var(--sb-card);color:var(--sb-ink);font:inherit}
.st-control input[type=text]{flex:1 1 12rem}
.st-control input[inputmode=decimal]{flex:none;width:7rem;font-family:var(--sb-mono);text-align:right}
.st-control input[type=checkbox]{width:1.5rem;height:1.5rem;min-height:0;accent-color:var(--sb-accent)}
.st-control [aria-invalid=true]{border:2px solid var(--sb-bad)}
.st .st-step{min-width:2.25rem;padding:0;font-size:1.125rem}
.st-unit{color:var(--sb-soft);font-size:.875rem}
.st .st-refused{align-self:stretch;padding:.375rem .625rem;border:1px solid var(--sb-bad);color:var(--sb-bad);font-size:.875rem}
.st-row{display:flex;flex-direction:column;gap:.625rem;padding:.625rem;border:1px solid var(--sb-rule)}
.st-row-new{border:1px dashed var(--st-soft)}
.st-row-head{display:flex;flex-wrap:wrap;align-items:center;gap:.375rem}
.st-row-name{min-width:0;font-weight:600}
.st-row-head .st-row-name{flex:1 1 9rem}
.st-row-head .sb-button{min-height:2rem;padding:0 .625rem;font-size:.8125rem}
.st-setting>.sb-button,.st-sheet>.sb-button,.st-field>.sb-button,.st-row>.sb-button{align-self:flex-start}
.st-problems{display:flex;flex-wrap:wrap;gap:.375rem}
.st-problems [aria-pressed=true]{border-color:var(--st-ours);background:var(--st-tint);color:var(--st-ours);font-weight:600}
.st[data-edit] .st-sheet :is(button,input,select,summary){scroll-margin:.75rem 0 7rem}
.st-foot{display:flex;flex-wrap:wrap;align-items:center;gap:.375rem;padding:.5rem .625rem;border-top:1px solid var(--sb-line);background:var(--sb-sink)}
.st-saved{flex:1 1 auto;font-weight:600}
.st-saved[data-saved=false]{color:var(--sb-warn)}
.st-foot [aria-disabled=true]{opacity:.5;cursor:default}
.st-foot>.st-refused{flex-basis:100%;background:var(--sb-card)}
.st-run{display:flex;flex:1 1 100%;flex-wrap:wrap;align-items:center;gap:.375rem .75rem;min-width:0}
.st-run [hidden],.st-run[hidden],.st-made[hidden]{display:none}
.st-run-said{flex:1 1 12rem;min-width:0;font-size:.875rem;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.st-made{display:flex;flex-direction:column;gap:.625rem;min-width:0;margin-top:1rem;padding-top:.75rem;border-top:2px solid var(--st-edge)}
.st-made:focus{outline:none}
.st-made-head{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem 1rem}
.st .st-made-head h3{margin:0}
.st-made-head .st-control{margin-left:auto}
.st-aside{font-weight:600;overflow-wrap:anywhere}
.st-aside:empty{margin-top:-.625rem}
.st-notes{font-size:.875rem}
.st-notes ul{margin:.375rem 0 0;padding-left:1.25rem}
.st-hint{color:var(--sb-soft);font-size:.8125rem;line-height:1.4}
.st-more{padding-top:.375rem;border-top:1px solid var(--sb-rule)}
.st-more>summary{font-size:.875rem;font-weight:600}
.st-more>.st-field{margin-top:.625rem}
.st-warning p+p,.st-warning .sb-button{margin-top:.25rem}

@container sb (min-width:61rem){
.st-body{grid-template-columns:minmax(0,1fr) 24rem;gap:.5rem}
.st-side{height:0;min-height:100%}
.st-sheet{flex:1 1 0}
.st[data-edit] .st-body{grid-template-rows:auto auto;row-gap:0}
.st[data-edit] .st-picture{grid-area:1/1}
.st[data-edit] .st-picture button{scroll-margin-bottom:4.5rem}
.st[data-edit] .st-side{display:contents}
.st[data-edit] .st-bar{position:sticky;top:0;z-index:2;grid-area:1/2;align-self:start;box-sizing:border-box;height:2.75rem;border:1px solid var(--sb-line)}
.st[data-edit] .st-sheet{position:sticky;top:2.75rem;grid-area:1/2;align-self:start;height:0;min-height:min(100% - 2.75rem,100vh - 6.75rem);margin-top:2.75rem;border:1px solid var(--sb-line);border-top:0;background:var(--sb-card)}
.st[data-edit] .st-foot{z-index:2;grid-area:2/1/3/3;margin-top:.5rem;padding:.5rem .75rem;border:1px solid var(--sb-line)}
.st:is([data-changed=true],[data-run]) .st-foot{position:sticky;bottom:0}
}
@container sb (max-width:60.99rem){
.st[data-open=true] .st-close{display:inline-flex}
.st-side{position:sticky;bottom:0;z-index:2;border-top:2px solid var(--st-edge)}
.st[data-open=false] .st-sheet,.st[data-open=false][data-changed=false]:not([data-run]) .st-foot,.st[data-open=false][data-changed=false] .st-foot>:not(.st-run){display:none}
.st[data-open=false] .st-tab{border-bottom-color:transparent;background:none;color:inherit}
.st-sheet{height:min(25rem,49vh)}
.st-picture [data-place],.st-picture button{scroll-margin:1rem 0 3.75rem}
.st[data-open=true] .st-picture [data-place]{scroll-margin-bottom:calc(min(25rem,49vh) + 3.75rem)}
}

@container sb (max-width:38rem){
.st{gap:0}
.st-head{position:sticky;top:0;z-index:3;gap:.375rem .75rem;padding:.375rem .375rem .25rem;border:1px solid var(--sb-line);background:var(--sb-card)}
.st-name h2{font-size:1.375rem}
.st-long{display:none}
.st-brief{display:inline}
.st-legend{gap:.25rem .5rem;font-size:.6875rem}
.st-jump{display:flex;gap:.25rem;width:100%}
.st-jump button{display:inline-flex;flex:1 1 auto;align-items:center;justify-content:center;gap:.25rem;min-height:2.5rem;padding:0 .125rem;border:1px solid var(--st-edge);font-size:.8125rem;font-weight:600;white-space:nowrap}
.st-jump .st-findings-ground,.st-jump .st-conduct-ground{border-color:var(--st-rim)}
.st-picture [data-place],.st-picture button{scroll-margin-top:8.5rem}
.st-part,.st-made{scroll-margin-top:7.5rem}
.st-part{padding-bottom:.5rem}
.st-part-protocol{background:var(--st-plan);color:var(--st-plan-ink)}
.st-part-findings{border-top:6px solid var(--st-grass);background:var(--st-soil)}
.st-part .st-section{margin:0;padding:.625rem .625rem 0;background:none}
.st-part .st-section-name{font-size:1.1875rem}
.st-part .st-status.st-has{color:var(--st-ours)}
.st-part-protocol .st-status.st-has{color:inherit}
.st-says{padding:0 .625rem .5rem;font-size:.875rem}
.st-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(10rem,1fr));gap:.3125rem;padding:0 .375rem .25rem}
.st .st-tile{position:relative;display:block;min-width:0;min-height:2.75rem;padding:.375rem 1.375rem .375rem .5rem;border:1px solid #9fb4da;background:var(--st-plan);color:var(--st-plan-ink);text-align:left;font-size:.875rem;line-height:1.3}
.st-tile b,.st-tile span{display:-webkit-box;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere}
.st-tile span{color:var(--st-plan-soft);font-size:.8125rem}
.st-tile .st-icon{position:absolute;top:.5rem;right:.4375rem}
.st .st-tile[aria-current]{outline:2px solid #ffe27a}
.st .st-tile.st-off{grid-column:1/-1;border-style:dashed;background:var(--st-off)}
.st-phone-stream text{font-size:12px}
.st .st-part .st-item{min-height:2.875rem;padding:.5rem .625rem;border-bottom-color:color-mix(in srgb,currentColor 18%,transparent);color:var(--st-ink)}
.st-part .st-item-was{color:var(--st-soft)}
.st .st-part-protocol .st-item,.st-part-protocol .st-item-was{color:var(--st-plan-ink)}
.st-part .st-item:hover{background:color-mix(in srgb,currentColor 8%,transparent)}
.st-between{padding:.625rem .75rem .125rem;color:var(--st-soft);font-size:.8125rem}
.st-part .st-cover{margin:.25rem .625rem .5rem;justify-content:space-between}
.st-part .st-again{margin:.625rem}
.st-tabs .st-tab{min-height:2.75rem;font-size:.875rem}
.st-control input,.st-control select,.st .st-step{min-height:2.75rem}
.st .st-step{min-width:2.75rem}
.st .st-back,.st[data-edit] .st-sheet .sb-button{min-height:2.75rem}
.st-part .st-line-back{padding-right:.625rem;border-bottom-color:color-mix(in srgb,currentColor 18%,transparent)}
.st[data-edit] .st-sheet{height:min(22rem,42vh)}
.st-foot{gap:.25rem;padding:.375rem}
.st-foot .sb-button{min-height:2.75rem;padding:0 .5rem;font-size:.8125rem}
.st-saved{flex-basis:4rem;font-size:.8125rem;line-height:1.2}
}
`;

/** Add the panel's style sheet to a document, once. */
export const injectSettingsStyles = (doc) => adoptStyles(doc, STYLE_ID, STYLES);
