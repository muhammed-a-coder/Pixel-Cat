// Where the pet window lives. The OS already excludes the taskbar (wherever the
// user docked it) from a display's work area, so the pet simply takes the whole
// work area and stands on its bottom edge. No taskbar sniffing, no guessing at
// its position, no per-monitor special cases.
'use strict';

function computeWindowBounds(display) {
  const area = display && display.workArea;
  if (!area || !Number.isFinite(area.width) || !Number.isFinite(area.height)) {
    throw new Error('display has no usable workArea');
  }
  return { x: area.x, y: area.y, width: area.width, height: area.height };
}

// The renderer thinks in art pixels; the window thinks in CSS pixels.
function artSize(bounds, scale) {
  return {
    width: Math.max(1, Math.floor(bounds.width / scale)),
    height: Math.max(1, Math.floor(bounds.height / scale)),
  };
}

// Feet on the bottom edge of the work area. One art pixel of margin keeps the
// sprite's outline inside the window instead of clipped by it.
function floorFor(artHeight) {
  return artHeight - 2;
}

module.exports = { computeWindowBounds, artSize, floorFor };
