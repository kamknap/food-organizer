import type { RecipeMatch } from '../lib/matching';

/** Pasek: jeden odcinek na każdy potrzebny składnik (zielony: masz, żółty: brakuje). */
export function Coverage({ match }: { match: RecipeMatch }) {
  const total = match.have.length + match.missing.length;
  if (!total) return null;
  return (
    <div className="coverage" aria-label={`Masz ${match.have.length} z ${total} składników`}>
      {match.have.map((_, i) => (
        <i key={'h' + i} className="have" />
      ))}
      {match.missing.map((_, i) => (
        <i key={'m' + i} className="miss" />
      ))}
    </div>
  );
}
