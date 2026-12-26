/* One matchbox label per kind of save. Flat colour, no shading: depth comes from overlap.
   Classes: a = second colour, w = white, k = ink. The ground is the label's own colour. */

const INK = '#06282a';
const RED = '#d3222f';
const YELLOW = '#ffc31f';
const TEAL = '#00716a';
const BLUE = '#1f4fa8';
const PINK = '#f26a9b';
const GREEN = '#2f7d3b';
const ORANGE = '#f47b20';
const SKY = '#8fd3e8';

export const KINDS = {
  RECIPE: { name: 'Recipes', one: 'Recipe', ground: YELLOW, accent: RED, art: '<path class="k" d="M24 45h52v5H24z"/><path class="a" d="M22 50h56c0 22-10 32-28 32S22 72 22 50z"/><path class="w" d="M31 56h6c0 8 2 13 6 17-8-2-12-8-12-17z"/><path class="k" d="M14 50h12v6H14zM74 50h12v6H74z"/><path class="w" d="M36 39c-6-7 5-10 0-18 9 6 1 11 6 18zM50 39c-6-7 5-10 0-18 9 6 1 11 6 18zM64 39c-6-7 5-10 0-18 9 6 1 11 6 18z"/>' },
  WORKOUT: { name: 'Workouts', one: 'Workout', ground: BLUE, accent: YELLOW, art: '<path class="k" d="M34 47c-8-28 40-28 32 0l-8-2c4-16-20-16-16 0z"/><circle class="a" cx="50" cy="60" r="23"/><path class="w" d="M34 56c2-7 7-11 13-12-4 4-7 8-8 13z"/><path class="k" d="M39 80h22v5H39z"/>' },
  BOOK: { name: 'Books', one: 'Book', ground: GREEN, accent: YELLOW, art: '<path class="a" d="M16 34h68v44H16z"/><path class="w" d="M20 29c12-4 23-3 30 4v41c-8-6-18-7-30-4zM80 29c-12-4-23-3-30 4v41c8-6 18-7 30-4z"/><path class="k" d="M26 38c7-2 13-1 18 2v3c-5-3-11-4-18-2zM26 48c7-2 13-1 18 2v3c-5-3-11-4-18-2zM74 38c-7-2-13-1-18 2v3c5-3 11-4 18-2zM74 48c-7-2-13-1-18 2v3c5-3 11-4 18-2z"/>' },
  MOVIE: { name: 'Films', one: 'Film', ground: RED, accent: SKY, art: '<circle class="a" cx="37" cy="32" r="14"/><circle class="a" cx="63" cy="35" r="11"/><circle class="k" cx="37" cy="32" r="5"/><circle class="k" cx="63" cy="35" r="4"/><path class="w" d="M22 46h46v28H22z"/><path class="k" d="M68 56l16-9v26l-16-9zM42 74h6l7 14h-6l-4-9-4 9h-6z"/><circle class="k" cx="33" cy="60" r="5"/>' },
  SHOW: { name: 'Shows', one: 'Show', ground: PINK, accent: BLUE, art: '<path class="k" d="M36 16l14 16 14-16 4 3-14 17h-8L32 19z"/><rect class="a" x="16" y="34" width="68" height="44" rx="7"/><rect class="w" x="22" y="40" width="42" height="32" rx="9"/><path class="k" d="M36 47l16 9-16 9z"/><circle class="w" cx="74" cy="47" r="4"/><circle class="w" cx="74" cy="59" r="4"/><path class="k" d="M26 78h8l-3 8h-7zM66 78h8l2 8h-7z"/>' },
  LIFE_ADVICE: { name: 'Advice', one: 'Advice', ground: TEAL, accent: ORANGE, art: '<path class="a" d="M24 22l14 8h24l14-8v36c0 17-10 27-26 27S24 75 24 58z"/><circle class="w" cx="38" cy="43" r="12"/><circle class="w" cx="62" cy="43" r="12"/><circle class="k" cx="39" cy="43" r="6"/><circle class="k" cx="61" cy="43" r="6"/><path class="k" d="M45 53h10l-5 9z"/><path class="w" d="M38 66l5 4 5-4 4 4 5-4 5 4c-2 7-7 10-12 10s-10-3-12-14z"/>' },
  HOOK: { name: 'Hooks and ideas', one: 'Hook', ground: SKY, accent: RED, art: '<path class="k" d="M58 12h6v42c0 26-38 26-38 2l12-10v10h-6c1 14 26 14 26-2z"/><circle class="k" cx="61" cy="14" r="6"/><circle class="w" cx="61" cy="14" r="2.500"/><path class="a" d="M44 72c10-13 28-13 38-2l9-8v22l-9-8c-10 11-28 9-38-4z"/><circle class="w" cx="54" cy="71" r="3"/><path class="w" d="M66 66c3 4 3 9 0 13 6-2 6-11 0-13z"/>' },
  TOOL: { name: 'Tools and how-tos', one: 'Tool', ground: ORANGE, accent: TEAL, art: '<path class="w" d="M28 16l27 40-7 6zM72 16L45 56l7 6z"/><circle class="a" cx="35" cy="73" r="14"/><circle class="a" cx="65" cy="73" r="14"/><circle class="g" cx="35" cy="73" r="7"/><circle class="g" cx="65" cy="73" r="7"/><path class="a" d="M43 64l7-9 7 9-7 6z"/><circle class="k" cx="50" cy="53" r="3"/>' },
  REPO: { name: 'GitHub repos', one: 'GitHub repo', ground: INK, accent: GREEN, art: '<path class="w" d="M46 86V62L30 48l4-5 12 10V30h8v29l12-10 4 5-16 14v18z"/><circle class="a" cx="50" cy="25" r="13"/><circle class="a" cx="27" cy="42" r="12"/><circle class="a" cx="74" cy="47" r="12"/><circle class="y" cx="50" cy="25" r="5"/><circle class="y" cx="27" cy="42" r="5"/><circle class="y" cx="74" cy="47" r="5"/><path class="w" d="M30 84h40v5H30z"/>' },
  JOB: { name: 'Jobs', one: 'Job', ground: RED, accent: YELLOW, art: '<path class="k" d="M36 34V22h28v12h-6v-6H42v6z"/><rect class="a" x="14" y="33" width="72" height="46" rx="4"/><path class="w" d="M14 51c22 11 50 11 72 0v6c-22 11-50 11-72 0z"/><rect class="k" x="43" y="52" width="14" height="13" rx="2"/>' },
  PRODUCT: { name: 'Things to buy', one: 'Thing to buy', ground: GREEN, accent: PINK, art: '<path class="k" d="M34 42V31c0-20 32-20 32 0v11h-6V31c0-12-20-12-20 0v11z"/><path class="a" d="M22 38h56l6 46H16z"/><path class="w" d="M50 74L36 61c-5-9 9-14 14-5 5-9 19-4 14 5z"/>' },
  TRAVEL: { name: 'Places', one: 'Place', ground: BLUE, accent: RED, art: '<path class="k" d="M48 12h4v54h-4z"/><path class="w" d="M46 18v42H18c14-10 23-24 28-42z"/><path class="a" d="M54 24c4 16 13 28 28 36H54z"/><path class="y" d="M14 65h72c-4 11-11 16-20 16H34c-9 0-16-5-20-16z"/><path class="w" d="M10 84c10-6 14 4 27 0s16-4 26 0 17 6 27 0v5H10z"/>' },
  AESTHETIC: { name: 'Style and looks', one: 'Look', ground: PINK, accent: RED, art: '<path class="k" d="M48 54h4v34h-4z"/><path class="t" d="M50 80c-4-14-15-16-26-14 4 13 14 18 26 14zM50 74c4-12 14-14 24-12-4 11-13 16-24 12z"/><path class="a" d="M50 14c9 0 12 9 9 15 7-2 15 3 14 11s-10 10-15 6c1 7-3 13-8 13s-9-6-8-13c-5 4-14 2-15-6s7-13 14-11c-3-6 0-15 9-15z"/><circle class="y" cx="50" cy="38" r="8"/>' },
  MUSIC: { name: 'Music and dance', one: 'Music', ground: RED, accent: SKY, art: '<path class="a" d="M20 30c20-14 42-16 60-10L58 46c-12-6-24-9-38-16z"/><path class="k" d="M54 40h7v24h-7z"/><rect class="w" x="22" y="66" width="56" height="16" rx="3"/><ellipse class="k" cx="50" cy="65" rx="25" ry="6"/><circle class="y" cx="50" cy="64" r="3"/><path class="k" d="M26 82h8v5h-8zM66 82h8v5h-8z"/>' },
  NEWS: { name: 'News and sport', one: 'News', ground: TEAL, accent: YELLOW, art: '<path class="a" d="M26 20h58v60H26z"/><path class="w" d="M16 28h58v54H22c-4 0-6-3-6-6z"/><path class="k" d="M23 36h44v9H23zM23 52h19v4H23zM23 60h19v4H23zM23 68h19v4H23z"/><path class="a" d="M47 52h20v20H47z"/>' },
  PHOTO: { name: 'Photos and moments', one: 'Photo', ground: GREEN, accent: ORANGE, art: '<path class="k" d="M36 24h28l5 12H31z"/><rect class="a" x="14" y="34" width="72" height="46" rx="6"/><path class="w" d="M14 46h72v8H14z"/><circle class="k" cx="50" cy="57" r="18"/><circle class="w" cx="50" cy="57" r="12"/><circle class="k" cx="50" cy="57" r="7"/><circle class="w" cx="47" cy="54" r="2.500"/><circle class="y" cx="76" cy="41" r="3.500"/>' },
  FUNNY: { name: 'Funny', one: 'Funny', ground: SKY, accent: YELLOW, art: '<circle class="a" cx="50" cy="52" r="33"/><path class="k" d="M27 46c2-10 14-10 16 0h-5c-1-4-5-4-6 0zM57 46c2-10 14-10 16 0h-5c-1-4-5-4-6 0z"/><path class="k" d="M27 54h46c0 14-10 24-23 24S27 68 27 54z"/><path class="w" d="M32 54h36v7H32z"/><path class="r" d="M37 73c6-8 20-8 26 0-8 7-18 7-26 0z"/>' },
  UNCATEGORIZED: { name: 'Unsorted', one: 'Unsorted', ground: '#b9d6cf', accent: TEAL, art: '<path class="a" d="M18 36l32-14 32 14v36L50 86 18 72z"/><path class="w" d="M18 36l32 14 32-14-32-14z"/><path class="k" d="M48 50h4v36h-4z"/>' },
  PENDING: { name: 'Being sorted', one: 'Being sorted', ground: '#b9d6cf', accent: RED, art: '<path class="w" d="M46 40h8v46h-8z"/><path class="a" d="M50 14c14 12 16 32 0 32s-14-20 0-32z"/><path class="y" d="M50 26c7 7 7 16 0 16s-7-9 0-16z"/>' },
};

