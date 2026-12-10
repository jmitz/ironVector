import { createCanvasPanel } from './canvasPanel.js';

const CYAN = '#3fefff';
const DIM = '#1a8a99';
const RED = '#ff4040';
const GREEN = '#50ff90';

export class Hud {
  constructor() {
    Object.assign(this, createCanvasPanel(0.8, 0.12, 1024, 154));
    this.key = '';
  }

  draw({ score, armor, reload, lock, hostiles, message }) {
    const key = [score, armor, Math.round(reload * 20), lock, hostiles, message].join('|');
    if (key === this.key) return;
    this.key = key;

    const { ctx, canvas } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 40px monospace';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = CYAN;
    ctx.shadowBlur = 8;

    // Armor segments
    const low = armor <= 40;
    ctx.fillStyle = low ? RED : CYAN;
    ctx.strokeStyle = low ? RED : CYAN;
    ctx.lineWidth = 3;
    ctx.textAlign = 'left';
    ctx.fillText('ARMOR', 16, 46);
    for (let i = 0; i < 5; i++) {
      const x = 160 + i * 40;
      if (armor > i * 20) ctx.fillRect(x, 32, 30, 28);
      else ctx.strokeRect(x, 32, 30, 28);
    }

    // Score
    ctx.fillStyle = CYAN;
    ctx.textAlign = 'center';
    ctx.fillText('SCORE ' + String(score).padStart(6, '0'), 560, 46);

    // Gun status
    ctx.textAlign = 'right';
    const ready = reload >= 1;
    ctx.fillStyle = ready ? CYAN : DIM;
    ctx.fillText(ready ? 'GUN READY' : 'LOADING', 1008, 46);
    ctx.strokeStyle = DIM;
    ctx.strokeRect(808, 76, 200, 12);
    ctx.fillStyle = ready ? CYAN : DIM;
    ctx.fillRect(808, 76, 200 * Math.min(1, reload), 12);

    // Second row: event message, else target lock, else enemy count
    ctx.textAlign = 'center';
    if (message) {
      ctx.fillStyle = GREEN;
      ctx.shadowColor = GREEN;
      ctx.fillText(`▲ ${message} ▲`, 512, 120);
    } else if (lock) {
      ctx.fillStyle = RED;
      ctx.shadowColor = RED;
      ctx.fillText('◆ TARGET LOCK ◆', 512, 120);
    } else {
      ctx.fillStyle = DIM;
      ctx.fillText(`HOSTILES ${hostiles}`, 512, 120);
    }
    this.texture.needsUpdate = true;
  }
}
