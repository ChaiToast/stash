---
name: STASH
description: Printed matchbox labels for the things you saved, and a match to strike when you have used one.
colors:
  ground: "#e2f0ec"
  surface: "#ffffff"
  tray: "#ffffff"
  ink: "#06282a"
  muted: "#3c5b5c"
  line: "#aecbc4"
  field: "#55807b"
  red: "#c91f2c"
  red-press: "#a81723"
  yellow: "#ffc31f"
  link: "#00645f"
  error: "#a81723"
  strike: "#4b2a24"
  strike-dot: "#74483d"
  dark-ground: "#062325"
  dark-surface: "#0e3437"
  dark-tray: "#124145"
  dark-ink: "#eaf6f2"
  dark-muted: "#a9c8c3"
  dark-line: "#2c5a5c"
  dark-field: "#6b9c99"
  dark-red: "#d22b38"
  dark-red-press: "#b11e2a"
  dark-link: "#86dccf"
  dark-error: "#ff9ca0"
  dark-strike: "#5b352d"
  dark-strike-dot: "#8a5a4d"
  label-red: "#d3222f"
  label-teal: "#00716a"
  label-blue: "#1f4fa8"
  label-pink: "#f26a9b"
  label-green: "#2f7d3b"
  label-orange: "#f47b20"
  label-sky: "#8fd3e8"
  label-pale: "#b9d6cf"
  page-pink: "#f78fb3"
  page-blue: "#1c4798"
typography:
  display:
    fontFamily: "Shrikhand, Anek Latin, sans-serif"
    fontSize: "clamp(3rem, 6.5vw, 6rem)"
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: "-0.01em"
  display-section:
    fontFamily: "Shrikhand, Anek Latin, sans-serif"
    fontSize: "clamp(2.3rem, 5.2vw, 4.4rem)"
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Anek Latin, Avenir Next, system-ui, sans-serif"
    fontSize: "1.9rem"
    fontWeight: 800
    lineHeight: 1.12
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Anek Latin, Avenir Next, system-ui, sans-serif"
    fontSize: "1.45rem"
    fontWeight: 800
    lineHeight: 1.08
    letterSpacing: "-0.015em"
  step:
    fontFamily: "Anek Latin, Avenir Next, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "Anek Latin, Avenir Next, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.45
  body-page:
    fontFamily: "Anek Latin, Avenir Next, system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: "Anek Latin, Avenir Next, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  label: "3px"
  box: "6px"
  control: "8px"
  sheet: "14px"
spacing:
  xs: "8px"
  sm: "10px"
  md: "14px"
  gutter: "18px"
  gutter-wide: "36px"
components:
  button-primary:
    backgroundColor: "{colors.red}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "10px 20px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.red-press}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 20px"
    height: "48px"
  button-quiet-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
  button-page:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
    rounded: "{rounded.box}"
    padding: "10px 26px"
    height: "54px"
  button-page-hover:
    backgroundColor: "{colors.surface}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 14px"
    height: "48px"
  chip-kind:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.box}"
    padding: "4px 12px 4px 4px"
    height: "44px"
  chip-kind-selected:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
  striker:
    backgroundColor: "{colors.strike}"
    textColor: "{colors.surface}"
    rounded: "{rounded.box}"
    height: "64px"
  matchbox-tray:
    backgroundColor: "{colors.tray}"
    textColor: "{colors.ink}"
    padding: "18px 18px 16px"
---

# Design System: STASH

## Overview

**Creative North Star: "The Matchbox"**

Every save is a printed matchbox label: one flat colour, one drawn emblem, one thin frame line. A save chosen for this week becomes a whole box. The label is the sleeve, the next step sits in the open tray, and the striker strip along the bottom marks it used. When a save is used, its label changes: a burnt match lies across the drawing.

There are two surfaces. The app (`apps/engine/public/`) is where people work. It is quiet, pale mint in light mode and deep bottle green in dark mode, so the labels carry the colour. The landing page (`docs/index.html`) is where people decide. There the colours spread out and each one fills a whole section. The landing page has no dark mode.

Both surfaces draw the same labels, matches and striker strip. They differ in volume: the app uses one typeface and small areas of red and yellow, and the landing page adds a display face and full-width colour.

