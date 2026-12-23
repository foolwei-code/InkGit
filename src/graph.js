// 提交图谱布局：为每个提交分配泳道，并生成每行需要绘制的线段
export const LANE_COLORS = [
  '#3d8bfd', '#e5534b', '#57ab5a', '#d29922', '#a371f7', '#39c5cf', '#f778ba', '#e0823d', '#8ddb8c', '#96d0ff',
];
export const laneColor = (i) => LANE_COLORS[i % LANE_COLORS.length];

export function computeGraph(commits) {
  const lanes = []; // 每条泳道当前“等待”的提交哈希
  const laneColors = [];
  let nextColor = 0;
  let maxLanes = 1;
  const visible = new Set(commits.map((c) => c.hash));
  const rows = [];

  for (const c of commits) {
    let col = lanes.indexOf(c.hash);
    if (col === -1) {
      col = lanes.indexOf(null);
      if (col === -1) { col = lanes.length; lanes.push(null); }
      laneColors[col] = nextColor++;
    }
    const before = lanes.slice();
    const beforeColors = laneColors.slice();
    const myColor = laneColors[col];
    const segs = [];

    // 上半部分：所有进入本行的泳道
    before.forEach((h, i) => {
      if (h == null) return;
      segs.push({ x1: i, y1: 0, x2: h === c.hash ? col : i, y2: 0.5, c: beforeColors[i] });
    });
    // 汇入本提交的泳道全部释放
    before.forEach((h, i) => { if (h === c.hash) lanes[i] = null; });

    // 下半部分：本提交到父提交
    const parents = c.parents.filter((p) => visible.has(p));
    parents.forEach((p, k) => {
      let idx = lanes.indexOf(p);
      if (idx === -1) {
        if (k === 0 && lanes[col] == null) idx = col;
        else {
          idx = lanes.indexOf(null);
          if (idx === -1) { idx = lanes.length; lanes.push(null); }
        }
        lanes[idx] = p;
        laneColors[idx] = k === 0 ? myColor : nextColor++;
      }
      segs.push({ x1: col, y1: 0.5, x2: idx, y2: 1, c: laneColors[idx] });
    });
    // 直通的泳道
    lanes.forEach((h, i) => {
      if (h != null && before[i] === h) segs.push({ x1: i, y1: 0.5, x2: i, y2: 1, c: laneColors[i] });
    });

    while (lanes.length && lanes[lanes.length - 1] == null) lanes.pop();
    maxLanes = Math.max(maxLanes, before.length, lanes.length, col + 1);
    rows.push({ col, color: myColor, segs });
  }
  return { rows, maxLanes };
}
