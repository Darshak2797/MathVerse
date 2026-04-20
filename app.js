/**
 * app.js – MathVerse Main Application Logic
 * Manages state, DOM, events, and wires together parser + graph engine
 */

// ── Constants ──────────────────────────────────────────────────────

const PALETTE = [
  '#6366f1', '#e8450a', '#10b981', '#f59e0b',
  '#ec4899', '#0ea5e9', '#8b5cf6', '#c07030',
  '#16a34a', '#dc2626',
];

const EXAMPLES = [
  ['Parabola',  'x^2'],
  ['Sine',      'sin(x)'],
  ['Cosine',    'cos(x)'],
  ['Tan',       'tan(x)'],
  ['Circle',    'x^2+y^2=25'],
  ['Ellipse',   'x^2/16+y^2/9=1'],
  ['Line',      'x+y=10'],
  ['Cubic',     'x^3-3*x'],
  ['Hyperbola', 'x*y=4'],
  ['Log',       'ln(x)'],
  ['Exp',       'exp(x)'],
  ['Abs',       'abs(sin(x))'],
  ['Vert',      'x=3'],
  ['Horiz',     'y=-2'],
  ['Rose',      'x^2+(y-sqrt(abs(x)))^2=1'],
];

const KEYS = [
  { l: 'sin',  i: 'sin(' },  { l: 'cos',  i: 'cos(' },  { l: 'tan',  i: 'tan(' },
  { l: 'cot',  i: 'cot(' },  { l: 'sec',  i: 'sec(' },  { l: 'csc',  i: 'csc(' },
  { l: 'log',  i: 'log(' },  { l: 'ln',   i: 'ln('  },  { l: 'exp',  i: 'exp(' },
  { l: '√',    i: 'sqrt(' }, { l: '|x|',  i: 'abs(' },  { l: 'π',    i: 'pi'   },
  { l: 'e',    i: 'e'    },  { l: 'x²',   i: '^2'   },  { l: 'x³',   i: '^3'   },
  { l: 'xⁿ',  i: '^'    },  { l: '(',    i: '('    },  { l: ')',     i: ')'    },
];

const DEFAULT_VP = { xMin: -10, xMax: 10, yMin: -7.5, yMax: 7.5 };

// ── Table Storage (Multiple Tables Support) ───────────────────────
let tables = [
  { name: "Table 1", data: [{ x: '', y: '' }, { x: '', y: '' }, { x: '', y: '' }] }
];
let activeTable = 0;

// ── Helper ────────────────────────────────────────────────────────

let _eid = 0;
function mkEq(expr, colorIdx = 0) {
  return {
    id:      ++_eid,
    expr,
    color:   PALETTE[colorIdx % PALETTE.length],
    style:   'solid',
    width:   2.5,
    visible: true,
  };
}

// ── State ─────────────────────────────────────────────────────────

let state = {
  eqs: [
    mkEq('sin(x)', 0),
    mkEq('x^2-4',  1),
  ],
  vp:          { ...DEFAULT_VP },
  theme:       'default',
  hover:       null,
  showGrid:    true,
  tab:         'eqs',   // 'eqs' | 'table'
  tableRows:   [{ x: '', y: '' }, { x: '', y: '' }, { x: '', y: '' }],
  tableConn:   false,
  tableMarks:  true,
  expandedId:  null,
  axisScale:   { xUnit: '', yUnit: '', xScale: 1, yScale: 1 },
  is3D:        false,
};

// ── DOM refs ──────────────────────────────────────────────────────

const canvas     = document.getElementById('graph-canvas');
const eqInput    = document.getElementById('eq-input');
const errorMsg   = document.getElementById('error-msg');
const eqList     = document.getElementById('eq-list');
const emptyState = document.getElementById('empty-state');
const eqsTab     = document.getElementById('eqs-tab');
const tableTabEl = document.getElementById('table-tab');
const tabBtns    = document.querySelectorAll('.tab-btn');
const coordsEl   = document.getElementById('coords-display');
const vpInfoEl   = document.getElementById('viewport-info');
const themeAccents = { default: '#6366f1', neon: '#00e696', pastel: '#b060d8', classic: '#c07030' };

