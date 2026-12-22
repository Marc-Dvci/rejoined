// The missing panels, and whether an old panel at home has the size of one.

/** A panel loses or gains this much when it is trimmed or framed, in centimetres. */
export const TRIM_CM = 1.5;
export const TRIM_SHARE = 0.03;

/**
 * Compare a panel with every missing one whose size is known.
 *
 * @param {{height: number, width: number}} panel in centimetres
 * @param {{id: string, title: string, maker: string, gaps: any[]}[]} works
 * @returns {{work: string, title: string, maker: string, gap: any, taller: number, wider: number, fits: boolean}[]} closest first
 */
export function compareWithGaps({ height, width }, works) {
  const all = works.flatMap(({ id, title, maker, gaps }) =>
    gaps
      .filter((gap) => gap.sized)
      .map((gap) => {
        const [taller, wider] = [height - gap.h, width - gap.w].map((value) => Math.round(value * 10) / 10);
        const room = (size) => Math.max(TRIM_CM, TRIM_SHARE * size);
        return { work: id, title, maker, gap, taller, wider, fits: Math.abs(taller) <= room(gap.h) && Math.abs(wider) <= room(gap.w) };
      }),
  );
  const off = ({ taller, wider, gap }) => Math.abs(taller) / gap.h + Math.abs(wider) / gap.w;
  return all.sort((a, b) => off(a) - off(b));
}
