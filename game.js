/* =========================================================
   魂斗罗 CONTRA · 双人同屏作弊版
   320x224 像素分辨率，纯手写引擎
   ========================================================= */
(() => {
'use strict';

const W = 320, H = 224;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = false;

/* ---------------- 工具 ---------------- */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);
const rndi = (a, b) => Math.floor(rnd(a, b + 1));
const aabb = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/* ---------------- 音频 ---------------- */
let actx = null, muted = false;
function initAudio() {
  if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
  try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
}
function tone(f0, f1, dur, type, vol) {
  if (!actx || muted) return;
  const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = type || 'square';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol || 0.05, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
}
let noiseBuf = null;
function noise(dur, vol, freq) {
  if (!actx || muted) return;
  if (!noiseBuf) {
    noiseBuf = actx.createBuffer(1, Math.floor(actx.sampleRate * 0.5), actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = actx.currentTime, s = actx.createBufferSource(), g = actx.createGain(), f = actx.createBiquadFilter();
  s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = freq || 1400;
  g.gain.setValueAtTime(vol || 0.12, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(actx.destination);
  s.start(t); s.stop(t + dur + 0.02);
}
const SFX = {
  shot() { tone(1000, 240, 0.06, 'square', 0.028); },
  laser() { tone(1800, 420, 0.09, 'sawtooth', 0.03); },
  eshot() { tone(420, 160, 0.07, 'square', 0.02); },
  jump() { tone(320, 700, 0.09, 'square', 0.026); },
  hit() { noise(0.06, 0.07, 2400); },
  explode() { noise(0.3, 0.2, 760); tone(180, 40, 0.28, 'triangle', 0.05); },
  die() { tone(520, 60, 0.45, 'sawtooth', 0.06); noise(0.28, 0.12, 700); },
  item() { tone(680, 1360, 0.1, 'square', 0.04); setTimeout(() => tone(1020, 1360, 0.1, 'square', 0.035), 90); },
  clear() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.14, 'square', 0.045), i * 110));
  },
  hurt() { tone(200, 80, 0.16, 'square', 0.05); }
};

