"use strict";

const displayCanvas = document.getElementById("displayCanvas");
const displayCtx = displayCanvas.getContext("2d");

const colorPicker = document.getElementById("colorPicker");
const colorValue = document.getElementById("colorValue");
const paletteRoot = document.getElementById("palette");
const addSwatchBtn = document.getElementById("addSwatchBtn");

const gridWidthInput = document.getElementById("gridWidthInput");
const gridHeightInput = document.getElementById("gridHeightInput");
const resizeBtn = document.getElementById("resizeBtn");
const zoomRange = document.getElementById("zoomRange");
const gridToggle = document.getElementById("gridToggle");
const exportXInput = document.getElementById("exportXInput");
const exportYInput = document.getElementById("exportYInput");
const exportWidthInput = document.getElementById("exportWidthInput");
const exportHeightInput = document.getElementById("exportHeightInput");
const applyExportAreaBtn = document.getElementById("applyExportAreaBtn");
const resetExportAreaBtn = document.getElementById("resetExportAreaBtn");
const snapToDrawnBtn = document.getElementById("snapToDrawnBtn");
const cropToExportBtn = document.getElementById("cropToExportBtn");
const showExportBoundsToggle = document.getElementById("showExportBoundsToggle");

const undoBtn = document.getElementById("undoBtn");
const redoBtn = document.getElementById("redoBtn");
const clearBtn = document.getElementById("clearBtn");
const exportBtn = document.getElementById("exportBtn");
const importBtn = document.getElementById("importBtn");
const importInput = document.getElementById("importInput");
const statusLabel = document.getElementById("status");

const toolButtons = Array.from(document.querySelectorAll(".tool-btn"));

const paletteColors = [
  "#0f0f0f",
  "#171717",
  "#222222",
  "#2e2e2e",
  "#3b3b3b",
  "#4c4c4c",
  "#606060",
  "#767676",
  "#8f8f8f",
  "#a8a8a8",
  "#c2c2c2",
  "#dedede",
  "#f2f2f2",
  "#ffffff",
];

const state = {
  width: 32,
  height: 32,
  zoom: 16,
  showGrid: true,
  tool: "pencil",
  color: "#a8a8a8",
  isDrawing: false,
  strokeBeforeSnapshot: null,
  lastPoint: null,
  undoStack: [],
  redoStack: [],
  maxHistory: 50,
  showExportBounds: true,
  exportArea: {
    x: 0,
    y: 0,
    width: 32,
    height: 32,
  },
  selection: null,
  selectionDraft: null,
  selectionInteraction: null,
  selectionStart: null,
  selectionSource: null,
  selectionTarget: null,
  selectionAnchor: null,
  selectionBeforeSnapshot: null,
  selectionPreviewCanvas: null,
};

const pixelCanvas = document.createElement("canvas");
const pixelCtx = pixelCanvas.getContext("2d", { willReadFrequently: true });
pixelCtx.imageSmoothingEnabled = false;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toInt(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.floor(number);
}

function normalizeHex(hex) {
  const value = hex.toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(value)) {
    return value;
  }
  return "#000000";
}

function setColor(newColor) {
  state.color = normalizeHex(newColor);
  colorPicker.value = state.color;
  colorValue.textContent = state.color;
  updatePaletteSelection();
}

function initPalette() {
  for (const color of paletteColors) {
    const swatch = document.createElement("button");
    swatch.type = "button";
    swatch.className = "swatch";
    swatch.style.backgroundColor = color;
    swatch.setAttribute("data-color", color);
    swatch.setAttribute("aria-label", `Select ${color}`);
    swatch.addEventListener("click", () => setColor(color));
    paletteRoot.appendChild(swatch);
  }
  updatePaletteSelection();
}

function updatePaletteSelection() {
  const swatches = paletteRoot.querySelectorAll(".swatch");
  swatches.forEach((node) => {
    if (normalizeHex(node.dataset.color || "") === state.color) {
      node.classList.add("active");
    } else {
      node.classList.remove("active");
    }
  });
}

function updateToolUI() {
  toolButtons.forEach((btn) => {
    if (btn.dataset.tool === state.tool) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });
}

function setTool(toolName) {
  const allowed = ["select", "pencil", "eraser", "fill", "eyedropper"];
  if (!allowed.includes(toolName)) {
    return;
  }
  state.tool = toolName;
  updateToolUI();
  updateStatus();
}

