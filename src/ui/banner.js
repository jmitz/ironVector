import { createCanvasPanel } from './canvasPanel.js';

const W = 1024;
const H = 460;

// Large message panel in the cockpit window (title / game over), with
// optional buttons along the bottom operated by the laser pointers.
export class Banner {
  constructor() {
    Object.assign(this, createCanvasPanel(1.3, 0.585, W, H));
    this.mesh.renderOrder = 950;
    this.title = '';
    this.lines = [];
    this.color = '#3fefff';
    this.buttons = [];
    this.hover = null;
  }

  // buttons: [{ id, text }], laid out side by side near the bottom.
  show(title, lines, color = '#3fefff', buttons = []) {
    this.title = title;
    this.lines = lines;
    this.color = color;
    const bw = 340;
    const gap = 40;
    const x0 = (W - (buttons.length * bw + (buttons.length - 1) * gap)) / 2;
    this.buttons = buttons.map((b, i) => ({ ...b, x: x0 + i * (bw + gap), y: 362, w: bw, h: 70 }));
    if (!this.buttons.some((b) => b.id === this.hover)) this.hover = null;
    this.draw();
    this.mesh.visible = true;
  }

  draw() {
    const { ctx } = this;
    const color = this.color;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(0, 12, 16, 0.82)';
    ctx.fillRect(8, 8, W - 16, H - 16);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, W - 16, H - 16);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = color;
    ctx.font = 'bold 76px monospace';
    ctx.fillText(this.title, W / 2, 70);

    ctx.shadowBlur = 4;
    ctx.font = 'bold 30px monospace';
    ctx.fillStyle = '#cfefff';
    this.lines.forEach((line, i) => ctx.fillText(line, W / 2, 150 + i * 44));

    for (const b of this.buttons) {
      const hot = b.id === this.hover;
      ctx.fillStyle = hot ? color : 'rgba(255, 255, 255, 0.06)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = hot ? '#ffffff' : color;
      ctx.lineWidth = 3;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = hot ? '#001014' : color;
      ctx.font = 'bold 36px monospace';
      ctx.fillText(b.text, b.x + b.w / 2, b.y + b.h / 2 + 2);
    }

    this.texture.needsUpdate = true;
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
    if (this.mesh.visible && this.buttons.length) this.draw();
  }

  hide() {
    this.mesh.visible = false;
  }

  // Show again with its current contents (e.g. after closing the menu).
  restore() {
    this.mesh.visible = true;
  }
}
