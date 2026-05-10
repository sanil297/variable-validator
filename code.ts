// Variable Validator — code.ts (improved)
// Changes:
//   1. Scans ONLY selected frames/components/groups (not the full page)
//   2. Typography: checks style linkage or variable linkage only — no numeric scale check
//   3. Sends "no-selection" message so UI can show empty state
//   4. Single traversal pass, lightweight recursion unchanged

const SPACING_SCALE = new Set([0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48]);
const RADIUS_SCALE  = new Set([0, 2, 4, 8, 12, 16, 20, 24]);

// ─── Types ────────────────────────────────────────────────────────────────────

interface Issue {
  id:    string;
  name:  string;
  type:  string;
  value: string;
}

interface ScanOptions {
  fillColor:    boolean;
  strokeColor:  boolean;
  typography:   boolean;
  cornerRadius: boolean;
  itemSpacing:  boolean;
  padding:      boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function hexFromRGB(r: number, g: number, b: number): string {
  const toHex = (v: number) => Math.round(v * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function isBound(node: SceneNode, field: string): boolean {
  const b = (node as any).boundVariables;
  return !!b && field in b;
}

// ─── Checkers ─────────────────────────────────────────────────────────────────

function checkFillColor(node: SceneNode, issues: Issue[], total: { n: number }): void {
  if (!("fills" in node) || !Array.isArray((node as any).fills)) return;
  const fills = (node as any).fills as readonly Paint[];
  fills.forEach((fill, i) => {
    if (fill.type !== "SOLID") return;
    total.n++;
    const bindings = (node as any).boundVariables?.fills;
    const bound = bindings && (Array.isArray(bindings) ? bindings[i] : bindings);
    if (!bound) {
      const c = (fill as SolidPaint).color;
      issues.push({ id: node.id, name: node.name, type: "raw-fill-color", value: hexFromRGB(c.r, c.g, c.b) });
    }
  });
}

function checkStrokeColor(node: SceneNode, issues: Issue[], total: { n: number }): void {
  if (!("strokes" in node) || !Array.isArray((node as any).strokes)) return;
  const strokes = (node as any).strokes as readonly Paint[];
  strokes.forEach((stroke, i) => {
    if (stroke.type !== "SOLID") return;
    total.n++;
    const bindings = (node as any).boundVariables?.strokes;
    const bound = bindings && (Array.isArray(bindings) ? bindings[i] : bindings);
    if (!bound) {
      const c = (stroke as SolidPaint).color;
      issues.push({ id: node.id, name: node.name, type: "raw-stroke-color", value: hexFromRGB(c.r, c.g, c.b) });
    }
  });
}

// Typography: VALID if textStyleId exists OR any typography variable is bound.
// Does NOT check numeric font size against a scale.
function checkTypography(node: SceneNode, issues: Issue[], total: { n: number }): void {
  if (node.type !== "TEXT") return;
  total.n++;
  const t = node as TextNode;
  if (t.textStyleId && t.textStyleId !== "") return;
  const b = (t as any).boundVariables || {};
  if (b.fontSize || b.fontFamily || b.lineHeight || b.letterSpacing) return;
  const size = typeof t.fontSize === "number" ? `${t.fontSize}px` : "mixed";
  issues.push({ id: node.id, name: node.name, type: "raw-typography", value: size });
}

function checkCornerRadius(node: SceneNode, issues: Issue[], total: { n: number }): void {
  if (!("cornerRadius" in node)) return;
  const r = (node as any).cornerRadius;
  if (typeof r !== "number" || r === 0) return;
  total.n++;
  if (isBound(node, "cornerRadius") || isBound(node, "topLeftRadius")) return;
  if (!RADIUS_SCALE.has(r)) {
    issues.push({ id: node.id, name: node.name, type: "raw-corner-radius", value: `${r}px` });
  }
}

function checkItemSpacing(node: SceneNode, issues: Issue[], total: { n: number }): void {
  if (!("layoutMode" in node) || (node as FrameNode).layoutMode === "NONE") return;
  const gap = (node as FrameNode).itemSpacing;
  if (typeof gap !== "number" || gap === 0) return;
  total.n++;
  if (isBound(node, "itemSpacing")) return;
  if (!SPACING_SCALE.has(gap)) {
    issues.push({ id: node.id, name: node.name, type: "raw-item-spacing", value: `${gap}px` });
  }
}

function checkPadding(node: SceneNode, issues: Issue[], total: { n: number }): void {
  if (!("layoutMode" in node) || (node as FrameNode).layoutMode === "NONE") return;
  const frame = node as FrameNode;
  const sides: [string, number][] = [
    ["paddingTop",    frame.paddingTop],
    ["paddingRight",  frame.paddingRight],
    ["paddingBottom", frame.paddingBottom],
    ["paddingLeft",   frame.paddingLeft],
  ];
  for (const [field, val] of sides) {
    if (typeof val !== "number" || val === 0) continue;
    total.n++;
    if (isBound(node, field)) continue;
    if (!SPACING_SCALE.has(val)) {
      issues.push({ id: node.id, name: node.name, type: "raw-padding", value: `${field.replace("padding", "").toLowerCase()}: ${val}px` });
      break; // one padding issue per node is enough
    }
  }
}

// ─── Traversal ────────────────────────────────────────────────────────────────

function scanNode(node: SceneNode, opts: ScanOptions, issues: Issue[], total: { n: number }): void {
  if (opts.fillColor)    checkFillColor(node, issues, total);
  if (opts.strokeColor)  checkStrokeColor(node, issues, total);
  if (opts.typography)   checkTypography(node, issues, total);
  if (opts.cornerRadius) checkCornerRadius(node, issues, total);
  if (opts.itemSpacing)  checkItemSpacing(node, issues, total);
  if (opts.padding)      checkPadding(node, issues, total);

  if ("children" in node) {
    for (const child of (node as ChildrenMixin).children) {
      scanNode(child as SceneNode, opts, issues, total);
    }
  }
}

// ─── Scan selection (NEW: replaces scanPage) ──────────────────────────────────

function scanSelection(opts: ScanOptions): { issues: Issue[]; totalChecks: number } | null {
  const selection = figma.currentPage.selection;
  if (selection.length === 0) return null; // signal "no selection"

  const issues: Issue[] = [];
  const total = { n: 0 };
  for (const node of selection) {
    scanNode(node, opts, issues, total);
  }
  return { issues, totalChecks: total.n };
}

// ─── Plugin Entry ─────────────────────────────────────────────────────────────

figma.showUI(__html__, { width: 340, height: 580, themeColors: false });

figma.ui.onmessage = (msg: any) => {

  if (msg.type === "scan") {
    const opts: ScanOptions = {
      fillColor:    msg.fillColor    ?? true,
      strokeColor:  msg.strokeColor  ?? true,
      typography:   msg.typography   ?? true,
      cornerRadius: msg.cornerRadius ?? true,
      itemSpacing:  msg.itemSpacing  ?? true,
      padding:      msg.padding      ?? true,
    };

    const start  = Date.now();
    const result = scanSelection(opts);
    const elapsed = Date.now() - start;

    if (result === null) {
      // Nothing selected — tell the UI to show the no-selection empty state
      figma.ui.postMessage({ type: "no-selection" });
      return;
    }

    figma.ui.postMessage({
      type:        "result",
      issues:      result.issues,
      totalChecks: result.totalChecks,
      elapsed,
    });
  }

  // documentAccess: "dynamic-page" requires getNodeByIdAsync
  if (msg.type === "show-layer") {
    figma.getNodeByIdAsync(msg.id).then((node) => {
      if (node && node.type !== "DOCUMENT" && node.type !== "PAGE") {
        figma.currentPage.selection = [node as SceneNode];
        figma.viewport.scrollAndZoomIntoView([node as SceneNode]);
      }
    }).catch((err) => {
      console.error("Variable Validator: show-layer failed", err);
    });
  }

  if (msg.type === "close") {
    figma.closePlugin();
  }
};