import * as THREE from 'three';
import {
  LANES, REVIVE_INVINCIBLE, COIN_SCORE, POWER_DURATION, POWER_LABEL, POWER_COLOR, SPEED_START, speedAt, clamp, viewportScale,
} from './config.js';
import { save, flush, addCoins, submitRun } from './storage.js';
import { GameAudio } from './audio.js';
import { loadAssets, ASSET_COUNT } from './assets.js';
import { Player } from './player.js';
import { World } from './world.js';
import { Spawner } from './spawner.js';
import { Effects } from './effects.js';
import { setupInput } from './input.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const canvas = $('game');
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const params = new URLSearchParams(location.search);

const audio = new GameAudio(save.settings);

let renderer, scene, camera, world, player, spawner, effects;
let state = 'loading';
let run = freshRun();
let clockTime = 0;
let dyingTimer = 0;
let shake = 0;
let menuBlend = 1; // 1 = title camera, 0 = chase camera
let needsRender = true;
let panelReturn = 'screen-menu';
let installPrompt = null;
let overShownAt = 0;

function freshRun() {
  return {
    dist: 0, score: 0, coins: 0, speed: SPEED_START, invincible: 0, revives: 0,
    combo: 0, lastCoin: -9, milestone: 500, bestAtStart: save.highScore,
    powers: { magnet: 0, shield: 0, double: 0, sneakers: 0 },
  };
}

// --------------------------------------------------------------------- setup
const device = { memory: navigator.deviceMemory || 4, cores: navigator.hardwareConcurrency || 4 };
const autoTier = () => (device.memory <= 2 || device.cores <= 4 ? (device.memory <= 2 ? 0 : 1) : device.memory >= 8 && !matchMedia('(pointer: coarse)').matches ? 2 : 1);
let tier = 1;
let resolutionScale = 1;
const perf = { frames: 0, time: 0, fps: 60 };

function applyQuality() {
  const q = save.settings.quality;
  tier = q === 'auto' ? autoTier() : { low: 0, medium: 1, high: 2 }[q];
  resolutionScale = 1;
  setTier();
}

function setTier() {
  world.setQuality(tier);
  player.root.getObjectByName('blob').visible = tier === 0;
  resize();
}

function adaptQuality(dt) {
  perf.frames++;
  perf.time += dt;
  if (perf.time < 3) return;
  perf.fps = perf.frames / perf.time;
  perf.frames = 0;
  perf.time = 0;
  if (save.settings.quality !== 'auto') return;
  if (perf.fps < 40 && tier > 0) {
    tier--;
    setTier();
  } else if (perf.fps < 30 && resolutionScale > 0.7) {
    resolutionScale -= 0.15;
    resize();
  }
}

function fitStage() {
  const k = viewportScale();
  stage.style.zoom = k === 1 ? '' : k;
  stage.style.width = k === 1 ? '' : `${window.innerWidth / k}px`;
  stage.style.height = k === 1 ? '' : `${window.innerHeight / k}px`;
}

function resize() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  if (!w || !h) return;
  const cap = [1, 1.4, 2][tier];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap) * (tier === 0 ? 0.85 : 1) * resolutionScale);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // keep all three lanes in view on narrow portrait screens
  const vertical = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(19.5)) / camera.aspect);
  camera.fov = clamp(THREE.MathUtils.radToDeg(vertical), 55, 80);
  camera.updateProjectionMatrix();
  needsRender = true;
}

function blobShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  r.addColorStop(0, 'rgba(0,0,0,0.5)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 1.2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.name = 'blob';
  return m;
}

