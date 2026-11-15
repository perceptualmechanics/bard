/**
 * Each figure takes the next cast colour token. The tokens are defined per
 * theme in styles.css, measured at 5.25:1 or better against the stage in
 * both, so passing var() references keeps figures legible when the theme
 * changes mid-scene.
 */
const CAST_COLOR_COUNT = 6;

export function castFrom(castNames: Record<string, string>): Record<string, { name: string; color: string }> {
  return Object.fromEntries(
    Object.entries(castNames).map(([key, written], i) => [
      key,
      { name: titleCase(written), color: `var(--cast-${(i % CAST_COLOR_COUNT) + 1})` },
    ]),
  );
}

/**
 * Cues are written in capitals (ANA). The renderer shows names in capitals
 * anyway, but it also announces lines as "Ana: …", and screen readers can
 * spell out an all-caps word letter by letter.
 */
function titleCase(name: string): string {
  return name.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, m => m.toUpperCase());
}