/* ---------------- 输入 ---------------- */
const keys = Object.create(null);
const pressed = Object.create(null);
const BLOCK = new Set(['KeyW','KeyA','KeyS','KeyD','KeyJ','KeyK','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Comma','Period','Numpad1','Numpad2','Space','KeyP']);
window.addEventListener('keydown', e => {
  if (BLOCK.has(e.code)) e.preventDefault();
  if (!keys[e.code]) pressed[e.code] = true;
  keys[e.code] = true;
  initAudio();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

const PAD = [
  { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', fire: ['KeyJ'], jump: ['KeyK'] },
  { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', fire: ['Comma', 'Numpad1'], jump: ['Period', 'Numpad2'] }
];

/* ---------------- 作弊参数 ---------------- */
const cheat = {
  speed: 1.0,
  jumpMul: 1.0,
  fireRate: 1.0,
  lives: 3,
  invincible: false,
  infiniteLives: false,
  autoFire: true,
  oneHitKill: false,
  fly: false,
  freeze: false,
  fx: { trail: true, neon: false, aura: false, bigBoom: false, floatText: false, shake: true }
};

/* ---------------- 物理常量 ---------------- */
const GRAV = 0.24, MAX_FALL = 5.6, BASE_SPEED = 1.35, BASE_JUMP = 4.6;

/* ---------------- 武器 ---------------- */
const WEAPONS = {
  N: { name: 'RIFLE', delay: 9, speed: 3.6, dmg: 1, count: 1, spread: 0, color: '#ffe9a8' },
  M: { name: 'MACHINE', delay: 5, speed: 3.9, dmg: 1, count: 1, spread: 0, color: '#ffd05e' },
  S: { name: 'SPREAD', delay: 13, speed: 3.4, dmg: 1, count: 5, spread: 0.3, color: '#ffe45e' },
  L: { name: 'LASER', delay: 10, speed: 6.2, dmg: 2, count: 1, spread: 0, pierce: true, color: '#8ff6ff' },
  F: { name: 'FIRE', delay: 8, speed: 2.7, dmg: 1, count: 1, spread: 0, flame: true, color: '#ff8a3d' },
  R: { name: 'RAPID', delay: 4, speed: 5.2, dmg: 1, count: 1, spread: 0, color: '#c79bff' }
};

/* ---------------- 关卡数据 ---------------- */
const LEVELS = [
  {
    name: 'JUNGLE', theme: 'jungle', width: 2620,
    solids: [
      { x: 0, y: 192, w: 860, h: 32 },
      { x: 902, y: 192, w: 718, h: 32 },
      { x: 1662, y: 192, w: 958, h: 32 },
      { x: 450, y: 168, w: 44, h: 24 },
      { x: 1960, y: 168, w: 44, h: 24 }
    ],
    oneways: [
      { x: 300, y: 152, w: 82, h: 6 },
      { x: 520, y: 148, w: 92, h: 6 },
      { x: 720, y: 156, w: 70, h: 6 },
      { x: 1040, y: 150, w: 82, h: 6 },
      { x: 1220, y: 146, w: 96, h: 6 },
      { x: 1420, y: 154, w: 72, h: 6 },
      { x: 1800, y: 148, w: 96, h: 6 },
      { x: 2050, y: 150, w: 82, h: 6 }
    ],
    actors: [
      { t: 'soldier', x: 300 }, { t: 'soldier', x: 430 }, { t: 'cannon', x: 560 },
      { t: 'soldier', x: 690 }, { t: 'runner', x: 780 }, { t: 'soldier', x: 1000 },
      { t: 'runner', x: 1120 }, { t: 'soldier', x: 1300 }, { t: 'cannon', x: 1460 },
      { t: 'soldier', x: 1720 }, { t: 'jumper', x: 1860 }, { t: 'soldier', x: 1990 },
      { t: 'runner', x: 2120 }
    ],
    items: [
      { x: 548, y: 128, w: 'S' }, { x: 1252, y: 126, w: 'L' }, { x: 2078, y: 130, w: 'M' }
    ],
    boss: { x: 2420, y: 104, w: 64, h: 88, hp: 26, kind: 'fortress' }
  },
  {
    name: 'BASE', theme: 'base', width: 2420,
    solids: [
      { x: 0, y: 192, w: 800, h: 32 },
      { x: 842, y: 192, w: 778, h: 32 },
      { x: 1662, y: 192, w: 758, h: 32 },
      { x: 620, y: 160, w: 80, h: 32 },
      { x: 980, y: 160, w: 60, h: 32 },
      { x: 1400, y: 152, w: 90, h: 40 }
    ],
    oneways: [
      { x: 300, y: 150, w: 88, h: 6 },
      { x: 760, y: 148, w: 76, h: 6 },
      { x: 1120, y: 146, w: 96, h: 6 },
      { x: 1560, y: 148, w: 88, h: 6 },
      { x: 1880, y: 146, w: 92, h: 6 }
    ],
    actors: [
      { t: 'turret', x: 330, y: 136 }, { t: 'soldier', x: 430 }, { t: 'soldier', x: 540 },
      { t: 'turret', x: 740, y: 178 }, { t: 'runner', x: 800 }, { t: 'soldier', x: 940 },
      { t: 'turret', x: 1180, y: 132 }, { t: 'cannon', x: 1260 }, { t: 'soldier', x: 1420 },
      { t: 'jumper', x: 1520 }, { t: 'soldier', x: 1760 }, { t: 'turret', x: 1900, y: 132 },
      { t: 'runner', x: 2000 }
    ],
    items: [
      { x: 800, y: 128, w: 'M' }, { x: 1150, y: 126, w: 'F' }, { x: 1900, y: 126, w: 'S' }
    ],
    boss: { x: 2220, y: 96, w: 72, h: 96, hp: 34, kind: 'mech' }
  },
  {
    name: 'FORTRESS', theme: 'fortress', width: 2260,
    solids: [
      { x: 0, y: 192, w: 2260, h: 32 },
      { x: 360, y: 164, w: 90, h: 28 },
      { x: 720, y: 156, w: 80, h: 36 },
      { x: 1120, y: 164, w: 100, h: 28 },
      { x: 1560, y: 156, w: 90, h: 36 }
    ],
    oneways: [
      { x: 200, y: 148, w: 90, h: 6 },
      { x: 560, y: 146, w: 88, h: 6 },
      { x: 900, y: 148, w: 96, h: 6 },
      { x: 1320, y: 146, w: 92, h: 6 },
      { x: 1700, y: 148, w: 88, h: 6 }
    ],
    actors: [
      { t: 'soldier', x: 260 }, { t: 'turret', x: 430, y: 150 }, { t: 'runner', x: 520 },
      { t: 'soldier', x: 660 }, { t: 'cannon', x: 800 }, { t: 'jumper', x: 880 },
      { t: 'soldier', x: 1000 }, { t: 'turret', x: 1140, y: 150 }, { t: 'runner', x: 1200 },
      { t: 'soldier', x: 1320 }, { t: 'cannon', x: 1450 }, { t: 'soldier', x: 1560 },
      { t: 'runner', x: 1660 }, { t: 'jumper', x: 1740 }
    ],
    items: [
      { x: 600, y: 124, w: 'S' }, { x: 940, y: 126, w: 'L' }, { x: 1720, y: 126, w: 'F' }
    ],
    boss: { x: 2000, y: 76, w: 84, h: 116, hp: 46, kind: 'alien' }
  }
];

/* ---------------- 全局状态 ---------------- */
const state = {
  mode: 'title',
  levelIndex: 0,
  level: null,
  camX: 0,
  camY: 0,
  players: [],
  bullets: [],
  ebullets: [],
  enemies: [],
  items: [],
  parts: [],
  boss: null,
  bossActive: false,
  bossLockX: 0,
  score: 0,
  tick: 0,
  paused: false,
  clearTimer: 0,
  spawnTimer: 140,
  shake: 0,
  flash: 0,
  floatTexts: []
};

/* ---------------- 玩家 ---------------- */
const SKINS = {
  classicP1: { skin:'#f2b98d', band:'#e03b3b', vest:'#2f6fd0', pants:'#2b4a9b', boot:'#16224a', gun:'#d6dff0', hair:'#3a2416' },
  classicP2: { skin:'#f2b98d', band:'#42cf6d', vest:'#e8eefc', pants:'#2b3a8a', boot:'#161e3c', gun:'#d6dff0', hair:'#20232e' },
  gold:      { skin:'#f2c98d', band:'#ffcf3a', vest:'#1b3a8a', pants:'#122a66', boot:'#0a1838', gun:'#ffe08a', hair:'#5a3a1a' },
  neon:      { skin:'#f2b98d', band:'#3affd0', vest:'#ff3a9a', pants:'#6a2aff', boot:'#1a0a3a', gun:'#a0ffe8', hair:'#1a0a2a' },
  camo:      { skin:'#c8a878', band:'#5a7a3a', vest:'#6a8a4a', pants:'#3a4a2a', boot:'#1a2a10', gun:'#8a9a6a', hair:'#2a3a1a' },
  shadow:    { skin:'#a898b8', band:'#8a3aff', vest:'#2a1a4a', pants:'#1a0a2a', boot:'#0a0018', gun:'#6a4aaa', hair:'#1a0a2a' },
  fire:      { skin:'#f2b98d', band:'#ff7a2a', vest:'#c82a2a', pants:'#6a1a0a', boot:'#2a0a00', gun:'#ffb060', hair:'#3a1a0a' },
  ice:       { skin:'#e0f0ff', band:'#5ad0ff', vest:'#e8f4ff', pants:'#3a7aaa', boot:'#0a2a4a', gun:'#cfeaff', hair:'#8ac0e0' },
  cyber:     { skin:'#f2b98d', band:'#ffe04a', vest:'#0a1a2a', pants:'#1a2a3a', boot:'#000010', gun:'#4affd0', hair:'#0a1a2a' }
};
const SKIN_ORDER = ['classicP1','classicP2','gold','neon','camo','shadow','fire','ice','cyber'];
const SKIN_NAMES = { classicP1:'经典P1', classicP2:'经典P2', gold:'黄金战士', neon:'霓虹朋克', camo:'丛林迷彩', shadow:'暗夜刺客', fire:'烈焰佣兵', ice:'冰霜先锋', cyber:'赛博特警' };
let playerSkin = ['classicP1', 'classicP2'];
const customArt = [null, null];   // 自绘 12x12 像素图（144 长度颜色数组，null=未绘制）
function getSkinColors(id){ return Object.assign({}, SKINS[playerSkin[id]] || SKINS.classicP1); }
function applySkin(id, name){
  if (!SKINS[name]) return;
  playerSkin[id] = name;
  const p = state.players[id];
  if (p) p.colors = getSkinColors(id);
}

function createPlayer(id, pad, pal) {
  return {
    id, pad, colors: pal,
    x: 40 + id * 26, y: 172, vx: 0, vy: 0,
    w: 10, h: 20, dir: 1,
    onGround: false, onOneway: null, prone: false,
    alive: true, out: false, deadTimer: 0,
    invuln: 0, cooling: 0,
    lives: cheat.lives, weapon: 'N',
    aim: { x: 1, y: 0 }, spin: 0, anim: 0, dropTimer: 0,
    flash: 0, jumpHeld: false, shots: 0,
    jumpBuf: 0, coyote: 0, jumped: false,
    wasOnGround: false, fellFast: false
  };
}

function initPlayers() {
  state.players = [createPlayer(0, PAD[0], getSkinColors(0)), createPlayer(1, PAD[1], getSkinColors(1))];
}

/* ---------------- 关卡加载 ---------------- */
function loadLevel(idx, keepPlayers) {
  state.levelIndex = idx;
  state.level = JSON.parse(JSON.stringify(LEVELS[idx]));
  state.bullets = []; state.ebullets = []; state.parts = []; state.enemies = []; state.items = [];
  state.boss = null; state.bossActive = false; state.bossLockX = 0;
  state.camX = 0; state.camY = 0;
  state.spawnTimer = 160;
  state.mode = 'play';

  if (!keepPlayers) initPlayers();
  state.players.forEach((p, i) => {
    p.x = 40 + i * 26; p.y = 172; p.vx = 0; p.vy = 0;
    p.alive = true; p.out = false; p.deadTimer = 0; p.invuln = 90;
    p.prone = false; p.h = 20; p.onGround = false; p.onOneway = null;
    p.weapon = 'N'; p.aim = { x: 1, y: 0 }; p.spin = 0; p.dropTimer = 0;
    if (!keepPlayers) p.lives = cheat.lives;
  });

  for (const a of state.level.actors) spawnEnemy(a.t, a.x, a.y);
  for (const it of state.level.items) {
    state.items.push({ x: it.x, y: it.y, w: 12, h: 12, type: it.w, baseY: it.y, ph: Math.random() * 6.28, taken: false });
  }
}

/* ---------------- 地形 ---------------- */
function groundTopAt(x) {
  let best = 240;
  for (const s of state.level.solids) if (x >= s.x && x <= s.x + s.w && s.y < best) best = s.y;
  return best;
}
function pointInSolid(x, y) {
  for (const s of state.level.solids) if (x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h) return true;
  return false;
}

function moveEntity(e) {
  // 水平
  e.x += e.vx;
  e.hitWall = false;
  for (const s of state.level.solids) {
    if (aabb(e, s)) {
      if (e.vx > 0) { e.x = s.x - e.w; e.hitWall = true; }
      else if (e.vx < 0) { e.x = s.x + s.w; e.hitWall = true; }
      e.vx = 0;
    }
  }
  // 垂直
  e.vy = Math.min(e.vy + GRAV, MAX_FALL);
  e.y += e.vy;
  e.onGround = false; e.onOneway = null;
  for (const s of state.level.solids) {
    if (aabb(e, s)) {
      if (e.vy > 0) { e.y = s.y - e.h; e.vy = 0; e.onGround = true; }
      else if (e.vy < 0) { e.y = s.y + s.h; e.vy = 0; }
    }
  }
  // 单向平台
  if (e.vy >= 0 && !(e.dropTimer > 0)) {
    const prevBottom = e.y - e.vy + e.h;
    for (const s of state.level.oneways) {
      if (e.x + e.w > s.x + 1 && e.x < s.x + s.w - 1 &&
          prevBottom <= s.y + 3 && e.y + e.h >= s.y && e.y + e.h <= s.y + s.h + 8) {
        e.y = s.y - e.h; e.vy = 0; e.onGround = true; e.onOneway = s;
      }
    }
  }
  if (e.dropTimer > 0) e.dropTimer--;
}

/* ---------------- 玩家更新 ---------------- */
function updatePlayers() {
  for (const p of state.players) {
    if (!p.alive) {
      if (p.out) continue;
      p.deadTimer--;
      if (p.deadTimer <= 0) respawnPlayer(p);
      continue;
    }
    if (p.invuln > 0) p.invuln--;
    if (p.cooling > 0) p.cooling--;
    if (p.flash > 0) p.flash--;

    const pad = p.pad;
    const left = !!keys[pad.left], right = !!keys[pad.right];
    const up = !!keys[pad.up], down = !!keys[pad.down];
    const fireDown = pad.fire.some(k => keys[k]);
    const fireTap = pad.fire.some(k => pressed[k]);
    const jumpTap = pad.jump.some(k => pressed[k]);

    // 移动
    const spd = BASE_SPEED * cheat.speed;
    if (p.prone && (left || right)) setProne(p, false);
    if (!p.prone) {
      if (left && !right) { p.vx = -spd; p.dir = -1; }
      else if (right && !left) { p.vx = spd; p.dir = 1; }
      else p.vx = 0;
    } else p.vx = 0;

    // 跳跃手感：缓冲输入 + 土狼时间 + 可变跳跃高度
    if (jumpTap) p.jumpBuf = 6; else if (p.jumpBuf > 0) p.jumpBuf--;
    if (p.onGround) { p.coyote = 6; p.jumped = false; }
    else if (p.coyote > 0) p.coyote--;
    const jumpReady = p.jumpBuf > 0 && (p.onGround || p.coyote > 0) && !p.jumped;
    if (jumpReady) {
      p.jumpBuf = 0; p.coyote = 0; p.jumped = true;
      if (down && (p.onOneway || groundTopAt(p.x + p.w / 2) > p.y + p.h + 2)) {
        p.dropTimer = 12; p.y += 2; p.onGround = false;
      } else {
        p.vy = -BASE_JUMP * cheat.jumpMul;
        p.onGround = false;
        p.spin = 0;
        p.jumpHeld = true;
        SFX.jump();
      }
    }
    // 短按小跳：松开跳跃键时若仍在上升，则把上升速度砍一半
    const jumpDownHeld = pad.jump.some(k => keys[k]);
    if (!jumpDownHeld && p.jumpHeld && p.vy < -1.6) p.vy = -1.6;
    if (p.vy >= 0) p.jumpHeld = false;

    // 飞行模式
    if (cheat.fly) {
      p.vy = 0;
      if (up) p.vy = -Math.max(1.4, spd * 1.6);
      if (down) p.vy = Math.max(1.4, spd * 1.6);
      p.y += p.vy;
      p.x += p.vx;
      p.onGround = !up && !down;
      if (up || down) p.spin += 0.14;
    } else {
      moveEntity(p);
    }

    // 趴下判定
    if (!cheat.fly) {
      const wantProne = p.onGround && down && !left && !right;
      setProne(p, wantProne);
    }

    // 瞄准
    p.aim = computeAim(p, up, down, left, right);

    // 动画
    if (!p.onGround && !cheat.fly) p.spin += 0.26 * (p.dir || 1);
    else p.spin = 0;
    if (p.onGround && p.vx !== 0) p.anim += 0.22; else p.anim = 0;

    // 环境互动：跑动扬尘、落地扬尘
    if (p.onGround && Math.abs(p.vx) > 0.5 && state.tick % 6 === 0) addDust(p.x + p.w / 2, p.y + p.h - 1, 2);
    if (!p.wasOnGround && p.onGround && p.fellFast) addDust(p.x + p.w / 2, p.y + p.h - 1, 4);
    p.wasOnGround = p.onGround;
    if (!p.onGround) p.fellFast = p.vy > 3.2;
    else p.fellFast = false;

    // 边界
    p.x = clamp(p.x, state.camX + 2, state.camX + W - p.w - 2);
    if (p.y > 250) killPlayer(p, true);

    // 射击（自动连发开启时按住即可，关闭时需要连点）
    const firing = cheat.autoFire ? fireDown : fireTap;
    if (firing && p.cooling <= 0 && state.mode === 'play') fireWeapon(p);
  }
}

function setProne(p, v) {
  if (cheat.fly) return;
  if (p.prone === v) return;
  const oldH = p.h;
  p.h = v ? 10 : 20;
  p.y += oldH - p.h;
  p.prone = v;
  // 防止起身卡进地面
  if (!v) {
    const g = groundTopAt(p.x + p.w / 2);
    if (p.y + p.h > g && p.y + p.h - g < 12) p.y = g - p.h;
  }
}

function computeAim(p, up, down, left, right) {
  const hx = (right ? 1 : 0) - (left ? 1 : 0);
  if (up) return hx !== 0 ? { x: hx, y: -1 } : { x: 0, y: -1 };
  if (down) {
    if (!p.onGround) return hx !== 0 ? { x: hx, y: 1 } : { x: 0, y: 1 };
    if (p.prone) return { x: p.dir, y: 0 };
    return hx !== 0 ? { x: hx, y: 1 } : { x: p.dir, y: 0 };
  }
  return { x: p.dir, y: 0 };
}

/* ---------------- 玩家死亡 / 重生 ---------------- */
function killPlayer(p, fell) {
  if (!p.alive) return;
  if (!fell && (cheat.invincible || p.invuln > 0)) return;
  p.alive = false;
  p.deadTimer = 64;
  p.prone = false; p.h = 20;
  spawnExplosion(p.x + 5, p.y + 10, 14, '#ff9b4a');
  spillBlood(p.x + 5, p.y + 10);
  SFX.die();
  state.shake = 10;
  state.flash = 14;
  if (!cheat.infiniteLives) {
    p.lives--;
    if (p.lives < 0) { p.lives = 0; p.out = true; }
  }
  if (state.players.every(q => !q.alive && q.out)) gameOver();
}

function respawnPlayer(p) {
  p.alive = true;
  let rx = clamp(state.camX + W / 2, state.camX + 20, state.camX + W - 40);
  if (groundTopAt(rx) > 230) rx = state.camX + W * 0.25;
  if (groundTopAt(rx) > 230) rx = state.camX + W * 0.6;
  p.x = rx;
  p.y = state.camY - 24;
  p.vx = 0; p.vy = 0;
  p.invuln = 100;
  p.weapon = 'N';
  p.prone = false; p.h = 20;
  p.aim = { x: 1, y: 0 };
}

/* ---------------- 子弹 ---------------- */
function fireWeapon(p) {
  const wp = WEAPONS[p.weapon] || WEAPONS.N;
  const mine = state.bullets.reduce((n, b) => n + (b.owner === p ? 1 : 0), 0);
  if (mine >= 9) return;
  const ang = Math.atan2(p.aim.y, p.aim.x || 0.0001);
  const mx = p.x + p.w / 2 + (p.prone ? p.aim.x * 9 : p.aim.x * 7);
  const my = p.y + (p.prone ? 5 : 9) + (p.prone ? 0 : p.aim.y * 6);
  const n = wp.count || 1;
  for (let i = 0; i < n; i++) {
    let a = ang;
    if (n > 1) a += (i - (n - 1) / 2) * (wp.spread || 0.28);
    state.bullets.push({
      x: mx, y: my,
      vx: Math.cos(a) * wp.speed, vy: Math.sin(a) * wp.speed,
      dmg: wp.dmg || 1, owner: p, life: 120,
      pierce: !!wp.pierce, flame: !!wp.flame, ang: a,
      w: 5, h: 5, type: p.weapon, phase: 0, hitSet: null
    });
  }
  // 枪口火花
  spark(mx + p.aim.x * 2, my + p.aim.y * 2, wp.color);
  p.cooling = Math.max(2, Math.round(wp.delay / cheat.fireRate));
  SFX[p.weapon === 'L' ? 'laser' : 'shot']();
}

function updateBullets() {
  // 玩家子弹
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.x += b.vx; b.y += b.vy;
    b.life--;
    if (b.flame) {
      b.phase += 0.3;
      const sp = Math.hypot(b.vx, b.vy);
      const a = Math.atan2(b.vy, b.vx) + Math.sin(b.phase) * 0.16;
      b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
    }
    const out = b.x < state.camX - 24 || b.x > state.camX + W + 24 || b.y < -24 || b.y > H + 16;
    if (out || b.life <= 0 || pointInSolid(b.x, b.y)) {
      if (!out) spark(b.x, b.y, WEAPONS[b.type] ? WEAPONS[b.type].color : '#fff');
      state.bullets.splice(i, 1);
      continue;
    }
    let removed = false;
    // 敌人
    for (const e of state.enemies) {
      if (e.dead || !e.active) continue;
      if (b.hitSet && b.hitSet.has(e)) continue;
      if (aabb({ x: b.x - 2, y: b.y - 2, w: 4, h: 4 }, e)) {
        damageEnemy(e, cheat.oneHitKill ? 99 : b.dmg);
        if (b.pierce) { if (!b.hitSet) b.hitSet = new Set(); b.hitSet.add(e); }
        else { state.bullets.splice(i, 1); removed = true; }
        break;
      }
    }
    if (removed) continue;
    // Boss
    if (state.boss && state.boss.alive && !state.boss.dying) {
      const bs = bossHitBox();
      if (aabb({ x: b.x - 2, y: b.y - 2, w: 4, h: 4 }, bs)) {
        damageBoss(cheat.oneHitKill ? 99 : b.dmg);
        if (!b.pierce) { state.bullets.splice(i, 1); }
      }
    }
  }

  // 敌方子弹
  for (let i = state.ebullets.length - 1; i >= 0; i--) {
    const b = state.ebullets[i];
    b.x += b.vx; b.y += b.vy;
    b.life--;
    b.phase = (b.phase || 0) + 0.2;
    if (b.life <= 0 || b.x < state.camX - 30 || b.x > state.camX + W + 30 || b.y < -30 || b.y > H + 20) {
      state.ebullets.splice(i, 1);
      continue;
    }
    if (pointInSolid(b.x, b.y)) { spark(b.x, b.y, '#9be3ff'); state.ebullets.splice(i, 1); continue; }
    for (const p of state.players) {
      if (!p.alive) continue;
      if (aabb({ x: b.x - 2, y: b.y - 2, w: 5, h: 5 }, p)) {
        if (cheat.invincible || p.invuln > 0) { state.ebullets.splice(i, 1); break; }
        killPlayer(p);
        state.ebullets.splice(i, 1);
        break;
      }
    }
  }
}

/* ---------------- 敌人 ---------------- */
function spawnEnemy(type, x, y) {
  const cfg = {
    soldier: { w: 10, h: 20, hp: 1, speed: 0.55, score: 100 },
    runner: { w: 10, h: 20, hp: 1, speed: 1.35, score: 150 },
    cannon: { w: 16, h: 16, hp: 4, speed: 0, score: 300 },
    turret: { w: 14, h: 14, hp: 3, speed: 0, score: 250 },
    jumper: { w: 10, h: 20, hp: 1, speed: 0.7, score: 150 },
    flyer: { w: 14, h: 10, hp: 1, speed: 0.95, score: 200 }
  }[type] || { w: 10, h: 20, hp: 1, speed: 0.5, score: 100 };

  const e = {
    type, x, y: y == null ? groundTopAt(x) - cfg.h : y,
    w: cfg.w, h: cfg.h, vx: 0, vy: 0,
    hp: cfg.hp, hpMax: cfg.hp, speed: cfg.speed, score: cfg.score,
    dir: -1, timer: rndi(0, 60), onGround: false, active: false,
    flash: 0, muzzle: 0, dead: false, state: 'walk', baseY: 0, phase: Math.random() * 6.28,
    dropTimer: 0
  };
  if (type === 'flyer') { e.baseY = y == null ? 80 : y; e.y = e.baseY; e.active = true; }
  state.enemies.push(e);
  return e;
}

function damageEnemy(e, dmg) {
  e.hp -= dmg;
  e.flash = 4;
  if (e.hp <= 0) {
    e.dead = true;
    state.score += e.score;
    spawnExplosion(e.x + e.w / 2, e.y + e.h / 2, e.type === 'cannon' || e.type === 'turret' ? 18 : 12, '#ffb055');
    if (cheat.fx.floatText) addFloatText(e.x + e.w / 2, e.y, '+' + e.score, '#ffd75e');
    SFX.explode();
    state.shake = Math.max(state.shake, 6);
    hitStop(2);
  } else {
    SFX.hit();
    spark(e.x + e.w / 2, e.y + e.h / 2, '#fff');
    hitStop(1);
  }
}

function nearestPlayer(x, y) {
  let best = null, bd = 1e9;
  for (const p of state.players) {
    if (!p.alive) continue;
    const d = Math.abs(p.x - x) + Math.abs(p.y - (y || 0)) * 0.3;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function enemyShoot(e, tx, ty, speed, count, spread) {
  if (typeof e.muzzle === 'number') e.muzzle = 6;
  const a0 = Math.atan2(ty - (e.y + e.h / 2), tx - (e.x + e.w / 2));
  count = count || 1; spread = spread || 0;
  for (let i = 0; i < count; i++) {
    const a = a0 + (i - (count - 1) / 2) * spread;
    state.ebullets.push({
      x: e.x + e.w / 2, y: e.y + e.h / 2,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      life: 240, kind: 'ball', phase: 0
    });
  }
  SFX.eshot();
}

function updateEnemies() {
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (e.dead) { state.enemies.splice(i, 1); continue; }
    if (e.flash > 0) e.flash--;
    if (e.muzzle > 0) e.muzzle--;
    if (!e.active) {
      if (e.x < state.camX + W + 40) e.active = true;
      else continue;
    }
    if (cheat.freeze) continue;
    e.timer++;

    const target = nearestPlayer(e.x, e.y);

    switch (e.type) {
      case 'soldier': {
        if (!target) break;
        const dx = target.x - e.x;
        e.dir = dx < 0 ? -1 : 1;
        if (Math.abs(dx) > 74) e.vx = e.dir * e.speed;
        else if (Math.abs(dx) < 46) e.vx = -e.dir * e.speed * 0.5;
        else e.vx = 0;
        if (e.timer % 96 === 40 && Math.abs(dx) < 220) {
          enemyShoot(e, target.x + 5, target.y + 8, 1.75);
        }
        moveEntity(e);
        break;
      }
      case 'runner': {
        if (!target) break;
        e.dir = target.x < e.x ? -1 : 1;
        e.vx = e.dir * e.speed;
        if (e.onGround && e.hitWall) e.vy = -3.6;
        moveEntity(e);
        break;
      }
      case 'jumper': {
        if (!target) break;
        const dx = target.x - e.x;
        e.dir = dx < 0 ? -1 : 1;
        if (e.onGround) {
          e.vx = e.dir * e.speed;
          if (e.timer % 50 === 0) e.vy = -4.4;
        }
        if (e.timer % 110 === 60 && Math.abs(dx) < 200) enemyShoot(e, target.x + 5, target.y + 8, 1.7);
        moveEntity(e);
        break;
      }
      case 'cannon': {
        if (!target) break;
        if (e.timer % 110 === 30) {
          enemyShoot(e, target.x + 5, target.y + 8, 2.0, 3, 0.22);
        }
        break;
      }
      case 'turret': {
        if (!target) break;
        if (e.timer % 80 === 20 && Math.abs(target.x - e.x) < 200) {
          enemyShoot(e, target.x + 5, target.y + 8, 1.9, 1, 0);
        }
        break;
      }
      case 'flyer': {
        e.phase += 0.05;
        e.y = e.baseY + Math.sin(e.phase) * 14;
        e.x += e.dir * e.speed;
        if (e.x < state.camX - 20) e.dead = true;
        if (e.timer % 90 === 45 && target) enemyShoot(e, target.x + 5, target.y + 8, 1.8);
        break;
      }
    }

    // 碰到玩家
    for (const p of state.players) {
      if (p.alive && aabb(p, e)) {
        if (!(cheat.invincible || p.invuln > 0)) killPlayer(p);
      }
    }
    // 离屏太远移除
    if (e.x < state.camX - 120 || e.x > state.camX + W + 400) {
      if (e.type !== 'turret') state.enemies.splice(i, 1);
    }
  }

  // 持续刷兵
  if (state.mode === 'play' && !state.bossActive && !cheat.freeze) {
    state.spawnTimer--;
    if (state.spawnTimer <= 0) {
      const sx = state.camX + W + 12;
      if (groundTopAt(sx) < 230 && Math.random() < 0.85) {
        spawnEnemy(Math.random() < 0.35 ? 'runner' : 'soldier', sx);
        state.spawnTimer = rndi(110, 210);
      } else {
        state.spawnTimer = 40;
      }
    }
  }
}

/* ---------------- 道具 ---------------- */
function updateItems() {
  for (let i = state.items.length - 1; i >= 0; i--) {
    const it = state.items[i];
    it.ph += 0.07;
    it.y = it.baseY + Math.sin(it.ph) * 2;
    for (const p of state.players) {
      if (p.alive && aabb(p, it)) {
        p.weapon = it.type;
        state.score += 200;
        SFX.item();
        spawnExplosion(it.x + 6, it.y + 6, 8, WEAPONS[it.type].color);
        addFloatText(it.x + 6, it.y - 4, (WEAPONS[it.type].name || it.type) + '!', WEAPONS[it.type].color);
        state.items.splice(i, 1);
        break;
      }
    }
  }
}

/* ---------------- BOSS ---------------- */
function bossHitBox() {
  const b = state.boss;
  return { x: b.x + 6, y: b.y + 10, w: b.w - 12, h: b.h - 16 };
}

function spawnBoss() {
  const cfg = state.level.boss;
  state.boss = {
    x: cfg.x, y: cfg.y, w: cfg.w, h: cfg.h,
    hp: cfg.hp, hpMax: cfg.hp, kind: cfg.kind,
    timer: 0, alive: true, dying: 0, flash: 0, phase: 1
  };
  state.bossActive = true;
  state.bossLockX = Math.min(cfg.x - W + 96, state.level.width - W);
  state.ebullets = [];
  state.shake = Math.max(state.shake, 16);
  state.banner = { text: 'WARNING', sub: cfg.name || 'BOSS', life: 90, max: 90 };
  SFX.clear();
}

function damageBoss(dmg) {
  const b = state.boss;
  if (!b || !b.alive || b.dying) return;
  b.hp -= dmg;
  b.flash = 4;
  if (b.hp <= 0) {
    b.hp = 0;
    b.alive = false;
    b.dying = 100;
    state.score += 5000;
    SFX.explode();
    state.shake = 20;
    hitStop(6);
    state.flash = 24;
  } else {
    SFX.hit();
    spark(b.x + b.w / 2 + rnd(-18, 18), b.y + b.h / 2 + rnd(-24, 24), '#fff');
    hitStop(1);
  }
}

function updateBoss() {
  const b = state.boss;
  if (!b) return;
  if (b.flash > 0) b.flash--;

  if (b.dying > 0) {
    b.dying--;
    if (b.dying % 6 === 0) {
      spawnExplosion(b.x + rnd(6, b.w - 6), b.y + rnd(6, b.h - 6), 14, '#ffcf6b');
      state.shake = 12;
      SFX.explode();
    }
    if (b.dying <= 0) {
      for (let k = 0; k < 8; k++) spawnExplosion(b.x + rnd(0, b.w), b.y + rnd(0, b.h), 20, '#fff0a8');
      state.bossActive = false;
      levelClear();
    }
    return;
  }
  if (!b.alive) return;
  if (cheat.freeze) return;

  b.timer++;
  const ratio = b.hp / b.hpMax;
  b.phase = ratio > 0.6 ? 1 : ratio > 0.3 ? 2 : 3;

  const target = nearestPlayer(b.x, b.y);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;

  const interval = b.phase === 1 ? 92 : b.phase === 2 ? 66 : 44;
  if (b.timer % interval === 0 && target) {
    if (b.kind === 'fortress') {
      enemyShoot({ x: cx - 8, y: cy - 8, w: 16, h: 16 }, target.x + 5, target.y + 8, 1.9, b.phase + 1, 0.3);
    } else if (b.kind === 'mech') {
      const n = b.phase + 2;
      for (let i = 0; i < n; i++) {
        const a = Math.PI * 0.5 + (i - (n - 1) / 2) * 0.26;
        state.ebullets.push({
          x: cx, y: cy, vx: Math.cos(a) * 2.1, vy: Math.sin(a) * 2.1,
          life: 300, kind: 'ball', phase: 0
        });
      }
      SFX.eshot();
    } else {
      // alien：环形弹幕
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + b.timer * 0.02;
        state.ebullets.push({
          x: cx, y: cy, vx: Math.cos(a) * 1.7, vy: Math.sin(a) * 1.7,
          life: 300, kind: 'orb', phase: 0
        });
      }
      SFX.eshot();
    }
  }
  // 近身伤害
  for (const p of state.players) {
    if (p.alive && aabb(p, bossHitBox()) && !(cheat.invincible || p.invuln > 0)) killPlayer(p);
  }
}

function checkBossTrigger() {
  if (state.bossActive || !state.level.boss) return;
  if (state.players.some(p => p.alive && p.x > state.level.boss.x - 230)) spawnBoss();
}

/* ---------------- 粒子 ---------------- */
function addFloatText(x, y, text, color) {
  state.floatTexts.push({ x, y, vy: -0.7, life: 38, max: 38, text: text || '', color: color || '#fff' });
}
function spawnExplosion(x, y, n, color) {
  if (cheat.fx.bigBoom) n = Math.round(n * 2) + 3;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = rnd(0.4, 2.6);
    state.parts.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.4,
      life: rndi(14, 34), max: 34, color: color || '#ffb055', size: rnd(1, 2.6), g: 0.06
    });
  }
  // 爆炸核心光晕（径向闪光）
  state.parts.push({ x, y, vx: 0, vy: 0, life: 10, max: 10, color: '#fff6d8', size: 10, g: 0, glow: true });
}
function addDust(x, y, n) {
  for (let i = 0; i < (n || 3); i++) {
    state.parts.push({
      x: x + rnd(-3, 3), y: y, vx: rnd(-0.5, 0.5), vy: rnd(-0.5, -0.1),
      life: rndi(10, 20), max: 20, color: '#c9b18a', size: rnd(1, 2), g: 0.01, dust: true
    });
  }
}
function hitStop(frames) {
  if (cheat.fx.bigBoom) frames *= 2;
  state.hitStop = Math.max(state.hitStop || 0, frames || 3);
}
function spark(x, y, color) {
  for (let i = 0; i < 4; i++) {
    const a = Math.random() * Math.PI * 2, s = rnd(0.5, 1.8);
    state.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rndi(6, 12), max: 12, color, size: 1, g: 0.02 });
  }
}
function spillBlood(x, y) {
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI / 2 + rnd(-1.2, 1.2), s = rnd(0.8, 2.6);
    state.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rndi(16, 40), max: 40, color: '#d33', size: rnd(1, 2), g: 0.14 });
  }
}
function updateParticles() {
  for (let i = state.parts.length - 1; i >= 0; i--) {
    const p = state.parts[i];
    p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.99;
    p.life--;
    if (p.life <= 0) state.parts.splice(i, 1);
  }
}

