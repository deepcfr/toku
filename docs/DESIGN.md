# Toku Design System (`DESIGN.md`)

Visual specification, layout geometry, typography, motion, and copywriting rules for `toku` (`trytoku.xyz`).

---

## 1. Visual Direction & Palette

- **Aesthetic:** Light-mode-only editorial / developer-tool CAD canvas (`gofunc.xyz`-inspired framed white canvas with Swiss technical grid divisions and monoline schematics). Never add dark/ember themes, colorful background gradients, glassmorphism, or heavy drop shadows.
- **Color Palette (Tailwind Zinc Monochrome):**
  - Page Canvas: `#ffffff`
  - Primary Ink: `#09090b` (`zinc-950`)
  - Secondary Copy: `zinc-500` / `zinc-600`
  - Subtle Surfaces: `zinc-50` / `zinc-100`
  - Structural Hairlines: `0.5px` `zinc-300/50` and `1px` `zinc-200`
  - Primary Action Accent: `#2563eb` (`blue-600`) and `#3074fe` for active highlights, selection frames, and primary CTAs (`[--raise-bg:var(--color-blue-600)]`)
  - Secondary CTAs: Tactile raised white outline (`t-raise-outline`)
  - Presence & Status Shapes ([pastel-icons.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/ui/pastel-icons.tsx) + [status-dot.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/ui/status-dot.tsx)): Bordered pastel geometric micro-shapes (`online` lime circle, `offline` silver diamond, `ghost` charcoal circle, `relay` blue circle, `timed` orange triangle, `blocked` rose hexagon) and duotone pastel icons (`PastelPlaneIcon`, `PastelBoltIcon`, `PastelMailboxIcon`, `PastelMegaphoneIcon`, `PastelShieldIcon`, `PastelKeyIcon`, `PastelLockIcon`, `PastelClockIcon`, `PastelWarningTriangleIcon`) used across light surfaces on `/` and workspace routes (`/dashboard`, `/lobby`, `/ask/:handle`, `/dm`, `/room`)
  - Destructive Accent: Red (`red-600`) reserved strictly for irreversible actions (`Purge`, burning timers, room wipes)

---

## 2. Typography

- **`Inter` (`font-sans`):** All UI labels, headlines, body copy, chips, links, buttons, route/URL pills, and UI micro-labels. Never render lowercase prose or UI phrases in monospace.
- **`IBM Plex Mono` (`font-mono font-medium tracking-tight` / `tracking-tighter`):** Used for technical hashes, key fingerprints, wire specs, and telemetry (`font-medium` minimum with tight or tighter letter-spacing; never loose `tracking-[...]`; `tabular-nums` for countdowns/timers).
- **`Departure Mono` (`font-departure tracking-tight uppercase`):** Used for geometric brand wordmarks (`trytoku.xyz`), uppercase section eyebrows (`02 / 1:1 Direct Messages`), badges (`@handle`, `Sealed X25519`), pairing codes, and single-line `Safety Code` readouts.

---

## 3. Structural Grid & Schematic Primitives

- **Page Column:** Landing page `/` uses a centered framed column (`minmax(0, 48rem)` in [SiteLayout.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/layout/SiteLayout.tsx)); internal workspace pages (`/dashboard`, `/lobby`, `/ask/:handle`) expand via `wide` (`minmax(0, 68rem)`), flanked by `1.5rem` diagonal `10px` pinstripe gutters and `9x9` `+` intersection markers ([GridCrosses.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/layout/GridCrosses.tsx)).
- **Peer Avatars:** Peer list rows and `/ask/:handle` headers render deterministic DiceBear `jonna-kids` SVGs ([key-identicon.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/ui/key-identicon.tsx)); the dashboard identity header omits any avatar icon before the user's key or `@handle`.
- **Isometric CAD Mechanics:** `45deg / 30deg` projection helpers in [iso-kit.ts](file:///Users/deep/Dev/toku/apps/web/src/components/iso/iso-kit.ts), crisp `1px` vector lines, subtle directional shading, single `blue-600` active highlights, and `IntersectionObserver`-gated animation loops.
- **`CornerFrame` (`xs | sm | md`, `solid | dashed`):** Selection boxes with corner anchor squares in [corner-frame.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/ui/corner-frame.tsx), including Hero's single-cursor mount trace (`animate`).
- **Architectural Schematic Wells:** Sharp corners (`rounded-none`), `12px` low-opacity dot grid ([schematic-well.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/ui/schematic-well.tsx)), `6x6` hollow corner outline squares, Bayer ordered-dither dissolve overlays ([dm-iso.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/direct-messages/dm-iso.tsx)), and delicate `1px` geometric sigils ([Schematics.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/channel-modes/Schematics.tsx)).
- **Border Semantics:** Solid hairline borders denote verified/locked client state or exported PNG cards; dashed hairline borders denote transient, unrevealed, open-seat, or sealed-relay states.

---

## 4. Motion, Copy & Accessibility Rules

- **Motion:** Calm chronologically sequenced loops (`~4s` to `5.2s`) plus crisp `150ms` to `200ms` tactile interaction curves. **Never pause hero or card ambient animations on hover** (mobile touch traps hover state). Disable ambient loops cleanly under `prefers-reduced-motion: reduce`.
- **Tab Stages:** Equalize container height across interactive tab switches (`Direct Link` | `Random 1:1` | `Open Pool` share `h-[138px]`) so toggling modes causes zero vertical page shift.
- **Copy & Tone:** Keep copy concise, direct, and grounded in relatable names (`Snigdha`, `Vutu`, `Deep`, `Manish`) rather than artificial placeholders. **Never use em-dashes** in UI copy or docs. Never claim "unbreakable" or "military grade", and attach `TODO` comments to unverified security claims.
- **Accessibility:** Semantic landmarks, visible focus rings, AA contrast, decorative SVGs marked `aria-hidden="true"`, keyboard-accessible controls.
