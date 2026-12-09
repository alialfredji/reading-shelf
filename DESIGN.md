# Design

Structure and UX rules come from base-design (`~/.agents/skills/base-design`). The look follows aihero.dev, measured 2026-12-09:

- Type: DM Sans for UI, headings and default reading text (headings 700, tracking −0.03em). JetBrains Mono 12px for small labels and meta. Source Serif 4 as the optional reading font.
- Colour, light: page `#f1f2f5`, surface `#fff`, text `#14161a`, body text at 80% opacity, lines at 10%.
- Colour, dark: page `#080808`, surface `#0f0f0e`, text `#f4f3f1`. Primary buttons and links turn gold.
- Gold `#f5c451` means progress and "new". Nothing else.
- Radii: 7px buttons and inputs, 12–14px panels, 20px sheet tops.
- Reading column ~68ch; square list bullets; gold bar on quotes.

Five decisions:

1. Primary screen: Shelf. Reading now on top, then Up next.
2. Primary action: read in the app. Second: Add (centre tab, N on desktop).
3. In sheets: item menu, edit, add, filter, pick, settings.
4. Empty states: nothing in progress, no match ("Clear filters"), no saved copy (open original, try again).
5. Numbers: minutes from the saved text (230 words a minute) or the publisher; progress from scroll position.

Removed as clutter: kind icons on rows, "added by" except Claude, tag lists on rows, always-on filter chips, the big pick card.