/* ---------------- 摄像机 ---------------- */
function updateCamera() {
  if (state.bossActive) {
    state.camX += (state.bossLockX - state.camX) * 0.1;
  } else {
    let sx = 0, n = 0;
    for (const p of state.players) if (p.alive) { sx += p.x; n++; }
    if (n === 0) for (const p of state.players) { sx += p.x; n++; }
    const target = (n ? sx / n : state.camX + W / 2) - W / 2 + 12;
    state.camX += (target - state.camX) * 0.35;
  }
  state.camX = clamp(state.camX, 0, Math.max(0, state.level.width - W));
}

/* ---------------- 过关 / 结束 ---------------- */
function levelClear() {
  state.mode = 'clear';
  state.clearTimer = 150;
  SFX.clear();
}
function nextLevel() {
  if (state.levelIndex >= LEVELS.length - 1) {
    state.mode = 'win';
    showOverlay(`
      <div class="ov-title" style="font-size:26px">ALL CLEAR</div>
      <div class="ov-sub">你摧毁了全部要塞</div>
      <div class="ov-big">SCORE ${state.score}</div>
      <button id="btnStart">再来一次</button>
    `);
    bindStart();
  } else {
    hideOverlay();
    loadLevel(state.levelIndex + 1, true);
  }
}
function gameOver() {
  state.mode = 'over';
  showOverlay(`
    <div class="ov-title" style="font-size:26px">GAME OVER</div>
    <div class="ov-sub">两名战士都倒下了</div>
    <div class="ov-big">SCORE ${state.score}</div>
    <button id="btnStart">重新开始</button>
  `);
  bindStart();
}

