type P = [number, number];

const DEG = Math.PI / 180;
const at = (a: number, r = 1): P => [r * Math.cos(a * DEG), r * Math.sin(a * DEG)];

/**
 * The heartagram: a pentagram on its head whose two upper points are round, so
 * there's a heart in it. One line without lifting the finger, from the bottom
 * point back to it, and a circle around. In a unit circle, y goes up.
 */
export function heartagram(lobe = 0.31): { heart: P[]; circle: P[] } {
  // each lobe touches the circle and the two lines it joins: one through the notch to the far point, one to the bottom
  const turn = Math.acos((lobe - Math.sin(18 * DEG)) / (1 - lobe)) / DEG - 54;
  const c = at(turn, 1 - lobe);
  const far = Math.hypot(c[0], c[1] + 1);
  const side = Math.atan2(c[1] + 1, c[0]) / DEG - Math.asin(lobe / far) / DEG; // how steep the heart's side is
  const right: P[] = [];
  for (let a = 126; a >= side - 90; a -= 4) right.push([c[0] + lobe * Math.cos(a * DEG), c[1] + lobe * Math.sin(a * DEG)]);
  const left = right.map(([x, y]): P => [-x, y]).reverse();
  const bottom: P = [0, -1];
  const heart = even([bottom, ...left, at(-18), at(198), ...right, bottom], 0.02);
  const circle = Array.from({ length: 181 }, (_, i) => at(90 - i * 2));
  return { heart, circle };
}

/** The same line with a point every `step`. */
function even(line: P[], step: number): P[] {
  const out: P[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}
