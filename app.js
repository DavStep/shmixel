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

const addLayerBtn = document.getElementById("addLayerBtn");
const deleteLayerBtn = document.getElementById("deleteLayerBtn");
const mergeDownBtn = document.getElementById("mergeDownBtn");
const layersList = document.getElementById("layersList");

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
const saveProjectBtn = document.getElementById("saveProjectBtn");
const loadProjectBtn = document.getElementById("loadProjectBtn");
const projectImportInput = document.getElementById("projectImportInput");
const statusLabel = document.getElementById("status");

const toolButtons = Array.from(document.querySelectorAll(".tool-btn"));

const DEFAULT_PALETTE = [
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

const ALLOWED_TOOLS = ["select", "pencil", "eraser", "fill", "eyedropper"];

const state = {
  width: 32,
  height: 32,
  zoom: 16,
  showGrid: true,
  tool: "pencil",
  color: "#a8a8a8",

  layers: [],
  activeLayerId: null,
  nextLayerId: 1,

  isDrawing: false,
  strokeBeforeLayerData: null,
  strokeBeforeSnapshot: null,
  lastPoint: null,

  undoStack: [],
  redoStack: [],
  maxHistory: 40,

  showExportBounds: true,
  exportArea: {
    x: 0,
    y: 0,
    width: 32,
    height: 32,
  },

  selection: null,
  selectionLayerId: null,
  selectionDraft: null,
  selectionInteraction: null,
  selectionStart: null,
  selectionSource: null,
  selectionTarget: null,
  selectionAnchor: null,
  selectionBeforeSnapshot: null,
  selectionPreviewCanvas: null,
};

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
  const value = String(hex || "").toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(value)) {
    return value;
  }
  return "#000000";
}

function normalizePalette(colors) {
  const unique = [];
  for (const item of colors || []) {
    const normalized = normalizeHex(item);
    if (!unique.includes(normalized)) {
      unique.push(normalized);
    }
  }
  return unique.length > 0 ? unique.slice(0, 64) : [...DEFAULT_PALETTE];
}

function cloneImageData(imageData) {
  return new ImageData(new Uint8ClampedArray(imageData.data), imageData.width, imageData.height);
}