// ── Resize canvas ─────────────────────────────────────────────────

function resizeCanvas() {
  const wrap = canvas.parentElement;
  canvas.width  = wrap.clientWidth;
  canvas.height = wrap.clientHeight;
}

// ── Redraw ────────────────────────────────────────────────────────

function redraw() {
  const tableData = state.tableRows
    .map(r => ({ x: parseFloat(r.x), y: parseFloat(r.y) }))
    .filter(p => isFinite(p.x) && isFinite(p.y));

  GraphEngine.renderGraph(canvas, {
    eqs:          state.eqs,
    vp:           state.vp,
    theme:        state.theme,
    hover:        state.hover,
    showGrid:     state.showGrid,
    tableData,
    tableConnect: state.tableConn,
    showMarkers:  state.tableMarks,
    axisScale:    state.axisScale,
  });

  // Update viewport info
  const f = n => parseFloat(n.toPrecision(4));
  vpInfoEl.textContent =
    `x [${f(state.vp.xMin)}, ${f(state.vp.xMax)}]  ·  y [${f(state.vp.yMin)}, ${f(state.vp.yMax)}]  ·  Scroll=zoom  ·  Drag=pan`;
}

// ── Add equation ──────────────────────────────────────────────────

function addEquation() {
  const expr = eqInput.value.trim();
  if (!expr) return;

  const err = MathParser.validateExpr(expr);
  if (err) {
    showError(err);
    return;
  }

  clearError();
  const eq = mkEq(expr, state.eqs.length);
  state.eqs = [...state.eqs, eq];
  eqInput.value = '';
  renderEqList();
  redraw();
}

// ── Delete equation (FIXED) ───────────────────────────────────────

function deleteEq(id) {
  state.eqs = state.eqs.filter(e => e.id !== id);
  if (state.expandedId === id) state.expandedId = null;
  renderEqList();
  redraw();
}

// ── Toggle visibility ─────────────────────────────────────────────

function toggleEq(id) {
  state.eqs = state.eqs.map(e =>
    e.id === id ? { ...e, visible: !e.visible } : e
  );
  renderEqList();
  redraw();
}

// ── Duplicate equation ────────────────────────────────────────────

function dupeEq(id) {
  const eq = state.eqs.find(e => e.id === id);
  if (!eq) return;
  const copy = { ...eq, id: ++_eid, color: PALETTE[state.eqs.length % PALETTE.length] };
  state.eqs = [...state.eqs, copy];
  renderEqList();
  redraw();
}

// ── Update equation property ──────────────────────────────────────

function updateEq(id, patch) {
  state.eqs = state.eqs.map(e => e.id === id ? { ...e, ...patch } : e);
  renderEqList();
  redraw();
}

// ── Error display ─────────────────────────────────────────────────

function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.classList.add('show');
}

function clearError() {
  errorMsg.classList.remove('show');
}

// ── Equation type label ────────────────────────────────────────────

function typeLabel(expr) {
  const info = MathParser.classify(expr);
  if (!info) return '?';
  return { function: 'FN', implicit: 'IMP', vertical: 'VRT', horizontal: 'HRZ' }[info.type] || '?';
}

// ── Render equation list ──────────────────────────────────────────

