/**
 * graph.js – MathVerse Rendering Engine
 * All canvas drawing logic: grid, axes, equations, table points, crosshair
 */

const THEMES = {
  default: {
    bg: '#ffffff',
    gridMajor: 'rgba(0,0,0,0.08)',
    gridMinor: 'rgba(0,0,0,0.03)',
    axis: '#1a1a2e',
    axisW: 2,
    tick: '#94a3b8',
    label: '#64748b',
    crosshair: 'rgba(40,40,80,0.5)',
    crosshairDot: '#e8450a',
    axisLabel: '#334155',
  },
  neon: {
    bg: '#07071a',
    gridMajor: 'rgba(0,220,130,0.15)',
    gridMinor: 'rgba(0,220,130,0.06)',
    axis: '#00e696',
    axisW: 1.5,
    tick: '#00b87a',
    label: '#00c888',
    crosshair: 'rgba(0,230,150,0.6)',
    crosshairDot: '#00ffa0',
    axisLabel: '#00e696',
  },
  pastel: {
    bg: '#fef6ff',
    gridMajor: 'rgba(180,120,220,0.22)',
    gridMinor: 'rgba(200,150,240,0.09)',
    axis: '#8060a0',
    axisW: 1.5,
    tick: '#b090d0',
    label: '#a070c0',
    crosshair: 'rgba(140,80,200,0.45)',
    crosshairDot: '#c060e0',
    axisLabel: '#7040a0',
  },
  classic: {
    bg: '#f5f0e8',
    gridMajor: 'rgba(100,85,60,0.25)',
    gridMinor: 'rgba(130,110,80,0.10)',
    axis: '#3a3020',
    axisW: 1.5,
    tick: '#9a8060',
    label: '#9a8060',
    crosshair: 'rgba(80,65,40,0.5)',
    crosshairDot: '#c07030',
    axisLabel: '#5a4a30',
  },
};

// Coordinate transforms
const toCV = {
  x: (mx, vp, W) => (mx - vp.xMin) / (vp.xMax - vp.xMin) * W,
  y: (my, vp, H) => H - (my - vp.yMin) / (vp.yMax - vp.yMin) * H,
};

const toMth = {
  x: (cx, vp, W) => vp.xMin + (cx / W) * (vp.xMax - vp.xMin),
  y: (cy, vp, H) => vp.yMin + ((H - cy) / H) * (vp.yMax - vp.yMin),
};

function niceStep(range) {
  const raw = range / 9;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.abs(raw) || 1)));
  const n = raw / mag;
  return n < 1.5 ? mag : n < 3.5 ? 2 * mag : n < 7.5 ? 5 * mag : 10 * mag;
}

function fmtN(n) {
  if (Math.abs(n) < 1e-10) return '0';
  if (Number.isInteger(n)) return String(n);
  return parseFloat(n.toPrecision(4)).toString();
}

function setLineStyle(ctx, style, width) {
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (style === 'dashed') ctx.setLineDash([10, 6]);
  else if (style === 'dotted') ctx.setLineDash([2, 6]);
  else ctx.setLineDash([]);
}

// ── Sub-renderers ──────────────────────────────────────────────

function drawFn(ctx, expr, vp, W, H) {
  const steps = Math.ceil(W * 2.5);
  let pen = false, prevY = null;
  const yRange = vp.yMax - vp.yMin;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const x = vp.xMin + (i / steps) * (vp.xMax - vp.xMin);
    const y = MathParser.evalAt(expr, x);
    if (!isFinite(y) || isNaN(y)) { pen = false; prevY = null; continue; }
    if (prevY !== null && Math.abs(y - prevY) > yRange * 1.8) { pen = false; }
    prevY = y;
    const cx = toCV.x(x, vp, W);
    const cy = toCV.y(y, vp, H);
    if (pen) ctx.lineTo(cx, cy);
    else { ctx.moveTo(cx, cy); pen = true; }
  }
  ctx.stroke();
}

function drawVert(ctx, xVal, vp, W, H) {
  const cx = toCV.x(xVal, vp, W);
  ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();
}

