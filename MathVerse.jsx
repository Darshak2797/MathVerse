import { useState, useEffect, useRef, useCallback } from "react";

// ═══════════════════════════════════════════════════════════════
//  MATH ENGINE  –  preprocess → compile → evaluate
// ═══════════════════════════════════════════════════════════════

const SCOPE_HEADER = `
  'use strict';
  const {sin,cos,tan,asin,acos,atan,atan2,sinh,cosh,tanh,
         log:ln,log2,exp,pow,sqrt,cbrt,abs,floor,ceil,round,
         sign,max,min,hypot,PI,E} = Math;
  const log   = Math.log10;
  const log10 = Math.log10;
  const pi    = Math.PI;
  const e     = Math.E;
  const cot   = v => 1/Math.tan(v);
  const sec   = v => 1/Math.cos(v);
  const csc   = v => 1/Math.sin(v);
  const cosec = v => 1/Math.sin(v);
  const theta = t;
  try { return (`;
const SCOPE_TAIL = `); } catch(_){ return NaN; }`;

function preprocess(raw) {
  let s = raw.trim();
  // Unicode chars
  s = s.replace(/π/g,"pi").replace(/θ/g,"t").replace(/∞/g,"1e308");
  s = s.replace(/[×·]/g,"*").replace(/÷/g,"/");
  // |expr| → abs(expr)  (simple non-nested)
  s = s.replace(/\|([^|]+)\|/g,"abs($1)");
  // √x or √(expr)
  s = s.replace(/√\s*/g,"sqrt");
  // ^ → **
  s = s.replace(/\^/g,"**");
  // "sin x" → "sin(x)"   (single token after function name)
  s = s.replace(/\b(sin|cos|tan|cot|sec|csc|cosec|asin|acos|atan|log|ln|exp|sqrt|abs|floor|ceil|round|sign)\s+([a-zA-Z_]\w*|[\d.]+)/gi,"$1($2)");
  // Implicit multiplication: 2x, 2(  —  skip e in 1e5 notation
  s = s.replace(/(\d+(?:\.\d*)?(?:e[+\-]?\d+)?)([a-df-zA-DF-Z_(])/g,"$1*$2");
  // )( → )*(
  s = s.replace(/\)\s*\(/g,")*(");
  return s;
}

const fnCache = new Map();
function compileFn(expr) {
  const key = expr;
  if (fnCache.has(key)) return fnCache.get(key);
  try {
    const body = SCOPE_HEADER + preprocess(expr) + SCOPE_TAIL;
    const fn = new Function("x","y","t", body);
    fnCache.set(key, fn);
    return fn;
  } catch(_) {
    fnCache.set(key, null);
    return null;
  }
}

function evalAt(expr, x=0, y=0, t=0) {
  const fn = compileFn(expr);
  if (!fn) return NaN;
  try { const v = fn(x,y,t); return typeof v==="number"?v:NaN; }
  catch(_) { return NaN; }
}

// ─── Equation classifier ───────────────────────────────────────
function classify(raw) {
  if (!raw || !raw.trim()) return null;
  const s = raw.trim();

  // x = number  →  vertical line
  const vm = s.match(/^x\s*=\s*(.+)$/i);
  if (vm) {
    const v = evalAt(vm[1].trim());
    if (isFinite(v)) return { type:"vertical", val:v };
  }

  // y = expr  →  function OR horizontal
  const ym = s.match(/^y\s*=\s*(.+)$/i);
  if (ym) {
    const rhs = ym[1].trim();
    if (!/\by\b/i.test(rhs)) {
      if (/\bx\b/i.test(rhs)) return { type:"function", expr:rhs };
      const v = evalAt(rhs);
      return isFinite(v) ? { type:"horizontal", val:v } : { type:"function", expr:rhs };
    }
  }

  // Contains "="  →  implicit  f(x,y) = g(x,y)
  const eqIdx = s.indexOf("=");
  if (eqIdx !== -1) {
    const lhs = s.slice(0,eqIdx).trim();
    const rhs = s.slice(eqIdx+1).trim();
    return { type:"implicit", lhs, rhs };
  }

  // Contains y  →  treat as implicit = 0
  if (/\by\b/i.test(s)) return { type:"implicit", lhs:s, rhs:"0" };

  // Default: plain function y = f(x)
  return { type:"function", expr:s };
}

// ═══════════════════════════════════════════════════════════════
//  DRAWING ENGINE
// ═══════════════════════════════════════════════════════════════

const THEMES = {
  default:{
    bg:"#ffffff", gridMajor:"rgba(0,0,0,0.09)", gridMinor:"rgba(0,0,0,0.04)",
    axis:"#1a1a2e", axisW:1.5, tick:"#888",label:"#888",
    crosshair:"rgba(40,40,80,0.55)", crosshairDot:"#e8450a",
  },
  neon:{
    bg:"#07071a", gridMajor:"rgba(0,220,130,0.18)", gridMinor:"rgba(0,220,130,0.07)",
    axis:"#00e696", axisW:1.5, tick:"#00b87a",label:"#00c888",
    crosshair:"rgba(0,230,150,0.65)", crosshairDot:"#00ffa0",
  },
  pastel:{
    bg:"#fef6ff", gridMajor:"rgba(180,120,220,0.25)", gridMinor:"rgba(200,150,240,0.10)",
    axis:"#8060a0", axisW:1.5, tick:"#b090d0",label:"#b090d0",
    crosshair:"rgba(140,80,200,0.50)", crosshairDot:"#c060e0",
  },
  classic:{
    bg:"#f5f0e8", gridMajor:"rgba(100,85,60,0.28)", gridMinor:"rgba(130,110,80,0.12)",
    axis:"#3a3020", axisW:1.5, tick:"#9a8060",label:"#9a8060",
    crosshair:"rgba(80,65,40,0.55)", crosshairDot:"#c07030",
  },
};

const toCV = {
  x:(mx,vp,W) => (mx-vp.xMin)/(vp.xMax-vp.xMin)*W,
  y:(my,vp,H) => H-(my-vp.yMin)/(vp.yMax-vp.yMin)*H,
};
const toMth = {
  x:(cx,vp,W) => vp.xMin+cx/W*(vp.xMax-vp.xMin),
  y:(cy,vp,H) => vp.yMin+(H-cy)/H*(vp.yMax-vp.yMin),
};

function niceStep(range) {
  const raw = range/9;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.abs(raw)||1)));
  const n = raw/mag;
  return n<1.5?mag : n<3.5?2*mag : n<7.5?5*mag : 10*mag;
}