function renderEqList() {
  eqList.innerHTML = '';
  emptyState.style.display = state.eqs.length === 0 ? 'block' : 'none';

  state.eqs.forEach(eq => {
    const expanded = state.expandedId === eq.id;
    const card = document.createElement('div');
    card.className = 'eq-card' + (expanded ? ' expanded' : '') + (!eq.visible ? ' hidden' : '');
    card.dataset.id = eq.id;

    card.innerHTML = `
      <div class="eq-card-header">
        <div class="eq-color-bar" style="background:${eq.color}"></div>
        <div class="eq-label" title="${escHtml(eq.expr)}">${escHtml(eq.expr)}</div>
        <span class="eq-type-badge">${typeLabel(eq.expr)}</span>
        <span class="eq-chevron">▾</span>
      </div>
      <div class="eq-card-body">
        <div class="eq-controls-row">
          <input type="color" class="eq-color-input" value="${eq.color}" title="Pick color">
          <select class="eq-select style-sel">
            <option value="solid"  ${eq.style==='solid'  ?'selected':''}>─── Solid</option>
            <option value="dashed" ${eq.style==='dashed' ?'selected':''}>- - - Dashed</option>
            <option value="dotted" ${eq.style==='dotted' ?'selected':''}>··· Dotted</option>
          </select>
          <select class="eq-select width-sel" style="width:66px">
            ${[1, 1.5, 2, 2.5, 3, 4].map(w =>
              `<option value="${w}" ${eq.width==w?'selected':''}>${w}px</option>`
            ).join('')}
          </select>
        </div>
        <input class="eq-inline-input expr-edit" type="text" value="${escHtml(eq.expr)}" placeholder="Edit equation…">
        <div class="eq-actions">
          <button class="eq-action-btn toggle-btn">${eq.visible ? 'Hide' : 'Show'}</button>
          <button class="eq-action-btn dupe-btn">Duplicate</button>
          <button class="eq-action-btn danger delete-btn">Delete</button>
        </div>
      </div>`;

    // Header click → expand/collapse
    card.querySelector('.eq-card-header').addEventListener('click', () => {
      state.expandedId = (state.expandedId === eq.id) ? null : eq.id;
      renderEqList();
    });

    // Color
    card.querySelector('.eq-color-input').addEventListener('input', e => {
      updateEq(eq.id, { color: e.target.value });
    });

    // Style select
    card.querySelector('.style-sel').addEventListener('change', e => {
      updateEq(eq.id, { style: e.target.value });
    });

    // Width select
    card.querySelector('.width-sel').addEventListener('change', e => {
      updateEq(eq.id, { width: +e.target.value });
    });

    // Inline expression edit
    card.querySelector('.expr-edit').addEventListener('input', e => {
      updateEq(eq.id, { expr: e.target.value });
    });

    // Toggle
    card.querySelector('.toggle-btn').addEventListener('click', e => {
      e.stopPropagation();
      toggleEq(eq.id);
    });

    // Duplicate
    card.querySelector('.dupe-btn').addEventListener('click', e => {
      e.stopPropagation();
      dupeEq(eq.id);
    });

    // Delete — FIXED: direct DOM event, no re-render race
    card.querySelector('.delete-btn').addEventListener('click', e => {
      e.stopPropagation();
      deleteEq(eq.id);
    });

    eqList.appendChild(card);
  });
}

// ── Render table rows ─────────────────────────────────────────────

function renderTableRows() {
  const tbody = document.getElementById('table-rows');
  tbody.innerHTML = '';

  state.tableRows.forEach((row, i) => {
    const div = document.createElement('div');
    div.className = 'table-row';
    div.innerHTML = `
      <input type="text" value="${escHtml(row.x)}" placeholder="x" class="tx-inp">
      <input type="text" value="${escHtml(row.y)}" placeholder="y" class="ty-inp">
      <button class="table-row-del" title="Remove row">×</button>`;

    div.querySelector('.tx-inp').addEventListener('input', e => {
      state.tableRows[i] = { ...state.tableRows[i], x: e.target.value };
      updateTableCount();
      redraw();
    });
    div.querySelector('.ty-inp').addEventListener('input', e => {
      state.tableRows[i] = { ...state.tableRows[i], y: e.target.value };
      updateTableCount();
      redraw();
    });
    div.querySelector('.table-row-del').addEventListener('click', () => {
      state.tableRows = state.tableRows.filter((_, j) => j !== i);
      renderTableRows();
      redraw();
    });

    tbody.appendChild(div);
  });

  updateTableCount();
}

function updateTableCount() {
  const count = state.tableRows.filter(r => r.x !== '' && r.y !== '').length;
  document.getElementById('table-count').textContent = `${count} valid point${count !== 1 ? 's' : ''} plotted`;
}