/** Trusted, static markup only. Nothing from a save is ever put in here. */
/** A used save has a burnt match laid across its label. */
const BURNT = `<g transform="translate(50 50) rotate(52)"><path fill="#fff" d="M-5.500 45.500v-73q-2-4-2-10.500c0-17 15-17 15 0q0 6.500-2 10.500v73z"/><path fill="#c9a27a" d="M-3-22h6v65h-6z"/><path fill="#1d1614" d="M-3 2v-26q-2-3-2-10c0-14 10-14 10 0q0 7-2 10V-4z"/></g>`;

export function labelSvg(kind, used = false) {
  const k = KINDS[kind] || KINDS.UNCATEGORIZED;
  const css = { a: k.accent, w: '#fff', k: k.ground === INK ? '#fff' : INK, g: k.ground, y: YELLOW, t: TEAL, r: RED };
  const art = k.art.replace(/class="(\w)"/g, (_, c) => `fill="${css[c]}"`);
  return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path fill="${k.ground}" d="M0 0h100v100H0z"/><path fill="none" stroke="${k.ground === YELLOW || k.ground === SKY || k.ground === '#b9d6cf' ? INK : '#fff'}" stroke-width="1.500" d="M5 5h90v90H5z"/>${art}${used ? BURNT : ''}</svg>`;
}

/** Text that stays readable on a label's ground. */
export function inkOn(kind) {
  return [YELLOW, SKY, PINK, ORANGE, '#b9d6cf'].includes((KINDS[kind] || KINDS.UNCATEGORIZED).ground) ? INK : '#fff';
}
