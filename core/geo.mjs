// How far apart the pieces hang.

const RAD = Math.PI / 180;

/**
 * Great-circle distance in kilometres.
 *
 * @param {[number, number]} a latitude, longitude
 * @param {[number, number]} b
 */
export function kilometres(a, b) {
  const [p, q] = [a[0] * RAD, b[0] * RAD];
  const h = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * The widest distance between any two places, rounded to a number people can hold.
 *
 * @param {[number, number][]} places
 */
export function apart(places) {
  let most = 0;
  places.forEach((a, i) => places.slice(i + 1).forEach((b) => (most = Math.max(most, kilometres(a, b)))));
  const step = most >= 1000 ? 100 : most >= 100 ? 10 : 1;
  return Math.round(most / step) * step;
}
