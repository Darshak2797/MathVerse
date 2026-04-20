// ============================================================
// === PLOT MODE START ===
// MathVerse Plot Mode Add-on  |  Version 1.0
// ADD-ON ONLY — does NOT modify any existing code.
// Drop this file into your project folder and add ONE line
// to index.html (see instructions at bottom of this file).
// ============================================================

(function () {
  'use strict';

  // ── State ────────────────────────────────────────────────
  var plotModeActive = false;
  var plotPoints = [];      // { px, py, gx, gy } per point
  var overlayCanvas = null;
  var overlayCtx = null;
  var animFrameId = null;

  // ── Wait for DOM ─────────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // ── Retry until the main canvas is available ─────────────
  function init() {
    var attempts = 0;
    var interval = setInterval(function () {
      attempts++;
      var mainCanvas = getMainCanvas();
      if (mainCanvas) {
        clearInterval(interval);
        setup(mainCanvas);
      }
      if (attempts > 100) clearInterval(interval); // give up after ~5s
    }, 50);
  }

  // ── Find the main graph canvas ───────────────────────────
  function getMainCanvas() {
    // Most graphing apps use id="graphCanvas" or a lone <canvas>
    return (
      document.getElementById('graphCanvas') ||
      document.getElementById('canvas') ||
      document.querySelector('.graph-area canvas') ||
      document.querySelector('.canvas-wrapper canvas') ||
      document.querySelector('canvas')
    );
  }

  // ── Core Setup ───────────────────────────────────────────
  function setup(mainCanvas) {
    buildOverlayCanvas(mainCanvas);
    buildButton();
    buildClearButton();
    buildStatusBadge();
    startRenderLoop(mainCanvas);
    observeResize(mainCanvas);
  }

  // === COORD FIX START ===
  /**
   * Resiliently gets the current viewport (mathematical bounds) from the main application.
   */
  function getViewport() {
    // The main app (`app.js` or `MathVerse.jsx`) exposes its state globally.
    if (window.state && window.state.vp) {
      return window.state.vp;
    }
    // Fallback for other potential state names
    if (window.graphState && window.graphState.vp) {
      return window.graphState.vp;
    }
    // Final fallback to a default viewport if nothing is found
    return { xMin: -10, xMax: 10, yMin: -7.5, yMax: 7.5 };
  }
  // === COORD FIX END ===

  // ── Overlay Canvas (layered ABOVE main canvas) ───────────
  function buildOverlayCanvas(mainCanvas) {
    var parent = mainCanvas.parentElement;

    // Make parent a positioning context if it isn't already
    var parentStyle = window.getComputedStyle(parent);
    if (parentStyle.position === 'static') {
      parent.style.position = 'relative';
    }

    overlayCanvas = document.createElement('canvas');
    overlayCanvas.id = 'plotModeOverlay';
    overlayCanvas.width = mainCanvas.width;
    overlayCanvas.height = mainCanvas.height;

    // Layer it exactly over the main canvas
    overlayCanvas.style.cssText = [
      'position:absolute',
      'top:0',
      'left:0',
      'width:100%',
      'height:100%',
      'pointer-events:none',   // OFF by default — pass clicks through
      'z-index:10',
      'cursor:crosshair'
    ].join(';');

    parent.appendChild(overlayCanvas);
    overlayCtx = overlayCanvas.getContext('2d');

    // Click handler (only fires when Plot Mode is ON)
    overlayCanvas.addEventListener('click', function (e) {
      if (!plotModeActive) return;

      // === COORD FIX START ===
      var rect = overlayCanvas.getBoundingClientRect();
      var pixelX = e.clientX - rect.left;
      var pixelY = e.clientY - rect.top;
      console.log("CLICK DETECTED - Pixel:", pixelX.toFixed(0), pixelY.toFixed(0));

      var vp = getViewport();
      var graphX, graphY;

      if (window.GraphEngine && window.GraphEngine.toMth) {
        graphX = window.GraphEngine.toMth.x(pixelX, vp, overlayCanvas.width);
        graphY = window.GraphEngine.toMth.y(pixelY, vp, overlayCanvas.height);
      } else {
        // Fallback calculation if GraphEngine is not on window
        graphX = vp.xMin + (pixelX / overlayCanvas.width) * (vp.xMax - vp.xMin);
        graphY = vp.yMax - (pixelY / overlayCanvas.height) * (vp.yMax - vp.yMin);
      }
      console.log("Converted to Graph:", graphX.toFixed(2), graphY.toFixed(2));

      // Store the MATH coordinates. The render loop will handle drawing.
      plotPoints.push({
        graphX: graphX,
        graphY: graphY
      });
      // === COORD FIX END ===

      // Force UI updates manually instead of relying on the render loop
      var clearBtn = document.getElementById('plotModeClearBtn');
      if (clearBtn) clearBtn.style.display = 'inline-flex';
      updateStatusBadge();
    });

    // === COORDINATE DISPLAY START ===
    // 1. Create floating live coordinates tooltip
    var coordsDisplay = document.createElement('div');
    coordsDisplay.id = 'plotModeCoordsDisplay';
    coordsDisplay.style.cssText = [
      'position:absolute', 'background:rgba(20, 20, 20, 0.8)',
      'color:yellow', 'font-size:12px', 'font-family:Arial, sans-serif',
      'padding:4px 8px', 'border-radius:4px', 'pointer-events:none',
      'z-index:9999', 'display:none', 'border:1px solid rgba(255,255,255,0.2)'
    ].join(';');
    parent.appendChild(coordsDisplay);

    // 2. Update coords on mousemove
    overlayCanvas.addEventListener('mousemove', function (e) {
      if (!plotModeActive) {
        coordsDisplay.style.display = 'none';
        return;
      }
      var rect = overlayCanvas.getBoundingClientRect();
      var pixelX = e.clientX - rect.left;
      var pixelY = e.clientY - rect.top;

      // === COORD FIX START ===
      var vp = getViewport();
      var graphX, graphY;

      if (window.GraphEngine && window.GraphEngine.toMth) {
        graphX = window.GraphEngine.toMth.x(pixelX, vp, overlayCanvas.width);
        graphY = window.GraphEngine.toMth.y(pixelY, vp, overlayCanvas.height);
      } else {
        graphX = vp.xMin + (pixelX / overlayCanvas.width) * (vp.xMax - vp.xMin);
        graphY = vp.yMax - (pixelY / overlayCanvas.height) * (vp.yMax - vp.yMin);
      }

      coordsDisplay.style.display = 'block';
      coordsDisplay.style.left = (pixelX + 15) + 'px';
      coordsDisplay.style.top = (pixelY + 15) + 'px';
      coordsDisplay.innerText = "X: " + graphX.toFixed(2) + " , Y: " + graphY.toFixed(2);
      // === COORD FIX END ===
    });

    overlayCanvas.addEventListener('mouseleave', function () { coordsDisplay.style.display = 'none'; });
    // === COORDINATE DISPLAY END ===
  }

  // ── Render Loop ──────────────────────────────────────────
  function startRenderLoop(mainCanvas) {
    function loop() {
      // Sync overlay size to main canvas in case it resized
      if (overlayCanvas.width !== mainCanvas.width ||
        overlayCanvas.height !== mainCanvas.height) {
        overlayCanvas.width = mainCanvas.width;
        overlayCanvas.height = mainCanvas.height;
      }
      // === COORD FIX START ===
      // Always render if plot mode is active to handle pan/zoom from the main app
      if (plotModeActive) {
        renderOverlay();
      } else {
        // If mode was just turned off, clear the canvas one last time
        overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
      }
      // === COORD FIX END ===
      animFrameId = requestAnimationFrame(loop);
    }
    animFrameId = requestAnimationFrame(loop);
  }

  // ── Draw Overlay ─────────────────────────────────────────
  function renderOverlay() {
    // === COORD FIX START ===
    var ctx = overlayCtx;
    var w = overlayCanvas.width;
    var h = overlayCanvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!plotModeActive || plotPoints.length === 0) return;

    var vp = getViewport();

    // Project all stored math coordinates to screen coordinates for this frame
    var screenPoints = plotPoints.map(function (p) {
      if (window.GraphEngine && window.GraphEngine.toCV) {
        return {
          x: window.GraphEngine.toCV.x(p.graphX, vp, w),
          y: window.GraphEngine.toCV.y(p.graphY, vp, h)
        };
      } else {
        // Fallback calculation
        var screenX = (p.graphX - vp.xMin) / (vp.xMax - vp.xMin) * w;
        var screenY = (vp.yMax - p.graphY) / (vp.yMax - vp.yMin) * h;
        return { x: screenX, y: screenY };
      }
    });

    // Draw connecting lines
    if (screenPoints.length > 1) {
      ctx.beginPath();
      ctx.moveTo(screenPoints[0].x, screenPoints[0].y);
      for (var i = 1; i < screenPoints.length; i++) {
        ctx.lineTo(screenPoints[i].x, screenPoints[i].y);
      }
      ctx.strokeStyle = 'blue';
      ctx.stroke();
    }

    // Draw points and labels using the fresh screen coordinates
    screenPoints.forEach(function (p, i) {
      var originalPoint = plotPoints[i]; // Get original point for graph coords
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, 2 * Math.PI);
      ctx.fillStyle = 'red';
      ctx.fill();

      // Coordinate Label
      ctx.font = "12px Arial";
      var text = "(" + originalPoint.graphX.toFixed(2) + ", " + originalPoint.graphY.toFixed(2) + ")";
      var tWidth = ctx.measureText(text).width;
      ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
      ctx.fillRect(p.x + 5, p.y - 20, tWidth + 6, 16);
      ctx.fillStyle = "yellow";
      ctx.fillText(text, p.x + 8, p.y - 8);
    });
    // === COORD FIX END ===
  }

  // ── Plot Mode Button ─────────────────────────────────────
  function buildButton() {
    var btn = document.createElement('button');
    btn.id = 'plotModeBtn';
    btn.textContent = '✏ Plot Mode';
    btn.title = 'Toggle Plot Mode — click on the graph to drop points';

    btn.style.cssText = [
      'display:inline-flex',
      'align-items:center',
      'gap:4px',
      'padding:6px 12px',
      'border-radius:6px',
      'border:none',
      'background:transparent',
      'color:inherit',
      'font-size:13px',
      'cursor:pointer',
      'transition:background 0.2s, color 0.2s, border-color 0.2s',
      'white-space:nowrap'
    ].join(';');

    btn.addEventListener('click', function () {
      plotModeActive = !plotModeActive;
      overlayCanvas.style.pointerEvents = plotModeActive ? 'all' : 'none';
      updateButtonState(btn);
      updateStatusBadge();
    });

    // Insert next to the "⊞ Table" button
    var inserted = tryInsertNextToTable(btn);
    if (!inserted) {
      // Fallback: append to header / sidebar / body
      var header = document.querySelector('header') ||
        document.querySelector('.sidebar') ||
        document.querySelector('.controls') ||
        document.body;
      header.appendChild(btn);
    }
  }

  function tryInsertNextToTable(btn) {
    // Look for buttons containing "Table" text
    var allBtns = document.querySelectorAll('button, [role="tab"], .tab-btn, .tab');
    for (var i = 0; i < allBtns.length; i++) {
      if (/table/i.test(allBtns[i].textContent)) {
        allBtns[i].parentNode.insertBefore(btn, allBtns[i].nextSibling);
        return true;
      }
    }
    return false;
  }

  function updateButtonState(btn) {
    if (plotModeActive) {
      btn.style.background = 'rgba(255,80,160,0.9)';
      btn.style.color = '#fff';
      btn.style.border = 'none';
      btn.style.outline = 'none';
      btn.style.boxShadow = 'none';
      btn.textContent = '✏ Plot Mode ON';
    } else {
      btn.style.background = 'transparent';
      btn.style.color = 'inherit';
      btn.style.border = 'none';
      btn.style.outline = 'none';
      btn.style.boxShadow = 'none';
      btn.textContent = '✏ Plot Mode';
    }
  }

  // ── Clear Plot Button ─────────────────────────────────────
  function buildClearButton() {
    var btn = document.createElement('button');
    btn.id = 'plotModeClearBtn';
    btn.textContent = '🗑 Clear Plot';
    btn.title = 'Remove all plotted points (does NOT affect equations or table data)';

    btn.style.cssText = [
      'display:none',        // hidden until first point is added
      'align-items:center',
      'gap:4px',
      'padding:5px 10px',
      'border-radius:6px',
      'border:1px solid rgba(255,80,160,0.3)',
      'background:transparent',
      'color:rgba(255,80,160,0.85)',
      'font-size:12px',
      'cursor:pointer',
      'transition:background 0.2s',
      'white-space:nowrap',
      'margin-left:4px'
    ].join(';');

    btn.addEventListener('mouseover', function () {
      btn.style.background = 'rgba(255,80,160,0.1)';
    });
    btn.addEventListener('mouseout', function () {
      btn.style.background = 'transparent';
    });

    btn.addEventListener('click', function () {
      plotPoints = [];
      renderOverlay();
      btn.style.display = 'none';
      updateStatusBadge();
    });

    // Intercept overlay click to show clear btn
    overlayCanvas.addEventListener('click', function () {
      if (plotModeActive) {
        btn.style.display = 'inline-flex';
        updateStatusBadge();
      }
    });

    // Place right after the Plot Mode button
    var plotBtn = document.getElementById('plotModeBtn');
    if (plotBtn && plotBtn.parentNode) {
      plotBtn.parentNode.insertBefore(btn, plotBtn.nextSibling);
    } else {
      document.body.appendChild(btn);
    }
  }

  // ── Status Badge (small HUD on the graph) ───────────────
  function buildStatusBadge() {
    var badge = document.createElement('div');
    badge.id = 'plotModeBadge';
    badge.style.cssText = [
      'position:absolute',
      'bottom:8px',
      'left:8px',
      'background:rgba(255,80,160,0.85)',
      'color:#fff',
      'font-size:11px',
      'font-family:monospace',
      'padding:3px 8px',
      'border-radius:4px',
      'pointer-events:none',
      'z-index:20',
      'display:none',
      'white-space:nowrap'
    ].join(';');

    overlayCanvas.parentElement.appendChild(badge);
  }

  function updateStatusBadge() {
    var badge = document.getElementById('plotModeBadge');
    if (!badge) return;
    if (plotModeActive) {
      badge.style.display = 'block';
      badge.textContent = '✏ Plot Mode  |  ' + plotPoints.length + ' point' +
        (plotPoints.length !== 1 ? 's' : '');
    } else {
      badge.style.display = 'none';
    }
  }

  // ── Resize Observer ──────────────────────────────────────
  function observeResize(mainCanvas) {
    if (typeof ResizeObserver === 'undefined') return;
    var ro = new ResizeObserver(function () {
      overlayCanvas.width = mainCanvas.width;
      overlayCanvas.height = mainCanvas.height;
      renderOverlay();
    });
    ro.observe(mainCanvas);
  }

  // === PLOT MODE END ===
})();
