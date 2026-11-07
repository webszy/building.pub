---
name: Maker Atelier
colors:
  surface: '#fbf8fc'
  surface-dim: '#dcd9dd'
  surface-bright: '#fbf8fc'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f6f2f7'
  surface-container: '#f0edf1'
  surface-container-high: '#eae7eb'
  surface-container-highest: '#e4e1e6'
  on-surface: '#1b1b1e'
  on-surface-variant: '#584237'
  inverse-surface: '#303033'
  inverse-on-surface: '#f3f0f4'
  outline: '#8c7164'
  outline-variant: '#e0c0b1'
  surface-tint: '#9d4300'
  primary: '#9d4300'
  on-primary: '#ffffff'
  primary-container: '#f97316'
  on-primary-container: '#582200'
  inverse-primary: '#ffb690'
  secondary: '#4b41e1'
  on-secondary: '#ffffff'
  secondary-container: '#645efb'
  on-secondary-container: '#fffbff'
  tertiary: '#006398'
  on-tertiary: '#ffffff'
  tertiary-container: '#00a2f4'
  on-tertiary-container: '#003554'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffdbca'
  primary-fixed-dim: '#ffb690'
  on-primary-fixed: '#341100'
  on-primary-fixed-variant: '#783200'
  secondary-fixed: '#e2dfff'
  secondary-fixed-dim: '#c3c0ff'
  on-secondary-fixed: '#0f0069'
  on-secondary-fixed-variant: '#3323cc'
  tertiary-fixed: '#cde5ff'
  tertiary-fixed-dim: '#93ccff'
  on-tertiary-fixed: '#001d32'
  on-tertiary-fixed-variant: '#004b74'
  background: '#fbf8fc'
  on-background: '#1b1b1e'
  surface-variant: '#e4e1e6'
  surface-canvas: '#FAFAFA'
  surface-card: '#FFFFFF'
  border-subtle: '#E4E4E7'
  border-muted: '#F4F4F5'
  text-muted: '#71717A'
  accent-warm-deep: '#C2410C'
  accent-slate-soft: '#F1F5F9'
typography:
  display-hero:
    fontFamily: Plus Jakarta Sans
    fontSize: 48px
    fontWeight: '700'
    lineHeight: 56px
    letterSpacing: -0.03em
  display-hero-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 34px
    fontWeight: '700'
    lineHeight: 42px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 26px
    fontWeight: '600'
    lineHeight: 34px
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 30px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 26px
    letterSpacing: -0.005em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.03em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-sm: 1rem
  margin: 2rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system embodies a modern, human-centric discovery ecosystem built specifically for independent builders, solopreneurs, and craft-driven creators. The brand identity balances editorial clarity with workshop warmth—avoiding clinical corporate tropes in favor of an approachable, tactile, and high-agency maker atmosphere.

The overarching aesthetic blends **warm minimalism** with a **curated editorial grid**. The UI projects transparency, curiosity, and high craft quality. Interfaces prioritize calm reading environments, generous structural breathing room, and structured showcase architecture (such as modular Bento showcase cards) that let community projects and maker stories command the spotlight.

## Colors

The palette establishes an authentic, warm-tinted working canvas. The default presentation is strictly light-mode first, anchored by neutral-zinc tones and crisp paper whites:

- **Primary (`#F97316`)**: An energizing, sun-warmed amber-orange symbolizing shipping momentum, maker passion, and live updates. Used purposefully for prime calls-to-action, key badges, and live product badges.
- **Secondary (`#4F46E5`)**: A precise, intellectual indigo used for technical artifacts, dev tags, architectural milestones, and interactive verification marks.
- **Neutral (`#18181B`)**: A deep zinc-black serving as high-contrast body ink, assertive display headers, and grounded primary buttons.
- **Surface Canvas (`#FAFAFA`) & Surface Card (`#FFFFFF`)**: Base layers providing clean contrast separation across nested Bento layouts without heavy borders.
- **Border Subtlety (`#E4E4E7`)**: Hairline dividers that structure modular grids without visual clutter.

## Typography

The typographic system pairs the structural warmth and rounded geometry of **Plus Jakarta Sans** for headlines with the utilitarian, highly legible clarity of **Inter** for running editorial text, metric telemetry, and tags.

- **Headlines & Titles**: Emphasize optical tracking adjustments (slight negative letter-spacing) to produce a tightly typeset, contemporary magazine finish.
- **Body & Editorial**: Kept at standard tracking with generous line-height ratios (1.55–1.62) to maximize reading ease across long builder dispatches, logs, and interview vignettes.
- **Labels & Badges**: Set in semi-bold weights with slight positive tracking to ensure rapid skimming in dense metadata clusters.

