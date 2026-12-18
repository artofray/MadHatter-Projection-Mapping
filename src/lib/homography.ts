import { Point2D } from "./mappingTypes";

/**
 * Computes a 3x3 projective homography matrix H mapping the unit square
 * (0,0) -> p0 (TL), (1,0) -> p1 (TR), (1,1) -> p2 (BR), (0,1) -> p3 (BL).
 * Returned as a 9-element row-major Float32Array:
 * [ h0, h1, h2,
 *   h3, h4, h5,
 *   h6, h7, h8 ]
 * such that [X, Y, W]^T = H * [u, v, 1]^T and projected (x, y) = (X/W, Y/W).
 */
export function computeQuadHomography(
  corners: [Point2D, Point2D, Point2D, Point2D],
): Float32Array {
  const [p0, p1, p2, p3] = corners;

  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dx3 = p0.x - p1.x + p2.x - p3.x;

  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const dy3 = p0.y - p1.y + p2.y - p3.y;

  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(det) < 1e-8) {
    // Degenerate quad fallback to affine
    return new Float32Array([
      p1.x - p0.x,
      p3.x - p0.x,
      p0.x,
      p1.y - p0.y,
      p3.y - p0.y,
      p0.y,
      0,
      0,
      1,
    ]);
  }

  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;

  const a = p1.x - p0.x + g * p1.x;
  const b = p3.x - p0.x + h * p3.x;
  const c = p0.x;

  const d = p1.y - p0.y + g * p1.y;
  const e = p3.y - p0.y + h * p3.y;
  const f = p0.y;

  return new Float32Array([a, b, c, d, e, f, g, h, 1]);
}

/**
 * Projects a normalized (u, v) coordinate in [0,1]^2 through homography H.
 * Returns { x, y, w } where screen position is (x/w, y/w).
 */
export function projectPoint(
  H: Float32Array,
  u: number,
  v: number,
): { x: number; y: number; w: number } {
  const X = H[0] * u + H[1] * v + H[2];
  const Y = H[3] * u + H[4] * v + H[5];
  const W = H[6] * u + H[7] * v + H[8];
  const safeW = Math.abs(W) < 1e-6 ? 1e-6 : W;
  return { x: X / safeW, y: Y / safeW, w: safeW };
}

/**
 * Evaluates smooth bilinear interpolation of a (cols x rows) offset grid at (u, v) in [0..1].
 */
export function sampleMeshOffset(
  offsets: Point2D[],
  cols: number,
  rows: number,
  u: number,
  v: number,
): Point2D {
  if (!offsets || offsets.length < cols * rows || cols < 2 || rows < 2) {
    return { x: 0, y: 0 };
  }
  const gx = Math.max(0, Math.min(cols - 1, u * (cols - 1)));
  const gy = Math.max(0, Math.min(rows - 1, v * (rows - 1)));
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(cols - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const tx = gx - x0;
  const ty = gy - y0;

  // Smoothstep for gentle bezier-like surface curvature
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const p00 = offsets[y0 * cols + x0];
  const p10 = offsets[y0 * cols + x1];
  const p01 = offsets[y1 * cols + x0];
  const p11 = offsets[y1 * cols + x1];

  const topX = p00.x + (p10.x - p00.x) * sx;
  const botX = p01.x + (p11.x - p01.x) * sx;
  const topY = p00.y + (p10.y - p00.y) * sx;
  const botY = p01.y + (p11.y - p01.y) * sx;

  return {
    x: topX + (botX - topX) * sy,
    y: topY + (botY - topY) * sy,
  };
}

/**
 * Evaluates the final screen-space (x, y) position of a slice point (u, v),
 * combining exact projective homography and optional curved mesh warp offsets.
 */
export function evalSlicePoint(
  corners: [Point2D, Point2D, Point2D, Point2D],
  u: number,
  v: number,
  meshEnabled: boolean,
  meshCols: number,
  meshRows: number,
  meshOffsets: Point2D[],
): { x: number; y: number; w: number } {
  const H = computeQuadHomography(corners);
  const base = projectPoint(H, u, v);
  if (!meshEnabled) return base;
  const off = sampleMeshOffset(meshOffsets, meshCols, meshRows, u, v);
  return {
    x: base.x + off.x,
    y: base.y + off.y,
    w: base.w,
  };
}

/**
 * Ray-casting point-in-polygon check for interactive hit testing.
 */
export function pointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