/* ---------------- 绘制：背景 ---------------- */
function drawBackground() {
  const theme = state.level.theme;
  const cam = state.camX;

  if (theme === 'jungle') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b2233'); g.addColorStop(0.45, '#123f4a'); g.addColorStop(0.8, '#1d5c4f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 月亮
    ctx.fillStyle = '#cfe8d8'; ctx.beginPath(); ctx.arc(268, 40, 12, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#0b2233'; ctx.beginPath(); ctx.arc(262, 36, 11, 0, 6.3); ctx.fill();
    // 远山
    const off1 = cam * 0.18;
    ctx.fillStyle = '#0e2c38';
    drawRidge(off1, 128, 46, 0.9);
    // 中景树林
    const off2 = cam * 0.38;
    ctx.fillStyle = '#0a2029';
    for (let i = 0; i < 26; i++) {
      const bx = i * 64 - (off2 % 64) - 64;
      const hh = 70 + hash(i) * 46;
      ctx.beginPath();
      ctx.moveTo(bx, 196); ctx.lineTo(bx + 16, 196 - hh); ctx.lineTo(bx + 32, 196);
      ctx.closePath(); ctx.fill();
    }
    // 近景藤蔓
    ctx.fillStyle = '#082028';
  } else if (theme === 'base') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a0e1c'); g.addColorStop(1, '#161d33');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const off = cam * 0.4;
    // 金属墙板
    ctx.fillStyle = '#141a2c';
    ctx.fillRect(0, 0, W, 192);
    for (let i = 0; i < 18; i++) {
      const bx = i * 48 - (off % 48) - 48;
      ctx.fillStyle = i % 2 ? '#1a2238' : '#161d31';
      ctx.fillRect(bx, 0, 46, 192);
      ctx.fillStyle = '#0d1222';
      ctx.fillRect(bx + 46, 0, 2, 192);
      // 管道
      ctx.fillStyle = '#232c46';
      ctx.fillRect(bx + 8, 20, 6, 172);
      ctx.fillStyle = '#2e3a5a';
      for (let y = 30; y < 190; y += 28) ctx.fillRect(bx + 6, y, 10, 3);
    }
    // 警示灯
    const lz = cam * 0.4;
    for (let i = 0; i < 8; i++) {
      const bx = i * 96 - (lz % 96) - 96;
      const on = Math.sin(state.tick * 0.06 + i) > 0.4;
      ctx.fillStyle = on ? '#ff5a4a' : '#5a2220';
      ctx.fillRect(bx + 60, 26, 5, 5);
    }
    // 顶部横梁
    ctx.fillStyle = '#1c2438'; ctx.fillRect(0, 0, W, 10);
    ctx.fillStyle = '#2a3450'; ctx.fillRect(0, 10, W, 2);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#12061c'); g.addColorStop(0.55, '#2a1038'); g.addColorStop(1, '#3d1240');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 星点
    for (let i = 0; i < 60; i++) {
      const sx = (hash(i) * 900 - cam * 0.1) % 340;
      const sy = hash(i + 99) * 150;
      const tw = Math.sin(state.tick * 0.05 + i) > 0 ? 1 : 0.5;
      ctx.fillStyle = `rgba(200,180,255,${0.3 + tw * 0.5})`;
      ctx.fillRect(((sx % 340) + 340) % 340, sy, 1, 1);
    }
    // 巨型骨架轮廓
    ctx.fillStyle = '#1d0a26';
    for (let i = 0; i < 10; i++) {
      const bx = i * 140 - (cam * 0.3 % 140) - 140;
      ctx.fillRect(bx, 100, 26, 96);
      ctx.fillRect(bx - 18, 76, 62, 14);
    }
    // 血月
    ctx.fillStyle = '#8a1f3a'; ctx.beginPath(); ctx.arc(250, 48, 22, 0, 6.3); ctx.fill();
    ctx.fillStyle = 'rgba(255,90,110,.18)'; ctx.beginPath(); ctx.arc(250, 48, 32, 0, 6.3); ctx.fill();
  }
}

function drawRidge(off, baseY, amp, k) {
  ctx.beginPath();
  ctx.moveTo(-20, 200);
  for (let x = -20; x <= W + 20; x += 16) {
    const wx = x + off;
    const y = baseY - Math.abs(Math.sin((wx) * 0.011)) * amp - Math.sin(wx * 0.031) * 8;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W + 20, 200);
  ctx.closePath();
  ctx.fill();
}

