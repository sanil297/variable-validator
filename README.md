# Variable Validator — Figma Plugin

A lightweight Figma plugin that scans layers and flags raw values that should be using variables or approved styles.

---

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Plugin manifest (Figma metadata) |
| `code.ts` | Plugin logic in TypeScript (source) |
| `code.js` | Compiled JS — **this is what Figma runs** |
| `ui.html` | Plugin panel UI |

---

## Setup in Figma

1. Open Figma Desktop
2. Go to **Plugins → Development → Import plugin from manifest…**
3. Select the `manifest.json` file in this folder
4. The plugin will appear under **Plugins → Development → Variable Validator**

> **Note:** `code.js` is the compiled output Figma actually loads. If you edit `code.ts`, recompile it:
> ```bash
> npm install --save-dev @figma/plugin-typings
> npx tsc code.ts --target ES6 --lib ES2017,DOM --skipLibCheck
> ```

---

## What It Detects

| Category | What's Flagged |
|---|---|
| **Color** | Solid fills or strokes not bound to a variable |
| **Typography** | Text nodes with no text style AND no typography variables |
| **Corner Radius** | Radius values not in `[0, 2, 4, 8, 12, 16, 20, 24]` and not variable-bound |
| **Gap** | Auto Layout `itemSpacing` not in the spacing scale and not variable-bound |
| **Padding** | Auto Layout padding sides not in the spacing scale and not variable-bound |

### Token Scales

```
Spacing: 0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48
Radius:  0, 2, 4, 8, 12, 16, 20, 24
```

---

## Compliance Score

| Score | Status |
|---|---|
| ≥ 90% | ✅ Pass |
| 80–89% | ⚠️ Warning |
| < 80% | ❌ Fail |

Score = `(total checks - issues) / total checks × 100`

---

## Show Layer

Clicking **Show** on any issue selects that layer and zooms Figma's viewport to it.

---

## Performance Notes

- Scans the **current page only**
- Uses simple recursive traversal (no heavy Figma API queries)
- Checks run in a single pass — typically < 200ms even on large files
- No external dependencies