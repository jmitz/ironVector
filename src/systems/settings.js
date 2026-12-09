// Player settings, saved in localStorage so they survive page reloads.
const KEY = 'ironvector.settings.v1';

// leverHeight / leverDistance: offsets in meters from the default lever
// position (up / away from the driver). leverThrow: degrees of travel from
// neutral to full speed.
export const DEFAULTS = Object.freeze({ leverHeight: 0, leverDistance: 0, leverThrow: 32 });

export const LIMITS = Object.freeze({
  leverHeight: { min: -0.12, max: 0.25, step: 0.01 },
  leverDistance: { min: -0.12, max: 0.2, step: 0.01 },
  leverThrow: { min: 16, max: 50, step: 2 },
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