function normalizeExportArea(area) {
  const width = clamp(toInt(area.width, state.width), 1, state.width);
  const height = clamp(toInt(area.height, state.height), 1, state.height);
  const x = clamp(toInt(area.x, 0), 0, state.width - width);
  const y = clamp(toInt(area.y, 0), 0, state.height - height);

  return { x, y, width, height };
}

function syncExportInputs() {
  exportXInput.value = String(state.exportArea.x);
  exportYInput.value = String(state.exportArea.y);
  exportWidthInput.value = String(state.exportArea.width);
  exportHeightInput.value = String(state.exportArea.height);
}

function syncExportInputLimits() {
  exportXInput.max = String(Math.max(0, state.width - 1));
  exportYInput.max = String(Math.max(0, state.height - 1));
  exportWidthInput.max = String(state.width);
  exportHeightInput.max = String(state.height);
}

function applyExportAreaFromInputs() {
  const nextArea = normalizeExportArea({
    x: toInt(exportXInput.value, 0),
    y: toInt(exportYInput.value, 0),
    width: toInt(exportWidthInput.value, state.width),
    height: toInt(exportHeightInput.value, state.height),
  });
  state.exportArea = nextArea;
  syncExportInputs();
  render();
}

function setFullExportArea() {
  state.exportArea = {
    x: 0,
    y: 0,
    width: state.width,
    height: state.height,
  };
  syncExportInputLimits();
  syncExportInputs();
}

function updateStatus() {
  const toolNames = {
    select: "Select",
    pencil: "Pencil",
    eraser: "Eraser",
    fill: "Bucket",
    eyedropper: "Pick",
  };
  statusLabel.textContent = `${state.width} x ${state.height} | ${toolNames[state.tool]} | Export ${state.exportArea.width}x${state.exportArea.height} @ (${state.exportArea.x},${state.exportArea.y})`;
}

function ensureCanvasSize() {
  pixelCanvas.width = state.width;
  pixelCanvas.height = state.height;

  displayCanvas.width = state.width * state.zoom;
  displayCanvas.height = state.height * state.zoom;
}

function clearHistory() {
  state.undoStack = [];
  state.redoStack = [];
  syncHistoryButtons();
}

function cloneImageData(imageData) {
  return new ImageData(new Uint8ClampedArray(imageData.data), imageData.width, imageData.height);
}

function imageDataEquals(a, b) {
  if (a.width !== b.width || a.height !== b.height) {
    return false;
  }
  const left = a.data;
  const right = b.data;
  if (left.length !== right.length) {
    return false;
  }
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) {
      return false;
    }
  }
  return true;
}

function pushHistorySnapshot(snapshot) {
  state.undoStack.push(cloneImageData(snapshot));
  if (state.undoStack.length > state.maxHistory) {
    state.undoStack.shift();
  }
  state.redoStack = [];
  syncHistoryButtons();
}

function pushHistory() {
  const snapshot = pixelCtx.getImageData(0, 0, state.width, state.height);
  pushHistorySnapshot(snapshot);
}

function syncHistoryButtons() {
  undoBtn.disabled = state.undoStack.length === 0;
  redoBtn.disabled = state.redoStack.length === 0;
}

function getExportCanvas() {
  const { x, y, width, height } = state.exportArea;
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const outCtx = out.getContext("2d");
  outCtx.imageSmoothingEnabled = false;
  outCtx.clearRect(0, 0, width, height);
  outCtx.drawImage(pixelCanvas, x, y, width, height, 0, 0, width, height);
  return out;
}

function pointInRect(point, rect) {
  return (
    point.x >= rect.x &&
    point.y >= rect.y &&
    point.x < rect.x + rect.width &&
    point.y < rect.y + rect.height
  );
}

function rectFromPoints(a, b) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const width = Math.abs(a.x - b.x) + 1;
  const height = Math.abs(a.y - b.y) + 1;
  return { x, y, width, height };
}

function resetSelectionInteraction() {
  state.selectionDraft = null;
  state.selectionInteraction = null;
  state.selectionStart = null;
  state.selectionSource = null;
  state.selectionTarget = null;
  state.selectionAnchor = null;
  state.selectionBeforeSnapshot = null;
  state.selectionPreviewCanvas = null;
}

