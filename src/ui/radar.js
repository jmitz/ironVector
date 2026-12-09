import { createCanvasPanel } from './canvasPanel.js';
import { TAU } from '../utils/math.js';

const RANGE = 130; // meters shown at the radar edge
const VIEW_HALF_ANGLE = 0.63; // matches the cockpit window

export class Radar {
  constructor(size) {
    Object.assign(this, createCanvasPanel(size, size, 256, 256));
  }

  // Heading-up display: the tank's forward direction is always "up".
  draw(heading, origin, enemies, time, turretYaw = 0, obstacles = []) {
    const { ctx } = this;
    const c = 128;
    const R = 120;
    ctx.clearRect(0, 0, 256, 256);

    ctx.fillStyle = '#020e12';
    ctx.beginPath();
    ctx.arc(c, c, R, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#0f5560';
    ctx.lineWidth = 2;
    for (const r of [R, R * 0.66, R * 0.33]) {
      ctx.beginPath();
      ctx.arc(c, c, r, 0, TAU);
      ctx.stroke();
    }

    // Obstacles, at their real (collision) size, clipped to the radar disc.
    const cosH = Math.cos(heading);
    const sinH = Math.sin(heading);
    const px = R / RANGE;
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, R, 0, TAU);
    ctx.clip();
    ctx.fillStyle = 'rgba(154, 92, 255, 0.25)';
    ctx.strokeStyle = '#9a5cff';
    ctx.lineWidth = 2;
    for (const o of obstacles) {
      const dx = o.x - origin.x;
      const dz = o.z - origin.z;
      if (Math.abs(dx) > RANGE + o.r || Math.abs(dz) > RANGE + o.r) continue;
      const lx = dx * cosH - dz * sinH;
      const lz = dx * sinH + dz * cosH;
      ctx.beginPath();
      ctx.arc(c + lx * px, c + lz * px, Math.max(2, o.r * px), 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Field-of-view wedge
    ctx.strokeStyle = '#1a8a99';
    ctx.beginPath();
    ctx.moveTo(c + Math.sin(-VIEW_HALF_ANGLE) * R, c - Math.cos(VIEW_HALF_ANGLE) * R);
    ctx.lineTo(c, c);
    ctx.lineTo(c + Math.sin(VIEW_HALF_ANGLE) * R, c - Math.cos(VIEW_HALF_ANGLE) * R);
    ctx.stroke();

    // Sweep
    const sweep = (time * 2.2) % TAU;
    ctx.strokeStyle = '#3fefff';
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + Math.cos(sweep) * R, c + Math.sin(sweep) * R);
    ctx.stroke();

    // Gun bearing
    ctx.strokeStyle = '#ffb040';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c - Math.sin(turretYaw) * R, c - Math.cos(turretYaw) * R);
    ctx.stroke();
    ctx.lineWidth = 2;

    // Enemies
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const scale = R / RANGE;
    for (const e of enemies) {
      const dx = e.position.x - origin.x;
      const dz = e.position.z - origin.z;
      let lx = dx * cos - dz * sin;
      let lz = dx * sin + dz * cos;
      const d = Math.hypot(lx, lz);
      const outside = d > RANGE;
      if (outside) {
        lx *= RANGE / d;
        lz *= RANGE / d;
      }
      ctx.fillStyle = outside ? '#803020' : '#ff5a2a';
      const s = outside ? 8 : 12;
      ctx.fillRect(c + lx * scale - s / 2, c + lz * scale - s / 2, s, s);
    }

    // Player
    ctx.fillStyle = '#3fefff';
    ctx.beginPath();
    ctx.moveTo(c, c - 10);
    ctx.lineTo(c - 7, c + 7);
    ctx.lineTo(c + 7, c + 7);
    ctx.closePath();
    ctx.fill();

    this.texture.needsUpdate = true;
  }
}
