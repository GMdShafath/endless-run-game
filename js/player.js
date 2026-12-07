import * as THREE from 'three';
import {
  LANES, GRAVITY, JUMP_VELOCITY, SNEAKER_BOOST, SLIDE_TIME, STAND_HEIGHT, SLIDE_HEIGHT, SPEED_START, clamp,
} from './config.js';
import { prepareCharacter } from './assets.js';

const PALETTE = { Purple: '#ff5b22', LightBlue: '#23406e', White: '#eef0f5', Skin: '#d99a6c', Hair: '#4a2a17' };

export class Player {
  constructor(assets, events) {
    this.events = events;
    const gltf = assets.models.runner;
    this.model = prepareCharacter(gltf, PALETTE);
    this.root = new THREE.Group();
    this.root.add(this.model);

    this.mixer = new THREE.AnimationMixer(this.model);
    const clips = [...gltf.animations, ...assets.extraClips];
    const find = (name) => {
      const c = clips.find((a) => a.name === name || a.name.endsWith('|' + name));
      if (!c) throw new Error(`Character animation "${name}" is missing`);
      return c;
    };
    this.clips = {
      idle: find('Idle_Neutral'), run: find('Run'), jump: find('Jump'),
      slide: find('Slide'), fall: find('Death'), roll: find('Roll'),
    };
    this.actions = {};
    for (const [k, c] of Object.entries(this.clips)) this.actions[k] = this.mixer.clipAction(c);
    for (const k of ['jump', 'slide', 'fall', 'roll']) {
      this.actions[k].setLoop(THREE.LoopOnce, 1);
      this.actions[k].clampWhenFinished = true;
    }
    this.contacts = this.findFootContacts();
    this.reset();
  }

  /** Reads the run clip to find the moments each foot touches the ground, so footsteps stay in sync. */
  findFootContacts() {
    const feet = ['FootL', 'FootR'].map((n) => this.model.getObjectByName(n)).filter(Boolean);
    const action = this.actions.run;
    const dur = this.clips.run.duration;
    const N = 60;
    const v = new THREE.Vector3();
    const heights = feet.map(() => []);
    action.play();
    for (let i = 0; i < N; i++) {
      action.time = (i / N) * dur;
      this.mixer.update(0);
      this.model.updateMatrixWorld(true);
      feet.forEach((f, k) => heights[k].push(f.getWorldPosition(v).y));
    }
    action.stop();
    const contacts = heights.map((h) => {
      const low = Math.min(...h) + (Math.max(...h) - Math.min(...h)) * 0.12;
      const i = h.findIndex((y, j) => y <= low && h[(j + N - 1) % N] > low);
      return ((i < 0 ? h.indexOf(Math.min(...h)) : i) / N) * dur;
    });
    return contacts.length === 2 ? contacts : [0, dur / 2];
  }

  play(name, fade = 0.12, timeScale = 1) {
    const next = this.actions[name];
    const prev = this.current;
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.setEffectiveTimeScale(timeScale);
    next.play();
    if (prev && prev !== next) {
      if (fade > 0) prev.crossFadeTo(next, fade, false);
      else prev.stop();
    }
    this.current = next;
    this.anim = name;
  }

  reset() {
    this.lane = 1;
    this.x = 0;
    this.y = 0;
    this.vy = 0;
    this.state = 'idle';
    this.slideLeft = 0;
    this.slideQueued = false;
    this.jumpBuffer = 0;
    this.sneakers = false;
    this.mixer.stopAllAction();
    this.current = null;
    this.play('idle', 0);
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0); // facing the camera on the title screen
  }

  start() {
    this.state = 'run';
    this.play('run', 0.15);
    this.root.rotation.y = Math.PI;
  }

  get height() {
    return this.state === 'slide' || this.slideQueued ? SLIDE_HEIGHT : STAND_HEIGHT;
  }

  get airborne() {
    return this.y > 0 || this.vy > 0;
  }

  move(dir) {
    if (this.state === 'dead') return;
    const lane = clamp(this.lane + dir, 0, 2);
    if (lane === this.lane) return;
    this.lane = lane;
    this.events.lane();
  }

  jump() {
    if (this.state === 'dead') return;
    if (this.airborne) {
      this.jumpBuffer = 0.18; // remembered if pressed just before landing
      return;
    }
    this.vy = JUMP_VELOCITY * (this.sneakers ? SNEAKER_BOOST : 1);
    this.state = 'jump';
    this.slideQueued = false;
    this.slideLeft = 0;
    const airTime = (2 * this.vy) / GRAVITY;
    this.play('jump', 0.08, this.clips.jump.duration / airTime);
    this.events.jump();
  }

  slide() {
    if (this.state === 'dead') return;
    this.jumpBuffer = 0;
    if (this.airborne) {
      // dive back to the ground, then slide
      this.vy = Math.min(this.vy, -18);
      this.slideQueued = true;
      this.play('roll', 0.08, 1.9);
      return;
    }
    this.beginSlide();
  }

  beginSlide() {
    this.state = 'slide';
    this.slideQueued = false;
    this.slideLeft = SLIDE_TIME;
    this.play('slide', 0.1);
    this.events.slide();
  }

  die() {
    this.state = 'dead';
    this.slideQueued = false;
    this.jumpBuffer = 0;
    this.vy = Math.min(this.vy, 0);
    this.play('fall', 0.08, 1.15);
  }

  revive() {
    this.state = 'run';
    this.y = 0;
    this.vy = 0;
    this.x = LANES[this.lane];
    this.slideLeft = 0;
    this.slideQueued = false;
    this.root.rotation.y = Math.PI;
    this.play('run', 0.35);
  }

  update(dt, speed) {
    const running = this.state !== 'idle' && this.state !== 'dead';
    const targetX = LANES[this.lane];
    if (running) {
      this.x += (targetX - this.x) * Math.min(1, dt * 15);
      this.root.rotation.y = Math.PI - (targetX - this.x) * 0.2;
    }

    if (this.airborne) {
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        this.vy = 0;
        if (this.state !== 'dead') this.touchDown();
      }
    }

    if (this.state === 'slide') {
      this.slideLeft -= dt;
      if (this.slideLeft <= 0) {
        this.state = 'run';
        this.play('run', 0.15);
      }
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    const run = this.actions.run;
    if (this.anim === 'run') run.setEffectiveTimeScale(clamp(0.95 + (speed - SPEED_START) * 0.035, 0.95, 1.55));
    const before = run.time;
    this.mixer.update(dt);
    if (this.state === 'run' && this.y === 0) {
      const after = run.time;
      this.contacts.forEach((c, foot) => {
        const crossed = after >= before ? before < c && c <= after : c > before || c <= after;
        if (crossed) this.events.step(foot);
      });
    }

    this.root.position.set(this.x, this.y, this.state === 'dead' ? 0.35 : 0);
  }

  touchDown() {
    this.events.land();
    if (this.slideQueued) {
      this.beginSlide();
    } else {
      this.state = 'run';
      this.play('run', 0.1);
      if (this.jumpBuffer > 0) {
        this.jumpBuffer = 0;
        this.jump();
      }
    }
  }
}
