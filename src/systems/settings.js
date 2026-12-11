// Player settings, saved in localStorage so they survive page reloads.
const KEY = 'ironvector.settings.v1';

// leverHeight / leverDistance: offsets in meters from the default lever
// position (up / away from the driver). leverThrow: degrees of travel from
// neutral to full speed. reticleOffset: degrees the gun (and its reticle)
// aims above (+) or below (-) where the player is looking.
export const DEFAULTS = Object.freeze({ leverHeight: 0, leverDistance: 0, leverThrow: 32, reticleOffset: 0 });

export const LIMITS = Object.freeze({
  leverHeight: { min: -0.12, max: 0.08, step: 0.01 },
  leverDistance: { min: -0.12, max: 0.06, step: 0.01 },
  leverThrow: { min: 16, max: 44, step: 2 },
  reticleOffset: { min: -5, max: 5, step: 0.5 },
});

export function loadSettings() {
  const s = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k of Object.keys(DEFAULTS)) {
      if (typeof saved[k] === 'number' && Number.isFinite(saved[k])) s[k] = clampSetting(k, saved[k]);
    }
  } catch {
    /* corrupt or unavailable storage: use defaults */
  }
  return s;
}

export function saveSettings(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

export function clampSetting(key, value) {
  const { min, max, step } = LIMITS[key];
  const snapped = Math.round(value / step) * step;
  return Math.min(max, Math.max(min, +snapped.toFixed(4)));
}

export function stepSetting(settings, key, direction) {
  settings[key] = clampSetting(key, settings[key] + direction * LIMITS[key].step);
}
