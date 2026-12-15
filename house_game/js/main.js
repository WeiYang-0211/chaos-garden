import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sfx } from './audio.js';
import { createScenery } from './scenery.js';
import { createSand } from './sand.js';
import { createGarden } from './garden.js';
import { createPlants } from './plants.js';
import { createProps } from './props.js';
import { createPagoda } from './pagoda.js';
import { createPeople } from './people.js';
import { createDragon } from './dragon.js';
import { createCritters } from './critters.js';
import { createAlbum, createFortune, createBreath, savePhoto } from './fun.js';
import { SEASONS, makeEnv, createSeasons } from './seasons.js';
import { createWeather } from './weather.js';
import { createView } from './view.js';
import { createInput } from './input.js';

// Touch screens and narrow windows run a lighter profile (pixel ratio here, shadow map in scenery.js).
const lowPower = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
// Root pitch (Hz) of the generative zen music, one per season.
const MUSIC_ROOT = { spring: 146.83, summer: 110, autumn: 164.81, winter: 123.47 };

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('garden'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 1500);
const controls = new OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = Math.PI * 0.48;
controls.minDistance = 4;
controls.maxDistance = 75;
controls.autoRotateSpeed = 0.5;

const $ = id => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
controls.enableDamping = !reducedMotion.matches;
reducedMotion.addEventListener('change', () => { controls.enableDamping = !reducedMotion.matches; });
const seasons = Object.values(SEASONS);
const hashSeason = () => seasons.find(s => s.id === location.hash.slice(1));
const startSeason = hashSeason() || SEASONS.spring;
const hideHint = () => $('hint').classList.add('hidden');
let toastTimer;
const ctx = {
  scene, camera, renderer, controls, lowPower, toggleNight,
  sfx: new Sfx(),
  updaters: [], interactives: [], lanterns: [],
  night: 0, nightTarget: 0, windGust: 0, shake: 0,
  season: startSeason, env: makeEnv(startSeason),
  uTime: { value: 0 }, uWind: { value: 1 },
  get reducedMotion() { return reducedMotion.matches; },
  toast(msg) {
    hideHint();
    $('toast').textContent = msg;
    $('toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2000);
  },
};

createScenery(ctx);
createSand(ctx);
createGarden(ctx);
createPlants(ctx);
createProps(ctx);
createPagoda(ctx);
createDragon(ctx);
createPeople(ctx);
createCritters(ctx);
createWeather(ctx);
const setSeason = createSeasons(ctx); // last: patches every material already in the scene
ctx.uSnow.value = ctx.env.snow;
window.__garden = ctx;

const album = createAlbum(ctx);
const fortune = createFortune(ctx);
const breath = createBreath(ctx);
const view = createView(ctx);
const input = createInput(ctx, view, album);
let snapshotPending = false;

// ——— Environment and view controls ———
const press = (id, v) => $(id).setAttribute('aria-pressed', String(v));
function toggleNight() {
  ctx.sfx.init();
  ctx.nightTarget = ctx.nightTarget ? 0 : 1;
  ctx.lanterns.forEach(l => { l.manual = null; });
  document.body.classList.toggle('night', !!ctx.nightTarget);
  press('btn-night', !!ctx.nightTarget);
  ctx.sfx.chime();
  ctx.toast(ctx.nightTarget ? '夜 · 月下禅庭' : '昼 · 庭院初明');
}
function toggleSound() {
  ctx.sfx.setEnabled(!ctx.sfx.enabled);
  ctx.sfx.init();
  press('btn-sound', ctx.sfx.enabled);
  press('btn-music', ctx.sfx.music);
  ctx.sfx.click();
  ctx.toast(ctx.sfx.enabled ? '已开启声音' : '已静音');
}
function toggleMusic() {
  if (!ctx.sfx.enabled) { ctx.toast('请先开启声音'); return; }
  ctx.sfx.init();
  if (!ctx.sfx.ctx) { ctx.toast('浏览器不支持播放声音'); return; }
  if (ctx.sfx.music) ctx.sfx.stopMusic(); else ctx.sfx.startMusic();
  press('btn-music', ctx.sfx.music);
  ctx.toast(ctx.sfx.music ? '禅乐 · 随四季流转' : '已停止禅乐');
}
function changeMode(id) {
  input.stop();
  view.select(id);
  const mode = view.mode;
  $('btn-undo').disabled = !ctx.sand.canUndo;
  $('toast').classList.remove('show');
  if (mode === 'rake') {
    ctx.sfx.init();
    ctx.toast('在白砂上拖动，画出砂纹');
  }
  if (mode === 'follow') ctx.toast('跟随青龙 · 再点随龙返回');
}
const actions = {
  home: () => changeMode('home'), rake: () => changeMode('rake'),
  rotate: () => changeMode('rotate'), follow: () => changeMode('follow'),
  night: toggleNight, sound: toggleSound, music: toggleMusic,
  album: album.open, help: () => $('help').showModal(),
  fortune: () => { ctx.sfx.init(); fortune.draw(); },
  breath: () => { ctx.sfx.init(); breath.open(); },
  photo: () => { ctx.sfx.init(); snapshotPending = true; },
};
for (const [id, run] of Object.entries(actions)) {
  $(`btn-${id}`).addEventListener('click', () => {
    if ($(id)?.tagName === 'DIALOG') input.stop();
    run();
  });
}

// Native dialogs handle focus trapping, Escape and restoring the trigger.
for (const box of document.querySelectorAll('dialog')) {
  box.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) box.close();
    if (e.target !== box) return;
    const rect = box.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) box.close();
  });
}
const shortcuts = {
  '0': 'home', n: 'night', r: 'rake', a: 'rotate', f: 'follow',
  c: 'album', d: 'fortune', b: 'breath', m: 'music', p: 'photo', s: 'sound', h: 'help', '?': 'help',
};
window.addEventListener('keydown', e => {
  if (e.repeat || e.altKey || e.isComposing) return;
  const k = e.key.toLowerCase();
  const dialog = document.querySelector('dialog[open]');
  if (e.ctrlKey || e.metaKey) {
    if (!dialog && ctx.sand.editing && k === 'z' && !e.shiftKey) {
      e.preventDefault();
      $('btn-undo').click();
    }
    return;
  }
  if (dialog) {
    if (shortcuts[k] === dialog.id) {
      if (dialog.id === 'fortune') fortune.draw(); else dialog.close();
    }
    return;
  }
  if (k === 'escape' && view.mode !== 'home') changeMode('home');
  else if (Object.hasOwn(shortcuts, k)) $(`btn-${shortcuts[k]}`).click();
  else {
    const season = seasons.find(s => s.key === k);
    if (season) chooseSeason(season);
  }
});

