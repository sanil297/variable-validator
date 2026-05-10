// Variable Validator — code.js (improved)
// Changes:
//   1. Scans ONLY selected frames/components/groups (not the full page)
//   2. Typography: checks style linkage or variable linkage only — no numeric scale check
//   3. Sends "no-selection" message so UI can show empty state
//   4. Single traversal pass, lightweight recursion unchanged

var SPACING_SCALE = new Set([0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48]);
var RADIUS_SCALE  = new Set([0, 2, 4, 8, 12, 16, 20, 24]);

// ── Helpers ───────────────────────────────────────────────────────────────────

function toHex(v) {
  var h = Math.round(v * 255).toString(16);
  return h.length === 1 ? '0' + h : h;
}

function hexFromRGB(r, g, b) {
  return ('#' + toHex(r) + toHex(g) + toHex(b)).toUpperCase();
}

function isBound(node, field) {
  var b = node.boundVariables;
  return !!b && field in b;
}

// ── Checkers ──────────────────────────────────────────────────────────────────

function checkFillColor(node, issues, total) {
  if (!('fills' in node) || !Array.isArray(node.fills)) return;
  var fills = node.fills;
  for (var i = 0; i < fills.length; i++) {
    var fill = fills[i];
    if (fill.type !== 'SOLID') continue;
    total.n++;
    var bindings = node.boundVariables && node.boundVariables.fills;
    var bound = bindings && (Array.isArray(bindings) ? bindings[i] : bindings);
    if (!bound) {
      issues.push({
        id: node.id, name: node.name, type: 'raw-fill-color',
        value: hexFromRGB(fill.color.r, fill.color.g, fill.color.b),
      });
    }
  }
}

function checkStrokeColor(node, issues, total) {
  if (!('strokes' in node) || !Array.isArray(node.strokes)) return;
  var strokes = node.strokes;
  for (var i = 0; i < strokes.length; i++) {
    var stroke = strokes[i];
    if (stroke.type !== 'SOLID') continue;
    total.n++;
    var bindings = node.boundVariables && node.boundVariables.strokes;
    var bound = bindings && (Array.isArray(bindings) ? bindings[i] : bindings);
    if (!bound) {
      issues.push({
        id: node.id, name: node.name, type: 'raw-stroke-color',
        value: hexFromRGB(stroke.color.r, stroke.color.g, stroke.color.b),
      });
    }
  }
}

// Typography: VALID if textStyleId exists OR any typography variable is bound.
// Does NOT check numeric font size against a token scale.
function checkTypography(node, issues, total) {
  if (node.type !== 'TEXT') return;
  total.n++;
  if (node.textStyleId && node.textStyleId !== '') return;
  var b = node.boundVariables || {};
  if (b.fontSize || b.fontFamily || b.lineHeight || b.letterSpacing) return;
  var size = typeof node.fontSize === 'number' ? (node.fontSize + 'px') : 'mixed';
  issues.push({ id: node.id, name: node.name, type: 'raw-typography', value: size });
}

function checkCornerRadius(node, issues, total) {
  if (!('cornerRadius' in node)) return;
  var r = node.cornerRadius;
  if (typeof r !== 'number' || r === 0) return;
  total.n++;
  if (isBound(node, 'cornerRadius') || isBound(node, 'topLeftRadius')) return;
  if (!RADIUS_SCALE.has(r)) {
    issues.push({ id: node.id, name: node.name, type: 'raw-corner-radius', value: r + 'px' });
  }
}

function checkItemSpacing(node, issues, total) {
  if (!('layoutMode' in node) || node.layoutMode === 'NONE') return;
  var gap = node.itemSpacing;
  if (typeof gap !== 'number' || gap === 0) return;
  total.n++;
  if (isBound(node, 'itemSpacing')) return;
  if (!SPACING_SCALE.has(gap)) {
    issues.push({ id: node.id, name: node.name, type: 'raw-item-spacing', value: gap + 'px' });
  }
}

function checkPadding(node, issues, total) {
  if (!('layoutMode' in node) || node.layoutMode === 'NONE') return;
  var sides = [
    ['paddingTop',    node.paddingTop],
    ['paddingRight',  node.paddingRight],
    ['paddingBottom', node.paddingBottom],
    ['paddingLeft',   node.paddingLeft],
  ];
  for (var p = 0; p < sides.length; p++) {
    var field = sides[p][0];
    var val   = sides[p][1];
    if (typeof val !== 'number' || val === 0) continue;
    total.n++;
    if (isBound(node, field)) continue;
    if (!SPACING_SCALE.has(val)) {
      issues.push({
        id: node.id, name: node.name, type: 'raw-padding',
        value: field.replace('padding', '').toLowerCase() + ': ' + val + 'px',
      });
      break; // one padding issue per node
    }
  }
}

// ── Traversal ─────────────────────────────────────────────────────────────────

function scanNode(node, opts, issues, total) {
  if (opts.fillColor)    checkFillColor(node, issues, total);
  if (opts.strokeColor)  checkStrokeColor(node, issues, total);
  if (opts.typography)   checkTypography(node, issues, total);
  if (opts.cornerRadius) checkCornerRadius(node, issues, total);
  if (opts.itemSpacing)  checkItemSpacing(node, issues, total);
  if (opts.padding)      checkPadding(node, issues, total);

  if ('children' in node) {
    var ch = node.children;
    for (var i = 0; i < ch.length; i++) {
      scanNode(ch[i], opts, issues, total);
    }
  }
}

// ── Scan selection (replaces scanPage) ───────────────────────────────────────

function scanSelection(opts) {
  var selection = figma.currentPage.selection;
  if (selection.length === 0) return null; // signal "no selection"

  var issues = [];
  var total = { n: 0 };
  for (var i = 0; i < selection.length; i++) {
    scanNode(selection[i], opts, issues, total);
  }
  return { issues: issues, totalChecks: total.n };
}

// ── Plugin Entry ──────────────────────────────────────────────────────────────

figma.showUI(__html__, { width: 340, height: 580, themeColors: false });

figma.ui.onmessage = function(msg) {

  // ── Scan ──
  if (msg.type === 'scan') {
    var opts = {
      fillColor:    msg.fillColor    !== undefined ? msg.fillColor    : true,
      strokeColor:  msg.strokeColor  !== undefined ? msg.strokeColor  : true,
      typography:   msg.typography   !== undefined ? msg.typography   : true,
      cornerRadius: msg.cornerRadius !== undefined ? msg.cornerRadius : true,
      itemSpacing:  msg.itemSpacing  !== undefined ? msg.itemSpacing  : true,
      padding:      msg.padding      !== undefined ? msg.padding      : true,
    };

    var start   = Date.now();
    var result  = scanSelection(opts);
    var elapsed = Date.now() - start;

    if (result === null) {
      figma.ui.postMessage({ type: 'no-selection' });
      return;
    }

    figma.ui.postMessage({
      type:        'result',
      issues:      result.issues,
      totalChecks: result.totalChecks,
      elapsed:     elapsed,
    });
  }

  // ── Show Layer ──
  // documentAccess: "dynamic-page" requires getNodeByIdAsync (NOT getNodeById)
  if (msg.type === 'show-layer') {
    figma.getNodeByIdAsync(msg.id).then(function(node) {
      if (node && node.type !== 'DOCUMENT' && node.type !== 'PAGE') {
        figma.currentPage.selection = [node];
        figma.viewport.scrollAndZoomIntoView([node]);
      }
    }).catch(function(err) {
      console.error('Variable Validator: show-layer failed', err);
    });
  }

  // ── Close ──
  if (msg.type === 'close') {
    figma.closePlugin();
  }
};