// ── Keyboard insert ────────────────────────────────────────────────

function insertKey(ins) {
  const el = eqInput;
  const pos = el.selectionStart || 0;
  const val = el.value;
  el.value = val.slice(0, pos) + ins + val.slice(pos);
  el.focus();
  el.setSelectionRange(pos + ins.length, pos + ins.length);
}

// ── Zoom ────────────────────────────────────────────────────────────

function zoom(factor) {
  const v = state.vp;
  const cx = (v.xMin + v.xMax) / 2;
  const cy = (v.yMin + v.yMax) / 2;
  const rx = (v.xMax - v.xMin) / 2 * factor;
  const ry = (v.yMax - v.yMin) / 2 * factor;
  state.vp = { xMin: cx - rx, xMax: cx + rx, yMin: cy - ry, yMax: cy + ry };
  redraw();
}

function resetView() {
  state.vp = { ...DEFAULT_VP };
  redraw();
}

// ── Canvas interactions ────────────────────────────────────────────

let panStart = null;

function getCanvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    cx: (e.clientX - rect.left) * (canvas.width / rect.width),
    cy: (e.clientY - rect.top) * (canvas.height / rect.height),
  };
}

canvas.addEventListener('mousemove', e => {
  const { cx, cy } = getCanvasPoint(e);
  const v = state.vp;
  const mx = GraphEngine.toMth.x(cx, v, canvas.width);
  const my = GraphEngine.toMth.y(cy, v, canvas.height);
  state.hover = { x: mx, y: my };

  // Update coords display
  coordsEl.classList.add('hovering');
  coordsEl.innerHTML =
    `<span class="coord-label">x</span> <span class="coord-val">${mx.toFixed(4)}</span>` +
    `  <span class="coord-label">y</span> <span class="coord-val">${my.toFixed(4)}</span>`;

  // Pan dragging
  if (panStart) {
    const dx = (cx - panStart.cx) / canvas.width * (panStart.sv.xMax - panStart.sv.xMin);
    const dy = (cy - panStart.cy) / canvas.height * (panStart.sv.yMax - panStart.sv.yMin);
    state.vp = {
      xMin: panStart.sv.xMin - dx,
      xMax: panStart.sv.xMax - dx,
      yMin: panStart.sv.yMin + dy,
      yMax: panStart.sv.yMax + dy,
    };
  }
  redraw();
});

canvas.addEventListener('mousedown', e => {
  const { cx, cy } = getCanvasPoint(e);
  panStart = { cx, cy, sv: { ...state.vp } };
  canvas.style.cursor = 'grabbing';
});

canvas.addEventListener('mouseup', () => {
  panStart = null;
  canvas.style.cursor = 'crosshair';
});

canvas.addEventListener('mouseleave', () => {
  panStart = null;
  state.hover = null;
  canvas.style.cursor = 'crosshair';
  coordsEl.classList.remove('hovering');
  coordsEl.innerHTML = `<span class="coord-label">Hover over graph</span>`;
  redraw();
});

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const { cx, cy } = getCanvasPoint(e);
  const v = state.vp;
  if (e.ctrlKey) {
    // Pinch / spread to zoom
    const mx = GraphEngine.toMth.x(cx, v, canvas.width);
    const my = GraphEngine.toMth.y(cy, v, canvas.height);
    const f  = e.deltaY > 0 ? 1.08 : 0.92;
    state.vp = {
      xMin: mx + (v.xMin - mx) * f,
      xMax: mx + (v.xMax - mx) * f,
      yMin: my + (v.yMin - my) * f,
      yMax: my + (v.yMax - my) * f,
    };
  } else {
    // Two-finger scroll to pan
    const dx = (e.deltaX / canvas.width) * (v.xMax - v.xMin);
    const dy = (e.deltaY / canvas.height) * (v.yMax - v.yMin);
    state.vp = {
      xMin: v.xMin + dx,
      xMax: v.xMax + dx,
      yMin: v.yMin - dy,
      yMax: v.yMax - dy,
    };
  }
  redraw();
}, { passive: false });

