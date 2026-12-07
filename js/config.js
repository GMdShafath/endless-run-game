export const LANES = [-2.2, 0, 2.2];

export const SPEED_START = 12;      // metres per second
export const SPEED_MAX = 28;
export const SPEED_PER_METRE = 0.0065;

export const GRAVITY = 27;
export const JUMP_VELOCITY = 10.1;  // ~1.9 m high, ~0.75 s in the air
export const SNEAKER_BOOST = 1.28;
export const SLIDE_TIME = 0.78;

export const PLAYER_HALF_W = 0.28;
export const PLAYER_HALF_L = 0.28;
export const STAND_HEIGHT = 1.7;
export const SLIDE_HEIGHT = 0.85;

export const REVIVE_INVINCIBLE = 3;
export const COIN_SCORE = 10;

export const POWER_DURATION = { magnet: 10, shield: 14, double: 12, sneakers: 10 };
export const POWER_LABEL = { magnet: 'Magnet', shield: 'Shield', double: 'Score x2', sneakers: 'Super Jump' };
export const POWER_COLOR = { magnet: '#ff4d5e', shield: '#39b6ff', double: '#c36bff', sneakers: '#4fe08a' };

/**
 * Phones set to "Desktop site" lay pages out about 980px wide and shrink them to
 * fit. Returns how much the interface must be enlarged to undo that (1 normally).
 */
export function viewportScale() {
  if (!matchMedia('(pointer: coarse)').matches || !screen.width) return 1;
  const k = window.innerWidth / screen.width;
  return k > 1.3 ? k : 1;
}

export const speedAt = (dist) => Math.min(SPEED_MAX, SPEED_START + dist * SPEED_PER_METRE);
export const difficultyAt = (dist) => Math.min(1, dist / 2400);

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