/* ---------------- 绘制：地形 ---------------- */
function drawTerrain() {
  const cam = Math.round(state.camX);
  const theme = state.level.theme;

  for (const s of state.level.solids) {
    if (s.x + s.w < cam - 20 || s.x > cam + W + 20) continue;
    const x = s.x - cam, y = s.y;
    if (theme === 'jungle') {
      ctx.fillStyle = '#3a2618'; ctx.fillRect(x, y, s.w, s.h);
      ctx.fillStyle = '#5a3b23'; ctx.fillRect(x, y, s.w, 4);
      ctx.fillStyle = '#2f8a44'; ctx.fillRect(x, y, s.w, 3);
      ctx.fillStyle = '#3fae55';
      for (let i = 0; i < s.w; i += 6) {
        const hh = 2 + Math.round(hash(i + s.x) * 3);
        ctx.fillRect(x + i, y - hh, 4, hh);
      }
      ctx.fillStyle = '#241608';
      for (let i = 8; i < s.w; i += 22) ctx.fillRect(x + i, y + 10 + (i % 7), 3, 2);
    } else if (theme === 'base') {
      ctx.fillStyle = '#2b3350'; ctx.fillRect(x, y, s.w, s.h);
      ctx.fillStyle = '#3c476c'; ctx.fillRect(x, y, s.w, 4);
      ctx.fillStyle = '#1a2138'; ctx.fillRect(x, y + s.h - 3, s.w, 3);
      for (let i = 0; i < s.w; i += 16) {
        ctx.fillStyle = '#343f60'; ctx.fillRect(x + i, y + 6, 13, s.h - 12);
        ctx.fillStyle = '#20283f'; ctx.fillRect(x + i + 13, y + 6, 3, s.h - 12);
        ctx.fillStyle = '#4c5a86'; ctx.fillRect(x + i + 3, y + 9, 2, 2);
      }
    } else {
      ctx.fillStyle = '#2a1436'; ctx.fillRect(x, y, s.w, s.h);
      ctx.fillStyle = '#4a2258'; ctx.fillRect(x, y, s.w, 4);
      ctx.fillStyle = '#120620'; ctx.fillRect(x, y + s.h - 3, s.w, 3);
      for (let i = 0; i < s.w; i += 14) {
        ctx.fillStyle = '#381a48'; ctx.fillRect(x + i, y + 5, 11, s.h - 10);
        ctx.fillStyle = '#7a3c8f'; ctx.fillRect(x + i + 2, y + 7, 2, 2);
      }
    }
  }

  // 单向平台
  for (const s of state.level.oneways) {
    if (s.x + s.w < cam - 20 || s.x > cam + W + 20) continue;
    const x = s.x - cam, y = s.y;
    if (theme === 'jungle') {
      ctx.fillStyle = '#5a3b23'; ctx.fillRect(x, y, s.w, s.h);
      ctx.fillStyle = '#7a5330'; ctx.fillRect(x, y, s.w, 2);
      ctx.fillStyle = '#2f8a44';
      for (let i = 2; i < s.w; i += 7) ctx.fillRect(x + i, y - 2, 4, 2);
    } else if (theme === 'base') {
      ctx.fillStyle = '#46527c'; ctx.fillRect(x, y, s.w, s.h);
      ctx.fillStyle = '#6a7aa8'; ctx.fillRect(x, y, s.w, 2);
      ctx.fillStyle = '#222a44';
      for (let i = 4; i < s.w; i += 10) ctx.fillRect(x + i, y + 2, 5, 2);
    } else {
      ctx.fillStyle = '#4a2258'; ctx.fillRect(x, y, s.w, s.h);
      ctx.fillStyle = '#8a4aa0'; ctx.fillRect(x, y, s.w, 2);
    }
  }
}

/* ---------------- 绘制：玩家 ---------------- */
function drawPlayer(p) {
  if (!p.alive) return;
  if (p.invuln > 0 && (state.tick >> 2) % 2 === 0) return;

  const sx = Math.round(p.x - state.camX);
  const sy = Math.round(p.y - state.camY);
  const C = p.colors;
  const INK = '#14101d';           // 像素描边色
  const mw = p.prone ? 16 : 10;

  ctx.save();
  if (p.dir < 0) { ctx.translate(sx + mw, sy); ctx.scale(-1, 1); }
  else { ctx.translate(sx, sy); }

  if (p.prone) {
    // 趴姿 16x10
    // 腿
    ctx.fillStyle = INK; ctx.fillRect(2, 5, 6, 1); ctx.fillRect(2, 9, 6, 1);
    ctx.fillStyle = C.pants; ctx.fillRect(2, 6, 6, 3);
    ctx.fillStyle = C.boot; ctx.fillRect(0, 7, 3, 3);
    ctx.fillStyle = INK; ctx.fillRect(0, 7, 1, 3);
    // 躯干
    ctx.fillStyle = INK; ctx.fillRect(7, 3, 7, 7);
    ctx.fillStyle = C.vest; ctx.fillRect(8, 4, 5, 5);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(8, 4, 1, 5);
    // 头
    ctx.fillStyle = INK; ctx.fillRect(12, 1, 6, 6);
    ctx.fillStyle = C.skin; ctx.fillRect(13, 2, 4, 4);
    ctx.fillStyle = C.band; ctx.fillRect(12, 1, 6, 2);
    ctx.fillStyle = C.hair; ctx.fillRect(12, 2, 1, 3);
    ctx.fillStyle = '#151515'; ctx.fillRect(15, 4, 1, 1);
    // 枪（随 aim 上下微调）
    let ga = 0;
    if (p.aim.y < 0) ga = -0.85; else if (p.aim.y > 0) ga = 0.85;
    ctx.save(); ctx.translate(15, 5); ctx.rotate(ga);
    ctx.fillStyle = INK; ctx.fillRect(0, -2, 11, 4);
    ctx.fillStyle = C.gun; ctx.fillRect(0, -1, 10, 2);
    ctx.fillStyle = '#8a94ad'; ctx.fillRect(1, -2, 3, 4);
    ctx.fillStyle = '#ffe08a'; ctx.fillRect(10, -1, 1, 2);
    ctx.restore();
  } else {
    // 跳跃翻滚
    if (!p.onGround && p.spin) { ctx.translate(5, 10); ctx.rotate(p.spin); ctx.translate(-5, -10); }
    const running = p.onGround && p.vx !== 0;
    const f = running ? (Math.floor(p.anim) % 4) : 0;
    // 腿
    ctx.fillStyle = C.pants;
    if (running) {
      const L = [
        [[2, 14, 3, 6], [5, 14, 3, 6]],
        [[1, 14, 3, 6], [6, 14, 3, 5]],
        [[3, 14, 3, 5], [4, 14, 3, 6]],
        [[2, 14, 3, 5], [5, 14, 3, 6]]
      ][f];
      ctx.fillRect(L[0][0], L[0][1], L[0][2], L[0][3]);
      ctx.fillRect(L[1][0], L[1][1], L[1][2], L[1][3]);
    } else if (!p.onGround) {
      ctx.fillRect(2, 13, 3, 5); ctx.fillRect(5, 15, 3, 4);   // 蜷腿
    } else {
      ctx.fillRect(2, 14, 3, 6); ctx.fillRect(5, 14, 3, 6);
    }
    ctx.fillStyle = C.boot; ctx.fillRect(1, 19, 4, 2); ctx.fillRect(5, 19, 4, 2);
    ctx.fillStyle = INK; ctx.fillRect(1, 20, 4, 1); ctx.fillRect(5, 20, 4, 1);
    // 躯干（带描边 + 高光）
    ctx.fillStyle = INK; ctx.fillRect(2, 7, 6, 7);
    ctx.fillStyle = C.vest; ctx.fillRect(2, 7, 5, 7);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(2, 7, 1, 7);
    ctx.fillStyle = C.pants; ctx.fillRect(2, 13, 6, 3);
    // 头
    ctx.fillStyle = INK; ctx.fillRect(3, 0, 6, 7);
    ctx.fillStyle = C.skin; ctx.fillRect(3, 1, 5, 6);
    ctx.fillStyle = C.band; ctx.fillRect(3, 1, 5, 2);
    ctx.fillStyle = C.band; ctx.fillRect(1, 2, 3, 1);
    ctx.fillStyle = C.hair; ctx.fillRect(2, 3, 2, 4);
    ctx.fillStyle = '#151515'; ctx.fillRect(6, 4, 1, 2);
    // 手臂 + 枪
    const ax = p.aim.x * p.dir;
    const ang = Math.atan2(p.aim.y, ax === 0 ? 0.0001 : ax);
    ctx.save(); ctx.translate(6, 9); ctx.rotate(ang);
    ctx.fillStyle = C.skin; ctx.fillRect(0, -1, 5, 2);
    ctx.fillStyle = INK; ctx.fillRect(4, -2, 9, 4);
    ctx.fillStyle = C.gun; ctx.fillRect(4, -1, 8, 2);
    ctx.fillStyle = '#8a94ad'; ctx.fillRect(4, -2, 3, 4);
    ctx.fillStyle = '#ffe08a'; ctx.fillRect(12, -1, 1, 2);
    ctx.restore();
  }
  ctx.restore();

  // 无敌护盾光圈
  if (p.invuln > 0 && (state.tick >> 1) % 2 === 0) {
    ctx.strokeStyle = 'rgba(140,200,255,.65)';
    ctx.strokeRect(sx - 2, sy - 2, p.w + 4, p.h + 4);
    ctx.strokeStyle = 'rgba(140,200,255,.22)';
    ctx.strokeRect(sx - 3, sy - 3, p.w + 6, p.h + 6);
  }
  // 常驻光环特效
  if (cheat.fx.aura && p.alive) {
    const pulse = 0.5 + Math.sin(state.tick * 0.18) * 0.5;
    ctx.save();
    ctx.globalAlpha = 0.35 + pulse * 0.25;
    ctx.fillStyle = p.colors.band;
    ctx.beginPath();
    ctx.ellipse(sx + p.w / 2, sy + p.h - 1, 9 + pulse * 2, 3, 0, 0, 6.3);
    ctx.fill();
    ctx.globalAlpha = 0.18;
    ctx.fillRect(sx - 2, sy - 2, p.w + 4, p.h + 4);
    ctx.restore();
  }
  // 自定义头顶徽章
  drawBadge(p, sx, sy);
}

