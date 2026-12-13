// Whether the pet window should be taking the mouse right now.
//
// This is the dangerous piece of the whole app: a transparent window covering the
// work area captures every click while it is interactive, so if it latches on it
// makes the desktop unusable. The rules below are therefore built to fail safe:
//
//   - no fresh cursor position  -> click-through, always
//   - no hit on the pet         -> click-through, after one short grace window
//   - dragging                  -> interactive, but only while positions keep
//                                  arriving, so a lost pointerup cannot hold the
//                                  window open
//
// It is a pure state machine with an injected clock so it can be tested without a
// browser, a window or a mouse.
export const ARMING_DEFAULTS = {
  // a miss is held for one short grace period so the window does not flap between
  // interactive and click-through along the edge of a sprite
  graceMs: 48,
  // no cursor position for this long means we do not know where the mouse is, so
  // we must not be capturing it
  staleMs: 400,
};

export function createArming(options = {}) {
  const cfg = { ...ARMING_DEFAULTS, ...options };
  const state = {
    interactive: false,
    dragging: false,
    lastHitAt: -Infinity,
    lastCursorAt: -Infinity,
    lastMissAt: -Infinity,
  };

  return {
    // A cursor position arrived, from a pointer event or from the shell's poll.
    cursor(now) {
      state.lastCursorAt = now;
    },

    setDragging(value, now) {
      state.dragging = !!value;
      if (value) state.lastHitAt = now;
    },

    // Decide for this frame. `hit` is whether the cursor is over an opaque pixel
    // of the pet right now.
    evaluate({ hit, now }) {
      const age = now - state.lastCursorAt;
      if (age > cfg.staleMs) {
        // we have lost track of the cursor: never keep capturing the mouse
        state.interactive = false;
        state.dragging = false;
        return false;
      }
      if (hit) {
        state.lastHitAt = now;
        state.interactive = true;
        return true;
      }
      state.lastMissAt = now;
      if (state.dragging) {
        state.interactive = true;
        return true;
      }
      if (state.interactive && now - state.lastHitAt <= cfg.graceMs) return true;
      state.interactive = false;
      return false;
    },

    snapshot() {
      return { ...state };
    },
  };
}
