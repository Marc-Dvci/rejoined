// Tratteggio: a loss filled with fine vertical strokes. Close up it is plainly a repair, and from
// afar the strokes blend into the colours around them.

/** A small repeatable random source, so a redraw gives the same strokes. */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GRID = 24;

/**
 * The colours of a picture on a coarse grid.
 *
 * @param {HTMLImageElement} image
 * @returns {Uint8ClampedArray | null}
 */
export function palette(image) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = GRID;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, GRID, GRID);
  try {
    return context.getImageData(0, 0, GRID, GRID).data;
  } catch {
    return null;
  }
}

/**
 * @typedef {{x: number, y: number, w: number, h: number}} Box
 * @param {HTMLCanvasElement} canvas
 * @param {{w: number, h: number}} size in pixels
 * @param {(Box & {lost: boolean, hole?: {w: number, h: number}})[]} regions a hole in the middle stays free for lettering
 * @param {(Box & {colours: Uint8ClampedArray | null})[]} pictures what already hangs, for the colours
 */
export function hatch(canvas, size, regions, pictures) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(size.w * ratio);
  canvas.height = Math.round(size.h * ratio);
  canvas.style.width = `${size.w}px`;
  canvas.style.height = `${size.h}px`;
  const context = canvas.getContext("2d");
  context.scale(ratio, ratio);
  const usable = pictures.filter(({ colours }) => colours);

  /** The colours at the nearest edge of every picture, the closer the stronger. */
  const near = (x, y, random) => {
    const sum = [0, 0, 0];
    let total = 0;
    const spread = () => (random() - 0.5) * 5;
    const cell = (value, start, length) => Math.min(GRID - 1, Math.max(0, Math.round(((value - start) / length) * GRID + spread())));
    for (const { x: left, y: top, w, h, colours } of usable) {
      const px = Math.min(Math.max(x, left), left + w);
      const py = Math.min(Math.max(y, top), top + h);
      const weight = 1 / ((px - x) ** 2 + (py - y) ** 2 + 60) ** 1.5;
      const at = (cell(py, top, h) * GRID + cell(px, left, w)) * 4;
      for (let i = 0; i < 3; i += 1) sum[i] += colours[at + i] * weight;
      total += weight;
    }
    const lift = 1.12 + random() * 0.5;
    const [r, g, b] = sum.map((value) => Math.min(255, Math.round((value / total) * lift + 14)));
    return `rgb(${r} ${g} ${b} / 0.86)`;
  };

  regions.forEach((region, n) => {
    const random = seeded(n * 7919 + Math.round(region.w));
    const coloured = region.lost && usable.length > 0;
    context.lineWidth = coloured ? 1.7 : 1.1;
    context.lineCap = "round";
    const step = coloured ? 3 : 4;
    for (let x = region.x + 1.5; x < region.x + region.w - 0.5; x += step) {
      let y = region.y + random() * 6;
      const hole =
        region.hole && Math.abs(x - region.x - region.w / 2) < region.hole.w / 2 ? region.y + (region.h - region.hole.h) / 2 : Infinity;
      while (y < region.y + region.h) {
        if (y >= hole && y < hole + region.hole.h) y = hole + region.hole.h + random() * 5;
        let end = Math.min(region.y + region.h, y + 16 + random() * 54);
        if (y < hole && end > hole) end = hole - random() * 5;
        context.strokeStyle = coloured ? near(x, (y + end) / 2, random) : `rgb(255 255 255 / ${0.12 + random() * 0.2})`;
        const lean = (random() - 0.5) * 0.9;
        context.beginPath();
        context.moveTo(x + lean, y);
        context.lineTo(x - lean, end);
        context.stroke();
        y = end + 1.5 + random() * 3;
      }
    }
  });
}