/* ---------------- 绘制：敌人 ---------------- */
function drawEnemy(e) {
  const x = Math.round(e.x - state.camX), y = Math.round(e.y - state.camY);
  const f = e.flash > 0;
  const mz = e.muzzle > 0;
  const INK = '#14101d';
  ctx.save();
  ctx.translate(x, y);
  if (e.dir < 0) { ctx.translate(e.w, 0); ctx.scale(-1, 1); }

  if (e.type === 'soldier' || e.type === 'runner' || e.type === 'jumper') {
    const body = f ? '#fff' : (e.type === 'runner' ? '#c8603a' : e.type === 'jumper' ? '#9a6cd0' : '#c84a3e');
    const leg = f ? '#fff' : (e.type === 'runner' ? '#5a2a18' : '#3a2430');
    const helm = f ? '#fff' : (e.type === 'runner' ? '#3a1a10' : '#1f2740');
    const run = e.vx !== 0 ? (Math.floor(e.timer / 5) % 4) : 0;
    // 腿（4 帧）
    ctx.fillStyle = leg;
    if (run === 0) { ctx.fillRect(2, 14, 3, 6); ctx.fillRect(5, 14, 3, 6); }
    else if (run === 1) { ctx.fillRect(1, 14, 3, 6); ctx.fillRect(6, 14, 3, 5); }
    else if (run === 2) { ctx.fillRect(3, 14, 3, 5); ctx.fillRect(4, 14, 3, 6); }
    else { ctx.fillRect(2, 14, 3, 5); ctx.fillRect(5, 14, 3, 6); }
    ctx.fillStyle = '#1a0f18'; ctx.fillRect(1, 19, 4, 2); ctx.fillRect(5, 19, 4, 2);
    // 躯干（描边 + 阴影）
    ctx.fillStyle = INK; ctx.fillRect(2, 7, 6, 7);
    ctx.fillStyle = body; ctx.fillRect(2, 7, 5, 7);
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(2, 7, 1, 7);
    // 头 + 头盔
    ctx.fillStyle = INK; ctx.fillRect(3, 0, 6, 7);
    ctx.fillStyle = f ? '#fff' : '#f2b98d'; ctx.fillRect(3, 3, 5, 4);
    ctx.fillStyle = helm; ctx.fillRect(3, 1, 5, 3);
    ctx.fillStyle = INK; ctx.fillRect(3, 0, 6, 1);
    ctx.fillStyle = '#151515'; ctx.fillRect(6, 4, 1, 1);
    // 枪
    ctx.fillStyle = INK; ctx.fillRect(7, 9, 8, 3);
    ctx.fillStyle = f ? '#fff' : '#aab4c8'; ctx.fillRect(7, 9, 7, 2);
    if (mz) {
      ctx.fillStyle = '#ffe08a'; ctx.fillRect(14, 8, 3, 4);
      ctx.fillStyle = '#fff'; ctx.fillRect(15, 9, 1, 2);
    }
  } else if (e.type === 'cannon') {
    ctx.fillStyle = INK; ctx.fillRect(0, 4, 16, 12);
    ctx.fillStyle = f ? '#fff' : '#5a4050'; ctx.fillRect(0, 4, 16, 12);
    ctx.fillStyle = f ? '#fff' : '#33405c'; ctx.fillRect(2, 4, 12, 5);
    ctx.fillStyle = f ? '#fff' : '#c04040'; ctx.fillRect(4, 2, 8, 5);
    ctx.fillStyle = '#1a1020'; ctx.fillRect(6, 4, 4, 3);
    ctx.fillStyle = f ? '#fff' : '#7a6a58'; ctx.fillRect(0, 14, 16, 2);
    // 炮管指向玩家
    const tgt = nearestPlayer(e.x, e.y);
    if (tgt) {
      const ca = Math.atan2(tgt.y + 8 - (e.y + 6), tgt.x + 5 - (e.x + 8));
      ctx.save(); ctx.translate(8, 6); ctx.rotate(ca);
      ctx.fillStyle = INK; ctx.fillRect(0, -2, 10, 4);
      ctx.fillStyle = f ? '#fff' : '#8a94ad'; ctx.fillRect(0, -1, 9, 2);
      ctx.fillStyle = '#ffe08a'; ctx.fillRect(9, -1, 1, 2);
      ctx.restore();
    }
  } else if (e.type === 'turret') {
    ctx.fillStyle = INK; ctx.fillRect(0, 2, 14, 12);
    ctx.fillStyle = f ? '#fff' : '#3a4460'; ctx.fillRect(0, 2, 14, 12);
    ctx.fillStyle = f ? '#fff' : '#5a6a96'; ctx.fillRect(2, 2, 10, 5);
    ctx.fillStyle = f ? '#fff' : '#ff6a4a'; ctx.fillRect(5, 3, 4, 4);
    ctx.fillStyle = '#101828'; ctx.fillRect(11, 5, 4, 4);
    ctx.fillStyle = INK; ctx.fillRect(0, 13, 14, 1);
    if (mz) { ctx.fillStyle = '#ffe08a'; ctx.fillRect(15, 5, 2, 4); }
  } else if (e.type === 'flyer') {
    const bob = Math.sin(e.phase) * 1;
    ctx.fillStyle = INK; ctx.fillRect(1, 2 + bob, 12, 6);
    ctx.fillStyle = f ? '#fff' : '#57628a'; ctx.fillRect(1, 2 + bob, 12, 6);
    ctx.fillStyle = f ? '#fff' : '#ff8a4a'; ctx.fillRect(4, 3 + bob, 6, 3);
    ctx.fillStyle = '#9fd8ff'; ctx.fillRect(0, 1 + bob, 3, 3); ctx.fillRect(11, 1 + bob, 3, 3);
    ctx.fillStyle = INK; ctx.fillRect(1, 2 + bob, 12, 1);
  }
  ctx.restore();

  // 精英血条
  if ((e.type === 'cannon' || e.type === 'turret') && e.hp < e.hpMax) {
    ctx.fillStyle = '#000'; ctx.fillRect(x - 1, y - 6, e.w + 2, 4);
    ctx.fillStyle = '#5a1020'; ctx.fillRect(x, y - 5, e.w, 2);
    ctx.fillStyle = '#ff6a4a'; ctx.fillRect(x, y - 5, e.w * (e.hp / e.hpMax), 2);
  }
}

/* ---------------- 绘制：Boss ---------------- */
function drawBoss() {
  const b = state.boss;
  if (!b) return;
  const x = Math.round(b.x - state.camX), y = Math.round(b.y);
  const f = b.flash > 0;
  const pulse = 0.6 + Math.sin(state.tick * 0.12) * 0.4;

  ctx.save();
  if (b.kind === 'fortress') {
    ctx.fillStyle = f ? '#fff' : '#2b3350'; ctx.fillRect(x, y, b.w, b.h);
    ctx.fillStyle = f ? '#fff' : '#3c476c'; ctx.fillRect(x + 4, y + 4, b.w - 8, b.h - 8);
    ctx.fillStyle = f ? '#fff' : '#1a2138';
    for (let i = 0; i < 4; i++) ctx.fillRect(x + 6, y + 12 + i * 18, b.w - 12, 3);
    // 核心
    ctx.fillStyle = `rgba(255,${90 + pulse * 80},80,${0.5 + pulse * 0.5})`;
    ctx.beginPath(); ctx.arc(x + b.w / 2, y + b.h / 2, 11 + pulse * 3, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath(); ctx.arc(x + b.w / 2, y + b.h / 2, 5, 0, 6.3); ctx.fill();
    // 炮口
    ctx.fillStyle = f ? '#fff' : '#121828';
    ctx.fillRect(x + 4, y + 8, 12, 12);
    ctx.fillRect(x + b.w - 16, y + 8, 12, 12);
    ctx.fillRect(x + b.w / 2 - 6, y + b.h - 18, 12, 12);
  } else if (b.kind === 'mech') {
    ctx.fillStyle = f ? '#fff' : '#303a5a'; ctx.fillRect(x + 6, y, b.w - 12, b.h);
    ctx.fillStyle = f ? '#fff' : '#46527c'; ctx.fillRect(x + 12, y + 8, b.w - 24, b.h - 20);
    // 双臂
    ctx.fillStyle = f ? '#fff' : '#222a44';
    ctx.fillRect(x, y + 26, 10, 40);
    ctx.fillRect(x + b.w - 10, y + 26, 10, 40);
    // 眼
    ctx.fillStyle = `rgba(120,220,255,${0.5 + pulse * 0.5})`;
    ctx.fillRect(x + b.w / 2 - 14, y + 16, 10, 6);
    ctx.fillRect(x + b.w / 2 + 4, y + 16, 10, 6);
    // 核心
    ctx.fillStyle = `rgba(255,120,60,${0.5 + pulse * 0.5})`;
    ctx.beginPath(); ctx.arc(x + b.w / 2, y + b.h * 0.62, 12 + pulse * 2, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(x + b.w / 2, y + b.h * 0.62, 5, 0, 6.3); ctx.fill();
  } else {
    // 外星核心
    ctx.fillStyle = f ? '#fff' : '#3a1446';
    ctx.beginPath(); ctx.ellipse(x + b.w / 2, y + b.h / 2, b.w / 2, b.h / 2, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = f ? '#fff' : '#5a2268';
    ctx.beginPath(); ctx.ellipse(x + b.w / 2, y + b.h / 2, b.w / 2 - 7, b.h / 2 - 9, 0, 0, 6.3); ctx.fill();
    // 触须
    ctx.strokeStyle = f ? '#fff' : '#8a3aa0'; ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + state.tick * 0.02;
      ctx.beginPath();
      ctx.moveTo(x + b.w / 2, y + b.h / 2);
      ctx.lineTo(x + b.w / 2 + Math.cos(a) * (b.w / 2 + 12), y + b.h / 2 + Math.sin(a) * (b.h / 2 + 10));
      ctx.stroke();
    }
    ctx.lineWidth = 1;
    // 眼
    ctx.fillStyle = `rgba(255,70,120,${0.55 + pulse * 0.45})`;
    ctx.beginPath(); ctx.arc(x + b.w / 2, y + b.h / 2, 14 + pulse * 3, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#ffe8ff';
    ctx.beginPath(); ctx.arc(x + b.w / 2, y + b.h / 2, 5, 0, 6.3); ctx.fill();
  }
  ctx.restore();
}

/* ---------------- 绘制：子弹 ---------------- */
function drawBullets() {
  const F = cheat.fx;
  if (F.neon) ctx.shadowBlur = 6;
  for (const b of state.bullets) {
    const x = Math.round(b.x - state.camX), y = Math.round(b.y);
    const col = (WEAPONS[b.type] || WEAPONS.N).color;
    // 拖尾
    if (F.trail) {
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const tx = b.vx / sp, ty = b.vy / sp;
      const tl = b.type === 'L' ? 14 : 9;
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(ty, tx));
      ctx.fillStyle = col;
      ctx.fillRect(-tl, b.type === 'S' ? -2 : -1, tl, b.type === 'S' ? 4 : 2);
      ctx.restore();
    }
    if (F.neon) ctx.shadowColor = col;
    ctx.fillStyle = col;
    if (b.type === 'L') {
      ctx.fillRect(x - 6, y - 1, 12, 2);
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 4, y, 8, 1);
    } else if (b.type === 'F') {
      ctx.beginPath(); ctx.arc(x, y, 3, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#ffe08a'; ctx.fillRect(x - 1, y - 1, 2, 2);
    } else if (b.type === 'S') {
      ctx.fillRect(x - 2, y - 2, 4, 4);
    } else {
      ctx.fillRect(x - 2, y - 1, 5, 2);
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, y - 1, 2, 1);
    }
  }
  for (const b of state.ebullets) {
    const x = Math.round(b.x - state.camX), y = Math.round(b.y);
    if (F.neon) ctx.shadowColor = b.kind === 'orb' ? '#ff5aa0' : '#9be3ff';
    if (b.kind === 'orb') {
      ctx.fillStyle = '#ff5aa0'; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#ffd0e0'; ctx.fillRect(x - 1, y - 1, 2, 2);
    } else {
      ctx.fillStyle = '#9be3ff'; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, y - 1, 1, 1);
    }
  }
  ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
}

