// Keyboard and mouse input. Arrows fly the plane (up/down pitch, left/right
// bank), W/S work the throttle, the mouse steers by offset from the screen
// centre, Space starts, P pauses, M mutes, R restarts.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseActive = false;
    this.pressedSpace = false;
    this.pressedKey = null;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === ' ') this.pressedSpace = true;
      if (!e.repeat) this.pressedKey = e.key.toLowerCase();
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = (e.clientX - rect.left) / rect.width - 0.5;
      this.mouseY = (e.clientY - rect.top) / rect.height - 0.5;
      this.mouseActive = true;
    });
    canvas.addEventListener('pointerdown', () => {
      this.pressedSpace = true;
    });
    canvas.addEventListener('pointerleave', () => {
      this.mouseActive = false;
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  consumeSpace() {
    const was = this.pressedSpace;
    this.pressedSpace = false;
    return was;
  }

  consumeKey() {
    const k = this.pressedKey;
    this.pressedKey = null;
    return k;
  }

  // Control vector in -1..1 for pitch (up positive), roll (right positive)
  // and throttle (-1..1 nudge). Keys win over the mouse when both are held.
  read() {
    const k = this.keys;
    let pitch = 0;
    let roll = 0;
    let throttle = 0;
    if (k.has('w')) throttle += 1;
    if (k.has('s')) throttle -= 1;
    if (k.has('arrowup')) pitch += 1;
    if (k.has('arrowdown')) pitch -= 1;
    if (k.has('arrowleft') || k.has('a')) roll -= 1;
    if (k.has('arrowright') || k.has('d')) roll += 1;
    if (this.mouseActive && roll === 0 && pitch === 0) {
      roll = Math.max(-1, Math.min(1, this.mouseX * 2.4));
      pitch = Math.max(-1, Math.min(1, -this.mouseY * 2.2));
    }
    return { pitch, roll, throttle };
  }
}