function drawHoriz(ctx, yVal, vp, W, H) {
  const cy = toCV.y(yVal, vp, H);
  ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.stroke();
}

function drawImplicit(ctx, lhsExpr, rhsExpr, vp, W, H) {
  const RES = 220;
  const dx = (vp.xMax - vp.xMin) / RES;
  const dy = (vp.yMax - vp.yMin) / RES;
  const g = [];
  for (let j = 0; j <= RES; j++) {
    g[j] = [];
    const y = vp.yMin + j * dy;
    for (let i = 0; i <= RES; i++) {
      const x = vp.xMin + i * dx;
      g[j][i] = MathParser.evalAt(lhsExpr, x, y) - MathParser.evalAt(rhsExpr, x, y);
    }
  }
  ctx.beginPath();
  for (let j = 0; j < RES; j++) {
    for (let i = 0; i < RES; i++) {
      const v00 = g[j][i], v10 = g[j][i + 1], v01 = g[j + 1][i], v11 = g[j + 1][i + 1];
      if ([v00, v10, v01, v11].some(v => !isFinite(v))) continue;
      const x0 = vp.xMin + i * dx, x1 = x0 + dx;
      const y0 = vp.yMin + j * dy, y1 = y0 + dy;
      const pts = [];
      if (v00 * v10 < 0) { const t = v00 / (v00 - v10); pts.push([x0 + t * dx, y0]); }
      if (v10 * v11 < 0) { const t = v10 / (v10 - v11); pts.push([x1, y0 + t * dy]); }
      if (v01 * v11 < 0) { const t = v01 / (v01 - v11); pts.push([x0 + t * dx, y1]); }
      if (v00 * v01 < 0) { const t = v00 / (v00 - v01); pts.push([x0, y0 + t * dy]); }
      if (pts.length >= 2) {
        ctx.moveTo(toCV.x(pts[0][0], vp, W), toCV.y(pts[0][1], vp, H));
        ctx.lineTo(toCV.x(pts[1][0], vp, W), toCV.y(pts[1][1], vp, H));
      }
    }
  }
  ctx.stroke();
}

// ── Main render function ───────────────────────────────────────