// Touch support (pinch + pan)
let lastTouches = null;
canvas.addEventListener('touchstart', e => {
  e.preventDefault();
  lastTouches = e.touches;
}, { passive: false });

canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  const t = e.touches;
  if (t.length === 1 && lastTouches && lastTouches.length === 1) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const dx = (t[0].clientX - lastTouches[0].clientX) * scaleX;
    const dy = (t[0].clientY - lastTouches[0].clientY) * scaleY;
    const v = state.vp;
    const dmx = dx / canvas.width * (v.xMax - v.xMin);
    const dmy = dy / canvas.height * (v.yMax - v.yMin);
    state.vp = { xMin: v.xMin - dmx, xMax: v.xMax - dmx, yMin: v.yMin + dmy, yMax: v.yMax + dmy };
  } else if (t.length === 2 && lastTouches && lastTouches.length === 2) {
    const d1 = Math.hypot(lastTouches[0].clientX - lastTouches[1].clientX, lastTouches[0].clientY - lastTouches[1].clientY);
    const d2 = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const factor = d1 / d2;
    zoom(factor);
  }
  lastTouches = t;
  redraw();
}, { passive: false });

canvas.addEventListener('touchend', () => { lastTouches = null; });

// ── Theme ─────────────────────────────────────────────────────────

function setTheme(name) {
  state.theme = name;
  document.documentElement.setAttribute('data-theme', name);
  // Update active pill styles
  document.querySelectorAll('.theme-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.theme === name);
  });
  redraw();
}

// ── Tab switching ─────────────────────────────────────────────────

function setTab(name) {
  state.tab = name;
  tabBtns.forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  eqsTab.style.display  = (name === 'eqs')   ? 'flex' : 'none';
  tableTabEl.style.display = (name === 'table') ? 'flex' : 'none';
}

// ── Axis Scale ─────────────────────────────────────────────────────

function initAxisScale() {
  const inputs = {
    xUnit:  document.getElementById('axis-x-unit'),
    yUnit:  document.getElementById('axis-y-unit'),
    xScale: document.getElementById('axis-x-scale'),
    yScale: document.getElementById('axis-y-scale'),
  };
  Object.keys(inputs).forEach(key => {
    inputs[key].addEventListener('input', e => {
      const val = key.includes('Scale') ? (parseFloat(e.target.value) || 1) : e.target.value;
      state.axisScale = { ...state.axisScale, [key]: val };
      redraw();
    });
  });
}

// ── Build Quick Keys ───────────────────────────────────────────────

function buildQuickKeys() {
  const grid = document.getElementById('keys-grid');
  KEYS.forEach(k => {
    const btn = document.createElement('button');
    btn.className = 'key-btn';
    btn.textContent = k.l;
    btn.title = `Insert: ${k.i}`;
    btn.addEventListener('click', () => insertKey(k.i));
    grid.appendChild(btn);
  });
}

// ── Build Examples ─────────────────────────────────────────────────

function buildExamples() {
  const grid = document.getElementById('examples-grid');
  EXAMPLES.forEach(([label, expr]) => {
    const btn = document.createElement('button');
    btn.className = 'example-btn';
    btn.textContent = label;
    btn.title = expr;
    btn.addEventListener('click', () => {
      const eq = mkEq(expr, state.eqs.length);
      state.eqs = [...state.eqs, eq];
      renderEqList();
      redraw();
    });
    grid.appendChild(btn);
  });
}

// ── Init toolbar ───────────────────────────────────────────────────