async function boot() {
  let done = 0;
  const total = ASSET_COUNT + 25;
  const tick = () => { $('load-bar').style.width = `${Math.min(100, (++done / total) * 100)}%`; };

  renderer = new THREE.WebGLRenderer({ canvas, antialias: autoTier() > 0, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, 0.5, 0.2, 220);

  const [assets] = await Promise.all([loadAssets(tick), audio.preload(tick)]);

  world = new World(scene, assets);
  player = new Player(assets, {
    step: (foot) => audio.play(foot ? 'step2' : 'step1', { rate: 0.94 + Math.random() * 0.12, volume: 0.8 + (run.speed - SPEED_START) * 0.015 }),
    jump: () => audio.play('jump', { rate: player.sneakers ? 1.2 : 1 }),
    land: () => {
      audio.play('land');
      effects.burst(player.x, 0.12, 0.1, '#d8cfc0', 10, 1.6, 3, 0.4);
    },
    slide: () => audio.play('slide'),
    lane: () => audio.play('lane'),
  });
  const blob = blobShadow();
  blob.position.y = 0.025;
  scene.add(player.root);
  player.root.add(blob);
  spawner = new Spawner(scene, assets);
  effects = new Effects(scene, camera, $('fx'), $('coin-target'));

  fitStage();
  window.addEventListener('resize', fitStage);
  applyQuality();
  new ResizeObserver(resize).observe(stage);
  bindUI();
  if (params.has('app')) document.querySelector('.hint').textContent = 'The Android back button pauses the game.';
  refreshMenu();
  state = 'menu';
  placeCamera(0, true);
  renderer.compile(scene, camera);
  show('screen-menu');
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------- screens
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('active', s.id === id);
  document.body.dataset.state = state;
}

function refreshMenu() {
  $('menu-best').textContent = fmt(save.highScore);
  $('menu-coins').textContent = fmt(save.totalCoins);
}

function openPanel(id) {
  panelReturn = state === 'paused' ? 'screen-pause' : 'screen-menu';
  show(id);
}

function syncSettings() {
  const s = save.settings;
  $('music-on').checked = s.music;
  $('sfx-on').checked = s.sfx;
  $('music-volume').value = Math.round(s.musicVolume * 100);
  $('sfx-volume').value = Math.round(s.sfxVolume * 100);
  $('music-volume').disabled = !s.music;
  $('sfx-volume').disabled = !s.sfx;
  $('quality').value = s.quality;
}

function bindUI() {
  // audio may only start from a user gesture
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'click']) {
    window.addEventListener(type, () => audio.unlock(), { capture: true });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sound]');
    if (b) audio.play(b.dataset.sound, { group: 'ui' });
  });
  const on = (id, fn) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); fn(); });

  on('btn-play', startRun);
  on('btn-pause', () => pause());
  on('btn-resume', resume);
  on('btn-restart', restart);
  on('btn-home', goHome);
  on('btn-revive', revive);
  on('btn-over-restart', restart);
  on('btn-settings', () => openPanel('screen-settings'));
  on('btn-pause-settings', () => openPanel('screen-settings'));
  on('btn-help', () => openPanel('screen-help'));
  on('btn-credits', () => openPanel('screen-credits'));
  for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => show(panelReturn));

  const s = save.settings;
  const changed = () => { audio.applySettings(); syncSettings(); flush(); };
  $('music-on').addEventListener('change', (e) => { s.music = e.target.checked; changed(); audio.play('btn_nav', { group: 'ui' }); });
  $('sfx-on').addEventListener('change', (e) => { s.sfx = e.target.checked; changed(); audio.play('btn_nav', { group: 'ui' }); });
  $('music-volume').addEventListener('input', (e) => { s.musicVolume = e.target.value / 100; changed(); });
  $('sfx-volume').addEventListener('input', (e) => { s.sfxVolume = e.target.value / 100; changed(); });
  $('sfx-volume').addEventListener('change', () => audio.play('coin', { group: 'ui' }));
  $('quality').addEventListener('change', (e) => {
    s.quality = e.target.value;
    applyQuality();
    flush();
    audio.play('btn_nav', { group: 'ui' });
  });
  syncSettings();

  setupInput(canvas, {
    left: () => state === 'playing' && player.move(-1),
    right: () => state === 'playing' && player.move(1),
    up: () => state === 'playing' && player.jump(),
    down: () => state === 'playing' && player.slide(),
    pause: () => (state === 'playing' ? pause() : state === 'paused' && resume()),
    confirm: () => {
      if (state === 'menu') startRun();
      else if (state === 'paused') resume();
      else if (state === 'over') revive();
    },
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pause(true);
      audio.suspend();
    } else {
      audio.resume();
      needsRender = true;
    }
  });
  const landscape = matchMedia('(orientation: landscape) and (pointer: coarse) and (max-height: 600px)');
  landscape.addEventListener('change', (e) => { if (e.matches) pause(true); });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    $('btn-install').hidden = false;
  });
  on('btn-install', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    $('btn-install').hidden = true;
  });
  window.addEventListener('appinstalled', () => { $('btn-install').hidden = true; });

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); pause(true); });
  canvas.addEventListener('webglcontextrestored', () => { needsRender = true; });
}