function fmtN(n) {
  if (Math.abs(n)<1e-10) return "0";
  if (Number.isInteger(n)) return String(n);
  return parseFloat(n.toPrecision(4)).toString();
}

function setLineStyle(ctx, style, width) {
  ctx.lineWidth = width;
  ctx.lineCap   = "round";
  ctx.lineJoin  = "round";
  if (style==="dashed") ctx.setLineDash([9,5]);
  else if (style==="dotted") ctx.setLineDash([2,5]);
  else ctx.setLineDash([]);
}

// ── Draw everything ────────────────────────────────────────────
function renderGraph(canvas, eqs, vp, theme, hover, showGrid, tableData, tableConnect, showMarkers) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  if (!W||!H) return;
  const T = THEMES[theme]||THEMES.default;

  ctx.clearRect(0,0,W,H);
  ctx.fillStyle = T.bg;
  ctx.fillRect(0,0,W,H);

  const sX = niceStep(vp.xMax-vp.xMin);
  const sY = niceStep(vp.yMax-vp.yMin);

  // ── Grid ──
  if (showGrid) {
    const minSX=sX/5, minSY=sY/5;
    ctx.strokeStyle=T.gridMinor; ctx.lineWidth=0.5; ctx.setLineDash([]);
    let gx=Math.floor(vp.xMin/minSX)*minSX;
    for(;gx<=vp.xMax+minSX;gx+=minSX){ const cx=toCV.x(gx,vp,W); ctx.beginPath();ctx.moveTo(cx,0);ctx.lineTo(cx,H);ctx.stroke(); }
    let gy=Math.floor(vp.yMin/minSY)*minSY;
    for(;gy<=vp.yMax+minSY;gy+=minSY){ const cy=toCV.y(gy,vp,H); ctx.beginPath();ctx.moveTo(0,cy);ctx.lineTo(W,cy);ctx.stroke(); }

    ctx.strokeStyle=T.gridMajor; ctx.lineWidth=1;
    gx=Math.floor(vp.xMin/sX)*sX;
    for(;gx<=vp.xMax+sX;gx+=sX){ const cx=toCV.x(gx,vp,W); ctx.beginPath();ctx.moveTo(cx,0);ctx.lineTo(cx,H);ctx.stroke(); }
    gy=Math.floor(vp.yMin/sY)*sY;
    for(;gy<=vp.yMax+sY;gy+=sY){ const cy=toCV.y(gy,vp,H); ctx.beginPath();ctx.moveTo(0,cy);ctx.lineTo(W,cy);ctx.stroke(); }
  }

  // ── Axes ──
  const ox=toCV.x(0,vp,W), oy=toCV.y(0,vp,H);
  ctx.strokeStyle=T.axis; ctx.lineWidth=T.axisW; ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(0,oy); ctx.lineTo(W,oy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ox,0); ctx.lineTo(ox,H); ctx.stroke();

  // ── Axis labels ──
  ctx.fillStyle=T.label;
  ctx.font="11px 'Courier New',Courier,monospace";
  ctx.textAlign="center";
  let lx=Math.floor(vp.xMin/sX)*sX;
  for(;lx<=vp.xMax;lx+=sX){
    if(Math.abs(lx)<sX*0.01) continue;
    const cx=toCV.x(lx,vp,W);
    if(cx<20||cx>W-20) continue;
    const ly=Math.min(Math.max(oy+14,14),H-4);
    ctx.fillText(fmtN(lx),cx,ly);
  }
  ctx.textAlign="right";
  let ly=Math.floor(vp.yMin/sY)*sY;
  for(;ly<=vp.yMax;ly+=sY){
    if(Math.abs(ly)<sY*0.01) continue;
    const cy=toCV.y(ly,vp,H);
    if(cy<10||cy>H-10) continue;
    const lxx=Math.min(Math.max(ox-5,38),W-4);
    ctx.fillText(fmtN(ly),lxx,cy+4);
  }
  ctx.fillStyle=T.label; ctx.font="bold 12px 'Courier New',Courier,monospace";
  ctx.textAlign="center"; ctx.fillText("x",W-10,oy-6);
  ctx.fillText("y",ox+10,12);

  // ── Equations ──
  eqs.forEach(eq => {
    if (!eq.visible) return;
    const info = classify(eq.expr);
    if (!info) return;
    ctx.save();
    ctx.strokeStyle = eq.color;
    setLineStyle(ctx, eq.style, eq.width);
    switch(info.type) {
      case "function":    drawFn(ctx,info.expr,vp,W,H); break;
      case "vertical":    drawVert(ctx,info.val,vp,W,H); break;
      case "horizontal":  drawHoriz(ctx,info.val,vp,W,H); break;
      case "implicit":    drawImplicit(ctx,info.lhs,info.rhs,vp,W,H); break;
    }
    ctx.restore();
  });

  // ── Table points ──
  if (tableData && tableData.length>0) {
    const pts = tableData.filter(p=>isFinite(p.x)&&isFinite(p.y));
    if (tableConnect && pts.length>1) {
      ctx.save(); ctx.strokeStyle="#e8450a"; ctx.lineWidth=2; ctx.setLineDash([]);
      ctx.beginPath();
      pts.forEach((p,i)=>{
        const cx=toCV.x(p.x,vp,W), cy=toCV.y(p.y,vp,H);
        i===0?ctx.moveTo(cx,cy):ctx.lineTo(cx,cy);
      });
      ctx.stroke(); ctx.restore();
    }
    if (showMarkers) {
      ctx.save();
      pts.forEach(p=>{
        const cx=toCV.x(p.x,vp,W), cy=toCV.y(p.y,vp,H);
        ctx.fillStyle="#e8450a";
        ctx.beginPath(); ctx.arc(cx,cy,5,0,Math.PI*2); ctx.fill();
        ctx.strokeStyle="white"; ctx.lineWidth=1.5; ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(cx,cy,5,0,Math.PI*2); ctx.stroke();
      });
      ctx.restore();
    }
  }

  // ── Crosshair ──
  if (hover) {
    const cx=toCV.x(hover.x,vp,W), cy=toCV.y(hover.y,vp,H);
    ctx.save();
    ctx.strokeStyle=T.crosshair; ctx.lineWidth=1; ctx.setLineDash([5,4]);
    ctx.beginPath(); ctx.moveTo(cx,0); ctx.lineTo(cx,H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,cy); ctx.lineTo(W,cy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle=T.crosshairDot;
    ctx.beginPath(); ctx.arc(cx,cy,4.5,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="white"; ctx.strokeStyle=T.crosshairDot; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.arc(cx,cy,4.5,0,Math.PI*2); ctx.stroke();
    ctx.restore();
  }
}

// ── Draw helpers ───────────────────────────────────────────────
function drawFn(ctx, expr, vp, W, H) {
  const steps = Math.ceil(W*2);
  let pen=false, prevY=null;
  const yRange = vp.yMax-vp.yMin;
  ctx.beginPath();
  for (let i=0;i<=steps;i++){
    const x = vp.xMin + i/steps*(vp.xMax-vp.xMin);
    const y = evalAt(expr, x);
    if (!isFinite(y)||isNaN(y)){ pen=false; prevY=null; continue; }
    if (prevY!==null && Math.abs(y-prevY)>yRange*1.8){ pen=false; }
    prevY=y;
    const cx=toCV.x(x,vp,W), cy=toCV.y(y,vp,H);
    pen ? ctx.lineTo(cx,cy) : (ctx.moveTo(cx,cy), pen=true);
  }
  ctx.stroke();
}

function drawVert(ctx, xVal, vp, W, H){
  const cx=toCV.x(xVal,vp,W);
  ctx.beginPath(); ctx.moveTo(cx,0); ctx.lineTo(cx,H); ctx.stroke();
}
function drawHoriz(ctx, yVal, vp, W, H){
  const cy=toCV.y(yVal,vp,H);
  ctx.beginPath(); ctx.moveTo(0,cy); ctx.lineTo(W,cy); ctx.stroke();
}

function drawImplicit(ctx, lhsExpr, rhsExpr, vp, W, H){
  const RES = 200;
  const dx=(vp.xMax-vp.xMin)/RES, dy=(vp.yMax-vp.yMin)/RES;
  // Build value grid
  const g=[];
  for(let j=0;j<=RES;j++){
    g[j]=[];
    const y=vp.yMin+j*dy;
    for(let i=0;i<=RES;i++){
      const x=vp.xMin+i*dx;
      g[j][i] = evalAt(lhsExpr,x,y) - evalAt(rhsExpr,x,y);
    }
  }
  // Marching squares zero-contour
  ctx.beginPath();
  for(let j=0;j<RES;j++){
    for(let i=0;i<RES;i++){
      const v00=g[j][i], v10=g[j][i+1], v01=g[j+1][i], v11=g[j+1][i+1];
      if([v00,v10,v01,v11].some(v=>!isFinite(v))) continue;
      const x0=vp.xMin+i*dx, x1=x0+dx, y0=vp.yMin+j*dy, y1=y0+dy;
      const pts=[];
      if(v00*v10<0){ const t=v00/(v00-v10); pts.push([x0+t*dx,y0]); }
      if(v10*v11<0){ const t=v10/(v10-v11); pts.push([x1,y0+t*dy]); }
      if(v01*v11<0){ const t=v01/(v01-v11); pts.push([x0+t*dx,y1]); }
      if(v00*v01<0){ const t=v00/(v00-v01); pts.push([x0,y0+t*dy]); }
      if(pts.length>=2){
        ctx.moveTo(toCV.x(pts[0][0],vp,W),toCV.y(pts[0][1],vp,H));
        ctx.lineTo(toCV.x(pts[1][0],vp,W),toCV.y(pts[1][1],vp,H));
      }
    }
  }
  ctx.stroke();
}

// ═══════════════════════════════════════════════════════════════
//  CONSTANTS & HELPERS
// ═══════════════════════════════════════════════════════════════

const PALETTE = ["#e8450a","#1a4fcc","#0a8a7e","#c97a0a","#7a20cc","#cc2050","#16a34a","#0ea5e9","#f59e0b","#ec4899"];

const EXAMPLES = [
  ["Parabola","x^2"],["Sine","sin(x)"],["Cosine","cos(x)"],
  ["Tan","tan(x)"],["Circle","x^2+y^2=25"],["Ellipse","x^2/16+y^2/9=1"],
  ["Line","x+y=10"],["Cubic","x^3-3*x"],["Hyperbola","x*y=4"],
  ["Log","ln(x)"],["Exp","exp(x)"],["Abs","abs(sin(x))"],
  ["Vert","x=3"],["Horiz","y=-2"],["Rose","x^2+(y-sqrt(abs(x)))^2=1"],
];

const KEYS = [
  {l:"sin",i:"sin("},  {l:"cos",i:"cos("},  {l:"tan",i:"tan("},
  {l:"cot",i:"cot("},  {l:"sec",i:"sec("},  {l:"csc",i:"csc("},
  {l:"log",i:"log("},  {l:"ln",i:"ln("},    {l:"exp",i:"exp("},
  {l:"√",i:"sqrt("},   {l:"|x|",i:"abs("}, {l:"π",i:"pi"},
  {l:"e",i:"e"},       {l:"x²",i:"^2"},    {l:"x³",i:"^3"},
  {l:"xⁿ",i:"^"},     {l:"(",i:"("},       {l:")",i:")"},
];

let _eid = 0;
function mkEq(expr, colorIdx=0) {
  return { id:++_eid, expr, color:PALETTE[colorIdx%PALETTE.length], style:"solid", width:2.5, visible:true };
}

const DEFAULT_VP = { xMin:-10, xMax:10, yMin:-7.5, yMax:7.5 };

// ═══════════════════════════════════════════════════════════════
//  ROOT COMPONENT
// ═══════════════════════════════════════════════════════════════

export default function MathVerse() {
  const [eqs, setEqs]               = useState([mkEq("sin(x)",0), mkEq("x^2-4",1)]);
  const [inp, setInp]               = useState("");
  const [vp, setVp]                 = useState(DEFAULT_VP);
  const [theme, setTheme]           = useState("default");
  const [hover, setHover]           = useState(null);
  const [showGrid, setShowGrid]     = useState(true);
  const [tab, setTab]               = useState("eqs");       // "eqs" | "table"
  const [tableRows, setTableRows]   = useState([{x:"",y:""},{x:"",y:""},{x:"",y:""}]);
  const [tableConn, setTableConn]   = useState(false);
  const [tableMarks, setTableMarks] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [inpFocus, setInpFocus]     = useState(false);
  const [error, setError]           = useState("");

  const canvasRef = useRef(null);
  const inputRef  = useRef(null);
  const panRef    = useRef(null);
  const vpRef     = useRef(vp);

  useEffect(() => { vpRef.current = vp; }, [vp]);

  // ── Parse table data ──────────────────────────────────────────
  const tableData = tableRows
    .map(r=>({x:parseFloat(r.x), y:parseFloat(r.y)}))
    .filter(p=>isFinite(p.x)&&isFinite(p.y));

  // ── Redraw ────────────────────────────────────────────────────
  const redraw = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    renderGraph(c, eqs, vpRef.current, theme, hover, showGrid, tableData, tableConn, tableMarks);
  }, [eqs, theme, hover, showGrid, tableData, tableConn, tableMarks]);

  useEffect(() => { redraw(); }, [redraw]);

  // ── Canvas resize ─────────────────────────────────────────────
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const wrap = c.parentElement;
    const ro = new ResizeObserver(() => {
      c.width  = wrap.clientWidth;
      c.height = wrap.clientHeight;
      redraw();
    });
    ro.observe(wrap);
    c.width  = wrap.clientWidth;
    c.height = wrap.clientHeight;
    redraw();
    return () => ro.disconnect();
  }, [redraw]);

  // ── Wheel zoom ────────────────────────────────────────────────
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const handler = e => {
      e.preventDefault();
      const rect = c.getBoundingClientRect();
      const cx = (e.clientX-rect.left)*(c.width/rect.width);
      const cy = (e.clientY-rect.top)*(c.height/rect.height);
      const v  = vpRef.current;
      const mx = toMth.x(cx,v,c.width);
      const my = toMth.y(cy,v,c.height);
      const f  = e.deltaY>0 ? 1.16 : 0.86;
      setVp({ xMin:mx+(v.xMin-mx)*f, xMax:mx+(v.xMax-mx)*f, yMin:my+(v.yMin-my)*f, yMax:my+(v.yMax-my)*f });
    };
    c.addEventListener("wheel", handler, {passive:false});
    return () => c.removeEventListener("wheel", handler);
  }, []);

  // ── Mouse pan & hover ─────────────────────────────────────────
  const onMouseMove = useCallback(e => {
    const c = canvasRef.current; if (!c) return;
    const rect = c.getBoundingClientRect();
    const cx = (e.clientX-rect.left)*(c.width/rect.width);
    const cy = (e.clientY-rect.top)*(c.height/rect.height);
    const v  = vpRef.current;
    setHover({ x:toMth.x(cx,v,c.width), y:toMth.y(cy,v,c.height) });
    if (panRef.current) {
      const { sx,sy,sv } = panRef.current;
      const dmx = (cx-sx)/c.width*(sv.xMax-sv.xMin);
      const dmy = (cy-sy)/c.height*(sv.yMax-sv.yMin);
      setVp({ xMin:sv.xMin-dmx, xMax:sv.xMax-dmx, yMin:sv.yMin+dmy, yMax:sv.yMax+dmy });
    }
  }, []);

  const onMouseDown = useCallback(e => {
    const c = canvasRef.current; if (!c) return;
    const rect = c.getBoundingClientRect();
    const cx = (e.clientX-rect.left)*(c.width/rect.width);
    const cy = (e.clientY-rect.top)*(c.height/rect.height);
    panRef.current = { sx:cx, sy:cy, sv:{...vpRef.current} };
    c.style.cursor = "grabbing";
  }, []);

  const onMouseUp   = useCallback(() => { panRef.current=null; if(canvasRef.current) canvasRef.current.style.cursor="crosshair"; }, []);
  const onMouseLeave= useCallback(() => { panRef.current=null; setHover(null); if(canvasRef.current) canvasRef.current.style.cursor="crosshair"; }, []);

  // ── Add equation ──────────────────────────────────────────────
  const addEq = () => {
    const expr = inp.trim();
    if (!expr) return;
    const info = classify(expr);
    if (!info) { setError("Could not understand that expression."); return; }
    setError("");
    setEqs(prev => [...prev, mkEq(expr, prev.length)]);
    setInp("");
  };

  // ── Keyboard insert ───────────────────────────────────────────
  const insertKey = (ins) => {
    const el = inputRef.current; if (!el) return;
    const pos = el.selectionStart;
    const nxt = inp.slice(0,pos)+ins+inp.slice(pos);
    setInp(nxt);
    setTimeout(() => { el.focus(); el.setSelectionRange(pos+ins.length, pos+ins.length); }, 0);
  };

  // ── Zoom controls ─────────────────────────────────────────────
  const zoom = f => setVp(v => {
    const cx=(v.xMin+v.xMax)/2, cy=(v.yMin+v.yMax)/2;
    const rx=(v.xMax-v.xMin)/2*f, ry=(v.yMax-v.yMin)/2*f;
    return {xMin:cx-rx,xMax:cx+rx,yMin:cy-ry,yMax:cy+ry};
  });

  // ── Theme helpers ─────────────────────────────────────────────
  const dark     = theme==="neon";
  const sidebar  = dark ? "#09091c" : "#f8f7f4";
  const border   = dark ? "rgba(0,230,140,0.14)" : "rgba(0,0,0,0.09)";
  const txt      = dark ? "#e4ffe8" : "#18182a";
  const muted    = dark ? "#5dba8a" : "#6b7280";
  const inpBg    = dark ? "#131326" : "#ffffff";
  const cardBg   = dark ? "#101022" : "#ffffff";
  const accent   = dark ? "#00e696" : "#e8450a";
  const themeAccents = { default:"#e8450a", neon:"#00e696", pastel:"#b060d8", classic:"#c07030" };
  const curAccent = themeAccents[theme];

  return (
    <div style={{display:"flex",height:"100vh",fontFamily:"system-ui,-apple-system,sans-serif",background:sidebar,overflow:"hidden",userSelect:"none"}}>

      {/* ══════════════ SIDEBAR ══════════════ */}
      <div style={{width:"310px",flexShrink:0,display:"flex",flexDirection:"column",borderRight:`1px solid ${border}`,background:sidebar,overflow:"hidden"}}>

        {/* Logo + Input */}
        <div style={{padding:"13px 14px 11px",borderBottom:`1px solid ${border}`,flexShrink:0}}>
          <div style={{display:"flex",alignItems:"center",gap:"9px",marginBottom:"12px"}}>
            <div style={{width:"32px",height:"32px",borderRadius:"9px",background:curAccent,display:"flex",alignItems:"center",justifyContent:"center",fontSize:"17px",color:"white",fontFamily:"Georgia,serif",fontStyle:"italic",flexShrink:0}}>∫</div>
            <div style={{fontSize:"19px",fontFamily:"Georgia,serif",color:txt,letterSpacing:"-0.4px",fontWeight:"normal"}}>
              Math<span style={{color:curAccent}}>Verse</span>
            </div>
            <div style={{marginLeft:"auto",fontSize:"10px",fontWeight:"700",color:muted,letterSpacing:"0.8px",textTransform:"uppercase"}}>2D Lab</div>
          </div>

          {/* Input row */}
          <div style={{display:"flex",gap:"7px",alignItems:"center"}}>
            <div style={{flex:1,position:"relative"}}>
              <input
                ref={inputRef}
                value={inp}
                onChange={e=>{setInp(e.target.value);setError("");}}
                onKeyDown={e=>e.key==="Enter"&&addEq()}
                onFocus={()=>setInpFocus(true)}
                onBlur={()=>setInpFocus(false)}
                placeholder='e.g.  sin(x),  x²+y²=25'
                style={{
                  width:"100%",padding:"9px 12px",
                  border:`2px solid ${inpFocus?curAccent:border}`,
                  borderRadius:"10px",background:inpBg,color:txt,
                  fontSize:"13px",fontFamily:"'Courier New',monospace",
                  outline:"none",boxSizing:"border-box",transition:"border-color 0.18s",
                }}
              />
            </div>
            <button onClick={addEq} style={{
              width:"38px",height:"38px",borderRadius:"10px",border:"none",background:curAccent,
              color:"white",fontSize:"22px",cursor:"pointer",display:"flex",
              alignItems:"center",justifyContent:"center",fontWeight:"700",flexShrink:0,lineHeight:1,
            }}>+</button>
          </div>
          {error && <div style={{fontSize:"11px",color:"#ef4444",marginTop:"5px",padding:"4px 8px",background:"rgba(239,68,68,0.08)",borderRadius:"6px"}}>{error}</div>}
        </div>

        {/* Tab switcher */}
        <div style={{display:"flex",borderBottom:`1px solid ${border}`,flexShrink:0}}>
          {[["eqs","ƒ(x) Equations"],["table","⊞ Table"]].map(([k,label])=>(
            <button key={k} onClick={()=>setTab(k)} style={{
              flex:1,padding:"9px",fontSize:"12px",fontWeight:"700",
              border:"none",borderBottom:`2.5px solid ${tab===k?curAccent:"transparent"}`,
              background:"transparent",color:tab===k?curAccent:muted,cursor:"pointer",transition:"all 0.18s",
            }}>{label}</button>
          ))}
        </div>

        {/* Scrollable content */}
        <div style={{flex:1,overflowY:"auto",display:"flex",flexDirection:"column"}}>
          {tab==="eqs" ? (
            <>
              {/* Math keyboard */}
              <div style={{padding:"10px 12px 9px",borderBottom:`1px solid ${border}`,flexShrink:0}}>
                <div style={{fontSize:"10px",fontWeight:"800",letterSpacing:"1.2px",textTransform:"uppercase",color:muted,marginBottom:"7px"}}>Quick Keys</div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(6,1fr)",gap:"4px"}}>
                  {KEYS.map(k=>(
                    <HoverBtn key={k.l} onClick={()=>insertKey(k.i)}
                      style={{padding:"5px 2px",borderRadius:"7px",border:`1px solid ${border}`,
                        background:inpBg,color:txt,fontSize:"11px",
                        fontFamily:"'Courier New',monospace",cursor:"pointer",textAlign:"center",
                      }}
                      hoverStyle={{background:curAccent,color:"white",borderColor:curAccent}}
                    >{k.l}</HoverBtn>
                  ))}
                </div>
              </div>

              {/* Equations list */}
              <div style={{flex:1,padding:"9px 10px",overflowY:"auto",display:"flex",flexDirection:"column",gap:"6px"}}>
                <div style={{fontSize:"10px",fontWeight:"800",letterSpacing:"1.2px",textTransform:"uppercase",color:muted,marginBottom:"2px"}}>
                  Equations <span style={{fontWeight:"400",fontSize:"10px",color:muted}}>({eqs.length})</span>
                </div>
                {eqs.length===0 && (
                  <div style={{textAlign:"center",color:muted,fontSize:"13px",padding:"20px 0",fontStyle:"italic"}}>
                    No equations yet.<br/>Type one above and press +
                  </div>
                )}
                {eqs.map(eq=>(
                  <EqCard key={eq.id} eq={eq} expanded={expandedId===eq.id}
                    onExpand={()=>setExpandedId(expandedId===eq.id?null:eq.id)}
                    onRemove={()=>setEqs(prev=>prev.filter(e=>e.id!==eq.id))}
                    onToggle={()=>setEqs(prev=>prev.map(e=>e.id===eq.id?{...e,visible:!e.visible}:e))}
                    onDupe={()=>setEqs(prev=>{const eq2=prev.find(e=>e.id===eq.id);return eq2?[...prev,{...eq2,id:++_eid}]:prev;})}
                    onUpdate={u=>setEqs(prev=>prev.map(e=>e.id===eq.id?{...e,...u}:e))}
                    cardBg={cardBg} border={border} txt={txt} muted={muted} accent={curAccent}
                  />
                ))}
              </div>

              {/* Examples */}
              <div style={{padding:"9px 12px 11px",borderTop:`1px solid ${border}`,flexShrink:0}}>
                <div style={{fontSize:"10px",fontWeight:"800",letterSpacing:"1.2px",textTransform:"uppercase",color:muted,marginBottom:"7px"}}>Examples</div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:"4px"}}>
                  {EXAMPLES.map(([label,expr])=>(
                    <HoverBtn key={expr}
                      onClick={()=>setEqs(prev=>[...prev,mkEq(expr,prev.length)])}
                      style={{padding:"5px 5px",borderRadius:"7px",border:`1px solid ${border}`,background:"transparent",
                        color:muted,fontSize:"10px",cursor:"pointer",fontFamily:"'Courier New',monospace",
                        textAlign:"center",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",
                      }}
                      hoverStyle={{borderColor:curAccent,color:curAccent,background:curAccent+"12"}}
                    >{label}</HoverBtn>
                  ))}
                </div>
              </div>
            </>
          ) : (
            /* ─── TABLE TAB ─── */
            <TableTab
              rows={tableRows} setRows={setTableRows}
              conn={tableConn} setConn={setTableConn}
              marks={tableMarks} setMarks={setTableMarks}
              border={border} txt={txt} muted={muted} inpBg={inpBg} curAccent={curAccent}
            />
          )}
        </div>
      </div>

      {/* ══════════════ GRAPH AREA ══════════════ */}
      <div style={{flex:1,display:"flex",flexDirection:"column",position:"relative",overflow:"hidden"}}>

        {/* Top toolbar */}
        <div style={{
          position:"absolute",top:12,left:12,zIndex:20,
          display:"flex",gap:"5px",alignItems:"center",
          background:dark?"rgba(9,9,28,0.88)":"rgba(248,247,244,0.92)",
          backdropFilter:"blur(12px)",WebkitBackdropFilter:"blur(12px)",
          border:`1px solid ${border}`,borderRadius:"14px",
          padding:"6px 10px",boxShadow:"0 4px 24px rgba(0,0,0,0.12)",
        }}>
          <ToolBtn onClick={()=>zoom(0.72)} title="Zoom In">＋</ToolBtn>
          <ToolBtn onClick={()=>zoom(1.38)} title="Zoom Out">－</ToolBtn>
          <ToolBtn onClick={()=>setVp(DEFAULT_VP)} title="Reset View">⌂</ToolBtn>
          <div style={{width:"1px",height:"20px",background:border,margin:"0 2px"}}/>
          <ToolBtn onClick={()=>setShowGrid(g=>!g)} title="Toggle Grid" active={showGrid} accent={curAccent}>⊞</ToolBtn>
          <div style={{width:"1px",height:"20px",background:border,margin:"0 2px"}}/>
          {["default","neon","pastel","classic"].map(t=>(
            <button key={t} onClick={()=>setTheme(t)} style={{
              padding:"4px 9px",borderRadius:"8px",fontSize:"10px",fontWeight:"700",
              border:`1.5px solid ${theme===t?themeAccents[t]:border}`,
              background:theme===t?themeAccents[t]+"18":"transparent",
              color:theme===t?themeAccents[t]:muted,cursor:"pointer",
              textTransform:"capitalize",transition:"all 0.15s",
            }}>{t}</button>
          ))}
        </div>

        {/* Coordinates display */}
        <div style={{
          position:"absolute",top:12,right:12,zIndex:20,
          background:dark?"rgba(9,9,28,0.88)":"rgba(248,247,244,0.92)",
          backdropFilter:"blur(12px)",WebkitBackdropFilter:"blur(12px)",
          border:`1px solid ${border}`,borderRadius:"10px",
          padding:"7px 14px",fontFamily:"'Courier New',monospace",fontSize:"13px",
          color:txt,boxShadow:"0 4px 24px rgba(0,0,0,0.10)",
          transition:"opacity 0.15s",opacity:hover?1:0.5,
          minWidth:"180px",textAlign:"center",
        }}>
          {hover
            ? <><span style={{color:muted}}>x</span>:{" "}
                <b style={{color:txt}}>{hover.x.toFixed(3)}</b>
                {"  "}
                <span style={{color:muted}}>y</span>:{" "}
                <b style={{color:txt}}>{hover.y.toFixed(3)}</b></>
            : <span style={{color:muted}}>Hover over graph</span>
          }
        </div>

        {/* Canvas wrapper */}
        <div style={{flex:1,position:"relative",overflow:"hidden"}}>
          <canvas
            ref={canvasRef}
            style={{width:"100%",height:"100%",display:"block",cursor:"crosshair"}}
            onMouseMove={onMouseMove}
            onMouseDown={onMouseDown}
            onMouseUp={onMouseUp}
            onMouseLeave={onMouseLeave}
          />
        </div>

        {/* Bottom viewport info */}
        <div style={{
          position:"absolute",bottom:10,left:12,zIndex:20,
          background:dark?"rgba(9,9,28,0.80)":"rgba(248,247,244,0.88)",
          backdropFilter:"blur(8px)",border:`1px solid ${border}`,
          borderRadius:"8px",padding:"4px 12px",
          fontFamily:"'Courier New',monospace",fontSize:"11px",color:muted,
        }}>
          x [{fmtN(vp.xMin)}, {fmtN(vp.xMax)}] · y [{fmtN(vp.yMin)}, {fmtN(vp.yMax)}]
          · Scroll to zoom · Drag to pan
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  SUB-COMPONENTS
// ═══════════════════════════════════════════════════════════════

