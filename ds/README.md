# MediGate

MediGate Technologies Inc builds smart parking for hospitals and care facilities in Canada. The brand promise is in the tagline: **Smart Parking. Better Care.** Patients and visitors arrive stressed and in a hurry, so the product has to be calm, clear and quick: get them through the gate and to the right door.

This system was built from the MediGate logo. Colours are sampled from it; neutrals, state tints and the dark theme are derived from those samples; fonts are close Google matches for the wordmark (see Typography).

## Content fundamentals

- **Plain and calm.** Short sentences, everyday words. "Scan your ticket at the gate", not "Initiate ticket validation".
- **Lead with what to do next.** Directions, times and costs come first: "Level 2 — 42 free", "First 20 minutes free".
- **Reassure, don't alarm.** A full lot gets an alternative in the same breath: "Full. Try Lot C, 2 min walk."
- **Canadian English.** licence, centre, colour; dates as 30 Nov 2026; prices as $4.50.
- **Sentence case** for headings and buttons. No exclamation marks, no emoji, no jokes about illness.
- The tagline is always written exactly: *Smart Parking. Better Care.* (title case, two full stops).

## Visual foundations

**Colour.** Navy and blue carry the brand. `ink` / `navy` (#002147) is the wordmark navy; `brand-blue` (#0069b7) is the bright blue of the "M" and the medical cross and is the colour of primary actions and links. `maple` (#f4020e) is the maple-leaf red: a small Canadian accent, never a large fill and never body text. `go` (#28cb2f) is the gate-barrier light: status dots only, with `go-ink` for "available" text. `stop-ink` is the red for "full" and errors.

- Pages sit on `surface`; cards and inputs on `surface-raised`; selected and info areas on `surface-tint`.
- Text is `ink`; secondary text is `ink-muted`. Text on brand-blue is `on-brand`; text on navy is `on-navy`.
- Status always pairs colour with a word: available (`go-soft` + `go-ink`), full (`stop-soft` + `stop-ink`), reserved (`surface-tint` + `brand-blue`).
- Every text token passes WCAG AA (4.5:1) on the surfaces its note names, in both themes. Two source colours fail and are kept for reference only: `maple` on white (4.3:1) and the logo's tagline grey `slate-source` (4.49:1).

**Dark theme.** Built from the navy: `surface` #001833, `surface-raised` #0a2a52. Blue, green and red lighten to stay legible. The current logo has a white background and can't be used in dark mode until a reversed version exists.

**Type.** Montserrat (`display`, 700–800) for headlines, echoing the heavy geometric wordmark; Inter (`sans`) for everything else. The `tagline` style is Inter italic, medium, letter-spaced, like the line under the logo. Body text is 16px; inputs never go below 16px.

**Shape and depth.** Soft, friendly corners: `radius-md` (10px) on buttons and inputs, `radius-lg` (16px) on cards, `radius-pill` on status chips. Depth is light: `shadow-sm` on cards, `shadow-md` on menus. Borders are `line`; control borders are `line-strong`.

**Spacing.** A 4px grid: `space-1` 4 · `space-2` 8 · `space-3` 12 · `space-4` 16 · `space-6` 24 · `space-8` 32 · `space-12` 48.

**Focus.** Every interactive element shows a 2px `focus-ring` outline with a 2px offset.

**Avoid.** Gradients (the logo's swoosh gradient is part of the artwork, not a UI style), purple, coloured side-borders on cards, red used for anything that isn't an error, full lot or the maple leaf.

## Iconography and imagery

There is no icon set yet. Until one is chosen, use a simple rounded-stroke set (2px stroke, rounded caps) in `ink` or `brand-blue`, at 20 or 24px. The logo's own motifs (gate barrier, car, parking "P" ticket, medical cross, maple leaf) are the subjects icons should cover first. Photography, if used, shows real hospital entrances and wayfinding; no stock smiling-doctor shots.

## Logo

See the Logos asset group. Full-colour on white only for now; vector, transparent, reversed and icon-only versions are still needed.

## Components

`window.MediGate` (`components/bundle.js`, React 18): **Button**, **TextField**, **StatusChip**, **Card**. Load `tokens.css`, then `components/bundle.css` (which also loads Inter and Montserrat from Google Fonts), then React, then the bundle.

## Open questions

- Are Montserrat and Inter acceptable, or does the brand have licensed fonts?
- Is there a vector logo and a reversed (white) version?
- Should "limited availability" (a few spaces left) get its own status colour? None exists in the logo, so it isn't defined yet.