// ---------------------------------------------------------------- game flow
function newRun() {
  submitRun(run.score, run.dist);
  run = freshRun();
  spawner.reset();
  effects.clear();
  player.reset();
  player.start();
  world.update(0);
  shake = 0;
  hud.reset();
  audio.stopSounds(['sfx', 'jingle']);
  audio.setMusic('play');
  state = 'playing';
  show('screen-hud');
}

function startRun() {
  if (state !== 'menu') return;
  newRun();
}

function restart() {
  if (state !== 'paused' && state !== 'over') return;
  newRun();
  audio.restartMusic();
}

function pause(silent = false) {
  if (state !== 'playing') return;
  state = 'paused';
  audio.stopSounds(['sfx', 'jingle']);
  if (silent) audio.stopSounds(['ui']);
  audio.setMusic('pause');
  flush();
  $('pause-score').textContent = fmt(run.score);
  $('pause-coins').textContent = fmt(run.coins);
  show('screen-pause');
  needsRender = true;
}

function resume() {
  if (state !== 'paused') return;
  state = 'playing';
  audio.setMusic('play');
  show('screen-hud');
}

function goHome() {
  submitRun(run.score, run.dist);
  run = freshRun();
  state = 'menu';
  audio.stopSounds(['sfx', 'jingle']);
  audio.setMusic('menu');
  spawner.reset();
  effects.clear();
  player.reset();
  world.update(0);
  refreshMenu();
  show('screen-menu');
}

function crash(obstacle) {
  state = 'dying';
  dyingTimer = 0.9;
  run.invincible = 0;
  run.combo = 0;
  player.die();
  audio.stopSounds(['sfx']);
  audio.play('hit');
  audio.setMusic('over');
  effects.burst(player.x, 1, -0.3, '#ffb347', 26, 3.5, 8, 0.7);
  effects.burst(player.x, 1.2, -0.3, '#ffffff', 12, 2.5, 6, 0.5);
  shake = 0.45;
  restartAnimation($('flash'), 'go');
  navigator.vibrate?.(140);
  obstacle.warned = true;
  $('warning').classList.remove('go');
  submitRun(run.score, run.dist);
  document.body.dataset.state = state;
}

function showGameOver() {
  state = 'over';
  overShownAt = performance.now();
  audio.play('over_screen', { group: 'jingle' });
  audio.play('gameover', { group: 'jingle', delay: 0.18 });
  $('over-score').textContent = fmt(run.score);
  $('over-coins').textContent = fmt(run.coins);
  $('over-best').textContent = fmt(save.highScore);
  $('over-total').textContent = fmt(save.totalCoins);
  $('over-distance').textContent = `${fmt(run.dist)} m`;
  $('over-record').hidden = !(run.score > run.bestAtStart && run.score >= 1);
  $('over-revives').textContent = run.revives ? `Revived ${run.revives} time${run.revives > 1 ? 's' : ''} this run` : 'Carry on right where you fell';
  show('screen-over');
}

/** Unlimited: nothing is spent, checked or counted down. */
function revive() {
  if (state !== 'over' || performance.now() - overShownAt < 350) return;
  audio.stopSounds(['sfx', 'jingle']);
  run.revives++;
  run.invincible = REVIVE_INVINCIBLE;
  run.combo = 0;
  spawner.clearAround(run.dist);
  effects.clear();
  player.revive();
  shake = 0;
  state = 'playing';
  audio.play('revive');
  audio.play('alive', { delay: 0.35 });
  audio.play('shield', { delay: 0.85 });
  audio.setMusic('play');
  effects.burst(player.x, 1, 0, '#7fe3ff', 34, 3, -1, 0.9);
  effects.burst(player.x, 0.4, 0, '#fff3a0', 20, 2, -2, 0.9);
  toast('Revived!');
  show('screen-hud');
}