/* ---------------- 绘制：道具 ---------------- */
function drawItems() {
  for (const it of state.items) {
    const x = Math.round(it.x - state.camX), y = Math.round(it.y);
    const wp = WEAPONS[it.type];
    const glow = 0.5 + Math.sin(state.tick * 0.12) * 0.5;
    // 外层光晕（圆形）
    const g = ctx.createRadialGradient(x + 6, y + 6, 0, x + 6, y + 6, 12);
    g.addColorStop(0, `rgba(255,255,255,${0.5 + glow * 0.3})`);
    g.addColorStop(0.5, `${wp.color}${Math.round(glow * 80).toString(16).padStart(2, '0')}`);
    g.addColorStop(1, `${wp.color}00`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x + 6, y + 6, 12, 0, 6.3); ctx.fill();
    // 胶囊本体
    ctx.fillStyle = wp.color;
    ctx.fillRect(x, y, 12, 12);
    ctx.fillStyle = '#1a1020';
    ctx.fillRect(x + 2, y + 2, 8, 8);
    ctx.fillStyle = wp.color;
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(it.type, x + 6, y + 7);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
}

/* ---------------- 绘制：粒子 ---------------- */
function drawParticles() {
  for (const p of state.parts) {
    const a = clamp(p.life / p.max, 0, 1);
    const sx = p.x - state.camX;
    if (p.glow) {
      // 径向光晕：中心亮、边缘渐隐
      const r = p.size * (1 + (1 - a) * 2);
      const g = ctx.createRadialGradient(sx, p.y, 0, sx, p.y, r);
      g.addColorStop(0, `rgba(255,250,220,${0.9 * a})`);
      g.addColorStop(0.5, `rgba(255,180,80,${0.5 * a})`);
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, p.y, r, 0, 6.3); ctx.fill();
      continue;
    }
    if (p.dust) ctx.globalAlpha = a * 0.45;
    else ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    const s = Math.max(1, p.size * a);
    ctx.fillRect(Math.round(sx), Math.round(p.y), Math.ceil(s), Math.ceil(s));
  }
  ctx.globalAlpha = 1;
}

function drawFloatTexts() {
  if (!state.floatTexts.length) return;
  ctx.save();
  ctx.font = 'bold 8px "Courier New",monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const t of state.floatTexts) {
    const a = clamp(t.life / t.max, 0, 1);
    ctx.globalAlpha = a;
    const x = Math.round(t.x - state.camX), y = Math.round(t.y);
    ctx.fillStyle = '#0a0a14';
    ctx.fillText(t.text, x + 1, y + 1);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, x, y);
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.restore();
}
function updateFloatTexts() {
  for (let i = state.floatTexts.length - 1; i >= 0; i--) {
    const t = state.floatTexts[i];
    t.y += t.vy; t.vy *= 0.96; t.life--;
    if (t.life <= 0) state.floatTexts.splice(i, 1);
  }
}

/* ---------------- 绘制：自定义像素图 ---------------- */
function drawPixelArt(art, x, y, cell, mirror) {
  ctx.save();
  if (mirror) { ctx.translate(x + 12 * cell, y); ctx.scale(-1, 1); } else ctx.translate(x, y);
  for (let py = 0; py < 12; py++) {
    for (let px = 0; px < 12; px++) {
      const c = art[py * 12 + px];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(Math.round(px * cell), Math.round(py * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }
  ctx.restore();
}
function drawBadge(p, sx, sy) {
  const art = customArt[p.id];
  if (!art) return;
  const size = 10, cell = size / 12;
  const bx = sx + p.w / 2 - size / 2;
  const by = sy - size - 2;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(Math.round(bx) - 1, Math.round(by) - 1, size + 2, size + 2);
  drawPixelArt(art, bx, by, cell, false);
}
function drawCustomFace(x, y, art, mirror) {
  drawPixelArt(art, x, y, 1, mirror);
}

/* ---------------- 绘制：HUD 小头像 ---------------- */
function drawMiniFace(x, y, C, mirror) {
  ctx.save();
  if (mirror) { ctx.translate(x + 9, y); ctx.scale(-1, 1); } else ctx.translate(x, y);
  ctx.fillStyle = '#14101d'; ctx.fillRect(2, 0, 6, 7);
  ctx.fillStyle = C.skin; ctx.fillRect(2, 1, 5, 6);
  ctx.fillStyle = C.band; ctx.fillRect(2, 1, 5, 2);
  ctx.fillStyle = '#151515'; ctx.fillRect(5, 4, 1, 1);
  ctx.fillStyle = C.vest; ctx.fillRect(1, 7, 8, 5);
  ctx.fillStyle = '#14101d'; ctx.fillRect(1, 7, 8, 1);
  ctx.restore();
}

/* ---------------- 绘制：HUD ---------------- */
function drawHUD() {
  // 顶栏
  ctx.fillStyle = 'rgba(4,8,18,.82)'; ctx.fillRect(0, 0, W, 16);
  ctx.fillStyle = '#4b6ef5'; ctx.fillRect(0, 15, W, 1);
  ctx.font = 'bold 8px "Courier New",monospace';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    const right = i === 1;
    const bx = right ? W - 106 : 6;
    const livesTxt = '×' + (cheat.infiniteLives ? '∞' : p.lives);
    // 编号
    ctx.fillStyle = p.colors.band;
    ctx.textAlign = right ? 'right' : 'left';
    ctx.fillText(right ? '2P' : '1P', right ? bx + 100 : bx, 5);
    // 小头像
    const fx = right ? bx + 80 : bx + 26;
    const hasArt = !!customArt[i];
    const faceX = right ? fx - 9 : fx;
    if (hasArt) drawCustomFace(faceX, 3, customArt[i], right);
    else drawMiniFace(faceX, 3, p.colors, right);
    // 命数（自定义头像占 12 宽，需让出空间）
    ctx.fillStyle = p.out ? '#ff6a6a' : '#e8f0ff';
    const lifeX = right ? (hasArt ? fx - 15 : fx - 12) : (hasArt ? fx + 14 : fx + 11);
    ctx.fillText(livesTxt, lifeX, 8);
    // 武器图标
    const wp = WEAPONS[p.weapon] || WEAPONS.N;
    const wx = right ? bx + 56 : bx + 62;
    const wxx = right ? wx - 12 : wx;
    ctx.fillStyle = '#0d0a14'; ctx.fillRect(wxx, 3, 12, 10);
    ctx.fillStyle = wp.color; ctx.fillRect(wxx + 1, 4, 10, 8);
    ctx.fillStyle = '#0d0a14'; ctx.textAlign = 'center';
    ctx.fillText(p.weapon, wxx + 6, 8);
  }
  // SCORE
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8fa2cc'; ctx.font = '7px "Courier New",monospace';
  ctx.fillText('SCORE', W / 2, 4);
  ctx.fillStyle = '#ffd75e'; ctx.font = 'bold 9px "Courier New",monospace';
  ctx.fillText(String(state.score).padStart(6, '0'), W / 2, 11);
  ctx.font = 'bold 8px "Courier New",monospace';
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

  // BOSS 血条
  if (state.boss && (state.boss.alive || state.boss.dying > 0)) {
    const b = state.boss;
    const bw = 168, bx = (W - bw) / 2, by = 20;
    ctx.fillStyle = '#0a0a14'; ctx.fillRect(bx - 3, by - 3, bw + 6, 12);
    ctx.fillStyle = '#2a1020'; ctx.fillRect(bx - 1, by - 1, bw + 2, 8);
    ctx.fillStyle = '#1a0810'; ctx.fillRect(bx, by, bw, 6);
    // 分段刻度
    ctx.fillStyle = '#3a1020';
    for (let i = 1; i < 10; i++) ctx.fillRect(bx + (bw / 10) * i, by, 1, 6);
    // 血
    const r = clamp(b.hp / b.hpMax, 0, 1);
    const grd = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    grd.addColorStop(0, '#ff3a5a'); grd.addColorStop(0.5, '#ff9a3a'); grd.addColorStop(1, '#ffd75e');
    ctx.fillStyle = grd; ctx.fillRect(bx, by, bw * r, 6);
    // 端帽
    ctx.fillStyle = '#ff3a5a';
    ctx.fillRect(bx - 3, by - 1, 2, 8); ctx.fillRect(bx + bw + 1, by - 1, 2, 8);
    // 标题
    ctx.fillStyle = '#fff'; ctx.font = 'bold 7px "Courier New",monospace';
    ctx.textAlign = 'center'; ctx.fillText('B O S S', W / 2, by + 15);
    ctx.textAlign = 'left';
  }
}

/* ---------------- 渲染主函数 ---------------- */
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (!state.level) {
    ctx.fillStyle = '#05070f'; ctx.fillRect(0, 0, W, H);
    return;
  }
  const sh = cheat.fx.shake && state.shake > 0 ? state.shake : 0;
  ctx.save();
  if (sh) ctx.translate(rnd(-sh / 2, sh / 2), rnd(-sh / 2, sh / 2));

  drawBackground();
  drawTerrain();
  if (state.mode !== 'title') {
    drawItems();
    for (const e of state.enemies) if (e.active) drawEnemy(e);
    drawBoss();
    drawBullets();
    for (const p of state.players) drawPlayer(p);
    drawParticles();
    drawFloatTexts();
    ctx.restore();

    drawHUD();
  } else {
    ctx.restore();
  }

  if (state.banner && state.banner.life > 0) {
    state.banner.life--;
    const bn = state.banner;
    const a = clamp(Math.min(bn.life / 20, (bn.max - bn.life) / 12), 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(20,4,10,.72)';
    ctx.fillRect(0, H / 2 - 22, W, 44);
    ctx.fillStyle = '#ff3a4a';
    ctx.font = 'bold 20px "Courier New",monospace';
    ctx.textAlign = 'center';
    ctx.fillText(bn.text, W / 2, H / 2 - 2);
    ctx.fillStyle = '#ffd0d0';
    ctx.font = 'bold 11px "Courier New",monospace';
    ctx.fillText(bn.sub, W / 2, H / 2 + 13);
    ctx.textAlign = 'left';
    ctx.restore();
    if (state.banner.life <= 0) state.banner = null;
  }

  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${state.flash / 40})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (state.paused) {
    ctx.fillStyle = 'rgba(4,8,20,.6)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 16px monospace'; ctx.textAlign = 'center';
    ctx.fillText('PAUSED', W / 2, H / 2);
    ctx.textAlign = 'left';
  }
}

/* ---------------- 主循环 ---------------- */
function frame() {
  state.tick++;
  // 打击感 hitStop：冻结逻辑更新几帧（粒子仍走，制造"顿一下"的冲击）
  if (state.hitStop > 0) {
    state.hitStop--;
    if (state.flash > 0) state.flash--;
    updateParticles();
    updateFloatTexts();
    for (const k in pressed) delete pressed[k];
    return;
  }
  if (state.mode === 'play') {
    updatePlayers();
    updateBullets();
    updateEnemies();
    updateItems();
    checkBossTrigger();
    updateBoss();
    updateParticles();
    updateFloatTexts();
    updateCamera();
    if (state.shake > 0) state.shake--;
    if (state.flash > 0) state.flash--;
    if (state.mode === 'clear') { /* set by levelClear */ }
  } else if (state.mode === 'clear') {
    updateParticles();
    updateFloatTexts();
    if (state.shake > 0) state.shake--;
    if (state.flash > 0) state.flash--;
    state.clearTimer--;
    if (state.clearTimer === 70) {
      showOverlay(`
        <div class="ov-title" style="font-size:26px">STAGE CLEAR</div>
        <div class="ov-sub">${state.level.name} 突破</div>
        <div class="ov-big">SCORE ${state.score}</div>
        <div class="ov-sub" style="margin-top:8px">准备进入下一区域…</div>
      `);
    }
    if (state.clearTimer <= 0) nextLevel();
  }

  for (const k in pressed) delete pressed[k];
}

let last = 0, acc = 0;
function loop(t) {
  requestAnimationFrame(loop);
  if (!last) last = t;
  let dt = t - last;
  last = t;
  if (dt > 200) dt = 200;
  acc += dt;
  const stepms = 1000 / 60;
  let guard = 0;
  while (acc >= stepms && guard < 4) {
    if (!state.paused && state.mode !== 'title' && state.mode !== 'over' && state.mode !== 'win') frame();
    else { for (const k in pressed) delete pressed[k]; }
    acc -= stepms;
    guard++;
  }
  if (acc > 200) acc = 0;
  render();
}

/* ---------------- 覆盖层 ---------------- */
const overlay = document.getElementById('overlay');
function showOverlay(html) {
  overlay.innerHTML = '<div class="ov-card">' + html + '</div>';
  overlay.classList.add('show');
}
function hideOverlay() { overlay.classList.remove('show'); }

function bindStart() {
  const b = document.getElementById('btnStart');
  if (b) b.onclick = () => { initAudio(); startGame(); };
}

function startGame() {
  initAudio();
  state.score = 0;
  hideOverlay();
  loadLevel(0, false);
}

function togglePause() {
  if (state.mode !== 'play' && state.mode !== 'clear') return;
  state.paused = !state.paused;
}

/* ---------------- UI 绑定 ---------------- */
const $ = id => document.getElementById(id);

$('rSpeed').addEventListener('input', e => {
  cheat.speed = e.target.value / 100;
  $('vSpeed').textContent = cheat.speed.toFixed(2) + '×';
});
$('rJump').addEventListener('input', e => {
  cheat.jumpMul = e.target.value / 100;
  $('vJump').textContent = cheat.jumpMul.toFixed(2) + '×';
});
$('rRate').addEventListener('input', e => {
  cheat.fireRate = e.target.value / 100;
  $('vRate').textContent = cheat.fireRate.toFixed(2) + '×';
});
$('rLives').addEventListener('input', e => {
  cheat.lives = +e.target.value;
  $('vLives').textContent = cheat.lives;
  state.players.forEach(p => { if (p.lives < cheat.lives) p.lives = cheat.lives; });
});
$('cInv').addEventListener('change', e => cheat.invincible = e.target.checked);
$('cInfLives').addEventListener('change', e => cheat.infiniteLives = e.target.checked);
$('cAuto').addEventListener('change', e => cheat.autoFire = e.target.checked);
$('cOneHit').addEventListener('change', e => cheat.oneHitKill = e.target.checked);
$('cFly').addEventListener('change', e => cheat.fly = e.target.checked);
$('cFreeze').addEventListener('change', e => cheat.freeze = e.target.checked);

/* ---- 特效开关 ---- */
$('fTrail').addEventListener('change', e => cheat.fx.trail = e.target.checked);
$('fNeon').addEventListener('change', e => cheat.fx.neon = e.target.checked);
$('fAura').addEventListener('change', e => cheat.fx.aura = e.target.checked);
$('fBoom').addEventListener('change', e => cheat.fx.bigBoom = e.target.checked);
$('fFloat').addEventListener('change', e => cheat.fx.floatText = e.target.checked);
$('fShake').addEventListener('change', e => cheat.fx.shake = e.target.checked);

/* ---- 皮肤选择 ---- */
let skinTarget = 0;
(function buildSkins(){
  const grid = $('skinGrid');
  SKIN_ORDER.forEach(name => {
    const s = SKINS[name];
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'skinbtn'; btn.dataset.skin = name;
    btn.innerHTML = `<div class="preview" style="background:linear-gradient(90deg,${s.band} 0 50%,${s.vest} 50% 100%)"></div><div class="nm">${SKIN_NAMES[name]}</div>`;
    btn.addEventListener('click', () => { applySkin(skinTarget, name); refreshSkinUI(); });
    grid.appendChild(btn);
  });
})();
function refreshSkinUI(){
  document.querySelectorAll('.skinbtn').forEach(b => b.classList.toggle('active', b.dataset.skin === playerSkin[skinTarget]));
  document.querySelectorAll('.skinTarget').forEach(b => b.classList.toggle('active', +b.dataset.st === skinTarget));
  $('skinCur').textContent = '当前：' + (SKIN_NAMES[playerSkin[skinTarget]] || playerSkin[skinTarget]);
}
document.querySelectorAll('.skinTarget').forEach(b => b.addEventListener('click', () => { skinTarget = +b.dataset.st; refreshSkinUI(); }));
refreshSkinUI();

/* ---- 自绘画板 ---- */
(function initArtEditor(){
  const cv = $('artCanvas'); if (!cv) return;
  const ax = cv.getContext('2d');
  const PAL = ['#ffffff','#14101d','#e03b3b','#ff8a3d','#ffe04a','#42cf6d','#3affd0','#4b6ef5','#8a3aff','#ff5aa0','#8a5a2a','#f2b98d'];
  let target = 0, color = '#e03b3b', down = false;
  const pal = $('palette');
  PAL.forEach(c => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pcolor'; b.dataset.color = c;
    b.style.background = c; b.title = c;
    b.addEventListener('click', () => { color = c; markActive(); });
    pal.appendChild(b);
  });
  const er = document.createElement('button');
  er.type = 'button'; er.className = 'pcolor eraser'; er.dataset.color = 'erase'; er.title = '橡皮擦';
  er.addEventListener('click', () => { color = 'erase'; markActive(); });
  pal.appendChild(er);
  function markActive(){ pal.querySelectorAll('.pcolor').forEach(b => b.classList.toggle('active', b.dataset.color === color)); }
  markActive();
  function ensure(){ if (!customArt[target]) customArt[target] = new Array(144).fill(null); }
  function repaint(){
    ax.clearRect(0,0,120,120);
    ax.fillStyle = '#0d0a14'; ax.fillRect(0,0,120,120);
    ax.strokeStyle = 'rgba(255,255,255,.08)';
    for (let i = 0; i <= 12; i++){ ax.beginPath(); ax.moveTo(i*10,0); ax.lineTo(i*10,120); ax.stroke(); ax.beginPath(); ax.moveTo(0,i*10); ax.lineTo(120,i*10); ax.stroke(); }
    const art = customArt[target];
    if (art) for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++){ const c = art[y*12+x]; if (c){ ax.fillStyle = c; ax.fillRect(x*10, y*10, 10, 10); } }
  }
  function cellFromEvent(ev){
    const r = cv.getBoundingClientRect();
    const px = (ev.clientX - r.left) * (120 / r.width);
    const py = (ev.clientY - r.top) * (120 / r.height);
    return [Math.floor(px/10), Math.floor(py/10)];
  }
  function paint(ev){
    const [cx, cy] = cellFromEvent(ev);
    if (cx < 0 || cy < 0 || cx > 11 || cy > 11) return;
    ensure();
    customArt[target][cy*12+cx] = color === 'erase' ? null : color;
    repaint();
  }
  cv.addEventListener('mousedown', e => { down = true; paint(e); });
  window.addEventListener('mousemove', e => { if (down) paint(e); });
  window.addEventListener('mouseup', () => { down = false; });
  cv.addEventListener('mouseleave', () => { down = false; });
  document.querySelectorAll('.artTarget').forEach(b => b.addEventListener('click', () => {
    target = +b.dataset.at;
    document.querySelectorAll('.artTarget').forEach(x => x.classList.toggle('active', +x.dataset.at === target));
    repaint();
  }));
  $('artClear').addEventListener('click', () => { customArt[target] = new Array(144).fill(null); repaint(); });
  repaint();
})();