**Key Characteristics:**
- Flat colour and drawn shapes; depth comes from one shape overlapping another.
- Seventeen sorted kinds, each with its own label, plus one for unsorted and one for waiting.
- Match red for the main action, chrome yellow for the current selection.
- Used is shown by a burnt match, and said in words.
- One save at a time in This week; plain ruled rows in the Library.

## Colors

Printed-ink colours at full strength on labels, and a mint or bottle-green ground that stays out of their way.

### Primary
- **Match Red** (#c91f2c; dark mode #d22b38): the main action. Primary buttons, Save in the navigation, the landing sleeve, match heads and the landing page's step numbers. Pressed and hover red is #a81723 (dark #b11e2a).

### Secondary
- **Chrome Yellow** (#ffc31f, both modes): what is selected or needs notice. The selected kind chip, the current navigation icon, the notice bar and selected text. On the landing page it is also the page ground and the main button. Text on yellow is always Bottle Ink.

### Tertiary
- **Bottle Teal** (#00645f; dark mode #86dccf): links and focus outlines in the app, and the phone section on the landing page.
- **Page Pink** (#f78fb3) and **Page Blue** (#1c4798): full section grounds on the landing page only.

### Neutral

App neutrals follow the system light or dark setting through `prefers-color-scheme`. The CSS variable name is the same in both; the `dark-` entries in the frontmatter are the dark values of those variables.

| Role | Variable | Light | Dark |
|---|---|---|---|
| Page behind everything | `--ground` | #e2f0ec | #062325 |
| Navigation, fields, chips, sheets | `--surface` | #ffffff | #0e3437 |
| The open tray of a box | `--tray` | #ffffff | #124145 |
| Text | `--ink` | #06282a | #eaf6f2 |
| Secondary text, placeholders | `--muted` | #3c5b5c | #a9c8c3 |
| Rules between things | `--line` | #aecbc4 | #2c5a5c |
| Edges of controls | `--field` | #55807b | #6b9c99 |
| Main action | `--red` | #c91f2c | #d22b38 |
| Main action, hover | `--red-press` | #a81723 | #b11e2a |
| Selection | `--yellow` | #ffc31f | #ffc31f |
| Links and focus | `--link` | #00645f | #86dccf |
| Error text | `--error` | #a81723 | #ff9ca0 |
| Striker strip | `--strike` | #4b2a24 | #5b352d |
| Striker dots | `--strike-dot` | #74483d | #8a5a4d |

### Label colours

Labels keep the same colours in light and dark mode. The palette lives in `labels.js`, separate from the CSS variables. Label red, teal, blue and pink are close to the interface and page colours but are not the same values.

| Key | Name shown | Ground | Second colour | Emblem |
|---|---|---|---|---|
| `RECIPE` | Recipes | Yellow #ffc31f | Red | Steaming pot |
| `WORKOUT` | Workouts | Blue #1f4fa8 | Yellow | Kettlebell |
| `BOOK` | Books | Green #2f7d3b | Yellow | Open book |
| `MOVIE` | Films | Red #d3222f | Sky | Film camera |
| `SHOW` | Shows | Pink #f26a9b | Blue | Television |
| `LIFE_ADVICE` | Advice | Teal #00716a | Orange | Owl |
| `HOOK` | Hooks and ideas | Sky #8fd3e8 | Red | Fish hook and fish |
| `TOOL` | Tools and how-tos | Orange #f47b20 | Teal | Scissors |
| `REPO` | GitHub repos | Ink #06282a | Green | Branching tree |
| `JOB` | Jobs | Red #d3222f | Yellow | Briefcase |
| `PRODUCT` | Things to buy | Green #2f7d3b | Pink | Shopping bag |
| `TRAVEL` | Places | Blue #1f4fa8 | Red | Sailing boat |
| `AESTHETIC` | Style and looks | Pink #f26a9b | Red | Flower |
| `MUSIC` | Music and dance | Red #d3222f | Sky | Gramophone |
| `NEWS` | News and sport | Teal #00716a | Yellow | Newspaper |
| `PHOTO` | Photos and moments | Green #2f7d3b | Orange | Camera |
| `FUNNY` | Funny | Sky #8fd3e8 | Yellow | Laughing face |
| `UNCATEGORIZED` | Unsorted | Pale mint #b9d6cf | Teal | Closed box |
| `PENDING` | Being sorted | Pale mint #b9d6cf | Red | Lit match |

The last two are states of sorting, not kinds. The landing page shows thirteen of the kinds and leaves these two out.

### Named Rules

**The Label Owns The Colour Rule.** Strong colour in the app belongs to labels, the main action and the selection. Everything else is ground, surface, ink or line.

**The Readable Ground Rule.** Text beside a label takes its colour from `inkOn(kind)`: ink on yellow, sky, pink, orange and pale mint, white on the rest.

## Typography

**Display Font:** Shrikhand, with Anek Latin behind it. Landing page only.
**Body Font:** Anek Latin (variable, 100 to 800), with Avenir Next and system-ui behind it. Both surfaces.

Shrikhand is a heavy, slanted display face with the feel of a printed box lid. Anek Latin does all the reading and all the interface text. Both are served from the project's own `fonts/` folders, with the licence beside them. Commands on the landing page use the system monospace (`ui-monospace, Menlo`).

### Hierarchy
- **Display** (Shrikhand 400, clamp(3rem, 6.5vw, 6rem), 1.04): the landing page headline. At 860px and below it is clamp(2.9rem, 14vw, 5rem).
- **Section display** (Shrikhand 400, clamp(2.3rem, 5.2vw, 4.4rem), 1.04): landing section headings. Shrikhand also sets the landing wordmark (1.9rem) and step numbers (3.2rem).
- **Headline** (Anek Latin 800, 1.9rem, 1.12): app screen headings. The pairing screen uses 2.2rem.
- **Title** (Anek Latin 800, 1.45rem, 1.08): the save's title on a box, up to five lines. On tall phones it is 1.75rem and three lines.
- **Step** (Anek Latin 600, 1.25rem, 1.35): the next step, the most useful sentence on the screen.
- **Body** (Anek Latin 400, 1.0625rem, 1.45 in the app; 1.1875rem, 1.5 on the landing page): reading text. Lines stop at 65ch in settings and 62ch on the landing page.
- **Small** (Anek Latin 400, 0.9375rem): where a save came from and its status, in muted ink.

App weights have jobs: 800 for headings, 700 for buttons and row titles, 600 for labels and steps, 400 for reading.

### Named Rules

**The One Loud Face Rule.** Shrikhand is for the landing page's headings, wordmark and step numbers. It is never used in the app, and never for body text or buttons.

## Layout

**App, phone.** One column with 18px side gutters. Navigation is a fixed bottom bar, 68px plus the safe area, with four equal places including Save. This week is a sideways deck that snaps one full-width box at a time, with 18px between boxes. Kind chips scroll sideways. A box fills the height left between header and bar, with a 360px minimum. On phones at least 780px tall the label stacks above the title; on shorter ones it sits beside it at 38% of the width.

**App, computer.** From 900px the navigation becomes a top bar and content sits in a 1320px container with 36px gutters. This week is a column 360 to 430px wide that stays in view, with a 56px gap and the library beside it. The Library screen drops the box and runs its rows in two columns. Settings is a single column, 760px at most.

**Landing page.** Side gutters are clamp(18px, 5vw, 80px) and sections are padded clamp(64px, 11vh, 128px). Each section is one full-width colour. The opening box is two parts, 1.22 to 1, and stacks at 860px and below so the tray opens downward. The label sheet runs 13 across, then 5 at 1100px and 3 at 560px.

Touch targets are at least 44px, and main controls are 48px or taller.

## Elevation & Depth

There are no shadows. Depth comes from flat overlap: the burnt match over a label, the tray sliding from behind the landing sleeve, a sheet over a dark wash (`rgb(6 40 42 / .6)`). In dark mode, surfaces get lighter as they come forward: ground, surface, tray.

### Named Rules

**The Flat Print Rule.** No shadows, no shading, no blended colour. The striker strip's dots are drawn with a repeating radial gradient at hard sizes; that is a printed texture, not a shade.

## Shapes

Labels are square with a thin frame line set in from the edge (1.5 units, 5 units in, on a 100-unit drawing). Emblems are plain filled shapes with no outlines. The frame is ink on yellow, sky and pale mint, and white on the rest.

Corners are small, like folded card: 3px on list labels, 6px on boxes, chips and landing buttons, 8px on app controls and the landing box. Sheets are 14px on their top corners on a phone and 10px all round from 560px.

Rules and control edges are 2px. The landing page uses 3px for the sleeve's yellow frame and the lines of the privacy list. App icons are 24px line drawings with a 2px rounded stroke; they belong to navigation and controls, never to kinds of save.

## Components

### Label (signature)
A 100 by 100 drawing from `labelSvg(kind, used)`. It appears at 64px in the library, 34px in kind chips, 110px in a save's detail, and large on a box. It is hidden from screen readers, so the kind or title is always written nearby.

**Used:** pass `used` as true and a burnt match is drawn corner to corner at 52 degrees, charred head at the top right, with a margin in the label's own ground colour so it stands clear of the emblem. The label's colours do not change. The same drawing is used on the box, in the library, in detail and on the landing page.

`docs/labels.js` is a copy of `apps/engine/public/labels.js`. The app's file is the original. Edit that one, then copy it over; the two must stay byte for byte the same.

### Matchbox (signature)
Sleeve, tray, striker, in that order. The sleeve is the label's ground colour with the emblem, then the title, then the kind's name. The tray holds "Start here", the next step, why it came back, and the link. The box is 6px at its outer corners and square where the parts meet.

### Striker (signature)
A full-width button, at least 64px tall (70px on the landing page), brown with 7px-spaced dots and a match on the left. It says "I used this". Once struck, the match is burnt and lit at the right end and the words become "Used". It is a toggle (`aria-pressed`), so a second press undoes it. In the app the change is also announced as "Marked as used."

### Match progress
Three drawn matches beside the This week heading, one for each save. A used one is burnt with a flame. The box on screen has a surface-coloured patch behind its match. Each is a button that moves the deck.

### Buttons
Firm and plain.
- **Primary:** match red with white text, 8px corners, 48px tall, weight 700. Hover darkens the red.
- **Quiet:** a 2px ink outline. Hover fills with ink and the text turns to the ground colour.
- **Both:** press shrinks to 98%. Disabled is 55% opacity. Keyboard focus is a 3px link-coloured outline, 3px away.
- **Landing page:** yellow with ink text, 54px tall, 6px corners, weight 800; hover turns white. The second button is an outline in the text colour.

### Chips
Kind filters: a 34px label, the name and a muted count, with a 2px field-coloured edge. Selected chips fill with yellow and turn all text to ink.

### Inputs
48px tall, surface fill, 2px field-coloured edge, 8px corners. Focus adds a 3px link-coloured outline and changes the edge to match. Errors are a bold sentence in the error colour. Every field has a visible label, except search, which has a hidden one.

### Library rows
A 64px label, the title in bold, the next step in up to two lines, then the source in muted small text. Rows are parted by 2px lines. A used row has the burnt label and the word "used". Hover underlines the title.

### Navigation
Four places: This week, Library, Save and Phone and settings. The current one has heavier text and a yellow icon: filled in light mode, yellow stroke in dark mode. Save is always red.

### Sheets and toasts
Saving and detail open as sheets from the bottom on a phone and centred dialogs from 560px. Toasts are ink bars with an underlined undo.

### Motion
The authored motion is the strike, about 0.7 seconds on `cubic-bezier(.16, 1, .3, 1)`: the match crosses the strip, then the flame flares and settles. It plays only on the box just struck. Sheets and toasts rise 40px in 0.28 seconds, and colour changes take 0.15 seconds; these are plain feedback. The landing page also slides its tray open once on load, in 1.1 seconds. With reduced motion, everything goes straight to its end state.

## Do's and Don'ts

### Do:
- **Do** draw every kind of save with `labelSvg()` and name it with the words in `KINDS`.
- **Do** show used with the burnt match and also in words.
- **Do** edit `apps/engine/public/labels.js` first and copy it to `docs/labels.js` unchanged.
- **Do** use the CSS variables in the app so light and dark mode both work.
- **Do** give any new kind its own ground, second colour and one simple emblem inside the same frame.
- **Do** mark example saves as examples on the landing page.

### Don't:
- **Don't** show used with a tint, a fade, greyscale or a tick.
- **Don't** add shadows, shading or blended gradients.
- **Don't** use Shrikhand in the app.
- **Don't** use the interface's line icons, or emoji, in place of a label.
- **Don't** put label colours on interface parts that are not about a kind of save.
- **Don't** put text from a save inside a label drawing; labels are fixed artwork only.
