// The photo service's widget in the look of our admin (Vova, 2026-12-24): no card of its own, grey
// rows, 44 px controls, black buttons. Its shadow root is open; the sheet stays when it redraws.
const css = `
:host { --accent: #15171c; font-size: 16px; line-height: 1.5; color: #15171c; }
.wrap { background: none; box-shadow: none; padding: 0; border-radius: 0; }
.muted { font-size: 14px; color: #737373; }
.head { margin-bottom: 14px; min-height: 44px; }
.title { font-size: 16px; }
.price { font-size: 16px; }
.tabs { height: 44px; gap: 4px; padding: 4px; border-radius: 16px; background: #f5f5f5; margin-bottom: 12px; }
.tab { height: 36px; padding: 0 16px; border-radius: 12px; font-size: 14px; font-weight: 500; color: #737373; }
.tab.on { color: #000; font-weight: 500; box-shadow: 0 1px 3px rgb(0 0 0 / 0.08); }
.btn { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 18px; border-radius: 12px; font-size: 14px; font-weight: 500; }
.btn:hover, .act:hover, .chip:hover, .card.pick:hover:not(:disabled) { box-shadow: none; }
.btn:not(.ghost) { background: #15171c; }
.btn:not(.ghost):hover { background: #000; }
.btn.ghost { background: #f5f5f5; color: #15171c; }
.btn.ghost:hover { background: #efefef; }
.btn.sm { min-height: 36px; padding: 0 14px; border-radius: 10px; font-size: 14px; }
.act { min-height: 60px; padding: 14px 18px; border-radius: 16px; background: #f5f5f5; }
.act:hover { background: #efefef; }
.act b { font-weight: 600; }
/* The history has its own screen, the window has its own title. */
.tabs, .title:not(#dtitle), .head:not(:has(button)), #mkvideo { display: none; }
:host([data-brand]) .head, :host([data-brand]) .actions { display: none; }
/* The descriptions are the service's own working notes, not texts for a shop owner. */
.act br, .act .muted { display: none; }
.brandcta { background: #e8eefc; }
.brandcta:hover { background: #dfe8fb; }
.f { font-size: 14px; color: #525252; margin: 16px 0 6px; }
textarea, select, input.in, .sxb { min-height: 44px; padding: 10px 14px; border-radius: 12px; background: #f5f5f5; font-size: 16px; }
.chip { min-height: 44px; padding: 0 16px; border-radius: 12px; font-size: 14px; font-weight: 500; background: #f5f5f5; }
.chip.on { background: #15171c; }
.sxl { border-radius: 12px; }
.sxo { padding: 10px 12px; }
.sxo.hi, .note, .card, .offer, .mrow, .hrow, .sum { background: #f5f5f5; }
.note, .offer, .mrow, .hrow, .card, .sum, .result img.main, .result video.main { border-radius: 16px; }
.note.err { background: #fef2f2; }
.note.ok { background: #f0fdf4; }
.refs img, .bthumb img, .result img.main { background: #f5f5f5; }
.link { color: #15171c; font-size: 14px; font-weight: 500; }
.dialog .box { border-radius: 20px; padding: 24px; }
`;
let sheet: CSSStyleSheet | null = null;
export function styleWidget(el: HTMLElement) {
  el.style.fontFamily = getComputedStyle(document.body).fontFamily;
  if (!el.shadowRoot) return;
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
  }
  el.shadowRoot.adoptedStyleSheets = [sheet];
}