function imageDataEquals(a, b) {
  if (!a || !b || a.width !== b.width || a.height !== b.height) {
    return false;
  }
  if (a.data.length !== b.data.length) {
    return false;
  }
  for (let i = 0; i < a.data.length; i += 1) {
    if (a.data[i] !== b.data[i]) {
      return false;
    }
  }
  return true;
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

function createLayer(name, options = {}) {
  const layerId = options.id != null ? toInt(options.id, state.nextLayerId) : state.nextLayerId;
  const layerName = String(name || `Layer ${layerId}`).trim() || `Layer ${layerId}`;
  const canvas = document.createElement("canvas");
  canvas.width = state.width;
  canvas.height = state.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;

  state.nextLayerId = Math.max(state.nextLayerId, layerId + 1);

  return {
    id: layerId,
    name: layerName,
    visible: options.visible !== false,
    canvas,
    ctx,
  };
}

function getLayerIndexById(layerId) {
  return state.layers.findIndex((layer) => layer.id === layerId);
}

function getLayerById(layerId) {
  return state.layers.find((layer) => layer.id === layerId) || null;
}

function getActiveLayer() {
  return getLayerById(state.activeLayerId) || state.layers[state.layers.length - 1] || null;
}

function clearSelection() {
  state.selection = null;
  state.selectionLayerId = null;
  resetSelectionInteraction();
}

function normalizeExportArea(area) {
  const width = clamp(toInt(area.width, state.width), 1, state.width);
  const height = clamp(toInt(area.height, state.height), 1, state.height);
  const x = clamp(toInt(area.x, 0), 0, state.width - width);
  const y = clamp(toInt(area.y, 0), 0, state.height - height);

  return { x, y, width, height };
}

function syncExportInputLimits() {
  exportXInput.max = String(Math.max(0, state.width - 1));
  exportYInput.max = String(Math.max(0, state.height - 1));
  exportWidthInput.max = String(state.width);
  exportHeightInput.max = String(state.height);
}

function syncExportInputs() {
  exportXInput.value = String(state.exportArea.x);
  exportYInput.value = String(state.exportArea.y);
  exportWidthInput.value = String(state.exportArea.width);
  exportHeightInput.value = String(state.exportArea.height);
}

function ensureCanvasSize() {
  displayCanvas.width = state.width * state.zoom;
  displayCanvas.height = state.height * state.zoom;
}

function syncHistoryButtons() {
  undoBtn.disabled = state.undoStack.length === 0;
  redoBtn.disabled = state.redoStack.length === 0;
}

function clearHistory() {
  state.undoStack = [];
  state.redoStack = [];
  syncHistoryButtons();
}

function createPaletteSwatch(color) {
  const normalized = normalizeHex(color);
  const swatch = document.createElement("button");
  swatch.type = "button";
  swatch.className = "swatch";
  swatch.style.backgroundColor = normalized;
  swatch.setAttribute("data-color", normalized);
  swatch.setAttribute("aria-label", `Select ${normalized}`);
  swatch.addEventListener("click", () => setColor(normalized));
  return swatch;
}

function getPaletteColors() {
  return Array.from(paletteRoot.querySelectorAll(".swatch"))
    .map((node) => normalizeHex(node.dataset.color || ""))
    .filter((value, index, list) => list.indexOf(value) === index);
}

function setPalette(colors) {
  const normalized = normalizePalette(colors);
  paletteRoot.innerHTML = "";
  for (const color of normalized) {
    paletteRoot.appendChild(createPaletteSwatch(color));
  }
  updatePaletteSelection();
}

function setColor(newColor) {
  state.color = normalizeHex(newColor);
  colorPicker.value = state.color;
  colorValue.textContent = state.color;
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
  if (!ALLOWED_TOOLS.includes(toolName)) {
    return;
  }
  state.tool = toolName;
  updateToolUI();
  updateStatus();
}

function refreshLayerActionButtons() {
  const activeIndex = getLayerIndexById(state.activeLayerId);
  deleteLayerBtn.disabled = state.layers.length <= 1;
  mergeDownBtn.disabled = activeIndex <= 0;
}

function renderLayersUI() {
  layersList.innerHTML = "";
  for (let i = state.layers.length - 1; i >= 0; i -= 1) {
    const layer = state.layers[i];
    const item = document.createElement("div");
    item.className = "layer-item";
    item.dataset.layerId = String(layer.id);
    item.dataset.visible = layer.visible ? "true" : "false";
    if (layer.id === state.activeLayerId) {
      item.classList.add("active");
    }

    const visibilityBtn = document.createElement("button");
    visibilityBtn.type = "button";
    visibilityBtn.className = "layer-visibility";
    visibilityBtn.dataset.layerAction = "toggle-visibility";
    visibilityBtn.textContent = layer.visible ? "On" : "Off";

    const nameBtn = document.createElement("button");
    nameBtn.type = "button";
    nameBtn.className = "layer-select-btn";
    nameBtn.dataset.layerAction = "select";
    nameBtn.textContent = layer.name;
    nameBtn.title = layer.name;

    item.appendChild(visibilityBtn);
    item.appendChild(nameBtn);
    layersList.appendChild(item);
  }
  refreshLayerActionButtons();
}

function setActiveLayer(layerId, options = {}) {
  if (getLayerIndexById(layerId) === -1) {
    return;
  }
  state.activeLayerId = layerId;
  if (state.selectionLayerId !== layerId) {
    clearSelection();
  }
  renderLayersUI();
  if (!options.silent) {
    render();
  }
}

function pushHistorySnapshot(snapshot) {
  state.undoStack.push(snapshot);
  if (state.undoStack.length > state.maxHistory) {
    state.undoStack.shift();
  }
  state.redoStack = [];
  syncHistoryButtons();
}

function captureProjectSnapshot() {
  return {
    width: state.width,
    height: state.height,
    zoom: state.zoom,
    showGrid: state.showGrid,
    showExportBounds: state.showExportBounds,
    tool: state.tool,
    color: state.color,
    exportArea: { ...state.exportArea },
    activeLayerId: state.activeLayerId,
    nextLayerId: state.nextLayerId,
    palette: getPaletteColors(),
    layers: state.layers.map((layer) => ({
      id: layer.id,
      name: layer.name,
      visible: layer.visible,
      imageData: cloneImageData(layer.ctx.getImageData(0, 0, state.width, state.height)),
    })),
    selection: state.selection ? { ...state.selection } : null,
    selectionLayerId: state.selectionLayerId,
  };
}

function restoreProjectSnapshot(snapshot) {
  state.width = clamp(toInt(snapshot.width, state.width), 8, 128);
  state.height = clamp(toInt(snapshot.height, state.height), 8, 128);
  gridWidthInput.value = String(state.width);
  gridHeightInput.value = String(state.height);

  state.zoom = clamp(toInt(snapshot.zoom, state.zoom), 8, 32);
  zoomRange.value = String(state.zoom);

  state.showGrid = snapshot.showGrid !== false;
  gridToggle.checked = state.showGrid;

  state.showExportBounds = snapshot.showExportBounds !== false;
  showExportBoundsToggle.checked = state.showExportBounds;

  setPalette(snapshot.palette || DEFAULT_PALETTE);
  setColor(snapshot.color || state.color);

  state.layers = [];
  state.nextLayerId = 1;

  const layerSnapshots = Array.isArray(snapshot.layers) ? snapshot.layers : [];
  for (const layerSnapshot of layerSnapshots) {
    const layer = createLayer(layerSnapshot.name, {
      id: toInt(layerSnapshot.id, state.nextLayerId),
      visible: layerSnapshot.visible !== false,
    });
    if (layerSnapshot.imageData) {
      layer.ctx.putImageData(cloneImageData(layerSnapshot.imageData), 0, 0);
    }
    state.layers.push(layer);
  }

  if (state.layers.length === 0) {
    const fallbackLayer = createLayer("Layer 1", { id: 1, visible: true });
    state.layers.push(fallbackLayer);
  }

  const candidateLayerId = toInt(snapshot.activeLayerId, state.layers[state.layers.length - 1].id);
  state.activeLayerId = getLayerById(candidateLayerId)
    ? candidateLayerId
    : state.layers[state.layers.length - 1].id;

  state.nextLayerId = Math.max(
    state.nextLayerId,
    ...state.layers.map((layer) => layer.id + 1)
  );

  state.exportArea = normalizeExportArea(snapshot.exportArea || {
    x: 0,
    y: 0,
    width: state.width,
    height: state.height,
  });

  if (snapshot.selection && getLayerById(snapshot.selectionLayerId)) {
    state.selection = normalizeExportArea(snapshot.selection);
    state.selectionLayerId = snapshot.selectionLayerId;
  } else {
    state.selection = null;
    state.selectionLayerId = null;
  }
  resetSelectionInteraction();

  ensureCanvasSize();
  syncExportInputLimits();
  syncExportInputs();
  setTool(snapshot.tool && ALLOWED_TOOLS.includes(snapshot.tool) ? snapshot.tool : state.tool);
  renderLayersUI();
  render();
}

function pushHistory() {
  pushHistorySnapshot(captureProjectSnapshot());
}

function getExportCanvas() {
  const { x, y, width, height } = state.exportArea;
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const outCtx = out.getContext("2d");
  outCtx.imageSmoothingEnabled = false;
  outCtx.clearRect(0, 0, width, height);
  for (const layer of state.layers) {
    if (!layer.visible) {
      continue;
    }
    outCtx.drawImage(layer.canvas, x, y, width, height, 0, 0, width, height);
  }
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
  const layer = getActiveLayer();
  if (!layer || !state.selection) {
    return;
  }

  const selection = state.selection;
  const preview = document.createElement("canvas");
  preview.width = selection.width;
  preview.height = selection.height;
  const previewCtx = preview.getContext("2d");
  previewCtx.imageSmoothingEnabled = false;
  const data = layer.ctx.getImageData(selection.x, selection.y, selection.width, selection.height);
  previewCtx.putImageData(data, 0, 0);

  state.selectionInteraction = "move";
  state.selectionSource = { ...selection };
  state.selectionTarget = { ...selection };
  state.selectionAnchor = {
    x: point.x - selection.x,
    y: point.y - selection.y,
  };
  state.selectionBeforeSnapshot = captureProjectSnapshot();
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
  const layer = getLayerById(state.selectionLayerId);

  if (moved && layer && state.selectionBeforeSnapshot) {
    pushHistorySnapshot(state.selectionBeforeSnapshot);
    layer.ctx.clearRect(source.x, source.y, source.width, source.height);
    layer.ctx.drawImage(state.selectionPreviewCanvas, target.x, target.y);
    state.selection = { ...target };
  }

  resetSelectionInteraction();
}

function finalizeSelectionMarquee() {
  if (state.selectionDraft) {
    state.selection = normalizeExportArea(state.selectionDraft);
    state.selectionLayerId = state.activeLayerId;
  }
  resetSelectionInteraction();
}

function drawSelectionOverlay() {
  const marquee = state.selectionInteraction === "marquee" ? state.selectionDraft : null;
  const moving = state.selectionInteraction === "move";
  const selectedOnActiveLayer =
    state.selection && state.selectionLayerId === state.activeLayerId ? state.selection : null;

  const activeRect = marquee || (moving ? state.selectionTarget : selectedOnActiveLayer);
  if (!activeRect || (state.tool !== "select" && !state.selectionInteraction)) {
    return;
  }

  const startX = activeRect.x * state.zoom + 0.5;
  const startY = activeRect.y * state.zoom + 0.5;
  const boxWidth = activeRect.width * state.zoom;
  const boxHeight = activeRect.height * state.zoom;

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
    displayCtx.drawImage(
      state.selectionPreviewCanvas,
      startX - 0.5,
      startY - 0.5,
      boxWidth,
      boxHeight
    );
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

function getDrawnBounds(options = {}) {
  const visibleOnly = options.visibleOnly !== false;
  const layerId = options.layerId ?? null;

  let minX = state.width;
  let minY = state.height;
  let maxX = -1;
  let maxY = -1;

  for (const layer of state.layers) {
    if (layerId != null && layer.id !== layerId) {
      continue;
    }
    if (visibleOnly && !layer.visible) {
      continue;
    }

    const pixels = layer.ctx.getImageData(0, 0, state.width, state.height).data;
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
  const bounds = getDrawnBounds({ visibleOnly: true });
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

function updateStatus() {
  const toolNames = {
    select: "Select",
    pencil: "Pencil",
    eraser: "Eraser",
    fill: "Bucket",
    eyedropper: "Pick",
  };
  const layer = getActiveLayer();
  const layerLabel = layer ? layer.name : "No Layer";
  statusLabel.textContent = `${state.width} x ${state.height} | ${toolNames[state.tool]} | Layer ${layerLabel} | Export ${state.exportArea.width}x${state.exportArea.height} @ (${state.exportArea.x},${state.exportArea.y})`;
}

function render() {
  displayCtx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
  displayCtx.imageSmoothingEnabled = false;

  for (const layer of state.layers) {
    if (!layer.visible) {
      continue;
    }
    displayCtx.drawImage(layer.canvas, 0, 0, displayCanvas.width, displayCanvas.height);
  }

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
  const layer = getActiveLayer();
  if (!layer) {
    return;
  }
  layer.ctx.fillStyle = color;
  layer.ctx.fillRect(x, y, 1, 1);
}

function eraseCell(x, y) {
  const layer = getActiveLayer();
  if (!layer) {
    return;
  }
  layer.ctx.clearRect(x, y, 1, 1);
}

function getCellColor(x, y) {
  for (let index = state.layers.length - 1; index >= 0; index -= 1) {
    const layer = state.layers[index];
    if (!layer.visible) {
      continue;
    }
    const data = layer.ctx.getImageData(x, y, 1, 1).data;
    if (data[3] > 0) {
      return rgbaToHex(data[0], data[1], data[2]);
    }
  }
  return null;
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
  const layer = getActiveLayer();
  if (!layer) {
    return false;
  }

  const image = layer.ctx.getImageData(0, 0, state.width, state.height);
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

    const index = (y * state.width + x) * 4;
    const matchesTarget =
      data[index] === target.r &&
      data[index + 1] === target.g &&
      data[index + 2] === target.b &&
      data[index + 3] === target.a;

    if (!matchesTarget) {
      continue;
    }

    data[index] = replacement.r;
    data[index + 1] = replacement.g;
    data[index + 2] = replacement.b;
    data[index + 3] = replacement.a;

    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }

  layer.ctx.putImageData(image, 0, 0);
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
  }

  if (state.tool === "eraser") {
    if (lineFrom) {
      drawLine(lineFrom, point, eraseCell);
    } else {
      eraseCell(point.x, point.y);
    }
    return true;
  }

  if (state.tool === "fill") {
    return fillFrom(point.x, point.y);
  }

  if (state.tool === "eyedropper") {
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
    if (
      state.selection &&
      state.selectionLayerId === state.activeLayerId &&
      pointInRect(point, state.selection)
    ) {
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
    const before = captureProjectSnapshot();
    const changed = applyToolAt(point);
    if (changed) {
      pushHistorySnapshot(before);
    }
    render();
    return;
  }

  const activeLayer = getActiveLayer();
  if (!activeLayer) {
    return;
  }

  state.isDrawing = true;
  state.strokeBeforeSnapshot = captureProjectSnapshot();
  state.strokeBeforeLayerData = activeLayer.ctx.getImageData(0, 0, state.width, state.height);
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

  const beforeLayer = state.strokeBeforeLayerData;
  const activeLayer = getActiveLayer();
  if (beforeLayer && activeLayer) {
    const afterLayer = activeLayer.ctx.getImageData(0, 0, state.width, state.height);
    if (!imageDataEquals(beforeLayer, afterLayer) && state.strokeBeforeSnapshot) {
      pushHistorySnapshot(state.strokeBeforeSnapshot);
    }
  }

  state.isDrawing = false;
  state.strokeBeforeLayerData = null;
  state.strokeBeforeSnapshot = null;
  state.lastPoint = null;
  if (displayCanvas.hasPointerCapture(event.pointerId)) {
    displayCanvas.releasePointerCapture(event.pointerId);
  }
}

function resizeLayerCanvases(newWidth, newHeight) {
  for (const layer of state.layers) {
    const oldCanvas = layer.canvas;
    const nextCanvas = document.createElement("canvas");
    nextCanvas.width = newWidth;
    nextCanvas.height = newHeight;
    const nextCtx = nextCanvas.getContext("2d", { willReadFrequently: true });
    nextCtx.imageSmoothingEnabled = false;
    nextCtx.drawImage(oldCanvas, 0, 0);
    layer.canvas = nextCanvas;
    layer.ctx = nextCtx;
  }
}

function resizeGrid(newWidth, newHeight) {
  if (newWidth === state.width && newHeight === state.height) {
    return;
  }

  pushHistory();
  state.width = newWidth;
  state.height = newHeight;
  resizeLayerCanvases(newWidth, newHeight);

  state.exportArea = normalizeExportArea(state.exportArea);
  if (state.selection) {
    state.selection = normalizeExportArea(state.selection);
  }

  gridWidthInput.value = String(state.width);
  gridHeightInput.value = String(state.height);
  ensureCanvasSize();
  syncExportInputLimits();
  syncExportInputs();
  render();
}

function cropCanvasToExportArea() {
  const { x, y, width, height } = state.exportArea;
  if (width === state.width && height === state.height && x === 0 && y === 0) {
    return;
  }

  pushHistory();

  for (const layer of state.layers) {
    const cropped = document.createElement("canvas");
    cropped.width = width;
    cropped.height = height;
    const croppedCtx = cropped.getContext("2d", { willReadFrequently: true });
    croppedCtx.imageSmoothingEnabled = false;
    croppedCtx.drawImage(layer.canvas, x, y, width, height, 0, 0, width, height);
    layer.canvas = cropped;
    layer.ctx = croppedCtx;
  }

  state.width = width;
  state.height = height;
  gridWidthInput.value = String(state.width);
  gridHeightInput.value = String(state.height);

  clearSelection();
  setFullExportArea();
  ensureCanvasSize();
  syncExportInputLimits();
  syncExportInputs();
  render();
}

function runUndo() {
  if (state.undoStack.length === 0) {
    return;
  }
  const current = captureProjectSnapshot();
  const previous = state.undoStack.pop();
  state.redoStack.push(current);
  if (previous) {
    restoreProjectSnapshot(previous);
  }
  syncHistoryButtons();
}

function runRedo() {
  if (state.redoStack.length === 0) {
    return;
  }
  const current = captureProjectSnapshot();
  const next = state.redoStack.pop();
  state.undoStack.push(current);
  if (next) {
    restoreProjectSnapshot(next);
  }
  syncHistoryButtons();
}

function clearCanvas() {
  if (!getDrawnBounds({ visibleOnly: false })) {
    return;
  }
  pushHistory();
  for (const layer of state.layers) {
    layer.ctx.clearRect(0, 0, state.width, state.height);
  }
  clearSelection();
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

function toggleLayerVisibility(layerId) {
  const layer = getLayerById(layerId);
  if (!layer) {
    return;
  }
  pushHistory();
  layer.visible = !layer.visible;
  renderLayersUI();
  render();
}

function addLayer() {
  pushHistory();
  const activeIndex = getLayerIndexById(state.activeLayerId);
  const insertIndex = activeIndex >= 0 ? activeIndex + 1 : state.layers.length;
  const layer = createLayer(`Layer ${state.nextLayerId}`);
  state.layers.splice(insertIndex, 0, layer);
  setActiveLayer(layer.id, { silent: true });
  renderLayersUI();
  render();
}

function deleteActiveLayer() {
  if (state.layers.length <= 1) {
    return;
  }
  const activeIndex = getLayerIndexById(state.activeLayerId);
  if (activeIndex === -1) {
    return;
  }

  pushHistory();

  const removed = state.layers.splice(activeIndex, 1)[0];
  const nextIndex = Math.min(activeIndex, state.layers.length - 1);
  state.activeLayerId = state.layers[nextIndex].id;
  if (state.selectionLayerId === removed.id) {
    clearSelection();
  }

  renderLayersUI();
  render();
}

function mergeLayerDown() {
  const activeIndex = getLayerIndexById(state.activeLayerId);
  if (activeIndex <= 0) {
    return;
  }

  pushHistory();

  const top = state.layers[activeIndex];
  const bottom = state.layers[activeIndex - 1];
  bottom.ctx.drawImage(top.canvas, 0, 0);

  state.layers.splice(activeIndex, 1);
  state.activeLayerId = bottom.id;
  if (state.selectionLayerId === top.id) {
    state.selectionLayerId = bottom.id;
  }

  renderLayersUI();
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

function applyExportAreaFromInputs() {
  state.exportArea = normalizeExportArea({
    x: toInt(exportXInput.value, 0),
    y: toInt(exportYInput.value, 0),
    width: toInt(exportWidthInput.value, state.width),
    height: toInt(exportHeightInput.value, state.height),
  });
  syncExportInputs();
  render();
}

function serializeProject() {
  return {
    version: 1,
    width: state.width,
    height: state.height,
    zoom: state.zoom,
    showGrid: state.showGrid,
    showExportBounds: state.showExportBounds,
    tool: state.tool,
    color: state.color,
    exportArea: { ...state.exportArea },
    activeLayerId: state.activeLayerId,
    nextLayerId: state.nextLayerId,
    palette: getPaletteColors(),
    selection: state.selection ? { ...state.selection } : null,
    selectionLayerId: state.selectionLayerId,
    layers: state.layers.map((layer) => ({
      id: layer.id,
      name: layer.name,
      visible: layer.visible,
      dataUrl: layer.canvas.toDataURL("image/png"),
    })),
  };
}

function downloadBlob(filename, blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load image asset"));
    image.src = url;
  });
}

async function applyProjectData(project) {
  const nextWidth = clamp(toInt(project.width, state.width), 8, 128);
  const nextHeight = clamp(toInt(project.height, state.height), 8, 128);
  const layerSpecs = Array.isArray(project.layers) ? project.layers : [];
  if (layerSpecs.length === 0) {
    throw new Error("Project has no layers.");
  }

  state.width = nextWidth;
  state.height = nextHeight;
  gridWidthInput.value = String(state.width);
  gridHeightInput.value = String(state.height);

  state.zoom = clamp(toInt(project.zoom, state.zoom), 8, 32);
  zoomRange.value = String(state.zoom);

  state.showGrid = project.showGrid !== false;
  gridToggle.checked = state.showGrid;

  state.showExportBounds = project.showExportBounds !== false;
  showExportBoundsToggle.checked = state.showExportBounds;

  setPalette(project.palette || DEFAULT_PALETTE);
  setColor(project.color || state.color);

  state.layers = [];
  state.nextLayerId = 1;

  for (const spec of layerSpecs) {
    const layer = createLayer(spec.name, {
      id: toInt(spec.id, state.nextLayerId),
      visible: spec.visible !== false,
    });
    if (typeof spec.dataUrl === "string" && spec.dataUrl.length > 0) {
      const image = await loadImage(spec.dataUrl);
      layer.ctx.clearRect(0, 0, state.width, state.height);
      layer.ctx.drawImage(image, 0, 0);
    }
    state.layers.push(layer);
  }

  if (state.layers.length === 0) {
    state.layers.push(createLayer("Layer 1", { id: 1, visible: true }));
  }

  const requestedActiveId = toInt(project.activeLayerId, state.layers[state.layers.length - 1].id);
  state.activeLayerId = getLayerById(requestedActiveId)
    ? requestedActiveId
    : state.layers[state.layers.length - 1].id;

  state.nextLayerId = Math.max(
    state.nextLayerId,
    ...state.layers.map((layer) => layer.id + 1)
  );
  state.nextLayerId = Math.max(state.nextLayerId, toInt(project.nextLayerId, state.nextLayerId));

  state.exportArea = normalizeExportArea(project.exportArea || {
    x: 0,
    y: 0,
    width: state.width,
    height: state.height,
  });

  if (project.selection && getLayerById(project.selectionLayerId)) {
    state.selection = normalizeExportArea(project.selection);
    state.selectionLayerId = project.selectionLayerId;
  } else {
    state.selection = null;
    state.selectionLayerId = null;
  }
  resetSelectionInteraction();
  ensureCanvasSize();
  syncExportInputLimits();
  syncExportInputs();
  setTool(project.tool && ALLOWED_TOOLS.includes(project.tool) ? project.tool : state.tool);
  renderLayersUI();
  render();
}

function initialize() {
  setPalette(DEFAULT_PALETTE);
  setColor(state.color);

  const baseLayer = createLayer("Layer 1", { id: 1, visible: true });
  state.layers = [baseLayer];
  state.activeLayerId = baseLayer.id;

  setFullExportArea();
  showExportBoundsToggle.checked = state.showExportBounds;
  gridToggle.checked = state.showGrid;
  zoomRange.value = String(state.zoom);
  setTool(state.tool);

  ensureCanvasSize();
  renderLayersUI();
  clearHistory();
  render();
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
  const current = state.color;
  const existing = getPaletteColors();
  if (existing.includes(current)) {
    return;
  }
  paletteRoot.appendChild(createPaletteSwatch(current));
  updatePaletteSelection();
});

resizeBtn.addEventListener("click", () => {
  const newWidth = clamp(toInt(gridWidthInput.value, 32), 8, 128);
  const newHeight = clamp(toInt(gridHeightInput.value, 32), 8, 128);
  gridWidthInput.value = String(newWidth);
  gridHeightInput.value = String(newHeight);
  resizeGrid(newWidth, newHeight);
});

zoomRange.addEventListener("input", () => {
  state.zoom = clamp(toInt(zoomRange.value, 16), 8, 32);
  ensureCanvasSize();
  render();
});

gridToggle.addEventListener("change", () => {
  state.showGrid = gridToggle.checked;
  render();
});

addLayerBtn.addEventListener("click", addLayer);
deleteLayerBtn.addEventListener("click", deleteActiveLayer);
mergeDownBtn.addEventListener("click", mergeLayerDown);

layersList.addEventListener("click", (event) => {
  const item = event.target.closest(".layer-item");
  if (!item) {
    return;
  }
  const layerId = toInt(item.dataset.layerId, -1);
  if (layerId < 0) {
    return;
  }

  if (event.target.closest(".layer-visibility")) {
    toggleLayerVisibility(layerId);
    return;
  }

  if (event.target.closest(".layer-select-btn")) {
    setActiveLayer(layerId);
  }
});

layersList.addEventListener("dblclick", (event) => {
  const button = event.target.closest(".layer-select-btn");
  if (!button) {
    return;
  }
  const item = event.target.closest(".layer-item");
  if (!item) {
    return;
  }
  const layerId = toInt(item.dataset.layerId, -1);
  const layer = getLayerById(layerId);
  if (!layer) {
    return;
  }

  const nextName = window.prompt("Layer name", layer.name);
  if (nextName == null) {
    return;
  }
  const normalizedName = nextName.trim();
  if (!normalizedName || normalizedName === layer.name) {
    return;
  }

  pushHistory();
  layer.name = normalizedName;
  renderLayersUI();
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
    const activeLayer = getActiveLayer();
    if (!activeLayer) {
      URL.revokeObjectURL(image.src);
      importInput.value = "";
      return;
    }

    pushHistory();
    activeLayer.ctx.clearRect(0, 0, state.width, state.height);
    activeLayer.ctx.imageSmoothingEnabled = false;
    // Keep imported art at native size; do not scale to current canvas.
    activeLayer.ctx.drawImage(image, 0, 0);
    clearSelection();
    render();

    URL.revokeObjectURL(image.src);
    importInput.value = "";
  };
  image.src = URL.createObjectURL(file);
});

saveProjectBtn.addEventListener("click", () => {
  const project = serializeProject();
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
  downloadBlob(`shmixel-project-${state.width}x${state.height}.json`, blob);
});

loadProjectBtn.addEventListener("click", () => {
  projectImportInput.click();
});

projectImportInput.addEventListener("change", async () => {
  const file = projectImportInput.files && projectImportInput.files[0];
  if (!file) {
    return;
  }

  try {
    const text = await file.text();
    const project = JSON.parse(text);
    const before = captureProjectSnapshot();
    await applyProjectData(project);
    pushHistorySnapshot(before);
  } catch (error) {
    window.alert(`Could not load project: ${error.message}`);
  } finally {
    projectImportInput.value = "";
  }
});

displayCanvas.addEventListener("pointerdown", startStroke);
displayCanvas.addEventListener("pointermove", continueStroke);
displayCanvas.addEventListener("pointerup", endStroke);
displayCanvas.addEventListener("pointercancel", endStroke);
document.addEventListener("keydown", handleShortcuts);

initialize();
