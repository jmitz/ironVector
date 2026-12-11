import { createCanvasPanel } from './canvasPanel.js';

const W = 1024;
const H = 640;
const CYAN = '#3fefff';
const DIM = '#1a8a99';

const cm = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)} cm`;

const rowY = (i) => 165 + i * 85;

const ROWS = [
  { key: 'leverHeight', label: 'LEVER HEIGHT', format: cm },
  { key: 'leverDistance', label: 'LEVER DISTANCE', format: cm },
  { key: 'leverThrow', label: 'LEVER THROW', format: (v) => `${v}°` },
  { key: 'reticleOffset', label: 'RETICLE HEIGHT', format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}°` },
];

// Clickable regions in canvas pixels.
const BUTTONS = [];
ROWS.forEach((row, i) => {
  const cy = rowY(i);
  BUTTONS.push({ id: `${row.key}:-1`, x: 560, y: cy - 36, w: 80, h: 72, text: '−' });
  BUTTONS.push({ id: `${row.key}:+1`, x: 880, y: cy - 36, w: 80, h: 72, text: '+' });
});
BUTTONS.push({ id: 'reset', x: 64, y: 490, w: 270, h: 70, text: 'RESET' });
BUTTONS.push({ id: 'start', x: 377, y: 490, w: 270, h: 70, text: 'END GAME' });
BUTTONS.push({ id: 'close', x: 690, y: 490, w: 270, h: 70, text: 'CLOSE' });

// "Are you sure" dialog for returning to the start page.
const CONFIRM_BUTTONS = [
  { id: 'confirm:yes', x: 190, y: 400, w: 280, h: 80, text: 'YES' },
  { id: 'confirm:no', x: 554, y: 400, w: 280, h: 80, text: 'NO' },
];

// Settings panel, operated with the controller laser pointers.
export class Menu {
  constructor() {
    Object.assign(this, createCanvasPanel(0.9, 0.5625, W, H));
    this.mesh.renderOrder = 960;
    this.mesh.visible = false;
    this.hover = null;
    this.settings = null;
    this.confirming = false; // showing the "are you sure" dialog
  }

  get buttons() {
    return this.confirming ? CONFIRM_BUTTONS : BUTTONS;
  }

  setConfirming(on) {
    this.confirming = on;
    this.hover = null;
    this.draw();
  }

  get visible() {
    return this.mesh.visible;
  }

  show(settings) {
    this.settings = settings;
    this.hover = null;
    this.confirming = false;
    this.draw();
    this.mesh.visible = true;
  }

  hide() {
    this.mesh.visible = false;
  }

  // Returns the id of the button under a uv coordinate on the panel, or null.
  hitTest(uv) {
    const px = uv.x * W;
    const py = (1 - uv.y) * H;
    const b = this.buttons.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
    return b ? b.id : null;
  }

  setHover(id) {
    if (id === this.hover) return;
    this.hover = id;
    if (this.visible) this.draw();
  }

  draw() {
    const { ctx } = this;
    const s = this.settings;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(0, 12, 16, 0.9)';
    ctx.fillRect(8, 8, W - 16, H - 16);
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, W - 16, H - 16);

    ctx.textBaseline = 'middle';
    ctx.shadowColor = CYAN;
    ctx.shadowBlur = 10;
    if (this.confirming) return this.drawConfirm();
    ctx.fillStyle = CYAN;
    ctx.textAlign = 'center';
    ctx.font = 'bold 64px monospace';
    ctx.fillText('SETTINGS', W / 2, 74);

    ctx.shadowBlur = 4;
    ROWS.forEach((row, i) => {
      const cy = rowY(i);
      ctx.textAlign = 'left';
      ctx.font = 'bold 40px monospace';
      ctx.fillStyle = '#cfefff';
      ctx.fillText(row.label, 64, cy);
      ctx.textAlign = 'center';
      ctx.fillStyle = CYAN;
      ctx.fillText(row.format(s[row.key]), 760, cy);
    });

    this.drawButtons();

    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = DIM;
    ctx.fillText('POINT + TRIGGER TO ADJUST  ·  TRY THE LEVERS AS YOU GO', W / 2, 590);
    ctx.fillText('GRIP WHILE POINTING AT THIS SCREEN TO MOVE IT', W / 2, 620);

    this.texture.needsUpdate = true;
  }

  drawConfirm() {
    const { ctx } = this;
    ctx.fillStyle = CYAN;
    ctx.textAlign = 'center';
    ctx.font = 'bold 64px monospace';
    ctx.fillText('ARE YOU SURE?', W / 2, 150);
    ctx.shadowBlur = 4;
    ctx.font = 'bold 36px monospace';
    ctx.fillStyle = '#cfefff';
    ctx.fillText('END THE GAME AND RETURN TO START?', W / 2, 250);
    ctx.font = 'bold 30px monospace';
    ctx.fillStyle = DIM;
    ctx.fillText('THE CURRENT GAME WILL BE LOST', W / 2, 310);
    this.drawButtons();
    this.texture.needsUpdate = true;
  }

  drawButtons() {
    const { ctx } = this;
    for (const b of this.buttons) {
      const hot = b.id === this.hover;
      ctx.fillStyle = hot ? CYAN : 'rgba(63, 239, 255, 0.08)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = hot ? '#ffffff' : CYAN;
      ctx.lineWidth = 3;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = hot ? '#001014' : CYAN;
      ctx.textAlign = 'center';
      ctx.font = `bold ${b.text.length > 1 ? 40 : 56}px monospace`;
      ctx.fillText(b.text, b.x + b.w / 2, b.y + b.h / 2 + 2);
    }
  }
}