// ----------------------------------------------------------------------- HUD
function restartAnimation(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function toast(text) {
  $('toast').textContent = text;
  restartAnimation($('toast'), 'go');
}

const hud = (() => {
  const cache = {};
  const set = (id, value) => {
    if (cache[id] === value) return;
    cache[id] = value;
    $(id).textContent = value;
  };
  const chips = {};
  for (const type of Object.keys(POWER_DURATION)) {
    const el = document.createElement('div');
    el.className = 'chip';
    el.hidden = true;
    el.style.setProperty('--c', POWER_COLOR[type]);
    el.innerHTML = `<span>${POWER_LABEL[type]}</span><b><i></i></b>`;
    $('powers').appendChild(el);
    chips[type] = el;
  }
  return {
    reset() {
      for (const k of Object.keys(cache)) delete cache[k];
      $('warning').classList.remove('go');
      $('toast').classList.remove('go');
      this.update();
    },
    update() {
      set('score', fmt(run.score));
      set('distance', `${fmt(run.dist)} m`);
      set('coins', fmt(run.coins));
      set('total', `Total ${fmt(save.totalCoins)}`);
      const inv = run.invincible > 0;
      $('protected').hidden = !inv;
      if (inv) set('protected-time', String(Math.ceil(run.invincible)));
      for (const [type, el] of Object.entries(chips)) {
        const left = run.powers[type];
        el.hidden = left <= 0;
        if (left > 0) el.querySelector('i').style.transform = `scaleX(${left / POWER_DURATION[type]})`;
      }
    },
    bump() {
      restartAnimation($('coin-pill'), 'bump');
    },
  };
})();

// ---------------------------------------------------------------- simulation
function collect(c) {
  run.coins++;
  addCoins(1);
  run.score += COIN_SCORE * (run.powers.double > 0 ? 2 : 1);
  run.combo = clockTime - run.lastCoin < 0.45 ? run.combo + 1 : 1;
  run.lastCoin = clockTime;
  if (run.combo % 10 === 0) {
    audio.play('coin_combo');
    toast(`${run.combo} coin streak!`);
  } else {
    audio.play('coin', { rate: 1 + Math.min(run.combo, 14) * 0.022 });
  }
  effects.coinPickup(c);
  hud.bump();
}

function step(dt) {
  clockTime += dt;
  run.speed = speedAt(run.dist);
  const move = run.speed * dt;
  run.dist += move;
  run.score += move * (run.powers.double > 0 ? 2 : 1);

  for (const type of Object.keys(run.powers)) {
    if (run.powers[type] <= 0) continue;
    run.powers[type] = Math.max(0, run.powers[type] - dt);
    if (run.powers[type] === 0) audio.play('powerdown');
  }
  player.sneakers = run.powers.sneakers > 0;
  player.update(dt, run.speed);

  const ev = spawner.update(dt, run.dist, run.speed, player, run.powers.magnet > 0);
  for (const c of ev.coins) collect(c);
  if (ev.power) {
    run.powers[ev.power] = POWER_DURATION[ev.power];
    audio.play(ev.power === 'shield' ? 'shield' : 'powerup');
    effects.burst(player.x, 1.2, -0.2, POWER_COLOR[ev.power], 22, 2.8, 2, 0.7);
    toast(POWER_LABEL[ev.power]);
  }

  if (run.invincible > 0) {
    run.invincible = Math.max(0, run.invincible - dt);
    if (run.invincible === 0) {
      // never end protection while the runner is still inside something
      for (const o of spawner.overlapping(run.dist, player)) spawner.remove(o);
    }
  } else if (ev.hit) {
    if (run.powers.shield > 0) {
      run.powers.shield = 0;
      run.invincible = 1.2;
      spawner.remove(ev.hit);
      audio.play('shield_break');
      effects.burst(player.x, 1, -0.5, '#8bd8ff', 30, 4, 6, 0.6);
      shake = 0.2;
      toast('Shield saved you!');
    } else {
      crash(ev.hit);
      return;
    }
  }

  if (ev.warn && run.invincible <= 0) {
    audio.play('warning');
    const w = $('warning');
    w.style.left = `${[22, 50, 78][ev.warn.lane]}%`;
    restartAnimation(w, 'go');
  }
  if (run.dist >= run.milestone) {
    toast(`${fmt(run.milestone)} m — speed up!`);
    run.milestone += 500;
  }
  if (player.state === 'slide' && Math.random() < dt * 30) effects.burst(player.x, 0.08, 0.25, '#e5ddcf', 1, 0.8, 1, 0.3);
}

const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const look = new THREE.Vector3(0, 0.9, 0);

function placeCamera(dt, snap = false) {
  const target = state === 'menu' || state === 'loading' ? 1 : 0;
  menuBlend = snap ? target : menuBlend + (target - menuBlend) * Math.min(1, dt * 4.5);
  const x = player.x;
  const lift = player.y * 0.35;
  camPos.set(x * 0.64, 4.5 + lift, 6.5).lerp(new THREE.Vector3(Math.sin(clockTime * 0.35) * 0.5, 1.75, 4.5), menuBlend);
  camLook.set(x * 0.48, 1.05 + lift * 0.7, -6.5).lerp(new THREE.Vector3(0, 0.92, 0), menuBlend);
  camera.position.copy(camPos);
  look.copy(camLook);
  if (shake > 0) {
    shake = Math.max(0, shake - dt);
    camera.position.x += (Math.random() - 0.5) * shake * 0.6;
    camera.position.y += (Math.random() - 0.5) * shake * 0.6;
  }
  camera.lookAt(look);
}

function advance(dt) {
  if (state === 'playing') {
    // sub-steps keep collisions reliable even when frames are slow
    const n = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let i = 0; i < n && state === 'playing'; i++) step(dt / n);
    if (state === 'playing') hud.update();
  } else if (state === 'menu') {
    clockTime += dt;
    player.update(dt, 0);
    spawner.time += dt;
    spawner.drawCoins(0);
  } else if (state === 'dying' || state === 'over') {
    clockTime += dt;
    player.update(dt, 0); // only the runner keeps moving: the fall
    if (state === 'dying' && (dyingTimer -= dt) <= 0) showGameOver();
  }
  if (state !== 'paused') {
    effects.update(dt, state === 'playing' ? run.speed : 0);
    world.update(run.dist);
  }

  const inv = state === 'playing' && run.invincible > 0;
  const blink = inv && run.invincible < 0.9 && Math.floor(run.invincible * 12) % 2 === 0;
  player.model.visible = !blink;
  effects.shield(inv || (run.powers.shield > 0 && state === 'playing'), player.x, player.y, clockTime);
  const blob = player.root.getObjectByName('blob');
  blob.position.y = 0.025 - player.root.position.y;
  placeCamera(dt);
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
  const real = last ? (now - last) / 1000 : 0.016;
  last = now;
  if (document.hidden) return;
  if (state === 'paused') {
    if (needsRender) {
      renderer.render(scene, camera);
      needsRender = false;
    }
    return;
  }
  if (!manual) advance(dt);
  renderer.render(scene, camera);
  if (state === 'playing' && real < 0.5) adaptQuality(real);
}