function beginSelectionMarquee(point) {
  state.selectionInteraction = "marquee";
  state.selectionStart = point;
  state.selectionDraft = { x: point.x, y: point.y, width: 1, height: 1 };
}

function beginSelectionMove(point) {
  const selection = state.selection;
  if (!selection) {
    return;
  }
  const preview = document.createElement("canvas");
  preview.width = selection.width;
  preview.height = selection.height;
  const previewCtx = preview.getContext("2d");
  previewCtx.imageSmoothingEnabled = false;
  const data = pixelCtx.getImageData(selection.x, selection.y, selection.width, selection.height);
  previewCtx.putImageData(data, 0, 0);

  state.selectionInteraction = "move";
  state.selectionSource = { ...selection };
  state.selectionTarget = { ...selection };
  state.selectionAnchor = {
    x: point.x - selection.x,
    y: point.y - selection.y,
  };
  state.selectionBeforeSnapshot = pixelCtx.getImageData(0, 0, state.width, state.height);
  state.selectionPreviewCanvas = preview;
}

function updateSelectionMarquee(point) {
  if (!state.selectionStart) {
    return;
  }
  state.selectionDraft = rectFromPoints(state.selectionStart, point);
}

function updateSelectionMove(point) {
  if (!state.selectionTarget || !state.selectionAnchor) {
    return;
  }
  const width = state.selectionTarget.width;
  const height = state.selectionTarget.height;
  const x = clamp(point.x - state.selectionAnchor.x, 0, state.width - width);
  const y = clamp(point.y - state.selectionAnchor.y, 0, state.height - height);
  state.selectionTarget = { ...state.selectionTarget, x, y };
}

function commitSelectionMove() {
  if (!state.selectionSource || !state.selectionTarget || !state.selectionPreviewCanvas) {
    resetSelectionInteraction();
    return;
  }
  const source = state.selectionSource;
  const target = state.selectionTarget;
  const moved = source.x !== target.x || source.y !== target.y;

  if (moved && state.selectionBeforeSnapshot) {
    pushHistorySnapshot(state.selectionBeforeSnapshot);
    pixelCtx.clearRect(source.x, source.y, source.width, source.height);
    pixelCtx.drawImage(state.selectionPreviewCanvas, target.x, target.y);
    state.selection = { ...target };
  }

  resetSelectionInteraction();
}

function finalizeSelectionMarquee() {
  if (state.selectionDraft) {
    state.selection = normalizeExportArea(state.selectionDraft);
  }
  resetSelectionInteraction();
}

function drawSelectionOverlay() {
  const marquee = state.selectionInteraction === "marquee" ? state.selectionDraft : null;
  const moving = state.selectionInteraction === "move";
  const active =
    marquee ||
    (moving ? state.selectionTarget : state.selection) ||
    null;

  if (!active || (state.tool !== "select" && !state.selectionInteraction)) {
    return;
  }

  const startX = active.x * state.zoom + 0.5;
  const startY = active.y * state.zoom + 0.5;
  const boxWidth = active.width * state.zoom;
  const boxHeight = active.height * state.zoom;

  if (moving && state.selectionSource) {
    const sourceX = state.selectionSource.x * state.zoom + 0.5;
    const sourceY = state.selectionSource.y * state.zoom + 0.5;
    const sourceW = state.selectionSource.width * state.zoom;
    const sourceH = state.selectionSource.height * state.zoom;
    displayCtx.save();
    displayCtx.fillStyle = "rgba(24, 24, 24, 0.45)";
    displayCtx.fillRect(sourceX, sourceY, sourceW, sourceH);
    displayCtx.restore();
  }

  if (moving && state.selectionPreviewCanvas) {
    displayCtx.save();
    displayCtx.globalAlpha = 0.88;
    displayCtx.imageSmoothingEnabled = false;
    displayCtx.drawImage(state.selectionPreviewCanvas, startX - 0.5, startY - 0.5, boxWidth, boxHeight);
    displayCtx.restore();
  }

  displayCtx.save();
  displayCtx.setLineDash([6, 4]);
  displayCtx.strokeStyle = "rgba(230, 230, 230, 0.9)";
  displayCtx.lineWidth = 1.25;
  displayCtx.fillStyle = "rgba(200, 200, 200, 0.08)";
  displayCtx.fillRect(startX, startY, boxWidth, boxHeight);
  displayCtx.strokeRect(startX, startY, boxWidth, boxHeight);
  displayCtx.restore();
}

