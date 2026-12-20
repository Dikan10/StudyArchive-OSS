/**
 * Three phrases that take turns in one line (see `.roll` in globals.css). They share a grid cell so the line never
 * changes height. Purely visual: the heading that contains it carries the full text for assistive technology.
 */
export function RollingPhrase({ phrases }: { phrases: readonly [string, string, string] }) {
  return (
    <span className="roll">
      {phrases.map((phrase) => <span key={phrase} className="roll-item">{phrase}</span>)}
    </span>
  );
}
