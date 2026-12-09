import { createCanvasPanel } from './canvasPanel.js';

// Large message panel in the cockpit window (title / game over).
export class Banner {
  constructor() {
    Object.assign(this, createCanvasPanel(1.3, 0.585, 1024, 460));
    this.mesh.renderOrder = 950;
  }

  show(title, lines, color = '#3fefff') {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0, 12, 16, 0.82)';
    ctx.fillRect(8, 8, w - 16, h - 16);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = color;
    ctx.font = 'bold 76px monospace';
    ctx.fillText(title, w / 2, 70);

    ctx.shadowBlur = 4;
    ctx.font = 'bold 30px monospace';
    ctx.fillStyle = '#cfefff';
    lines.forEach((line, i) => ctx.fillText(line, w / 2, 150 + i * 44));

    this.texture.needsUpdate = true;
    this.mesh.visible = true;
  }

  hide() {
    this.mesh.visible = false;
  }

  // Show again with its current contents (e.g. after closing the menu).
  restore() {
    this.mesh.visible = true;
  }
}