function getDrawnBounds() {
  const pixels = pixelCtx.getImageData(0, 0, state.width, state.height).data;
  let minX = state.width;
  let minY = state.height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < state.height; y += 1) {
    const rowOffset = y * state.width * 4;
    for (let x = 0; x < state.width; x += 1) {
      const alpha = pixels[rowOffset + x * 4 + 3];
      if (alpha === 0) {
        continue;
      }
      if (x < minX) {
        minX = x;
      }
      if (y < minY) {
        minY = y;
      }
      if (x > maxX) {
        maxX = x;
      }
      if (y > maxY) {
        maxY = y;
      }
    }
  }

  if (maxX < 0 || maxY < 0) {
    return null;
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

function snapExportAreaToDrawn() {
  const bounds = getDrawnBounds();
  if (!bounds) {
    setFullExportArea();
    render();
    return;
  }
  state.exportArea = normalizeExportArea(bounds);
  syncExportInputLimits();
  syncExportInputs();
  render();
}

function render() {
  displayCtx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
  displayCtx.imageSmoothingEnabled = false;
  displayCtx.drawImage(pixelCanvas, 0, 0, displayCanvas.width, displayCanvas.height);

  if (state.showGrid && state.zoom >= 8) {
    displayCtx.strokeStyle = "rgba(184, 184, 184, 0.26)";
    displayCtx.lineWidth = 1;
    displayCtx.beginPath();

    for (let x = 0; x <= state.width; x += 1) {
      const px = x * state.zoom + 0.5;
      displayCtx.moveTo(px, 0);
      displayCtx.lineTo(px, displayCanvas.height);
    }

    for (let y = 0; y <= state.height; y += 1) {
      const py = y * state.zoom + 0.5;
      displayCtx.moveTo(0, py);
      displayCtx.lineTo(displayCanvas.width, py);
    }

    displayCtx.stroke();
  }

  if (state.showExportBounds) {
    const { x, y, width, height } = state.exportArea;
    const startX = x * state.zoom + 0.5;
    const startY = y * state.zoom + 0.5;
    const boxWidth = width * state.zoom;
    const boxHeight = height * state.zoom;

    displayCtx.save();
    displayCtx.strokeStyle = "rgba(220, 220, 220, 0.88)";
    displayCtx.lineWidth = 1.5;
    displayCtx.setLineDash([6, 4]);
    displayCtx.fillStyle = "rgba(220, 220, 220, 0.06)";
    displayCtx.fillRect(startX, startY, boxWidth, boxHeight);
    displayCtx.strokeRect(startX, startY, boxWidth, boxHeight);
    displayCtx.restore();
  }

  drawSelectionOverlay();

  updateStatus();
}

function screenToCell(event) {
  const rect = displayCanvas.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left) / state.zoom);
  const y = Math.floor((event.clientY - rect.top) / state.zoom);
  return {
    x: clamp(x, 0, state.width - 1),
    y: clamp(y, 0, state.height - 1),
  };
}

function drawCell(x, y, color) {
  pixelCtx.fillStyle = color;
  pixelCtx.fillRect(x, y, 1, 1);
}

function eraseCell(x, y) {
  pixelCtx.clearRect(x, y, 1, 1);
}

function getCellColor(x, y) {
  const data = pixelCtx.getImageData(x, y, 1, 1).data;
  if (data[3] === 0) {
    return null;
  }
  return rgbaToHex(data[0], data[1], data[2]);
}

function rgbaToHex(r, g, b) {
  return (
    "#" +
    [r, g, b]
      .map((n) => {
        const hex = n.toString(16);
        return hex.length === 1 ? `0${hex}` : hex;
      })
      .join("")
  );
}

function hexToRgba(hex) {
  const clean = normalizeHex(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
    a: 255,
  };
}

function drawLine(from, to, fn) {
  let x0 = from.x;
  let y0 = from.y;
  const x1 = to.x;
  const y1 = to.y;

  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;

  while (true) {
    fn(x0, y0);
    if (x0 === x1 && y0 === y1) {
      break;
    }
    const e2 = 2 * error;
    if (e2 >= dy) {
      error += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      error += dx;
      y0 += sy;
    }
  }
}