function initToolbar() {
  document.getElementById('btn-zoom-in').addEventListener('click',  () => zoom(0.72));
  document.getElementById('btn-zoom-out').addEventListener('click', () => zoom(1.38));
  document.getElementById('btn-reset').addEventListener('click',    resetView);
  document.getElementById('btn-grid').addEventListener('click', () => {
    state.showGrid = !state.showGrid;
    document.getElementById('btn-grid').classList.toggle('active', state.showGrid);
    redraw();
  });

  document.getElementById('downloadGraphBtn').addEventListener('click', () => {
    const mainCanvas = document.getElementById('graph-canvas');
    const plotCanvas = document.getElementById('plotModeOverlay');
    if (!mainCanvas) return;

    // Merge overlapping canvases if plot mode exists
    let targetCanvas = mainCanvas;
    if (plotCanvas) {
      const offscreen = document.createElement('canvas');
      offscreen.width = mainCanvas.width;
      offscreen.height = mainCanvas.height;
      const ctx = offscreen.getContext('2d');
      ctx.drawImage(mainCanvas, 0, 0);
      ctx.drawImage(plotCanvas, 0, 0);
      targetCanvas = offscreen;
    }

    const link = document.createElement('a');
    link.download = 'mathverse-graph.png';
    link.href = targetCanvas.toDataURL('image/png', 1.0);
    link.click();
  });
  // Theme pills
  document.querySelectorAll('.theme-pill').forEach(btn => {
    btn.addEventListener('click', () => setTheme(btn.dataset.theme));
  });
}

// ── Init table tab ─────────────────────────────────────────────────

function updateTableSelector() {
  const sel = document.getElementById('tableSelector');
  if (!sel) return;
  sel.innerHTML = '';
  tables.forEach((t, i) => {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = t.name;
    if (i === activeTable) opt.selected = true;
    sel.appendChild(opt);
  });
}

function initTableTab() {
  document.getElementById('add-row-btn').addEventListener('click', () => {
    tables[activeTable].data = [...tables[activeTable].data, { x: '', y: '' }];
    state.tableRows = tables[activeTable].data;
    renderTableRows();
  });

  document.getElementById('table-connect').addEventListener('change', e => {
    state.tableConn = e.target.checked;
    redraw();
  });

  document.getElementById('table-markers').addEventListener('change', e => {
    state.tableMarks = e.target.checked;
    redraw();
  });

  // Table Switching & Creation Logic
  const sel = document.getElementById('tableSelector');
  if (sel) {
    sel.addEventListener('change', e => {
      activeTable = parseInt(e.target.value, 10);
      state.tableRows = tables[activeTable].data;
      renderTableRows();
      redraw();
    });
  }

  const addBtn = document.getElementById('addTableBtn');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      const name = prompt("Enter table name:", "Table " + (tables.length + 1));
      if (name !== null) {
        const newTable = {
          name: name || "Table " + (tables.length + 1),
          data: [{ x: '', y: '' }, { x: '', y: '' }, { x: '', y: '' }]
        };
        tables.push(newTable);
        activeTable = tables.length - 1;
        state.tableRows = tables[activeTable].data;
        updateTableSelector();
        renderTableRows();
        redraw();
      }
    });
  }

  const renameBtn = document.getElementById('renameTableBtn');
  if (renameBtn) {
    renameBtn.addEventListener('click', () => {
      const name = prompt("Rename table:", tables[activeTable].name);
      if (name !== null && name.trim() !== "") {
        tables[activeTable].name = name.trim();
        updateTableSelector();
      }
    });
  }

  updateTableSelector();
}

// ── Escape HTML helper ─────────────────────────────────────────────

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Bootstrap ─────────────────────────────────────────────────────

function init() {
  // Canvas size
  resizeCanvas();
  const ro = new ResizeObserver(() => { resizeCanvas(); redraw(); });
  ro.observe(canvas.parentElement);

  // Input events
  eqInput.addEventListener('keydown', e => { if (e.key === 'Enter') addEquation(); });
  eqInput.addEventListener('input',   () => clearError());
  document.getElementById('add-btn').addEventListener('click', addEquation);

  // Tabs
  tabBtns.forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  setTab('eqs');

  // Build UI
  buildQuickKeys();
  buildExamples();
  initToolbar();
  initTableTab();
  initAxisScale();

  // Render initial state
  renderEqList();
  renderTableRows();
  redraw();

  // Initialize grid button state
  document.getElementById('btn-grid').classList.toggle('active', state.showGrid);
}

document.addEventListener('DOMContentLoaded', init);
