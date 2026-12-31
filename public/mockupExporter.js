/* ============================================================================
 * mockupExporter.js — Standalone Client-Side Solar Mockup PNG Exporter
 * ----------------------------------------------------------------------------
 * Completely isolated HTML5 Canvas generator for:
 *   1. elevated-structure.png (elevated galvanized steel girder frame,
 *      columns, concrete footing blocks, realistic elevated drop shadow)
 *   2. l2l-layout.png (low-to-low close-mounted rows, low-profile base
 *      blocks/rails, tighter ground-level shadows, clear row spacing)
 *
 * - 100% browser-side, zero external APIs, zero backend, zero paid services.
 * - Zero mutations to existing app state, CSS, formulas, maps, or storage.
 * - Safe to drop into GitHub Pages or Vite (./public/mockupExporter.js).
 * ============================================================================ */
(function () {
  'use strict';

  if (window.MockupExporter && window.MockupExporter.__initialized) {
    return;
  }

  var MODAL_ID = 'mxe-modal-overlay';
  var STYLE_ID = 'mxe-isolated-styles';
  var MAX_CANVAS_DIM = 1400;

  var state = {
    bgImage: null,
    bgName: '',
    bgWidth: 1024,
    bgHeight: 768,
    rows: 4,
    cols: 6,
    splitAfterRow: 0, // 0 = single array; >0 = visual walkway split (like upper/lower roof blocks)
    tiltDeg: 18,
    rotationDeg: 0,
    offsetX: 0,
    offsetY: 0,
    scalePct: 100,
    rowSpacingPct: 48,
    elevationHeight: 42,
    shadowAngleDeg: 125,
    shadowStrengthPct: 52,
    readOnlySourceNote: '',
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragBaseOffsetX: 0,
    dragBaseOffsetY: 0,
    modalEl: null,
    elevCanvas: null,
    l2lCanvas: null,
    statusEl: null,
    cleanupFns: [],
  };

  /* ------------------------------------------------------------------------
   * 1. Read-Only App State Inspection (never writes or mutates anything)
   * ------------------------------------------------------------------------ */
  function readAppPanelConfigSafe() {
    try {
      // Optional direct global read-only hooks if present in host app
      if (typeof window.rows === 'number' && window.rows > 0 && typeof window.panelsPerRow === 'number' && window.panelsPerRow > 0) {
        return {
          rows: clamp(Math.round(window.rows), 1, 16),
          cols: clamp(Math.round(window.panelsPerRow), 1, 24),
          note: 'Read-only detected: ' + Math.round(window.rows) + ' rows × ' + Math.round(window.panelsPerRow) + ' panels/row',
        };
      }

      if (window.solarProject && Array.isArray(window.solarProject.panels) && window.solarProject.panels.length > 0) {
        var countGlobal = window.solarProject.panels.length;
        var gridG = suggestGrid(countGlobal);
        return {
          rows: gridG.rows,
          cols: gridG.cols,
          note: 'Read-only detected ' + countGlobal + ' panels from active project (suggested ' + gridG.rows + ' × ' + gridG.cols + ')',
        };
      }

      if (typeof window.panelCount === 'number' && window.panelCount > 0) {
        var gridP = suggestGrid(window.panelCount);
        return {
          rows: gridP.rows,
          cols: gridP.cols,
          note: 'Read-only detected ' + window.panelCount + ' panels (suggested ' + gridP.rows + ' × ' + gridP.cols + ')',
        };
      }

      // Safe read-only inspection of Shahid Electrical Solar Energy localStorage
      var raw = window.localStorage && window.localStorage.getItem('msd_projects_v1');
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          var sorted = parsed.slice().sort(function (a, b) {
            return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
          });
          var latest = sorted[0];
          var panelCount = latest && Array.isArray(latest.panels) ? latest.panels.length : 0;
          var tilt = latest && latest.roofs && latest.roofs[0] && latest.roofs[0].rules
            ? Number(latest.roofs[0].rules.tiltDeg)
            : NaN;
          if (panelCount > 0) {
            var g = suggestGrid(panelCount);
            return {
              rows: g.rows,
              cols: g.cols,
              tiltDeg: Number.isFinite(tilt) ? clamp(Math.round(tilt), 5, 45) : undefined,
              note:
                'Read-only from "' +
                String(latest.name || 'Saved Project') +
                '": ' +
                panelCount +
                ' panels (suggested ' +
                g.rows +
                ' × ' +
                g.cols +
                ')',
            };
          }
        }
      }
    } catch (_err) {
      // Never break if storage is unavailable or blocked
    }
    return null;
  }

  function suggestGrid(total) {
    var safeTotal = clamp(Math.round(total), 1, 240);
    var bestRows = Math.max(1, Math.round(Math.sqrt(safeTotal / 1.5)));
    var bestCols = Math.ceil(safeTotal / bestRows);
    return {
      rows: clamp(bestRows, 1, 12),
      cols: clamp(bestCols, 1, 20),
    };
  }

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function degToRad(d) {
    return (d * Math.PI) / 180;
  }

  /* ------------------------------------------------------------------------
   * 2. Scoped CSS Injection (strictly .mxe-* prefix, zero global overrides)
   * ------------------------------------------------------------------------ */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.mxe-overlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.68);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;font-family:"Plus Jakarta Sans",system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-sizing:border-box;}' +
      '.mxe-overlay *{box-sizing:border-box;}' +
      '.mxe-dialog{background:#f8fafc;color:#0f172a;width:100%;max-width:1240px;max-height:94vh;border-radius:12px;box-shadow:0 24px 64px rgba(2,6,23,.45);display:flex;flex-direction:column;overflow:hidden;border:1px solid #cbd5e1;}' +
      '.mxe-header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 20px;background:#0f172a;color:#f8fafc;border-bottom:1px solid #1e293b;}' +
      '.mxe-title-wrap{display:flex;flex-direction:column;gap:2px;}' +
      '.mxe-title{font-size:15px;font-weight:700;margin:0;letter-spacing:-0.01em;}' +
      '.mxe-subtitle{font-size:11.5px;color:#94a3b8;margin:0;}' +
      '.mxe-close{background:#1e293b;color:#f1f5f9;border:1px solid #334155;border-radius:6px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;}' +
      '.mxe-close:hover{background:#334155;}' +
      '.mxe-body{display:grid;grid-template-columns:300px 1fr;gap:0;overflow:hidden;flex:1;min-height:0;}' +
      '@media(max-width:960px){.mxe-body{grid-template-columns:1fr;overflow-y:auto;}}' +
      '.mxe-sidebar{background:#ffffff;border-right:1px solid #e2e8f0;padding:14px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;}' +
      '@media(max-width:960px){.mxe-sidebar{border-right:none;border-bottom:1px solid #e2e8f0;overflow-y:visible;}}' +
      '.mxe-section{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;}' +
      '.mxe-section-title{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#475569;margin:0;}' +
      '.mxe-btn-row{display:flex;gap:6px;flex-wrap:wrap;}' +
      '.mxe-btn{appearance:none;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;border-radius:6px;padding:7px 10px;font-size:12px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background .15s,border-color .15s;}' +
      '.mxe-btn:hover{background:#f1f5f9;border-color:#94a3b8;}' +
      '.mxe-btn-primary{background:#d97706;border-color:#b45309;color:#ffffff;}' +
      '.mxe-btn-primary:hover{background:#b45309;border-color:#92400e;}' +
      '.mxe-btn-dark{background:#0f172a;border-color:#0f172a;color:#ffffff;}' +
      '.mxe-btn-dark:hover{background:#1e293b;}' +
      '.mxe-btn-file{position:relative;overflow:hidden;flex:1;}' +
      '.mxe-btn-file input[type="file"]{position:absolute;inset:0;opacity:0;cursor:pointer;}' +
      '.mxe-grid-2{display:grid;grid-template-columns:1fr 1fr;gap:8px;}' +
      '.mxe-field{display:flex;flex-direction:column;gap:3px;}' +
      '.mxe-label{display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:600;color:#334155;}' +
      '.mxe-val{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:11px;color:#0f172a;}' +
      '.mxe-input-num{width:100%;padding:5px 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:12px;font-family:"IBM Plex Mono",ui-monospace,monospace;background:#ffffff;color:#0f172a;}' +
      '.mxe-range{width:100%;accent-color:#d97706;cursor:pointer;margin:2px 0;}' +
      '.mxe-note{font-size:11px;line-height:1.4;padding:7px 9px;border-radius:6px;background:#fffbeb;border:1px solid #fde68a;color:#92400e;}' +
      '.mxe-note-ok{background:#ecfdf5;border-color:#a7f3d0;color:#065f46;}' +
      '.mxe-note-info{background:#eff6ff;border-color:#bfdbfe;color:#1e40af;}' +
      '.mxe-workspace{padding:16px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;min-height:0;}' +
      '.mxe-hint{font-size:11.5px;color:#475569;margin:0;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;}' +
      '.mxe-previews{display:grid;grid-template-columns:1fr 1fr;gap:14px;}' +
      '@media(max-width:780px){.mxe-previews{grid-template-columns:1fr;}}' +
      '.mxe-card{background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 2px 8px rgba(15,23,42,.05);}' +
      '.mxe-card-head{display:flex;align-items:center;justify-content:space-between;padding:9px 12px;background:#f1f5f9;border-bottom:1px solid #e2e8f0;gap:8px;}' +
      '.mxe-card-title{font-size:12.5px;font-weight:700;color:#0f172a;margin:0;}' +
      '.mxe-card-tag{font-size:10.5px;font-weight:600;color:#475569;background:#e2e8f0;padding:2px 7px;border-radius:4px;}' +
      '.mxe-canvas-wrap{background:#0f172a;display:flex;align-items:center;justify-content:center;padding:6px;position:relative;user-select:none;touch-action:none;}' +
      '.mxe-canvas{max-width:100%;max-height:460px;width:auto;height:auto;display:block;border-radius:4px;cursor:grab;background:#cbd5e1;}' +
      '.mxe-canvas:active{cursor:grabbing;}' +
      '.mxe-card-foot{padding:9px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;border-top:1px solid #e2e8f0;background:#ffffff;}' +
      '.mxe-filename{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:11px;color:#64748b;}' +
      '.mxe-footer{padding:11px 20px;background:#ffffff;border-top:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;}' +
      '.mxe-footer-meta{font-size:11.5px;color:#64748b;}';
    document.head.appendChild(style);
  }

  /* ------------------------------------------------------------------------
   * 3. Image Upload & Best-Effort Roof Canvas/Map Capture
   * ------------------------------------------------------------------------ */
  function loadUploadedImage(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      var img = new Image();
      img.onload = function () {
        var sized = fitDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height);
        state.bgImage = img;
        state.bgWidth = sized.w;
        state.bgHeight = sized.h;
        state.bgName = file.name || 'roof-image';
        setStatus('Loaded "' + state.bgName + '" (' + sized.w + ' × ' + sized.h + ' px). Drag either preview to align.', 'ok');
        renderBoth();
      };
      img.onerror = function () {
        setStatus('Could not read the selected image file. Please try a PNG or JPG image.', 'warn');
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function fitDimensions(w, h) {
    var safeW = Math.max(320, Math.round(w || 1024));
    var safeH = Math.max(240, Math.round(h || 768));
    var scale = Math.min(1, MAX_CANVAS_DIM / Math.max(safeW, safeH));
    return {
      w: Math.round(safeW * scale),
      h: Math.round(safeH * scale),
    };
  }

  function loadCorsImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('CORS blocked')); };
      img.src = src;
    });
  }

  function captureCurrentRoofView() {
    setStatus('Capturing current roof canvas / satellite view...', 'info');

    // Attempt 1: Leaflet map container tile capture (cleanly checks CORS)
    var leafletEl = document.querySelector('.leaflet-container');
    if (leafletEl) {
      var rect = leafletEl.getBoundingClientRect();
      if (rect.width >= 100 && rect.height >= 100) {
        var sized = fitDimensions(rect.width, rect.height);
        var ratioX = sized.w / rect.width;
        var ratioY = sized.h / rect.height;
        var off = document.createElement('canvas');
        off.width = sized.w;
        off.height = sized.h;
        var octx = off.getContext('2d');
        octx.fillStyle = '#d6d3d1';
        octx.fillRect(0, 0, off.width, off.height);

        var tiles = Array.prototype.slice.call(leafletEl.querySelectorAll('.leaflet-tile-pane img'));
        var visibleTiles = tiles.filter(function (img) {
          if (!img.complete || img.naturalWidth === 0 || !img.src) return false;
          var r = img.getBoundingClientRect();
          return r.right > rect.left && r.left < rect.right && r.bottom > rect.top && r.top < rect.bottom;
        });

        if (visibleTiles.length > 0) {
          Promise.allSettled(
            visibleTiles.map(function (tile) {
              var r = tile.getBoundingClientRect();
              return loadCorsImage(tile.currentSrc || tile.src).then(function (safeImg) {
                return {img: safeImg, r: r};
              });
            })
          ).then(function (results) {
            var loaded = results.filter(function (res) { return res.status === 'fulfilled'; });
            if (loaded.length === 0) {
              setStatus(
                'Satellite map tiles blocked cross-origin capture. Please take a screenshot of the roof and click "Upload Roof Image".',
                'warn'
              );
              return;
            }
            loaded.forEach(function (res) {
              var item = res.value;
              octx.drawImage(
                item.img,
                (item.r.left - rect.left) * ratioX,
                (item.r.top - rect.top) * ratioY,
                item.r.width * ratioX,
                item.r.height * ratioY
              );
            });
            try {
              var dataUrl = off.toDataURL('image/png');
              var captured = new Image();
              captured.onload = function () {
                state.bgImage = captured;
                state.bgWidth = sized.w;
                state.bgHeight = sized.h;
                state.bgName = 'captured-roof-map.png';
                var partial = loaded.length < visibleTiles.length;
                setStatus(
                  partial
                    ? 'Captured partial roof view (' + loaded.length + '/' + visibleTiles.length + ' tiles). Upload a screenshot if any area is missing.'
                    : 'Captured current satellite roof view (' + sized.w + ' × ' + sized.h + ' px). Drag either preview to align.',
                  partial ? 'warn' : 'ok'
                );
                renderBoth();
              };
              captured.src = dataUrl;
            } catch (_taintErr) {
              setStatus(
                'Browser blocked exporting cross-origin map tiles. Please upload a PNG/JPG screenshot of the roof instead.',
                'warn'
              );
            }
          });
          return;
        }
      }
    }

    // Attempt 2: First visible non-modal HTML5 canvas on the host page
    var canvases = Array.prototype.slice.call(document.querySelectorAll('canvas')).filter(function (c) {
      return (!state.modalEl || !state.modalEl.contains(c)) && c.width >= 100 && c.height >= 100;
    });
    if (canvases.length > 0) {
      try {
        var hostCanvas = canvases[0];
        var hostUrl = hostCanvas.toDataURL('image/png');
        var img2 = new Image();
        img2.onload = function () {
          var s2 = fitDimensions(img2.naturalWidth, img2.naturalHeight);
          state.bgImage = img2;
          state.bgWidth = s2.w;
          state.bgHeight = s2.h;
          state.bgName = 'captured-canvas.png';
          setStatus('Captured current page canvas (' + s2.w + ' × ' + s2.h + ' px).', 'ok');
          renderBoth();
        };
        img2.src = hostUrl;
        return;
      } catch (_err2) {
        setStatus(
          'Existing canvas is cross-origin protected. Please click "Upload Roof Image" with a screenshot of your roof.',
          'warn'
        );
        return;
      }
    }

    setStatus('No active roof map or canvas found on this page. Please upload a roof screenshot (PNG/JPG).', 'warn');
  }

  /* ------------------------------------------------------------------------
   * 4. Realistic HTML5 Canvas Rendering Engine
   * ------------------------------------------------------------------------ */
  function drawBackground(ctx, w, h) {
    if (state.bgImage) {
      ctx.drawImage(state.bgImage, 0, 0, w, h);
      return;
    }

    // Clean concrete rooftop fallback so preview is immediately legible before upload
    var bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, '#cfc8bc');
    bgGrad.addColorStop(0.5, '#c4bbb0');
    bgGrad.addColorStop(1, '#b6ac9f');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle concrete slab joints
    ctx.save();
    ctx.strokeStyle = 'rgba(71,62,52,0.16)';
    ctx.lineWidth = 1;
    var step = 64;
    for (var x = step; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (var y = step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Subtle parapet walls border
    ctx.strokeStyle = 'rgba(100,90,78,0.45)';
    ctx.lineWidth = 14;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    ctx.strokeStyle = 'rgba(235,230,220,0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = 'rgba(30,41,59,0.52)';
    ctx.font = '600 14px system-ui,-apple-system,sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Upload a roof image or capture the map view to preview on your building', w / 2, h - 36);
    ctx.restore();
  }

  /**
   * Computes exact geometry for the solar array in array-local space centered at (0, 0).
   */
  function computeArrayMetrics(w, h, mode) {
    var scale = state.scalePct / 100;
    var tiltRad = degToRad(clamp(state.tiltDeg, 5, 45));
    var rows = clamp(Math.round(state.rows), 1, 16);
    var cols = clamp(Math.round(state.cols), 1, 24);

    // Base module footprint adapts naturally to canvas size
    var baseWidth = Math.min(w, h) * 0.56 * scale;
    var maxColWidth = baseWidth / Math.max(cols, 1);
    var panelW = clamp(maxColWidth, 16 * scale, 96 * scale);
    // Top-angled foreshortening for tilted portrait monocrystalline module (~1:1.72 aspect)
    var panelH = panelW * 1.48 * Math.max(0.54, Math.cos(tiltRad * 0.92));

    var colGap = Math.max(1.2, panelW * 0.045);
    var rowGapBase = mode === 'elevated'
      ? Math.max(2.5, panelH * 0.14) // Elevated canopy rows sit tight on steel purlins
      : panelH * (state.rowSpacingPct / 100); // L2L has clear roof walkway spacing

    var splitGap = state.splitAfterRow > 0 && state.splitAfterRow < rows
      ? Math.max(panelH * 0.95, 34 * scale)
      : 0;

    var rowPositionsY = [];
    var curY = 0;
    for (var r = 0; r < rows; r++) {
      rowPositionsY.push(curY);
      curY += panelH + rowGapBase;
      if (state.splitAfterRow > 0 && r + 1 === state.splitAfterRow && r + 1 < rows) {
        curY += splitGap;
      }
    }
    var totalH = curY - rowGapBase;
    var totalW = cols * panelW + (cols - 1) * colGap;

    // Shift to center around (0, 0)
    var centeredRows = rowPositionsY.map(function (ry) { return ry - totalH / 2; });

    // Break into continuous roof blocks (1 block normally, 2 blocks when splitAfterRow > 0)
    var blocks = [];
    if (state.splitAfterRow > 0 && state.splitAfterRow < rows) {
      blocks.push({startRow: 0, endRow: state.splitAfterRow - 1});
      blocks.push({startRow: state.splitAfterRow, endRow: rows - 1});
    } else {
      blocks.push({startRow: 0, endRow: rows - 1});
    }

    // Elevated height scales visually with user slider & tilt
    var elevPx = mode === 'elevated'
      ? state.elevationHeight * scale * (0.75 + 0.45 * Math.sin(tiltRad))
      : Math.max(4, 5.5 * scale * (0.65 + 0.6 * Math.sin(tiltRad)));

    return {
      rows: rows,
      cols: cols,
      panelW: panelW,
      panelH: panelH,
      colGap: colGap,
      rowGap: rowGapBase,
      totalW: totalW,
      totalH: totalH,
      startX: -totalW / 2,
      centeredRows: centeredRows,
      blocks: blocks,
      elevPx: elevPx,
      tiltRad: tiltRad,
      scale: scale,
    };
  }

  function getLocalShadowVector(distPx) {
    // Convert global shadow angle into array-local coordinates so shadows point consistently
    var localRad = degToRad(state.shadowAngleDeg - state.rotationDeg);
    return {
      dx: Math.cos(localRad) * distPx,
      dy: Math.sin(localRad) * distPx,
    };
  }

  function drawMonocrystallinePanel(ctx, x, y, w, h, rowIndex, colIndex, seedMode) {
    ctx.save();

    // Subtle per-panel depth shadow onto rail/deck
    ctx.fillStyle = 'rgba(2,6,23,0.28)';
    ctx.fillRect(x + 0.8, y + 1.2, w, h);

    // Outer silver anodized aluminum frame
    var frameT = clamp(Math.min(w, h) * 0.055, 1.3, 3.0);
    var frameGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    frameGrad.addColorStop(0, '#eef2f7');
    frameGrad.addColorStop(0.5, '#cbd5e1');
    frameGrad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = frameGrad;
    ctx.fillRect(x, y, w, h);

    // Inner dark bezel
    var ix = x + frameT;
    var iy = y + frameT;
    var iw = Math.max(2, w - frameT * 2);
    var ih = Math.max(2, h - frameT * 2);

    // Deep dark-blue monocrystalline cell bed gradient
    var cellGrad = ctx.createLinearGradient(ix, iy, ix + iw * 0.65, iy + ih);
    var tintShift = ((rowIndex * 7 + colIndex * 13) % 5) - 2; // subtle realistic panel-to-panel sheen variance
    var cTop = tintShift > 0 ? '#162d57' : '#102447';
    var cMid = '#0e2040';
    var cBot = '#09152b';
    cellGrad.addColorStop(0, cTop);
    cellGrad.addColorStop(0.55, cMid);
    cellGrad.addColorStop(1, cBot);
    ctx.fillStyle = cellGrad;
    ctx.fillRect(ix, iy, iw, ih);

    // Subtle sky glare / anti-reflective glass reflection across array
    var glare = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih * 0.7);
    var glareAlpha = seedMode === 'elevated' ? 0.14 : 0.11;
    glare.addColorStop(0, 'rgba(186,214,255,' + (glareAlpha + (tintShift * 0.008)).toFixed(3) + ')');
    glare.addColorStop(0.38, 'rgba(148,185,245,0.03)');
    glare.addColorStop(0.62, 'rgba(255,255,255,0.06)');
    glare.addColorStop(1, 'rgba(0,0,0,0.05)');
    ctx.fillStyle = glare;
    ctx.fillRect(ix, iy, iw, ih);

    // Fine silver monocrystalline cell gridlines (6 vertical columns × 10 horizontal rows)
    var vCells = iw >= 28 ? 6 : 4;
    var hCells = ih >= 38 ? 10 : 6;
    ctx.strokeStyle = 'rgba(203,218,240,0.44)';
    ctx.lineWidth = Math.max(0.45, Math.min(w, h) * 0.012);
    ctx.beginPath();
    for (var vc = 1; vc < vCells; vc++) {
      var gx = ix + (iw * vc) / vCells;
      ctx.moveTo(gx, iy);
      ctx.lineTo(gx, iy + ih);
    }
    for (var hc = 1; hc < hCells; hc++) {
      var gy = iy + (ih * hc) / hCells;
      ctx.moveTo(ix, gy);
      ctx.lineTo(ix + iw, gy);
    }
    ctx.stroke();

    // Central half-cut module white/silver divider strip
    if (ih >= 26) {
      ctx.strokeStyle = 'rgba(226,232,240,0.58)';
      ctx.lineWidth = Math.max(0.7, Math.min(w, h) * 0.02);
      ctx.beginPath();
      ctx.moveTo(ix, iy + ih * 0.5);
      ctx.lineTo(ix + iw, iy + ih * 0.5);
      ctx.stroke();
    }

    // Crisp outer dark hairline for separation
    ctx.strokeStyle = 'rgba(15,23,42,0.55)';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(x, y, w, h);

    // Lower tilted frame lip / anodized front thickness
    var lipH = Math.max(1.5, frameT * 1.15);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x, y + h, w, lipH);
    ctx.fillStyle = '#475569';
    ctx.fillRect(x, y + h + lipH * 0.65, w, Math.max(0.8, lipH * 0.45));

    ctx.restore();
  }

  function drawConcreteFooting(ctx, cx, cy, fw, fh) {
    ctx.save();
    // Contact shadow right under concrete pad
    ctx.fillStyle = 'rgba(15,23,42,0.34)';
    ctx.fillRect(cx - fw * 0.55, cy - fh * 0.35 + 2.5, fw * 1.14, fh * 1.1);

    // Side face (darker concrete)
    ctx.fillStyle = '#8b857b';
    ctx.fillRect(cx - fw / 2, cy - fh / 2 + fh * 0.38, fw, fh * 0.62);

    // Top face (light warm grey concrete)
    var topGrad = ctx.createLinearGradient(cx - fw / 2, cy - fh / 2, cx + fw / 2, cy + fh / 2);
    topGrad.addColorStop(0, '#dad5cc');
    topGrad.addColorStop(1, '#b8b1a6');
    ctx.fillStyle = topGrad;
    ctx.fillRect(cx - fw / 2, cy - fh / 2, fw, fh * 0.68);

    ctx.strokeStyle = 'rgba(71,65,57,0.5)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(cx - fw / 2, cy - fh / 2, fw, fh);

    // Base steel anchor plate on top of concrete pad
    var pw = fw * 0.44;
    var ph = fh * 0.3;
    ctx.fillStyle = '#64748b';
    ctx.fillRect(cx - pw / 2, cy - ph / 2 - fh * 0.08, pw, ph);
    ctx.restore();
  }

  function drawElevatedStructure(ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    drawBackground(ctx, w, h);

    var m = computeArrayMetrics(w, h, 'elevated');
    var alphaBase = clamp(state.shadowStrengthPct / 100, 0.08, 0.85);
    var shadowVec = getLocalShadowVector(m.elevPx * 0.92 + 12 * m.scale);

    ctx.save();
    ctx.translate(w / 2 + state.offsetX, h / 2 + state.offsetY);
    ctx.rotate(degToRad(state.rotationDeg));

    // Calculate column X positions across the width (realistic 2–4 bays)
    var numColsPosts = clamp(Math.ceil(m.cols / 2) + 1, 2, 6);
    var postXs = [];
    for (var pi = 0; pi < numColsPosts; pi++) {
      var frac = numColsPosts === 1 ? 0.5 : pi / (numColsPosts - 1);
      postXs.push(m.startX + frac * m.totalW);
    }
    var footW = clamp(m.panelW * 0.34, 12, 26);
    var footH = footW * 0.72;
    var colThick = clamp(m.panelW * 0.095, 3.2, 7.5);
    var beamH = clamp(colThick * 0.82, 2.8, 6.2);

    // 1. Elevated Drop Shadows on the roof surface (per block)
    m.blocks.forEach(function (blk) {
      var topY = m.centeredRows[blk.startRow];
      var botY = m.centeredRows[blk.endRow] + m.panelH;
      var blockH = botY - topY;

      ctx.save();
      if ('filter' in ctx) {
        ctx.filter = 'blur(' + Math.max(3, Math.round(m.elevPx * 0.14)) + 'px)';
      }
      ctx.fillStyle = 'rgba(15,23,42,' + (alphaBase * 0.78).toFixed(3) + ')';
      ctx.fillRect(
        m.startX + shadowVec.dx,
        topY + shadowVec.dy + m.elevPx * 0.55,
        m.totalW,
        blockH
      );
      ctx.restore();

      // Secondary tighter core shadow for depth
      ctx.fillStyle = 'rgba(15,23,42,' + (alphaBase * 0.3).toFixed(3) + ')';
      ctx.fillRect(
        m.startX + shadowVec.dx * 0.88,
        topY + shadowVec.dy * 0.88 + m.elevPx * 0.52,
        m.totalW,
        blockH
      );

      // Leg shadows on concrete surface
      var frontTopY = botY;
      var frontFootY = frontTopY + m.elevPx;
      ctx.save();
      ctx.strokeStyle = 'rgba(15,23,42,' + (alphaBase * 0.65).toFixed(3) + ')';
      ctx.lineWidth = Math.max(2, colThick * 0.78);
      ctx.lineCap = 'round';
      postXs.forEach(function (px) {
        ctx.beginPath();
        ctx.moveTo(px, frontFootY);
        ctx.lineTo(px + shadowVec.dx * 0.62, frontFootY + shadowVec.dy * 0.55);
        ctx.stroke();
      });
      ctx.restore();
    });

    // 2. Concrete Footings, Galvanized Steel Columns, Cross-Girders & Bracing
    m.blocks.forEach(function (blk) {
      var frontDeckY = m.centeredRows[blk.endRow] + m.panelH;
      var footY = frontDeckY + m.elevPx;

      // Subtle under-side rear depth shadow behind front columns
      ctx.fillStyle = 'rgba(15,23,42,0.16)';
      ctx.fillRect(m.startX + 4, frontDeckY, m.totalW - 8, m.elevPx * 0.36);

      // Horizontal steel cross-girder beams under deck
      var girderGrad = ctx.createLinearGradient(0, frontDeckY, 0, frontDeckY + beamH + 4);
      girderGrad.addColorStop(0, '#475569');
      girderGrad.addColorStop(0.45, '#cbd5e1');
      girderGrad.addColorStop(1, '#64748b');
      ctx.fillStyle = girderGrad;
      ctx.fillRect(m.startX + 1, frontDeckY + 1, m.totalW - 2, beamH + 2.5);

      // Secondary lower tie beam (for industrial steel frame look)
      var midBeamY = frontDeckY + m.elevPx * 0.52;
      ctx.fillStyle = 'rgba(148,163,184,0.88)';
      ctx.fillRect(m.startX + colThick * 0.3, midBeamY, m.totalW - colThick * 0.6, Math.max(2, beamH * 0.58));
      ctx.fillStyle = 'rgba(51,65,85,0.45)';
      ctx.fillRect(m.startX + colThick * 0.3, midBeamY + Math.max(1.5, beamH * 0.42), m.totalW - colThick * 0.6, 1.2);

      // Diagonal galvanized steel bracing struts between outer & inner columns
      ctx.save();
      ctx.strokeStyle = 'rgba(180,192,207,0.85)';
      ctx.lineWidth = Math.max(1.3, colThick * 0.34);
      for (var bi = 0; bi < postXs.length - 1; bi++) {
        var bx1 = postXs[bi];
        var bx2 = postXs[bi + 1];
        if (bi === 0 || bi === postXs.length - 2 || postXs.length <= 3) {
          ctx.beginPath();
          ctx.moveTo(bx1, frontDeckY + m.elevPx * 0.14);
          ctx.lineTo(bx2, midBeamY + 1);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(bx2, frontDeckY + m.elevPx * 0.14);
          ctx.lineTo(bx1, midBeamY + 1);
          ctx.stroke();
        }
      }
      ctx.restore();

      // Rear-left/right perspective side columns peeking beneath edges
      postXs.forEach(function (px, idx) {
        if (idx === 0 || idx === postXs.length - 1) {
          var backX = px + (idx === 0 ? 4 : -4);
          ctx.fillStyle = '#64748b';
          ctx.fillRect(backX - colThick * 0.38, frontDeckY - m.panelH * 0.25, colThick * 0.76, m.elevPx * 0.92);
        }
      });

      // Footing blocks + front vertical galvanized steel columns
      postXs.forEach(function (px) {
        drawConcreteFooting(ctx, px, footY, footW, footH);

        var colGrad = ctx.createLinearGradient(px - colThick / 2, 0, px + colThick / 2, 0);
        colGrad.addColorStop(0, '#475569');
        colGrad.addColorStop(0.32, '#e2e8f0');
        colGrad.addColorStop(0.68, '#cbd5e1');
        colGrad.addColorStop(1, '#334155');
        ctx.fillStyle = colGrad;
        ctx.fillRect(px - colThick / 2, frontDeckY + 1, colThick, footY - frontDeckY - footH * 0.08);
        ctx.strokeStyle = 'rgba(30,41,59,0.45)';
        ctx.lineWidth = 0.6;
        ctx.strokeRect(px - colThick / 2, frontDeckY + 1, colThick, footY - frontDeckY - footH * 0.08);

        // Steel gusset bracket at top of column
        var gw = colThick * 2.1;
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(px - gw / 2, frontDeckY + 1, gw, beamH * 1.15);
      });

      // Exposed side steel rafters/purlins slightly extending past array edges
      ctx.fillStyle = '#94a3b8';
      for (var rr = blk.startRow; rr <= blk.endRow; rr++) {
        var rY = m.centeredRows[rr];
        ctx.fillRect(m.startX - 4, rY + m.panelH * 0.22, m.totalW + 8, Math.max(1.8, beamH * 0.45));
        ctx.fillRect(m.startX - 4, rY + m.panelH * 0.78, m.totalW + 8, Math.max(1.8, beamH * 0.45));
      }
    });

    // 3. Dark-Blue Monocrystalline Solar Panel Rows on Top of the Elevated Canopy
    for (var r = 0; r < m.rows; r++) {
      var ry = m.centeredRows[r];
      for (var c = 0; c < m.cols; c++) {
        var cx = m.startX + c * (m.panelW + m.colGap);
        drawMonocrystallinePanel(ctx, cx, ry, m.panelW, m.panelH, r, c, 'elevated');
      }
    }

    ctx.restore();
  }

  function drawL2LLayout(ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    drawBackground(ctx, w, h);

    var m = computeArrayMetrics(w, h, 'l2l');
    var alphaBase = clamp(state.shadowStrengthPct / 100, 0.08, 0.85);
    var tightDist = Math.max(4, m.panelH * 0.14 + 3 * m.scale);
    var shadowVec = getLocalShadowVector(tightDist);

    ctx.save();
    ctx.translate(w / 2 + state.offsetX, h / 2 + state.offsetY);
    ctx.rotate(degToRad(state.rotationDeg));

    for (var r = 0; r < m.rows; r++) {
      var ry = m.centeredRows[r];

      // 1. Shorter, tighter ground-level shadow beneath each row
      ctx.save();
      if ('filter' in ctx) {
        ctx.filter = 'blur(2px)';
      }
      ctx.fillStyle = 'rgba(15,23,42,' + (alphaBase * 0.72).toFixed(3) + ')';
      ctx.fillRect(
        m.startX + shadowVec.dx - 1,
        ry + shadowVec.dy + 3 * m.scale,
        m.totalW + 2,
        m.panelH
      );
      ctx.restore();

      // 2. Low-profile concrete ballast / base blocks + slim rails (no tall legs)
      var baseH = clamp(m.panelH * 0.11, 3.5, 8.5);
      var blockW = clamp(m.panelW * 0.36, 10, 22);
      var railY = ry + m.panelH + 1;

      // Slim galvanized mounting rail running horizontally beneath the row
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(m.startX + 1, railY, m.totalW - 2, Math.max(2, baseH * 0.48));
      ctx.fillStyle = '#475569';
      ctx.fillRect(m.startX + 1, railY + Math.max(1.5, baseH * 0.32), m.totalW - 2, 1.4);

      // Small low-profile base blocks at each end and between panel bays
      for (var cIdx = 0; cIdx <= m.cols; cIdx++) {
        var showBlock = cIdx === 0 || cIdx === m.cols || cIdx % 2 === 0;
        if (!showBlock) continue;
        var bx = m.startX + cIdx * (m.panelW + m.colGap) - (cIdx === m.cols ? m.colGap : m.colGap / 2);
        bx = clamp(bx, m.startX, m.startX + m.totalW);

        // Front contact pad
        ctx.fillStyle = 'rgba(15,23,42,0.28)';
        ctx.fillRect(bx - blockW / 2 + 1, ry + m.panelH + 2.5, blockW, baseH * 0.9);
        ctx.fillStyle = '#b9b2a7';
        ctx.fillRect(bx - blockW / 2, ry + m.panelH + 0.5, blockW, baseH * 0.72);
        ctx.strokeStyle = 'rgba(71,65,57,0.45)';
        ctx.lineWidth = 0.65;
        ctx.strokeRect(bx - blockW / 2, ry + m.panelH + 0.5, blockW, baseH * 0.72);
      }

      // 3. Dark-blue monocrystalline solar panels hugging the roof surface
      for (var c = 0; c < m.cols; c++) {
        var cx = m.startX + c * (m.panelW + m.colGap);
        drawMonocrystallinePanel(ctx, cx, ry, m.panelW, m.panelH, r, c, 'l2l');
      }
    }

    ctx.restore();
  }

  function renderBoth() {
    if (!state.elevCanvas || !state.l2lCanvas) return;
    if (state.elevCanvas.width !== state.bgWidth || state.elevCanvas.height !== state.bgHeight) {
      state.elevCanvas.width = state.bgWidth;
      state.elevCanvas.height = state.bgHeight;
    }
    if (state.l2lCanvas.width !== state.bgWidth || state.l2lCanvas.height !== state.bgHeight) {
      state.l2lCanvas.width = state.bgWidth;
      state.l2lCanvas.height = state.bgHeight;
    }
    drawElevatedStructure(state.elevCanvas.getContext('2d'), state.bgWidth, state.bgHeight);
    drawL2LLayout(state.l2lCanvas.getContext('2d'), state.bgWidth, state.bgHeight);
  }

  /* ------------------------------------------------------------------------
   * 5. PNG Download Helpers (100% client-side via canvas.toDataURL)
   * ------------------------------------------------------------------------ */
  function downloadCanvasPng(canvas, filename) {
    if (!canvas) return;
    try {
      var dataUrl = canvas.toDataURL('image/png');
      var link = document.createElement('a');
      link.href = dataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setStatus('Downloaded ' + filename, 'ok');
    } catch (_err) {
      setStatus('Could not export ' + filename + '. Please upload a local PNG/JPG roof image instead.', 'warn');
    }
  }

  function setStatus(msg, kind) {
    if (!state.statusEl) return;
    state.statusEl.textContent = msg;
    state.statusEl.className = 'mxe-note ' + (kind === 'ok' ? 'mxe-note-ok' : kind === 'info' ? 'mxe-note-info' : '');
  }

  /* ------------------------------------------------------------------------
   * 6. Modal UI Construction (zero changes to host page layout/CSS)
   * ------------------------------------------------------------------------ */
  function bindCanvasDrag(canvas) {
    function getPointerPos(ev) {
      var rect = canvas.getBoundingClientRect();
      var clientX = ev.touches && ev.touches[0] ? ev.touches[0].clientX : ev.clientX;
      var clientY = ev.touches && ev.touches[0] ? ev.touches[0].clientY : ev.clientY;
      return {
        x: clientX,
        y: clientY,
        scaleX: canvas.width / Math.max(1, rect.width),
        scaleY: canvas.height / Math.max(1, rect.height),
      };
    }

    function onStart(ev) {
      var p = getPointerPos(ev);
      state.dragging = true;
      state.dragStartX = p.x;
      state.dragStartY = p.y;
      state.dragBaseOffsetX = state.offsetX;
      state.dragBaseOffsetY = state.offsetY;
      state._dragScaleX = p.scaleX;
      state._dragScaleY = p.scaleY;
      ev.preventDefault();
    }

    function onMove(ev) {
      if (!state.dragging) return;
      var clientX = ev.touches && ev.touches[0] ? ev.touches[0].clientX : ev.clientX;
      var clientY = ev.touches && ev.touches[0] ? ev.touches[0].clientY : ev.clientY;
      state.offsetX = Math.round(clamp(state.dragBaseOffsetX + (clientX - state.dragStartX) * (state._dragScaleX || 1), -650, 650));
      state.offsetY = Math.round(clamp(state.dragBaseOffsetY + (clientY - state.dragStartY) * (state._dragScaleY || 1), -550, 550));
      syncSliderUI('offsetX', state.offsetX, state.offsetX + ' px');
      syncSliderUI('offsetY', state.offsetY, state.offsetY + ' px');
      renderBoth();
    }

    function onEnd() {
      state.dragging = false;
    }

    canvas.addEventListener('mousedown', onStart);
    canvas.addEventListener('touchstart', onStart, {passive: false});
    window.addEventListener('mousemove', onMove);
    window.addEventListener('touchmove', onMove, {passive: false});
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchend', onEnd);

    state.cleanupFns.push(function () {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchend', onEnd);
    });
  }

  function syncSliderUI(key, value, labelText) {
    if (!state.modalEl) return;
    var input = state.modalEl.querySelector('[data-mxe-input="' + key + '"]');
    var lbl = state.modalEl.querySelector('[data-mxe-val="' + key + '"]');
    if (input) input.value = String(value);
    if (lbl) lbl.textContent = labelText;
  }

  function buildModal() {
    injectStyles();

    var detected = readAppPanelConfigSafe();
    if (detected) {
      state.rows = detected.rows;
      state.cols = detected.cols;
      if (typeof detected.tiltDeg === 'number') state.tiltDeg = detected.tiltDeg;
      state.readOnlySourceNote = detected.note;
    }

    var overlay = document.createElement('div');
    overlay.id = MODAL_ID;
    overlay.className = 'mxe-overlay';
    overlay.innerHTML =
      '<div class="mxe-dialog" role="dialog" aria-modal="true" aria-label="Export Elevated and L2L PNG Mockups">' +
        '<div class="mxe-header">' +
          '<div class="mxe-title-wrap">' +
            '<h2 class="mxe-title">Export Elevated &amp; L2L Solar Mockup PNGs</h2>' +
            '<p class="mxe-subtitle">Standalone HTML5 Canvas renderer — 100% browser-side, read-only, zero external APIs</p>' +
          '</div>' +
          '<button type="button" class="mxe-close" data-mxe-action="close">Close</button>' +
        '</div>' +

        '<div class="mxe-body">' +
          '<aside class="mxe-sidebar">' +
            '<div class="mxe-section">' +
              '<p class="mxe-section-title">1. Roof Background Image</p>' +
              '<div class="mxe-btn-row">' +
                '<label class="mxe-btn mxe-btn-primary mxe-btn-file">Upload Roof Image<input type="file" accept="image/*" data-mxe-file="roof" /></label>' +
                '<button type="button" class="mxe-btn" data-mxe-action="capture">Capture Roof View</button>' +
              '</div>' +
              '<div class="mxe-note mxe-note-info" data-mxe-status="true">' +
                (state.readOnlySourceNote
                  ? escapeHtml(state.readOnlySourceNote) + '. Upload a roof image or click Capture Roof View.'
                  : 'Upload a roof screenshot (PNG/JPG) or click Capture Roof View to place panels on your building.') +
              '</div>' +
            '</div>' +

            '<div class="mxe-section">' +
              '<p class="mxe-section-title">2. Array Configuration</p>' +
              '<div class="mxe-grid-2">' +
                '<div class="mxe-field">' +
                  '<label class="mxe-label">Rows</label>' +
                  '<input type="number" class="mxe-input-num" min="1" max="16" value="' + state.rows + '" data-mxe-input="rows" />' +
                '</div>' +
                '<div class="mxe-field">' +
                  '<label class="mxe-label">Panels / Row</label>' +
                  '<input type="number" class="mxe-input-num" min="1" max="24" value="' + state.cols + '" data-mxe-input="cols" />' +
                '</div>' +
                '<div class="mxe-field">' +
                  '<label class="mxe-label">Split After Row</label>' +
                  '<input type="number" class="mxe-input-num" min="0" max="15" value="' + state.splitAfterRow + '" data-mxe-input="splitAfterRow" title="0 = single block; e.g. 4 = gap after row 4" />' +
                '</div>' +
                '<div class="mxe-field">' +
                  '<label class="mxe-label">Tilt Angle (°)</label>' +
                  '<input type="number" class="mxe-input-num" min="5" max="45" value="' + state.tiltDeg + '" data-mxe-input="tiltDeg" />' +
                '</div>' +
              '</div>' +
            '</div>' +

            '<div class="mxe-section">' +
              '<p class="mxe-section-title">3. Align Over Roof (or Drag Preview)</p>' +
              makeRangeField('offsetX', 'X Offset', state.offsetX, -650, 650, 1, state.offsetX + ' px') +
              makeRangeField('offsetY', 'Y Offset', state.offsetY, -550, 550, 1, state.offsetY + ' px') +
              makeRangeField('rotationDeg', 'Rotation', state.rotationDeg, -180, 180, 1, state.rotationDeg + '°') +
              makeRangeField('scalePct', 'Scale', state.scalePct, 25, 220, 1, state.scalePct + '%') +
              '<button type="button" class="mxe-btn" data-mxe-action="reset">Reset Alignment</button>' +
            '</div>' +

            '<div class="mxe-section">' +
              '<p class="mxe-section-title">4. Structure &amp; Shadows</p>' +
              makeRangeField('elevationHeight', 'Elevated Girder Height', state.elevationHeight, 18, 90, 1, state.elevationHeight + ' px') +
              makeRangeField('rowSpacingPct', 'L2L Row Spacing', state.rowSpacingPct, 12, 110, 1, state.rowSpacingPct + '%') +
              makeRangeField('shadowAngleDeg', 'Shadow Direction', state.shadowAngleDeg, 0, 360, 1, state.shadowAngleDeg + '°') +
              makeRangeField('shadowStrengthPct', 'Shadow Depth', state.shadowStrengthPct, 10, 85, 1, state.shadowStrengthPct + '%') +
            '</div>' +
          '</aside>' +

          '<section class="mxe-workspace">' +
            '<p class="mxe-hint">' +
              '<span>Tip: <strong>Drag directly</strong> on either preview image to reposition both solar arrays together.</span>' +
              '<span data-mxe-total="true" style="font-family:\'IBM Plex Mono\',monospace;font-weight:600;color:#0f172a;">Total: ' + (state.rows * state.cols) + ' panels</span>' +
            '</p>' +

            '<div class="mxe-previews">' +
              '<div class="mxe-card">' +
                '<div class="mxe-card-head">' +
                  '<h3 class="mxe-card-title">Elevated Girder Structure</h3>' +
                  '<span class="mxe-card-tag">Steel Legs + Footings</span>' +
                '</div>' +
                '<div class="mxe-canvas-wrap">' +
                  '<canvas class="mxe-canvas" data-mxe-canvas="elevated"></canvas>' +
                '</div>' +
                '<div class="mxe-card-foot">' +
                  '<span class="mxe-filename">elevated-structure.png</span>' +
                  '<button type="button" class="mxe-btn mxe-btn-dark" data-mxe-action="dl-elev">Download PNG</button>' +
                '</div>' +
              '</div>' +

              '<div class="mxe-card">' +
                '<div class="mxe-card-head">' +
                  '<h3 class="mxe-card-title">Low-to-Low (L2L) Layout</h3>' +
                  '<span class="mxe-card-tag">Low Rails + Base Blocks</span>' +
                '</div>' +
                '<div class="mxe-canvas-wrap">' +
                  '<canvas class="mxe-canvas" data-mxe-canvas="l2l"></canvas>' +
                '</div>' +
                '<div class="mxe-card-foot">' +
                  '<span class="mxe-filename">l2l-layout.png</span>' +
                  '<button type="button" class="mxe-btn mxe-btn-dark" data-mxe-action="dl-l2l">Download PNG</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</section>' +
        '</div>' +

        '<div class="mxe-footer">' +
          '<span class="mxe-footer-meta">Exports use native HTML5 <code>canvas.toDataURL(\'image/png\')</code>. Existing project data is never modified.</span>' +
          '<div class="mxe-btn-row">' +
            '<button type="button" class="mxe-btn" data-mxe-action="dl-elev">elevated-structure.png</button>' +
            '<button type="button" class="mxe-btn" data-mxe-action="dl-l2l">l2l-layout.png</button>' +
            '<button type="button" class="mxe-btn mxe-btn-primary" data-mxe-action="dl-both">Download Both PNGs</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(overlay);
    state.modalEl = overlay;
    state.elevCanvas = overlay.querySelector('[data-mxe-canvas="elevated"]');
    state.l2lCanvas = overlay.querySelector('[data-mxe-canvas="l2l"]');
    state.statusEl = overlay.querySelector('[data-mxe-status="true"]');

    // Bind events
    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) closeModal();
    });

    overlay.querySelector('[data-mxe-file="roof"]').addEventListener('change', function (ev) {
      if (ev.target.files && ev.target.files[0]) {
        loadUploadedImage(ev.target.files[0]);
      }
    });

    overlay.querySelectorAll('[data-mxe-action]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var action = btn.getAttribute('data-mxe-action');
        if (action === 'close') closeModal();
        else if (action === 'capture') captureCurrentRoofView();
        else if (action === 'reset') {
          state.offsetX = 0;
          state.offsetY = 0;
          state.rotationDeg = 0;
          state.scalePct = 100;
          syncSliderUI('offsetX', 0, '0 px');
          syncSliderUI('offsetY', 0, '0 px');
          syncSliderUI('rotationDeg', 0, '0°');
          syncSliderUI('scalePct', 100, '100%');
          renderBoth();
        } else if (action === 'dl-elev') {
          downloadCanvasPng(state.elevCanvas, 'elevated-structure.png');
        } else if (action === 'dl-l2l') {
          downloadCanvasPng(state.l2lCanvas, 'l2l-layout.png');
        } else if (action === 'dl-both') {
          downloadCanvasPng(state.elevCanvas, 'elevated-structure.png');
          window.setTimeout(function () {
            downloadCanvasPng(state.l2lCanvas, 'l2l-layout.png');
          }, 260);
        }
      });
    });

    overlay.querySelectorAll('[data-mxe-input]').forEach(function (el) {
      var key = el.getAttribute('data-mxe-input');
      el.addEventListener('input', function () {
        var rawNum = Number(el.value);
        if (!Number.isFinite(rawNum)) return;
        if (key === 'rows') state.rows = clamp(Math.round(rawNum), 1, 16);
        else if (key === 'cols') state.cols = clamp(Math.round(rawNum), 1, 24);
        else if (key === 'splitAfterRow') state.splitAfterRow = clamp(Math.round(rawNum), 0, Math.max(0, state.rows - 1));
        else if (key === 'tiltDeg') state.tiltDeg = clamp(rawNum, 5, 45);
        else if (key === 'offsetX') state.offsetX = clamp(rawNum, -650, 650);
        else if (key === 'offsetY') state.offsetY = clamp(rawNum, -550, 550);
        else if (key === 'rotationDeg') state.rotationDeg = clamp(rawNum, -180, 180);
        else if (key === 'scalePct') state.scalePct = clamp(rawNum, 25, 220);
        else if (key === 'elevationHeight') state.elevationHeight = clamp(rawNum, 18, 90);
        else if (key === 'rowSpacingPct') state.rowSpacingPct = clamp(rawNum, 12, 110);
        else if (key === 'shadowAngleDeg') state.shadowAngleDeg = clamp(rawNum, 0, 360);
        else if (key === 'shadowStrengthPct') state.shadowStrengthPct = clamp(rawNum, 10, 85);

        var lbl = overlay.querySelector('[data-mxe-val="' + key + '"]');
        if (lbl) {
          if (key === 'offsetX' || key === 'offsetY' || key === 'elevationHeight') lbl.textContent = Math.round(rawNum) + ' px';
          else if (key === 'rotationDeg' || key === 'shadowAngleDeg') lbl.textContent = Math.round(rawNum) + '°';
          else lbl.textContent = Math.round(rawNum) + '%';
        }

        var totalEl = overlay.querySelector('[data-mxe-total="true"]');
        if (totalEl) totalEl.textContent = 'Total: ' + (state.rows * state.cols) + ' panels';
        renderBoth();
      });
    });

    bindCanvasDrag(state.elevCanvas);
    bindCanvasDrag(state.l2lCanvas);

    // Escape closes modal safely
    document.addEventListener('keydown', onEscapeKey);

    renderBoth();
  }

  function makeRangeField(key, label, value, min, max, step, displayText) {
    return (
      '<div class="mxe-field">' +
        '<div class="mxe-label"><span>' + label + '</span><span class="mxe-val" data-mxe-val="' + key + '">' + displayText + '</span></div>' +
        '<input type="range" class="mxe-range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '" data-mxe-input="' + key + '" />' +
      '</div>'
    );
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, function (ch) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch];
    });
  }

  function onEscapeKey(ev) {
    if (ev.key === 'Escape' && state.modalEl) {
      closeModal();
    }
  }

  function openModal() {
    if (document.getElementById(MODAL_ID)) {
      renderBoth();
      return;
    }
    buildModal();
  }

  function closeModal() {
    document.removeEventListener('keydown', onEscapeKey);
    while (state.cleanupFns.length > 0) {
      var fn = state.cleanupFns.pop();
      try { fn(); } catch (_err) {}
    }
    if (state.modalEl && state.modalEl.parentNode) {
      state.modalEl.parentNode.removeChild(state.modalEl);
    }
    state.modalEl = null;
    state.elevCanvas = null;
    state.l2lCanvas = null;
    state.statusEl = null;
    state.dragging = false;
  }

  // Wire trigger button automatically if present in index.html
  function bindTriggerButton() {
    var btn = document.getElementById('mxe-export-trigger');
    if (btn && !btn.__mxeBound) {
      btn.__mxeBound = true;
      btn.addEventListener('click', openModal);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindTriggerButton);
  } else {
    bindTriggerButton();
  }

  window.MockupExporter = {
    __initialized: true,
    open: openModal,
    close: closeModal,
    renderBoth: renderBoth,
    renderElevated: function (canvas) {
      if (!canvas) return;
      drawElevatedStructure(canvas.getContext('2d'), canvas.width, canvas.height);
    },
    renderL2L: function (canvas) {
      if (!canvas) return;
      drawL2LLayout(canvas.getContext('2d'), canvas.width, canvas.height);
    },
  };
})();