function fillFrom(startX, startY) {
  const image = pixelCtx.getImageData(0, 0, state.width, state.height);
  const data = image.data;
  const targetIndex = (startY * state.width + startX) * 4;
  const target = {
    r: data[targetIndex],
    g: data[targetIndex + 1],
    b: data[targetIndex + 2],
    a: data[targetIndex + 3],
  };

  const replacement = hexToRgba(state.color);
  if (
    target.r === replacement.r &&
    target.g === replacement.g &&
    target.b === replacement.b &&
    target.a === replacement.a
  ) {
    return false;
  }

  const stack = [[startX, startY]];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) {
      continue;
    }
    const x = current[0];
    const y = current[1];
    if (x < 0 || y < 0 || x >= state.width || y >= state.height) {
      continue;
    }
    const idx = (y * state.width + x) * 4;

    const matchesTarget =
      data[idx] === target.r &&
      data[idx + 1] === target.g &&
      data[idx + 2] === target.b &&
      data[idx + 3] === target.a;

    if (!matchesTarget) {
      continue;
    }

    data[idx] = replacement.r;
    data[idx + 1] = replacement.g;
    data[idx + 2] = replacement.b;
    data[idx + 3] = replacement.a;

    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }

  pixelCtx.putImageData(image, 0, 0);
  return true;
}

function applyToolAt(point, lineFrom = null) {
  if (state.tool === "pencil") {
    if (lineFrom) {
      drawLine(lineFrom, point, (x, y) => drawCell(x, y, state.color));
    } else {
      drawCell(point.x, point.y, state.color);
    }
    return true;
  } else if (state.tool === "eraser") {
    if (lineFrom) {
      drawLine(lineFrom, point, eraseCell);
    } else {
      eraseCell(point.x, point.y);
    }
    return true;
  } else if (state.tool === "fill") {
    return fillFrom(point.x, point.y);
  } else if (state.tool === "eyedropper") {
    const color = getCellColor(point.x, point.y);
    if (color) {
      setColor(color);
      return true;
    }
    return false;
  }
  return false;
}

function startStroke(event) {
  event.preventDefault();
  const point = screenToCell(event);

  if (state.tool === "select") {
    displayCanvas.setPointerCapture(event.pointerId);
    if (state.selection && pointInRect(point, state.selection)) {
      beginSelectionMove(point);
    } else {
      beginSelectionMarquee(point);
    }
    render();
    return;
  }

  if (state.tool === "eyedropper") {
    applyToolAt(point);
    render();
    return;
  }

  if (state.tool === "fill") {
    const before = pixelCtx.getImageData(0, 0, state.width, state.height);
    const changed = applyToolAt(point);
    if (changed) {
      pushHistorySnapshot(before);
    }
    render();
    return;
  }

  state.isDrawing = true;
  state.strokeBeforeSnapshot = pixelCtx.getImageData(0, 0, state.width, state.height);
  state.lastPoint = point;
  displayCanvas.setPointerCapture(event.pointerId);
  applyToolAt(point);
  render();
}

function continueStroke(event) {
  if (state.selectionInteraction) {
    event.preventDefault();
    const point = screenToCell(event);
    if (state.selectionInteraction === "marquee") {
      updateSelectionMarquee(point);
    } else if (state.selectionInteraction === "move") {
      updateSelectionMove(point);
    }
    render();
    return;
  }

  if (!state.isDrawing) {
    return;
  }

  event.preventDefault();
  const point = screenToCell(event);
  applyToolAt(point, state.lastPoint);
  state.lastPoint = point;
  render();
}

function endStroke(event) {
  if (state.selectionInteraction) {
    if (state.selectionInteraction === "marquee") {
      finalizeSelectionMarquee();
    } else if (state.selectionInteraction === "move") {
      commitSelectionMove();
    }
    if (displayCanvas.hasPointerCapture(event.pointerId)) {
      displayCanvas.releasePointerCapture(event.pointerId);
    }
    render();
    return;
  }

  if (!state.isDrawing) {
    return;
  }
  const before = state.strokeBeforeSnapshot;
  if (before) {
    const after = pixelCtx.getImageData(0, 0, state.width, state.height);
    if (!imageDataEquals(before, after)) {
      pushHistorySnapshot(before);
    }
  }
  state.isDrawing = false;
  state.strokeBeforeSnapshot = null;
  state.lastPoint = null;
  if (displayCanvas.hasPointerCapture(event.pointerId)) {
    displayCanvas.releasePointerCapture(event.pointerId);
  }
}

