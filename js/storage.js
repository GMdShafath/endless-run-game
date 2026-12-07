// Permanent progress, kept in localStorage. Revive keys are unlimited by design,
// so there is no key count to store, spend or lose.
const KEY = 'citySprint.save.v1';

const DEFAULTS = () => ({
  highScore: 0,
  totalCoins: 0,
  bestDistance: 0,
  settings: { music: true, sfx: true, musicVolume: 0.7, sfxVolume: 0.9, quality: 'auto' },
});

const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const vol = (v, d) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);

function read() {
  const base = DEFAULTS();
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (!s || typeof s !== 'object') return base;
    const st = s.settings || {};
    return {
      highScore: num(s.highScore),
      totalCoins: num(s.totalCoins),
      bestDistance: num(s.bestDistance),
      settings: {
        music: st.music !== false,
        sfx: st.sfx !== false,
        musicVolume: vol(st.musicVolume, base.settings.musicVolume),
        sfxVolume: vol(st.sfxVolume, base.settings.sfxVolume),
        quality: ['auto', 'low', 'medium', 'high'].includes(st.quality) ? st.quality : 'auto',
      },
    };
  } catch {
    return base;
  }
}

export const save = read();

let timer = 0;
export function flush() {
  clearTimeout(timer);
  timer = 0;
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch { /* private mode / quota: keep playing with in-memory progress */ }
}

function queue() {
  if (!timer) timer = setTimeout(flush, 600);
}

export function addCoins(n) {
  save.totalCoins += n;
  queue();
}

export function submitRun(score, distance) {
  save.highScore = Math.max(save.highScore, Math.floor(score));
  save.bestDistance = Math.max(save.bestDistance, Math.floor(distance));
  flush();
}

window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
