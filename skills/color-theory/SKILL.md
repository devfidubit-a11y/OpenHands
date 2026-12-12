---
name: color-theory
description: 'Apply color theory to product and interface design: hue, chroma, lightness, harmonies, contrast, accessibility and palette structure. Use when choosing, auditing or extending a color system.'
triggers:
- /color-theory
---

# Color Theory

Use this skill when a design decision depends on color relationships, not just individual swatches.

## Work in a perceptual model

- Prefer OKLCH or another perceptually uniform space for new scales. HSL lightness is not visually uniform across hues.
- Keep hue stable while changing lightness. Check for hue drift across a ramp; more than roughly 10° is usually visible.
- Treat chroma as colorfulness independent of lightness. High chroma can clip outside sRGB; check gamut before shipping.
- Preserve an existing hex/RGB token system unless the task includes a color-system migration. Do not introduce a second notation for one isolated change.

## Build a system, not a mood board

1. Define roles first: canvas, surface, raised surface, border, primary text, secondary text, disabled, link, focus, success, warning, danger, info, accent and data series.
2. Choose one primary hue and one accent role. Add neutrals with a slight hue bias if the brand needs warmth or coolness, but keep text neutrals readable.
3. Generate steps with consistent lightness spacing. Check the lightest and darkest steps against the surfaces they will actually use.
4. Set semantic tokens from roles, not from raw hex values. A token must have one meaning.
5. Define light and dark appearances separately. Do not mechanically invert a light palette; retune lightness and chroma, then recheck every foreground/background pair.
6. Test contrast with WCAG and, where the project supports it, APCA. Report the actual pair and measured value.

## Harmonies and emphasis

- Analogous palettes feel coherent; complementary pairs create tension; split-complementary and triadic schemes need one dominant role to avoid visual noise.
- Reserve the strongest chroma and contrast for the primary action and critical state. Several equally loud colors compete and weaken hierarchy.
- Use neutrals for structure and one accent for action. A colored background is not automatically a button.
- Use color plus a second cue (icon, label, border, pattern) for status. Never rely on color alone.

## Review checklist

- Are roles named by purpose instead of appearance?
- Does every text/background pair meet the project's contrast target?
- Is the palette stable across hue and lightness?
- Does dark mode preserve hierarchy rather than just invert it?
- Are focus, hover, pressed, selected, disabled and error states distinguishable?
- Is the result tested on the real screens and content, not only a swatch grid?

Return the palette, token mapping, measured contrast and any unresolved trade-off. Do not claim a contrast pass without the measured pair.