// Automated tests (?test) can drive the simulation deterministically.
let manual = false;
if (params.has('test')) {
  audio.log = [];
  window.__game = {
    get state() { return state; },
    get run() { return run; },
    get player() { return player; },
    get spawner() { return spawner; },
    get scene() { return scene; },
    get info() { return { tier, fps: perf.fps, render: renderer.info.render }; },
    audio, save, LANES,
    manual(v) { manual = v; },
    step(seconds, dt = 1 / 60) { for (let t = 0; t < seconds - 1e-6; t += dt) advance(dt); renderer.render(scene, camera); },
  };
}

// Hooks for the Android app wrapper (android/): lifecycle and the back button.
window.appPause = () => { pause(true); audio.suspend(); };
window.appResume = () => { audio.resume(); needsRender = true; };
window.appBack = () => {
  const open = document.querySelector('.screen.active')?.id;
  if (['screen-settings', 'screen-help', 'screen-credits'].includes(open)) show(panelReturn);
  else if (state === 'playing') pause();
  else if (state === 'paused') resume();
  else if (state === 'over') goHome();
  else return state === 'dying'; // on the title screen Android leaves the app
  audio.play('btn_nav', { group: 'ui' });
  return true;
};

// the packaged app already has every file locally, so it needs no service worker
if ('serviceWorker' in navigator && !params.has('nosw') && !params.has('app')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

boot().catch((err) => {
  console.error(err);
  $('load-text').textContent = `Could not start the game: ${err.message}`;
});
