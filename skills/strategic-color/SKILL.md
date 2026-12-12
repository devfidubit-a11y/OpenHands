---
name: strategic-color
description: 'Turn brand and product strategy into a governed color system: semantic roles, hierarchy, conversion emphasis, accessibility and design-system tokens. Use when color must support positioning and decisions, not only aesthetics.'
triggers:
- /strategic-color
---

# Strategic Color

Color is a decision system. Start with the job the interface must do, then choose color.

## Strategy before swatches

1. State the product promise and the one action or message that matters most on each screen.
2. Map color roles to that hierarchy: what is primary, what is supporting, what is neutral structure and what is a state signal.
3. Decide the brand's color posture: calm vs energetic, premium vs approachable, technical vs human. Tie each choice to evidence from the product or audience.
4. Keep functional colors stable across the product: focus, link, success, warning, danger, disabled. Brand expression belongs mainly in primary/accent and surface treatment.

## Build the token system

- Define primitive scales first, then semantic tokens, then component tokens.
- One token, one meaning. Do not reuse a border token as text or an error token as decoration.
- Expose light, dark and high-contrast appearances. Verify every pair in each appearance.
- Reserve the highest contrast and chroma for the primary action and the most important state on the screen.
- Keep the number of loud colors low. If everything is emphasized, nothing is.

## Conversion and trust

- Use color to make the next step obvious, not to manufacture urgency.
- Do not use red for a positive primary action or green for a destructive one.
- Test CTA contrast, focus visibility, disabled differentiation and error recovery.
- Measure with real flows where possible. Do not claim a conversion lift from color alone without a controlled test.

## Governance

- Document tokens, roles, appearance variants and usage examples.
- Provide migration notes when replacing a palette.
- Review new components against the token system, not against a screenshot.
- Return the strategy, token map, contrast evidence, trade-offs and the checks not run.
