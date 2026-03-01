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
  "#0f1012",
  "#17191d",
  "#22252b",
  "#2e3239",
  "#3b4049",
  "#4c525d",
  "#606875",
  "#767f8e",
  "#8f99aa",
  "#aab4c2",
  "#c7ced8",
  "#e2e7ee",
  "#f4f6f9",
  "#ffffff",
];

const state = {
  width: 32,
  height: 32,
  zoom: 16,
  showGrid: true,
  tool: "pencil",
  color: "#aab4c2",
  isDrawing: false,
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
};

const pixelCanvas = document.createElement("canvas");
const pixelCtx = pixelCanvas.getContext("2d", { willReadFrequently: true });
pixelCtx.imageSmoothingEnabled = false;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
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
  const allowed = ["pencil", "eraser", "fill", "eyedropper"];
  if (!allowed.includes(toolName)) {
    return;
  }
  state.tool = toolName;
  updateToolUI();
  updateStatus();
}

function normalizeExportArea(area) {
  let x = clamp(area.x, 0, state.width - 1);
  let y = clamp(area.y, 0, state.height - 1);
  let width = clamp(area.width, 1, state.width);
  let height = clamp(area.height, 1, state.height);

  if (x + width > state.width) {
    width = state.width - x;
  }
  if (y + height > state.height) {
    height = state.height - y;
  }
  if (width < 1) {
    x = 0;
    width = state.width;
  }
  if (height < 1) {
    y = 0;
    height = state.height;
  }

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
    x: parseInt(exportXInput.value, 10) || 0,
    y: parseInt(exportYInput.value, 10) || 0,
    width: parseInt(exportWidthInput.value, 10) || state.width,
    height: parseInt(exportHeightInput.value, 10) || state.height,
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

function pushHistory() {
  const snapshot = pixelCtx.getImageData(0, 0, state.width, state.height);
  state.undoStack.push(cloneImageData(snapshot));
  if (state.undoStack.length > state.maxHistory) {
    state.undoStack.shift();
  }
  state.redoStack = [];
  syncHistoryButtons();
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

function render() {
  displayCtx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
  displayCtx.imageSmoothingEnabled = false;
  displayCtx.drawImage(pixelCanvas, 0, 0, displayCanvas.width, displayCanvas.height);

  if (state.showGrid && state.zoom >= 8) {
    displayCtx.strokeStyle = "rgba(178, 184, 194, 0.26)";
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
    displayCtx.strokeStyle = "rgba(220, 225, 232, 0.88)";
    displayCtx.lineWidth = 1.5;
    displayCtx.setLineDash([6, 4]);
    displayCtx.fillStyle = "rgba(220, 225, 232, 0.06)";
    displayCtx.fillRect(startX, startY, boxWidth, boxHeight);
    displayCtx.strokeRect(startX, startY, boxWidth, boxHeight);
    displayCtx.restore();
  }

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

  if (state.tool === "eyedropper") {
    applyToolAt(point);
    render();
    return;
  }

  if (state.tool === "fill") {
    pushHistory();
    const changed = applyToolAt(point);
    if (!changed) {
      state.undoStack.pop();
      syncHistoryButtons();
    }
    render();
    return;
  }

  state.isDrawing = true;
  state.lastPoint = point;
  displayCanvas.setPointerCapture(event.pointerId);
  pushHistory();
  applyToolAt(point);
  render();
}

function continueStroke(event) {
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
  if (!state.isDrawing) {
    return;
  }
  state.isDrawing = false;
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
    pixelCtx.drawImage(image, 0, 0, state.width, state.height);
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
displayCanvas.addEventListener("pointerleave", endStroke);
document.addEventListener("keydown", handleShortcuts);

initialize();
