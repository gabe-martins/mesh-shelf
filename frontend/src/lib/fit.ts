// Does the part's bounding box fit the printer's build volume? Conservative: the real shape may fit where the box does not.
export type Fit = 'fits' | 'reorient' | 'too-big'

const TOLERANCE = 0.01 // mm, absorbs float noise in the mesh

// w×h rectangle inside a W×H one at any angle (Carver, 1957): long parts can go diagonally on the bed.
function rectFits(a: number, b: number, bedA: number, bedB: number) {
  const [w, h] = [Math.max(a, b), Math.min(a, b)]
  const [W, H] = [Math.max(bedA, bedB) + TOLERANCE, Math.min(bedA, bedB) + TOLERANCE]
  if (h > H) return false
  if (w <= W) return true
  return H >= (2 * w * h * W + (w * w - h * h) * Math.sqrt(w * w + h * h - W * W)) / (w * w + h * h)
}

/** `size` is X, Y, Z of the print, in mm. "reorient" = only fits lying on another side. */
export function checkFit([x, y, z]: number[], [bx, by, bz]: number[]): Fit {
  const standing = (a: number, b: number, height: number) => height <= bz + TOLERANCE && rectFits(a, b, bx, by)
  if (standing(x, y, z)) return 'fits'
  return standing(x, z, y) || standing(y, z, x) ? 'reorient' : 'too-big'
}
