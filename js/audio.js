// Web Audio engine. The AudioContext is only started from a user gesture, as
// mobile browsers require.
const NAMES = [
  'music', 'step1', 'step2', 'jump', 'land', 'slide', 'lane', 'coin', 'coin_combo', 'warning',
  'hit', 'gameover', 'revive', 'alive', 'shield', 'shield_break', 'powerup', 'powerdown',
  'btn_play', 'btn_pause', 'btn_resume', 'btn_restart', 'btn_revive', 'btn_nav', 'over_screen',
];

// [max simultaneous voices, minimum seconds between starts, base volume]
const RULES = {
  step1: [1, 0.12, 0.28], step2: [1, 0.12, 0.28],
  coin: [3, 0.05, 0.6], coin_combo: [1, 0.5, 0.75],
  warning: [1, 1.8, 0.55], lane: [1, 0.08, 0.5], jump: [1, 0.1, 0.7], land: [1, 0.12, 0.65],
  slide: [1, 0.2, 0.6],
};

// Music loudness per screen; menus duck it.
const MUSIC_LEVEL = { menu: 0.55, play: 1, pause: 0.22, over: 0.14 };

export class GameAudio {
  constructor(settings) {
    this.settings = settings;
    this.raw = new Map();
    this.buffers = new Map();
    this.voices = new Set();
    this.lastStart = {};
    this.ctx = null;
    this.musicSource = null;
    this.musicState = 'menu';
    this.unlocked = false;
    this.log = null; // set to an array by automated tests
  }

  async preload(onItem) {
    await Promise.all(NAMES.map(async (n) => {
      try {
        const res = await fetch(`assets/audio/${n}.wav`);
        if (res.ok) this.raw.set(n, await res.arrayBuffer());
      } catch { /* the game stays playable without this sound */ }
      onItem?.();
    }));
  }

  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) {
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.musicBus = this.ctx.createGain();
      this.musicDuck = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.ratio.value = 8;
      this.musicDuck.connect(this.musicBus).connect(limiter);
      this.sfxBus.connect(limiter);
      limiter.connect(this.ctx.destination);
      this.applySettings();
      this.ready = Promise.all([...this.raw].map(async ([n, data]) => {
        try {
          this.buffers.set(n, await this.ctx.decodeAudioData(data.slice(0)));
        } catch { /* unsupported file: skip */ }
      })).then(() => this.startMusic());
    }
    if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => {});
    this.unlocked = true;
  }

  applySettings() {
    if (!this.ctx) return;
    const s = this.settings;
    const now = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(s.music ? s.musicVolume * 0.62 : 0, now, 0.03);
    this.sfxBus.gain.setTargetAtTime(s.sfx ? s.sfxVolume : 0, now, 0.03);
    if (!s.sfx) this.stopSounds(['sfx', 'jingle']);
  }

  startMusic() {
    const buf = this.buffers.get('music');
    if (!buf || this.musicSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true; // sample-accurate, gapless
    src.connect(this.musicDuck);
    this.musicDuck.gain.value = MUSIC_LEVEL[this.musicState];
    src.start();
    this.musicSource = src;
  }

  setMusic(state) {
    this.musicState = state;
    if (this.ctx) this.musicDuck.gain.setTargetAtTime(MUSIC_LEVEL[state], this.ctx.currentTime, 0.12);
  }

  restartMusic() {
    if (!this.ctx) return;
    try { this.musicSource?.stop(); } catch { /* already stopped */ }
    this.musicSource = null;
    this.startMusic();
  }

  play(name, { volume = 1, rate = 1, delay = 0, group = 'sfx' } = {}) {
    if (!this.ctx || this.ctx.state === 'closed' || !this.settings.sfx) return false;
    const buf = this.buffers.get(name);
    if (!buf) {
      // first tap: play as soon as decoding finishes
      if (group === 'ui') this.ready?.then(() => { if (this.buffers.has(name)) this.play(name, { volume, rate, group }); });
      return false;
    }
    const [max, gap, base] = RULES[name] || [2, 0.06, 0.8];
    const at = this.ctx.currentTime + delay;
    if (at - (this.lastStart[name] ?? -99) < gap) return false;
    const same = [...this.voices].filter((v) => v.name === name);
    while (same.length >= max) this.kill(same.shift());
    this.lastStart[name] = at;

    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = rate;
    gain.gain.value = base * volume;
    src.connect(gain).connect(this.sfxBus);
    const voice = { name, group, src, gain };
    src.onended = () => this.voices.delete(voice);
    this.voices.add(voice);
    src.start(at);
    this.log?.push(name);
    return true;
  }

  kill(voice) {
    if (!voice) return;
    this.voices.delete(voice);
    const now = this.ctx.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, 0.008);
    try { voice.src.stop(now + 0.04); } catch { /* not started */ }
  }

  /** Silences playing and scheduled sounds of the given groups. */
  stopSounds(groups = ['sfx']) {
    for (const v of [...this.voices]) if (groups.includes(v.group)) this.kill(v);
    for (const k of Object.keys(this.lastStart)) delete this.lastStart[k];
  }

  activeSounds(group) {
    return [...this.voices].filter((v) => !group || v.group === group).map((v) => v.name);
  }

  suspend() { this.ctx?.suspend().catch(() => {}); }
  resume() { if (this.unlocked) this.ctx?.resume().catch(() => {}); }
}
