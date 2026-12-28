const MODE = /termoobieg|g[óo]r\S*[\s\-–,/+]+(i\s+)?d[óo][łl]|grill/i;
const OVEN = /piekarnik/i;
const BAKE_AT = /(piec|piecz|zapiek)[^.]*\d{3}\s*°|\d{3}\s*°[^.]*(piec|piecz|zapiek)/i;

/** Kroki każą piec, ale nie mówią, czy na termoobiegu, czy góra-dół (starsze zapisane przepisy). */
export function ovenModeMissing(steps: string[]): boolean {
  const text = steps.join(' ');
  return (OVEN.test(text) || BAKE_AT.test(text)) && !MODE.test(text);
}
