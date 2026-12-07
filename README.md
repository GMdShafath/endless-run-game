# City Sprint 3D

A portrait, touch-controlled 3D endless runner built with HTML, CSS, JavaScript
and three.js. It installs as a PWA and works offline. No build step.

## Run it

    node tools/serve.js

Open http://localhost:8080. (Opening `index.html` directly from disk does not
work: browsers block module and model loading from `file://`.)

## Play it on an Android phone

* **Quick look over Wi-Fi:** open the `http://192.168.…:8080` address the server
  prints. The game plays, but install and offline mode need a secure address.
* **USB, with install and offline:** enable USB debugging, then
  `adb reverse tcp:8080 tcp:8080` and open `http://localhost:8080` in Chrome.
* **For real players:** upload the folder to any HTTPS static host (GitHub Pages,
  Netlify, Cloudflare Pages…). In Chrome choose **Install app**.

## Android APK

The ready-built app is `dist/CitySprint.apk` (Android 7+, offline, debug-signed
for testing). Copy it to a phone and open it, or run
`adb install -r dist/CitySprint.apk`.

Rebuild it after changing the game:

    powershell -ExecutionPolicy Bypass -File android\build-apk.ps1

It needs a JDK and an Android SDK (default `%USERPROFILE%\android-tools\sdk`, or
set `ANDROID_HOME`). Publishing on Google Play would need a release signing key
and an app bundle, which this debug build is not.

## Controls

| Action | Touch | Keyboard |
|---|---|---|
| Change lane | swipe left / right | ← → or A D |
| Jump | swipe up | ↑, W or Space |
| Slide (dive if airborne) | swipe down | ↓ or S |
| Pause | pause button | P or Esc |

## Features

* Rigged GLB character with run, jump, slide, roll (air dive), fall and idle animations
* Three lanes, traffic, barriers, overhead signs, oncoming cars later in a run
* Coins in lines, curves, jump arcs, waves, zigzags, diamonds and chevrons, with bonus stretches
* Power-ups: magnet, shield, score ×2, super jump
* Unlimited free revives: same score, coins, distance and speed, with 3 s of protection
* High score, total coins and sound settings saved in `localStorage`
* Music and sound effects with separate switches and volume sliders
* Automatic graphics quality, instanced scenery and pooled objects

## Layout

    index.html, css/        screens and HUD
    js/main.js              game states, scoring, revive, camera
    js/player.js            character, animation, movement
    js/spawner.js           obstacles, coins, power-ups, collisions (pooled)
    js/world.js             road, scenery (instanced), lights
    js/audio.js             Web Audio engine
    assets/                 models, audio, icons (all local)
    vendor/three/           three.js
    tools/                  local server, audio generator, service worker builder

## After changing files

Run `node tools/build-sw.js`, otherwise installed copies keep the old cached version.
Add `?nosw` to the address while developing.

Licences and attribution: [CREDITS.md](CREDITS.md).