function resizeGrid(newWidth, newHeight) {
  const old = document.createElement("canvas");
  old.width = state.width;
  old.height = state.height;
  const oldCtx = old.getContext("2d");
  oldCtx.imageSmoothingEnabled = false;
  oldCtx.drawImage(pixelCanvas, 0, 0);

  state.width = newWidth;
  state.height = newHeight;
  ensureCanvasSize();
  pixelCtx.clearRect(0, 0, state.width, state.height);
  pixelCtx.drawImage(old, 0, 0);
  state.exportArea = normalizeExportArea(state.exportArea);
  if (state.selection) {
    state.selection = normalizeExportArea(state.selection);
  }
  resetSelectionInteraction();
  syncExportInputLimits();
  syncExportInputs();
  clearHistory();
  render();
}

function cropCanvasToExportArea() {
  const { x, y, width, height } = state.exportArea;
  const cropped = document.createElement("canvas");
  cropped.width = width;
  cropped.height = height;
  const croppedCtx = cropped.getContext("2d");
  croppedCtx.imageSmoothingEnabled = false;
  croppedCtx.drawImage(pixelCanvas, x, y, width, height, 0, 0, width, height);

  state.width = width;
  state.height = height;
  ensureCanvasSize();
  pixelCtx.clearRect(0, 0, state.width, state.height);
  pixelCtx.drawImage(cropped, 0, 0);
  gridWidthInput.value = String(state.width);
  gridHeightInput.value = String(state.height);
  state.selection = null;
  resetSelectionInteraction();
  setFullExportArea();
  clearHistory();
  render();
}

function runUndo() {
  if (state.undoStack.length === 0) {
    return;
  }
  const current = pixelCtx.getImageData(0, 0, state.width, state.height);
  state.redoStack.push(cloneImageData(current));
  const previous = state.undoStack.pop();
  if (previous) {
    pixelCtx.putImageData(previous, 0, 0);
  }
  syncHistoryButtons();
  render();
}

function runRedo() {
  if (state.redoStack.length === 0) {
    return;
  }
  const current = pixelCtx.getImageData(0, 0, state.width, state.height);
  state.undoStack.push(cloneImageData(current));
  const next = state.redoStack.pop();
  if (next) {
    pixelCtx.putImageData(next, 0, 0);
  }
  syncHistoryButtons();
  render();
}

function clearCanvas() {
  if (!getDrawnBounds()) {
    return;
  }
  pushHistory();
  pixelCtx.clearRect(0, 0, state.width, state.height);
  render();
}

function adjustZoom(nextZoom) {
  state.zoom = clamp(nextZoom, 8, 32);
  zoomRange.value = String(state.zoom);
  ensureCanvasSize();
  render();
}

function isTypingInField(target) {
  if (!(target instanceof Element)) {
    return false;
  }
  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

function handleShortcuts(event) {
  const key = event.key.toLowerCase();
  const withModifier = event.ctrlKey || event.metaKey;

  if (state.isDrawing || state.selectionInteraction) {
    return;
  }

  if (isTypingInField(event.target)) {
    return;
  }

  if (withModifier && key === "z") {
    event.preventDefault();
    if (event.shiftKey) {
      runRedo();
    } else {
      runUndo();
    }
    return;
  }
  if (withModifier && key === "y") {
    event.preventDefault();
    runRedo();
    return;
  }

  if (key === "p") {
    event.preventDefault();
    setTool("pencil");
  } else if (key === "v") {
    event.preventDefault();
    setTool("select");
  } else if (key === "e") {
    event.preventDefault();
    setTool("eraser");
  } else if (key === "b" || key === "f") {
    event.preventDefault();
    setTool("fill");
  } else if (key === "i") {
    event.preventDefault();
    setTool("eyedropper");
  } else if (key === "g") {
    event.preventDefault();
    state.showGrid = !state.showGrid;
    gridToggle.checked = state.showGrid;
    render();
  } else if (key === "[") {
    event.preventDefault();
    adjustZoom(state.zoom - 2);
  } else if (key === "]") {
    event.preventDefault();
    adjustZoom(state.zoom + 2);
  } else if (key === "0") {
    event.preventDefault();
    adjustZoom(16);
  }
}

function initialize() {
  setColor(state.color);
  initPalette();
  setFullExportArea();
  setTool(state.tool);
  showExportBoundsToggle.checked = state.showExportBounds;
  ensureCanvasSize();
  render();
  syncHistoryButtons();
}

toolButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    setTool(btn.dataset.tool || "pencil");
  });
});

