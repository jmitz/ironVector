import { createCanvasPanel } from './canvasPanel.js';

const CYAN = '#3fefff';
const DIM = '#1a8a99';
const RED = '#ff4040';
const GREEN = '#50ff90';
const ORANGE = '#ffb040';
const PX_WIDTH = 512;

// Dashboard displays on either side of the radar.
//   left:  armor (top), event message, score and hostiles (smaller, stacked)
//   right: gun status and reload (top), target lock, tread gauge
export class Hud {
  constructor(width, height) {
    const pxH = Math.round((PX_WIDTH * height) / width);
    this.left = createCanvasPanel(width, height, PX_WIDTH, pxH);
    this.right = createCanvasPanel(width, height, PX_WIDTH, pxH);
    this.key = '';
  }

  draw({ score, armor, reload, lock, hostiles, message, treads }) {
    const key = [
      score,
      armor,
      Math.round(reload * 20),
      lock,
      hostiles,
      message,
      Math.round(treads.left * 20),
      Math.round(treads.right * 20),
    ].join('|');
    if (key === this.key) return;
    this.key = key;
    this.drawLeft({ score, armor, hostiles, message });
    this.drawRight({ reload, lock, treads });
  }

  drawLeft({ score, armor, hostiles, message }) {
    const { ctx, canvas, texture } = this.left;
    const W = canvas.width;
    const H = canvas.height;
    background(ctx, W, H);

    // Armor
    const low = armor <= 40;
    const color = low ? RED : CYAN;
    text(ctx, 'ARMOR', W / 2, 52, 48, color);
    const pad = 28;
    const gap = 12;
    const segW = (W - pad * 2 - gap * 4) / 5;
    ctx.lineWidth = 4;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    for (let i = 0; i < 5; i++) {
      const x = pad + i * (segW + gap);
      if (armor > i * 20) ctx.fillRect(x, 90, segW, 56);
      else ctx.strokeRect(x, 90, segW, 56);
    }
    if (message) text(ctx, message, W / 2, 190, 40, GREEN);

    divider(ctx, W, 232);

    // Score and hostiles, smaller and stacked
    text(ctx, 'SCORE', W / 2, 270, 30, DIM);
    text(ctx, String(score).padStart(6, '0'), W / 2, 318, 50, CYAN);
    text(ctx, 'HOSTILES', W / 2, H - 140, 30, DIM);
    text(ctx, String(hostiles), W / 2, H - 92, 50, hostiles > 0 ? ORANGE : CYAN);

    texture.needsUpdate = true;
  }

  drawRight({ reload, lock, treads }) {
    const { ctx, canvas, texture } = this.right;
    const W = canvas.width;
    const H = canvas.height;
    background(ctx, W, H);

    // Gun status and reload bar
    const ready = reload >= 1;
    text(ctx, ready ? 'GUN READY' : 'LOADING', W / 2, 52, 48, ready ? CYAN : DIM);
    ctx.strokeStyle = DIM;
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 92, W - 56, 30);
    ctx.fillStyle = ready ? CYAN : DIM;
    ctx.fillRect(28, 92, (W - 56) * Math.min(1, reload), 30);
    if (lock) text(ctx, '◆ LOCK ◆', W / 2, 172, 44, RED);

    divider(ctx, W, 220);

    // Tread gauge: each lever from full reverse (bottom) to full forward (top)
    text(ctx, 'TREADS', W / 2, 252, 30, DIM);
    const top = 280;
    const bottom = H - 60;
    const mid = (top + bottom) / 2;
    const half = (bottom - top) / 2;
    ctx.strokeStyle = DIM;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(40, mid);
    ctx.lineTo(W - 40, mid);
    ctx.stroke();
    [
      [treads.left, W * 0.32, 'L'],
      [treads.right, W * 0.68, 'R'],
    ].forEach(([v, x, label]) => {
      ctx.strokeStyle = DIM;
      ctx.strokeRect(x - 50, top, 100, bottom - top);
      const h = v * half;
      ctx.fillStyle = v >= 0 ? CYAN : ORANGE;
      ctx.fillRect(x - 44, h >= 0 ? mid - h : mid, 88, Math.abs(h));
      text(ctx, label, x, H - 28, 32, DIM);
    });

    texture.needsUpdate = true;
  }
}

function background(ctx, W, H) {
  ctx.clearRect(0, 0, W, H);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#020e12';
  ctx.fillRect(4, 4, W - 8, H - 8);
  ctx.strokeStyle = DIM;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, W - 8, H - 8);
}

function divider(ctx, W, y) {
  ctx.shadowBlur = 0;
  ctx.strokeStyle = DIM;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(24, y);
  ctx.lineTo(W - 24, y);
  ctx.stroke();
}

function text(ctx, str, x, y, size, color) {
  ctx.font = `bold ${size}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 6;
  ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
}