// ── Hover-aware button ────────────────────────────────────────
function HoverBtn({ children, style, hoverStyle, ...rest }) {
  const [hov, setHov] = useState(false);
  return (
    <button {...rest}
      style={{...style,...(hov?hoverStyle:{})}}
      onMouseEnter={()=>setHov(true)}
      onMouseLeave={()=>setHov(false)}
    >{children}</button>
  );
}

// ── Toolbar button ────────────────────────────────────────────
function ToolBtn({ children, onClick, title, active, accent }) {
  const [hov, setHov] = useState(false);
  const lit = hov || active;
  return (
    <button onClick={onClick} title={title}
      onMouseEnter={()=>setHov(true)} onMouseLeave={()=>setHov(false)}
      style={{
        width:"30px",height:"30px",borderRadius:"8px",border:"none",
        background:lit?(accent||"#e8450a")+"22":"transparent",
        color:lit?(accent||"#e8450a"):"#6b7280",
        fontSize:"15px",cursor:"pointer",display:"flex",
        alignItems:"center",justifyContent:"center",
        transition:"all 0.15s",fontWeight:"700",
      }}>{children}</button>
  );
}

// ── Equation card ─────────────────────────────────────────────
function EqCard({ eq, expanded, onExpand, onRemove, onToggle, onDupe, onUpdate, cardBg, border, txt, muted, accent }) {
  const info   = classify(eq.expr);
  const tLabel = !info ? "?" : info.type==="function"?"FN":info.type==="implicit"?"IMP":info.type==="vertical"?"VRT":info.type==="horizontal"?"HRZ":"?";

  return (
    <div style={{
      borderRadius:"11px",border:`1.5px solid ${expanded?accent:border}`,
      background:cardBg,overflow:"hidden",
      opacity:eq.visible?1:0.42,transition:"all 0.2s",
    }}>
      <div onClick={onExpand} style={{
        padding:"9px 10px",display:"flex",alignItems:"center",gap:"8px",cursor:"pointer",
      }}>
        <div style={{width:"4px",height:"34px",borderRadius:"3px",background:eq.color,flexShrink:0}}/>
        <div style={{flex:1,fontFamily:"'Courier New',monospace",fontSize:"12px",color:txt,
          overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{eq.expr}</div>
        <span style={{
          fontSize:"9px",fontWeight:"800",letterSpacing:"0.8px",textTransform:"uppercase",
          color:muted,background:"rgba(128,128,128,0.10)",padding:"2px 7px",borderRadius:"5px",flexShrink:0,
        }}>{tLabel}</span>
        <span style={{fontSize:"12px",color:muted,transition:"transform 0.2s",transform:expanded?"rotate(180deg)":"none"}}>▾</span>
      </div>

      {expanded && (
        <div style={{padding:"10px",borderTop:`1px solid ${border}`,display:"flex",flexDirection:"column",gap:"9px"}}>
          {/* Color + style + width */}
          <div style={{display:"flex",gap:"7px",alignItems:"center"}}>
            <input type="color" value={eq.color} onChange={e=>onUpdate({color:e.target.value})}
              style={{width:"30px",height:"30px",padding:0,border:"none",borderRadius:"7px",cursor:"pointer",background:"none"}}/>
            <select value={eq.style} onChange={e=>onUpdate({style:e.target.value})} style={{
              flex:1,padding:"5px 8px",borderRadius:"8px",border:`1px solid ${border}`,
              background:cardBg,color:txt,fontSize:"11px",outline:"none",cursor:"pointer",
            }}>
              <option value="solid">─── Solid</option>
              <option value="dashed">- - - Dashed</option>
              <option value="dotted">··· Dotted</option>
            </select>
            <select value={eq.width} onChange={e=>onUpdate({width:+e.target.value})} style={{
              width:"60px",padding:"5px 6px",borderRadius:"8px",border:`1px solid ${border}`,
              background:cardBg,color:txt,fontSize:"11px",outline:"none",cursor:"pointer",
            }}>
              <option value={1}>1px</option><option value={1.5}>1.5px</option>
              <option value={2}>2px</option><option value={2.5}>2.5px</option>
              <option value={3}>3px</option><option value={4}>4px</option>
            </select>
          </div>
          {/* Inline edit */}
          <input value={eq.expr} onChange={e=>onUpdate({expr:e.target.value})} style={{
            padding:"6px 10px",border:`1px solid ${border}`,borderRadius:"8px",
            background:cardBg,color:txt,fontSize:"12px",fontFamily:"'Courier New',monospace",outline:"none",
          }}/>
          {/* Actions */}
          <div style={{display:"flex",gap:"5px"}}>
            <MiniBtn onClick={onToggle}  label={eq.visible?"Hide":"Show"} accent={accent}/>
            <MiniBtn onClick={onDupe}    label="Duplicate"                accent={accent}/>
            <MiniBtn onClick={onRemove}  label="Delete"                   accent="#ef4444" danger/>
          </div>
        </div>
      )}
    </div>
  );
}

function MiniBtn({ onClick, label, accent, danger=false }) {
  const [hov, setHov] = useState(false);
  return (
    <button onClick={onClick}
      onMouseEnter={()=>setHov(true)} onMouseLeave={()=>setHov(false)}
      style={{
        flex:1,padding:"6px 4px",borderRadius:"8px",fontSize:"11px",fontWeight:"600",cursor:"pointer",
        border:`1px solid ${hov?accent:"rgba(128,128,128,0.2)"}`,
        background:hov?accent+(danger?"22":"18"):"transparent",
        color:hov?accent:"#6b7280",transition:"all 0.15s",
      }}>{label}</button>
  );
}

// ── Table tab ─────────────────────────────────────────────────
function TableTab({ rows, setRows, conn, setConn, marks, setMarks, border, txt, muted, inpBg, curAccent }) {
  const add    = ()      => setRows(r=>[...r,{x:"",y:""}]);
  const del    = i       => setRows(r=>r.filter((_,j)=>j!==i));
  const upd    = (i,f,v) => setRows(r=>r.map((row,j)=>j===i?{...row,[f]:v}:row));

  return (
    <div style={{flex:1,padding:"12px",display:"flex",flexDirection:"column",gap:"10px",overflowY:"auto"}}>
      <div style={{fontSize:"10px",fontWeight:"800",letterSpacing:"1.2px",textTransform:"uppercase",color:muted}}>
        Data Points
      </div>

      {/* Header */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 28px",gap:"6px"}}>
        {["x","y",""].map((h,i)=>(
          <div key={i} style={{fontSize:"11px",fontWeight:"700",color:muted,textAlign:"center"}}>{h}</div>
        ))}
      </div>

      {/* Rows */}
      {rows.map((row,i)=>(
        <div key={i} style={{display:"grid",gridTemplateColumns:"1fr 1fr 28px",gap:"6px",alignItems:"center"}}>
          <input value={row.x} onChange={e=>upd(i,"x",e.target.value)} placeholder="0"
            style={{padding:"6px 8px",border:`1px solid ${border}`,borderRadius:"7px",
              background:inpBg,color:txt,fontSize:"12px",fontFamily:"'Courier New',monospace",
              outline:"none",textAlign:"center"}}/>
          <input value={row.y} onChange={e=>upd(i,"y",e.target.value)} placeholder="0"
            style={{padding:"6px 8px",border:`1px solid ${border}`,borderRadius:"7px",
              background:inpBg,color:txt,fontSize:"12px",fontFamily:"'Courier New',monospace",
              outline:"none",textAlign:"center"}}/>
          <button onClick={()=>del(i)} style={{
            width:"28px",height:"28px",borderRadius:"7px",border:`1px solid ${border}`,
            background:"transparent",color:muted,cursor:"pointer",fontSize:"15px",
            display:"flex",alignItems:"center",justifyContent:"center",
          }}>×</button>
        </div>
      ))}

      <button onClick={add} style={{
        padding:"8px",borderRadius:"9px",border:`1.5px dashed ${border}`,
        background:"transparent",color:muted,fontSize:"12px",cursor:"pointer",
        transition:"all 0.15s",
      }}
        onMouseEnter={e=>{e.target.style.borderColor=curAccent;e.target.style.color=curAccent;}}
        onMouseLeave={e=>{e.target.style.borderColor=border;e.target.style.color=muted;}}
      >＋ Add Row</button>

      {/* Options */}
      <div style={{display:"flex",flexDirection:"column",gap:"8px",padding:"10px",background:`rgba(128,128,128,0.06)`,borderRadius:"10px",marginTop:"4px"}}>
        {[[conn,setConn,"Connect points with line"],[marks,setMarks,"Show point markers"]].map(([val,set,label],i)=>(
          <label key={i} style={{display:"flex",alignItems:"center",gap:"9px",fontSize:"13px",color:txt,cursor:"pointer"}}>
            <input type="checkbox" checked={val} onChange={e=>set(e.target.checked)}
              style={{width:"15px",height:"15px",accentColor:curAccent,cursor:"pointer"}}/>
            {label}
          </label>
        ))}
      </div>

      {/* Preview count */}
      <div style={{fontSize:"11px",color:muted,textAlign:"center"}}>
        {rows.filter(r=>r.x!==""&&r.y!=="").length} valid points plotted
      </div>
    </div>
  );
}