colorPicker.addEventListener("input", () => {
  setColor(colorPicker.value);
});

addSwatchBtn.addEventListener("click", () => {
  const color = state.color;
  const exists = Array.from(paletteRoot.querySelectorAll(".swatch")).some(
    (node) => normalizeHex(node.dataset.color || "") === color
  );
  if (exists) {
    return;
  }
  const swatch = document.createElement("button");
  swatch.type = "button";
  swatch.className = "swatch";
  swatch.style.backgroundColor = color;
  swatch.setAttribute("data-color", color);
  swatch.setAttribute("aria-label", `Select ${color}`);
  swatch.addEventListener("click", () => setColor(color));
  paletteRoot.appendChild(swatch);
  updatePaletteSelection();
});

resizeBtn.addEventListener("click", () => {
  const newWidth = clamp(parseInt(gridWidthInput.value, 10) || 32, 8, 128);
  const newHeight = clamp(parseInt(gridHeightInput.value, 10) || 32, 8, 128);
  gridWidthInput.value = String(newWidth);
  gridHeightInput.value = String(newHeight);
  resizeGrid(newWidth, newHeight);
});

zoomRange.addEventListener("input", () => {
  state.zoom = clamp(parseInt(zoomRange.value, 10) || 16, 8, 32);
  ensureCanvasSize();
  render();
});

gridToggle.addEventListener("change", () => {
  state.showGrid = gridToggle.checked;
  render();
});

applyExportAreaBtn.addEventListener("click", applyExportAreaFromInputs);
exportXInput.addEventListener("change", applyExportAreaFromInputs);
exportYInput.addEventListener("change", applyExportAreaFromInputs);
exportWidthInput.addEventListener("change", applyExportAreaFromInputs);
exportHeightInput.addEventListener("change", applyExportAreaFromInputs);
resetExportAreaBtn.addEventListener("click", () => {
  setFullExportArea();
  render();
});
snapToDrawnBtn.addEventListener("click", snapExportAreaToDrawn);
cropToExportBtn.addEventListener("click", cropCanvasToExportArea);
showExportBoundsToggle.addEventListener("change", () => {
  state.showExportBounds = showExportBoundsToggle.checked;
  render();
});

undoBtn.addEventListener("click", runUndo);
redoBtn.addEventListener("click", runRedo);
clearBtn.addEventListener("click", clearCanvas);

exportBtn.addEventListener("click", () => {
  const exportCanvas = getExportCanvas();
  const link = document.createElement("a");
  link.href = exportCanvas.toDataURL("image/png");
  link.download = `shmixel-${state.exportArea.width}x${state.exportArea.height}.png`;
  link.click();
});

importBtn.addEventListener("click", () => {
  importInput.click();
});

importInput.addEventListener("change", () => {
  const file = importInput.files && importInput.files[0];
  if (!file) {
    return;
  }

  const image = new Image();
  image.onload = () => {
    pushHistory();
    pixelCtx.clearRect(0, 0, state.width, state.height);
    pixelCtx.imageSmoothingEnabled = false;
    // Keep imported art at native size; do not scale to current canvas.
    pixelCtx.drawImage(image, 0, 0);
    state.selection = null;
    resetSelectionInteraction();
    render();
    URL.revokeObjectURL(image.src);
    importInput.value = "";
  };
  image.src = URL.createObjectURL(file);
});

displayCanvas.addEventListener("pointerdown", startStroke);
displayCanvas.addEventListener("pointermove", continueStroke);
displayCanvas.addEventListener("pointerup", endStroke);
displayCanvas.addEventListener("pointercancel", endStroke);
document.addEventListener("keydown", handleShortcuts);

initialize();