function renderGraph(canvas, state) {
  const { eqs, vp, theme, hover, showGrid, tableData, tableConnect, showMarkers, axisScale, is3D } = state;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  if (!W || !H) return;

  const T = THEMES[theme] || THEMES.default;

  // Background
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);

  if (is3D) {
    render3DGraph(ctx, eqs, vp, T, W, H);
    return;
  }

  const sX = niceStep(vp.xMax - vp.xMin);
  const sY = niceStep(vp.yMax - vp.yMin);

  // ── Grid ──
  if (showGrid) {
    const minSX = sX / 5, minSY = sY / 5;
    ctx.strokeStyle = T.gridMinor; ctx.lineWidth = 0.5; ctx.setLineDash([]);
    let gx = Math.floor(vp.xMin / minSX) * minSX;
    for (; gx <= vp.xMax + minSX; gx += minSX) {
      const cx = toCV.x(gx, vp, W);
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();
    }
    let gy = Math.floor(vp.yMin / minSY) * minSY;
    for (; gy <= vp.yMax + minSY; gy += minSY) {
      const cy = toCV.y(gy, vp, H);
      ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.stroke();
    }
    ctx.strokeStyle = T.gridMajor; ctx.lineWidth = 1;
    gx = Math.floor(vp.xMin / sX) * sX;
    for (; gx <= vp.xMax + sX; gx += sX) {
      const cx = toCV.x(gx, vp, W);
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();
    }
    gy = Math.floor(vp.yMin / sY) * sY;
    for (; gy <= vp.yMax + sY; gy += sY) {
      const cy = toCV.y(gy, vp, H);
      ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.stroke();
    }
  }

  // ── Axes ──
  const ox = toCV.x(0, vp, W);
  const oy = toCV.y(0, vp, H);
  ctx.strokeStyle = T.axis; ctx.lineWidth = T.axisW; ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(0, oy); ctx.lineTo(W, oy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ox, 0); ctx.lineTo(ox, H); ctx.stroke();

  // Arrow heads on axes
  ctx.fillStyle = T.axis;
  const ah = 8, aw = 5;
  // X-axis arrow (right)
  ctx.beginPath();
  ctx.moveTo(W - 2, oy);
  ctx.lineTo(W - 2 - ah, oy - aw);
  ctx.lineTo(W - 2 - ah, oy + aw);
  ctx.closePath(); ctx.fill();
  // Y-axis arrow (up)
  ctx.beginPath();
  ctx.moveTo(ox, 2);
  ctx.lineTo(ox - aw, 2 + ah);
  ctx.lineTo(ox + aw, 2 + ah);
  ctx.closePath(); ctx.fill();

  // ── Tick labels ──
  ctx.fillStyle = T.label;
  ctx.font = "11px 'Courier New', Courier, monospace";
  ctx.textAlign = 'center';
  const xUnit = axisScale && axisScale.xUnit ? ` (${axisScale.xUnit})` : '';
  const yUnit = axisScale && axisScale.yUnit ? ` (${axisScale.yUnit})` : '';
  const xScale = (axisScale && axisScale.xScale) ? axisScale.xScale : 1;
  const yScale = (axisScale && axisScale.yScale) ? axisScale.yScale : 1;

  let lx = Math.floor(vp.xMin / sX) * sX;
  for (; lx <= vp.xMax; lx += sX) {
    if (Math.abs(lx) < sX * 0.01) continue;
    const cx = toCV.x(lx, vp, W);
    if (cx < 28 || cx > W - 28) continue;
    const ly = Math.min(Math.max(oy + 16, 16), H - 6);
    ctx.fillText(fmtN(lx * xScale), cx, ly);
  }
  ctx.textAlign = 'right';
  let ly = Math.floor(vp.yMin / sY) * sY;
  for (; ly <= vp.yMax; ly += sY) {
    if (Math.abs(ly) < sY * 0.01) continue;
    const cy = toCV.y(ly, vp, H);
    if (cy < 12 || cy > H - 12) continue;
    const lxx = Math.min(Math.max(ox - 7, 42), W - 6);
    ctx.fillText(fmtN(ly * yScale), lxx, cy + 4);
  }

  // Axis name labels
  ctx.fillStyle = T.axisLabel;
  ctx.font = "bold 13px 'Inter', system-ui, sans-serif";
  ctx.textAlign = 'left';
  ctx.fillText('x' + xUnit, W - 36, oy - 10);
  ctx.textAlign = 'center';
  ctx.fillText('y' + yUnit, ox + 14, 14);

  // ── Equations ──
  eqs.forEach(eq => {
    if (!eq.visible) return;
    const info = MathParser.classify(eq.expr);
    if (!info) return;
    ctx.save();
    ctx.strokeStyle = eq.color;
    setLineStyle(ctx, eq.style, eq.width);
    switch (info.type) {
      case 'function':   drawFn(ctx, info.expr, vp, W, H); break;
      case 'vertical':   drawVert(ctx, info.val, vp, W, H); break;
      case 'horizontal': drawHoriz(ctx, info.val, vp, W, H); break;
      case 'implicit':   drawImplicit(ctx, info.lhs, info.rhs, vp, W, H); break;
    }
    ctx.restore();
  });

  // ── Table points ──
  if (tableData && tableData.length > 0) {
    const pts = tableData.filter(p => isFinite(p.x) && isFinite(p.y));
    if (tableConnect && pts.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#e8450a'; ctx.lineWidth = 2.5; ctx.setLineDash([]);
      ctx.beginPath();
      pts.forEach((p, i) => {
        const cx = toCV.x(p.x, vp, W), cy = toCV.y(p.y, vp, H);
        i === 0 ? ctx.moveTo(cx, cy) : ctx.lineTo(cx, cy);
      });
      ctx.stroke(); ctx.restore();
    }
    if (showMarkers) {
      ctx.save();
      pts.forEach(p => {
        const cx = toCV.x(p.x, vp, W), cy = toCV.y(p.y, vp, H);
        ctx.fillStyle = '#e8450a';
        ctx.beginPath(); ctx.arc(cx, cy, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'white'; ctx.lineWidth = 2; ctx.setLineDash([]);
        ctx.stroke();
      });
      ctx.restore();
    }
  }

  // ── Crosshair ──
  if (hover) {
    const cx = toCV.x(hover.x, vp, W);
    const cy = toCV.y(hover.y, vp, H);
    ctx.save();
    ctx.strokeStyle = T.crosshair; ctx.lineWidth = 1; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = T.crosshairDot;
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'white'; ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

// Export
window.GraphEngine = { renderGraph, toCV, toMth, THEMES };

// ── 3D Engine ──────────────────────────────────────────────────

function render3DGraph(ctx, eqs, vp, T, W, H) {
  const mathW = vp.xMax - vp.xMin;
  const mathH = vp.yMax - vp.yMin;
  const scale = Math.min(W, H) / Math.max(mathW, mathH) * 0.75;

  const proj = (x, y, z) => {
    const isoX = (x - y) * Math.cos(Math.PI / 6);
    const isoY = (x + y) * Math.sin(Math.PI / 6) - z; 
    return { px: W / 2 + isoX * scale, py: H / 2 + isoY * scale };
  };

  const o = proj(0, 0, 0);
  const ax = proj(vp.xMax, 0, 0), ay = proj(0, vp.yMax, 0), az = proj(0, 0, vp.yMax);

  ctx.lineWidth = 1.5;
  ctx.strokeStyle = T.axis;
  ctx.beginPath(); ctx.moveTo(o.px, o.py); ctx.lineTo(ax.px, ax.py); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(o.px, o.py); ctx.lineTo(ay.px, ay.py); ctx.stroke();
  
  ctx.strokeStyle = T.crosshairDot;
  ctx.beginPath(); ctx.moveTo(o.px, o.py); ctx.lineTo(az.px, az.py); ctx.stroke();
  
  ctx.font = "bold 13px sans-serif"; ctx.fillStyle = T.axisLabel;
  ctx.fillText("X", ax.px + 6, ax.py);
  ctx.fillText("Y", ay.px - 14, ay.py);
  ctx.fillText("Z", az.px, az.py - 6);

  eqs.forEach(eq => {
    if (!eq.visible) return;
    const info = MathParser.classify(eq.expr);
    if (!info) return;

    ctx.strokeStyle = eq.color;
    ctx.lineWidth = eq.width * 0.5;

    const res = 30; 
    const dx = mathW / res;
    const dy = mathH / res;

    // X-lines
    for (let j = 0; j <= res; j++) {
      const y = vp.yMin + j * dy;
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i <= res; i++) {
        const x = vp.xMin + i * dx;
        let z = 0;
        if (info.type === 'function') z = MathParser.evalAt(info.expr, x);
        else z = MathParser.evalAt(info.lhs, x, y) - MathParser.evalAt(info.rhs, x, y);
        if (isFinite(z) && Math.abs(z) < mathH * 3) {
          const p = proj(x, y, z);
          pen ? ctx.lineTo(p.px, p.py) : (ctx.moveTo(p.px, p.py), pen = true);
        } else pen = false;
      }
      ctx.stroke();
    }
    // Y-lines
    for (let i = 0; i <= res; i++) {
      const x = vp.xMin + i * dx;
      ctx.beginPath();
      let pen = false;
      for (let j = 0; j <= res; j++) {
        const y = vp.yMin + j * dy;
        let z = 0;
        if (info.type === 'function') z = MathParser.evalAt(info.expr, x);
        else z = MathParser.evalAt(info.lhs, x, y) - MathParser.evalAt(info.rhs, x, y);
        if (isFinite(z) && Math.abs(z) < mathH * 3) {
          const p = proj(x, y, z);
          pen ? ctx.lineTo(p.px, p.py) : (ctx.moveTo(p.px, p.py), pen = true);
        } else pen = false;
      }
      ctx.stroke();
    }
  });

  ctx.fillStyle = T.label; ctx.font = "11px monospace"; ctx.textAlign = "left";
  ctx.fillText("3D Surface Engine Active", 15, H - 15);
}
