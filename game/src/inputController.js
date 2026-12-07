// Unified keyboard and mouse controller for deep-space flight, planetary rover, and Star Chart interaction.

export class InputController {
  constructor(canvas, chartCanvas, handlers) {
    this.canvas = canvas;
    this.chartCanvas = chartCanvas;
    this.handlers = handlers;
    this.state = {
      up: false,
      down: false,
      left: false,
      right: false,
      boost: false,
      scanHold: false,
      interactHold: false,
      autoLock: false,
      mouseSteerActive: false,
      mouseThrust: false,
      worldMouse: null,
      screenMouse: { x: 0, y: 0 },
    };

    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onMouseDown = this.onMouseDown.bind(this);
    this.onMouseUp = this.onMouseUp.bind(this);
    this.onWheel = this.onWheel.bind(this);
    this.onChartClick = this.onChartClick.bind(this);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    if (chartCanvas) {
      chartCanvas.addEventListener('click', this.onChartClick);
    }
  }

  onKeyDown(e) {
    this.handlers.onUserGesture?.();
    const code = e.code;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
      e.preventDefault();
    }

    if (code === 'KeyW' || code === 'ArrowUp') this.state.up = true;
    if (code === 'KeyS' || code === 'ArrowDown') this.state.down = true;
    if (code === 'KeyA' || code === 'ArrowLeft') this.state.left = true;
    if (code === 'KeyD' || code === 'ArrowRight') this.state.right = true;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.state.boost = true;

    if (code === 'Space') {
      if (!this.state.scanHold) this.handlers.onScanPress?.();
      this.state.scanHold = true;
    }
    if (code === 'KeyE' || code === 'Enter') {
      if (!this.state.interactHold) this.handlers.onInteractPress?.();
      this.state.interactHold = true;
    }
    if (code === 'Tab' || code === 'KeyC') {
      this.handlers.onToggleChart?.();
    }
    if (code === 'KeyU') {
      this.handlers.onToggleUpgrades?.();
    }
    if (code === 'KeyM') {
      this.handlers.onToggleMute?.();
    }
    if (code === 'Escape') {
      this.handlers.onEscape?.();
    }
    if (code === 'Digit1') this.handlers.onEncounterKey?.(0);
    if (code === 'Digit2') this.handlers.onEncounterKey?.(1);
    if (code === 'Digit3') this.handlers.onEncounterKey?.(2);
    if (code === 'Equal' || code === 'NumpadAdd') {
      this.handlers.onZoomDelta?.(0.12);
    }
    if (code === 'Minus' || code === 'NumpadSubtract') {
      this.handlers.onZoomDelta?.(-0.12);
    }
  }

  onKeyUp(e) {
    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') this.state.up = false;
    if (code === 'KeyS' || code === 'ArrowDown') this.state.down = false;
    if (code === 'KeyA' || code === 'ArrowLeft') this.state.left = false;
    if (code === 'KeyD' || code === 'ArrowRight') this.state.right = false;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.state.boost = false;
    if (code === 'Space') this.state.scanHold = false;
    if (code === 'KeyE' || code === 'Enter') this.state.interactHold = false;
  }

  onMouseMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.state.screenMouse.x = e.clientX - rect.left;
    this.state.screenMouse.y = e.clientY - rect.top;
  }

  onMouseDown(e) {
    this.handlers.onUserGesture?.();
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    this.state.screenMouse.x = sx;
    this.state.screenMouse.y = sy;

    if (e.button === 2) {
      // Right-click & drag steers & thrusts toward cursor smoothly
      this.state.mouseSteerActive = true;
      this.state.mouseThrust = true;
    } else if (e.button === 0) {
      // Left-click selects a world body as waypoint or fires a scan pulse
      this.handlers.onCanvasLeftClick?.(sx, sy);
    }
  }

  onMouseUp(e) {
    if (e.button === 2) {
      this.state.mouseSteerActive = false;
      this.state.mouseThrust = false;
    }
  }

  onWheel(e) {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 0.1 : -0.1;
    this.handlers.onZoomDelta?.(dir);
  }

  onChartClick(e) {
    this.handlers.onUserGesture?.();
    const rect = this.chartCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    this.handlers.onChartCanvasClick?.(x, y, e.shiftKey);
  }

  updateWorldMouse(camera, width, height) {
    this.state.worldMouse = {
      x: camera.x + (this.state.screenMouse.x - width * 0.5) / camera.zoom,
      y: camera.y + (this.state.screenMouse.y - height * 0.5) / camera.zoom,
    };
  }
}