// ——— Season picker ———
const seasonBar = $('seasons');
function chooseSeason(season) {
  if (!season) return;
  if (season !== ctx.season) ctx.sfx.init();
  setSeason(season.id);
  ctx.sfx.musicRoot = MUSIC_ROOT[season.id];
  for (const b of seasonBar.children) {
    const on = b.dataset.season === season.id;
    b.setAttribute('aria-checked', on);
    b.tabIndex = on ? 0 : -1;
  }
}
for (const s of seasons) {
  const b = document.createElement('button');
  b.dataset.season = s.id;
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-label', s.label);
  b.title = `${s.label} (${s.key})`;
  b.innerHTML = `<svg aria-hidden="true"><use href="#i-${s.id}"/></svg>${s.label[0]}`;
  b.addEventListener('click', () => chooseSeason(s));
  seasonBar.append(b);
}
seasonBar.addEventListener('keydown', e => {
  const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!move) return;
  e.preventDefault();
  chooseSeason(seasons[(seasons.indexOf(ctx.season) + move + seasons.length) % seasons.length]);
  seasonBar.querySelector('[aria-checked="true"]').focus();
});
window.addEventListener('hashchange', () => chooseSeason(hashSeason()));
chooseSeason(startSeason);
window.addEventListener('resize', () => {
  input.stop();
  renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.5 : 2));
  renderer.setSize(innerWidth, innerHeight);
  view.resize();
});
for (const event of ['pointerdown', 'wheel', 'keydown']) {
  window.addEventListener(event, hideHint, { once: true, passive: true });
}

// ——— Loop ———
const clock = new THREE.Clock();
const shakeOff = new THREE.Vector3();
let frame = 0;
document.addEventListener('visibilitychange', () => clock.getDelta());
renderer.domElement.addEventListener('webglcontextlost', () => {
  window.loadError('图形连接已中断。若画面未自动恢复，请重新载入。');
});
renderer.domElement.addEventListener('webglcontextrestored', () => { $('loading').hidden = true; });
renderer.setAnimationLoop(() => {
  const elapsed = clock.getDelta();
  const dt = Math.min(elapsed, .05);
  ctx.uTime.value += dt;
  const t = ctx.uTime.value;
  ctx.night += (ctx.nightTarget - ctx.night) * Math.min(1, dt * 1.5);
  ctx.windGust = Math.max(0, ctx.windGust - dt);
  ctx.uWind.value = .8 + Math.sin(t * .3) * .3 + Math.sin(t * 1.1) * .15 + ctx.windGust * 1.2;
  for (let i = ctx.updaters.length - 1; i >= 0; i--) {
    if (ctx.updaters[i](dt, t) === false) ctx.updaters.splice(i, 1);
  }
  view.update(dt);
  ctx.shake = Math.max(0, ctx.shake - dt);
  if (ctx.shake && !ctx.reducedMotion) {
    shakeOff.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(ctx.shake * .5);
    camera.position.add(shakeOff);
  } else shakeOff.setScalar(0);
  breath.update(elapsed);
  renderer.render(scene, camera);
  input.updateHover();
  if (snapshotPending) { snapshotPending = false; savePhoto(ctx, renderer.domElement); }
  camera.position.sub(shakeOff);
  if (++frame === 3) {
    $('loading').classList.add('ready');
    setTimeout(() => { if ($('loading').classList.contains('ready')) $('loading').hidden = true; }, 700);
    setTimeout(hideHint, 7000);
  }
});