document.querySelectorAll('[data-give]').forEach(btn => {
  btn.addEventListener('click', () => {
    const w = btn.dataset.give;
    state.players.forEach(p => { p.weapon = w; });
    SFX.item();
  });
});

document.querySelectorAll('[data-level]').forEach(btn => {
  btn.addEventListener('click', () => {
    const idx = +btn.dataset.level;
    state.score = state.score || 0;
    hideOverlay();
    loadLevel(idx, false);
    state.paused = false;
  });
});

$('btnNextLevel').addEventListener('click', () => {
  if (state.levelIndex < LEVELS.length - 1) { hideOverlay(); loadLevel(state.levelIndex + 1, true); state.paused = false; }
});
$('btnClearEnemies').addEventListener('click', () => {
  for (const e of state.enemies) {
    spawnExplosion(e.x + e.w / 2, e.y + e.h / 2, 8, '#ffb055');
  }
  state.enemies.length = 0;
  state.ebullets.length = 0;
});
$('btnKillBoss').addEventListener('click', () => {
  if (!state.boss && state.level.boss) spawnBoss();
  if (state.boss && state.boss.alive) damageBoss(9999);
});
$('btnPause').addEventListener('click', togglePause);
$('btnRestart').addEventListener('click', () => { hideOverlay(); startGame(); });
bindStart();

/* ---------------- 独立密码锁屏 ---------------- */
(function setupLockScreen(){
  const PW = '20130411';
  const lock = $('lockScreen'), errEl = $('lockErr'), dots = Array.from(document.querySelectorAll('#lockDots .lock-dot'));
  const pad = $('lockPad'), btnStart = $('btnStart');
  if (!lock) return;
  let input = '';
  function renderDots(){
    dots.forEach((d, i) => d.classList.toggle('filled', i < input.length));
  }
  function shake(){
    const box = lock.querySelector('.lock-box');
    box.style.animation = 'none';
    void box.offsetWidth;
    box.style.animation = 'shake .3s';
  }
  function unlock(){
    lock.classList.add('hidden');
    if (btnStart) btnStart.disabled = false;
    // 解锁后自动开始游戏
    initAudio(); startGame();
  }
  function submit(){
    if (input === PW) { unlock(); return; }
    errEl.textContent = '密码错误，请重试';
    shake();
    input = '';
    renderDots();
    setTimeout(() => { if (errEl) errEl.textContent = ''; }, 1600);
  }
  function pushDigit(d){
    if (input.length >= 8) return;
    input += d;
    errEl.textContent = '';
    renderDots();
    if (input.length === 8) submit();
  }
  pad.addEventListener('click', e => {
    const k = e.target.dataset && e.target.dataset.k;
    if (!k) return;
    if (k === 'clr') { input = ''; renderDots(); }
    else if (k === 'del') { input = input.slice(0, -1); renderDots(); }
    else pushDigit(k);
  });
  window.addEventListener('keydown', e => {
    if (lock.classList.contains('hidden')) return;
    if (/^[0-9]$/.test(e.key)) pushDigit(e.key);
    else if (e.key === 'Backspace') { input = input.slice(0, -1); renderDots(); }
    else if (e.key === 'Enter' && input.length === 8) submit();
  });
  renderDots();
})();

/* ---------------- 状态栏刷新 ---------------- */
let hudTimer = 0;
function refreshStats() {
  hudTimer++;
  if (hudTimer % 8) return;
  const p1 = state.players[0], p2 = state.players[1];
  $('stL1').textContent = cheat.infiniteLives ? '∞' : (p1 ? p1.lives : '-');
  $('stL2').textContent = cheat.infiniteLives ? '∞' : (p2 ? p2.lives : '-');
  $('stScore').textContent = state.score;
  $('stLevel').textContent = state.levelIndex + 1;
}
setInterval(refreshStats, 100);

/* ---------------- 启动 ---------------- */
initPlayers();
state.level = Object.assign({}, LEVELS[0]);
requestAnimationFrame(loop);
})();
