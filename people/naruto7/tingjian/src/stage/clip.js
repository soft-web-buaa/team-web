// 盘心标签装得下（2026-11-30 组长：西北角还是有点出去，沿着圆裁掉直角，改成曲线角，不动建筑）。
// 校界和地块伸出 CLIP_R 的那一截沿圆弧裁掉：只有西北角一处（校界那个角 692 米、XY-09 地块 689 米；楼最远 646 米，不受影响），
// 伸到弧外的树拿掉。螺钿的连珠在 663 米、弦纹 670 米（inlay.js），裁到 654 米，地块边和连珠之间还留 8 米漆底。
// campus-xy.json 的坐标是分米。stage.init 里改一次，后面的底座、校界金线、螺钿、声场用的都是裁过的
export const CLIP_R = 654;

/** 一圈多边形（[x0, y0, x1, y1, …]）裁到半径 R 以内，伸出去那一截换成沿圆的弧（每 0.5° 一个点） */
function clipRing(r, R) {
  const n = r.length / 2, inside = (i) => Math.hypot(r[2 * (i % n)], r[2 * (i % n) + 1]) <= R;
  const k0 = [...Array(n).keys()].find(inside);
  if (k0 == null || [...Array(n).keys()].every(inside)) return r;
  // 边 i → i+1 和圆的交点：出圆取大的根，进圆取小的根
  const cross = (i, out) => {
    const ax = r[2 * (i % n)], ay = r[2 * (i % n) + 1], dx = r[2 * ((i + 1) % n)] - ax, dy = r[2 * ((i + 1) % n) + 1] - ay;
    const a = dx * dx + dy * dy, b = 2 * (ax * dx + ay * dy), c = ax * ax + ay * ay - R * R, s = Math.sqrt(Math.max(0, b * b - 4 * a * c));
    const t = (-b + (out ? s : -s)) / (2 * a);
    return [ax + dx * t, ay + dy * t];
  };
  const res = [];
  let exitA = 0;
  for (let i = k0; i < k0 + n; i++) {
    const a = inside(i), b = inside(i + 1);
    if (a) res.push(r[2 * (i % n)], r[2 * (i % n) + 1]);
    if (a && !b) { const p = cross(i, true); res.push(...p); exitA = Math.atan2(p[1], p[0]); }
    if (!a && b) {
      const p = cross(i, false), a1 = Math.atan2(p[1], p[0]);
      let d = a1 - exitA; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
      const m = Math.ceil(Math.abs(d) / (Math.PI / 360));
      for (let j = 1; j < m; j++) res.push(Math.cos(exitA + (d * j) / m) * R, Math.sin(exitA + (d * j) / m) * R);
      res.push(...p);
    }
  }
  return res;
}

export function fitPlate(campus, R = CLIP_R * 10) {
  campus.campus = campus.campus.map((r) => clipRing(r, R));
  for (const z of campus.zones) {
    for (const t of z.tiles) t.r = t.r.map((r) => clipRing(r, R));
    // 树是 [x, y, 冠径] 一组
    if (z.trees) { const k = []; for (let i = 0; i < z.trees.length; i += 3) if (Math.hypot(z.trees[i], z.trees[i + 1]) + z.trees[i + 2] / 2 < R - 10) k.push(z.trees[i], z.trees[i + 1], z.trees[i + 2]); z.trees = k; }
  }
  return campus;
}