## Layout & Spacing

Layouts adhere to an adaptable 12-column responsive grid framed by safe structural margins.

- **Desktop (1024px+)**: 12 columns with 24px (`1.5rem`) gutters and a max-width container capped at 1280px. Allows flexible Bento configurations (span-4, span-8, span-6, span-12).
- **Tablet (768px - 1023px)**: 8 columns with 16px (`1rem`) gutters and 24px canvas margins.
- **Mobile (<768px)**: 4 columns with 16px gutters and 16px (`margin-mobile`) horizontal canvas gutters. Multi-column Bento cards stack into a clean vertical rhythm.

Vertical rhythm relies on the 4px baseline matrix, using `space-md` for standard component internals and `space-xl` for section separation.

## Elevation & Depth

Depth in this system avoids heavy, artificial dropshadows in favor of **tonal layering and ambient feathering**:

- **Level 0 (Canvas Surface)**: `#FAFAFA`, non-elevated flat baseline.
- **Level 1 (Card & Modular Bento)**: `#FFFFFF` paired with a crisp 1px perimeter border (`#E4E4E7`) and an ambient, low-contrast diffuse shadow: `0 1px 3px 0 rgba(24, 24, 27, 0.04), 0 1px 2px -1px rgba(24, 24, 27, 0.04)`.
- **Level 2 (Hover / Floating Cards)**: Lifted state featuring subtle translation (`translateY(-2px)`) supported by `0 10px 25px -5px rgba(24, 24, 27, 0.06), 0 8px 10px -6px rgba(24, 24, 27, 0.04)`.
- **Level 3 (Overlays & Menus)**: `#FFFFFF` backed by `0 20px 30px -10px rgba(24, 24, 27, 0.08)` and subtle backdrop blur when layering over complex canvas elements.

## Shapes

The design system embraces a **Rounded (Level 2)** shape vocabulary, establishing soft, approachable boundaries that feel tactile and human without lapsing into toy-like hyper-pill geometry.

- **Base Components**: Standard inputs, buttons, and badges utilize an 8px (`0.5rem`) corner radius.
- **Containers & Bento Cards**: Utilize `rounded-lg` (16px / `1rem`) to provide generous framing for embedded screenshots, avatars, and project milestones.
- **Modals & Master Showcases**: Utilize `rounded-xl` (24px / `1.5rem`) for broad exterior envelopes.

## Components

### Buttons
- **Primary**: Solid `#18181B` fill with `#FFFFFF` text. On hover, transitions to a soft deep slate `#27272A`. Height 40px, padding `0 16px`, corner radius 8px, font weight 600.
- **Accent (Ship / Launch Action)**: Solid warm amber `#F97316` fill, `#FFFFFF` text. Hover state brightens slightly with an ambient amber glow (`box-shadow: 0 4px 14px rgba(249, 115, 22, 0.25)`).
- **Secondary / Outline**: `#FFFFFF` background with 1px `#E4E4E7` border and `#18181B` text. On hover, background shifts to `#F4F4F5`.

### Bento Builder Cards
Modular story containers featuring:
- Background `#FFFFFF`, 1px hairline border in `#E4E4E7`, radius 16px.
- Internal padding using `space-lg` (24px).
- Upper metadata track: Displays maker avatar (36px circle), handle, and a time-since-shipped indicator.
- Core content area: Prominent headline, optional interactive media slot, and live metrics badge.
- Interactive hover transitions with soft elevation lift and subtle border tinting towards `#D4D4D8`.

### Chips & Metadata Tags
- **Category / Stack Tags**: Subtle `#F4F4F5` fill, `#71717A` label, 6px corner radius, padding `4px 8px`.
- **Active Community Badges**: `#FFF7ED` fill with `#C2410C` text (Amber accent variant) or `#EEF2FF` fill with `#4F46E5` text (Indigo tech variant).

### Input Fields & Controls
- **Inputs**: Flat white interior, 1px `#E4E4E7` perimeter, 8px radius, height 40px, font size 14px. Focus state applies an active ring: `outline: 2px solid #18181B` with 2px offset.
- **Checkboxes & Radios**: 16px dimension, 4px radius for checkboxes, full circle for radios. Active state fills with `#18181B` containing a crisp white tick mark.

### Community Metrics & Leaderboard Lists
- Flush horizontal rows divided by 1px `#F4F4F5` horizontal separators.
- Hover state highlights the entire row with `#FAFAFA` and a smooth 150ms ease transition.