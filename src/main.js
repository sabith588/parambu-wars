import { GameEngine } from './game/engine.js';
import { GameRenderer } from './render/renderer.js';
import { InputManager } from './input/inputManager.js';
import { HudManager } from './ui/hud.js';
import { Sound } from './audio/audio.js';
import { MultiplayerClient } from './net/multiplayer.js';

const engine = new GameEngine();
const renderer = new GameRenderer(null, engine.state);
engine.mapCollider = renderer.mapData;

const handleRespawn = () => {
  if (!engine.state.player.alive) {
    engine.respawnPlayer();
  }
};

const inputManager = new InputManager(renderer.canvas, renderer.camera, handleRespawn);
if (inputManager.isTouch) document.body.classList.add('is-touch');
const hud = new HudManager();
const mp = new MultiplayerClient();
const sound = new Sound();
const muteBtn = document.getElementById('muteBtn');
if (muteBtn) {
  muteBtn.textContent = sound.muted ? '🔇' : '🔊';
  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.setMuted(!sound.muted);
    muteBtn.textContent = sound.muted ? '🔇' : '🔊';
  });
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') {
    sound.setMuted(!sound.muted);
    if (muteBtn) muteBtn.textContent = sound.muted ? '🔇' : '🔊';
  }
});

let gameStarted = false;
let paused = false;

const menuEl = document.getElementById('menu');
const hudEl = document.getElementById('hud');
const startBtn = document.getElementById('startBtn');
const mpBtn = document.getElementById('mpBtn');
const mpScreen = document.getElementById('mpScreen');
const mpLobby = document.getElementById('mpLobby');
const mpRoomInfo = document.getElementById('mpRoomInfo');
const mpCodeDisplay = document.getElementById('mpCodeDisplay');
const mpPlayerCount = document.getElementById('mpPlayerCount');
const mpWaitMsg = document.getElementById('mpWaitMsg');
const mpStartBtn = document.getElementById('mpStartBtn');
const mpError = document.getElementById('mpError');
const createRoomBtn = document.getElementById('createRoomBtn');
const joinRoomBtn = document.getElementById('joinRoomBtn');
const roomCodeInput = document.getElementById('roomCodeInput');
const mpBackBtn = document.getElementById('mpBackBtn');
const pauseEl = document.getElementById('pause');
const resumeBtn = document.getElementById('resumeBtn');

let playerName = 'Player';
try { playerName = localStorage.getItem('pw_name') || 'Player'; } catch {}
const usernameInput = document.getElementById('usernameInput');
if (usernameInput) {
  usernameInput.value = playerName;
  usernameInput.addEventListener('input', () => {
    playerName = usernameInput.value.trim() || 'Player';
    try { localStorage.setItem('pw_name', playerName); } catch {}
  });
}

let selectedMode = 'ffa';
let botsEnabled = true;
let selectedBotCount = 6;

document.querySelectorAll('.chip[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.chip[data-mode]').forEach((b) => b.classList.remove('on'));
    btn.classList.add('on');
    selectedMode = btn.dataset.mode;
  });
});

const botsToggleBtn = document.getElementById('botsToggleBtn');
const botCountInput = document.getElementById('botCountInput');
const botCountVal = document.getElementById('botCountVal');
if (botsToggleBtn) {
  botsToggleBtn.addEventListener('click', () => {
    botsEnabled = !botsEnabled;
    botsToggleBtn.textContent = botsEnabled ? 'Bots: ON' : 'Bots: OFF';
    botsToggleBtn.classList.toggle('on', botsEnabled);
  });
}
if (botCountInput && botCountVal) {
  botCountInput.addEventListener('input', () => {
    selectedBotCount = Number(botCountInput.value);
    botCountVal.textContent = selectedBotCount;
  });
}

function beginMatch(opts = {}) {
  const mode = opts.mode || selectedMode;
  const botCount = typeof opts.botCount === 'number' ? opts.botCount : (botsEnabled ? selectedBotCount : 0);
  engine.reset(botCount, mode);
  gameStarted = true;
  if (menuEl) menuEl.classList.add('hidden');
  if (mpScreen) mpScreen.classList.add('hidden');
  if (hudEl) hudEl.classList.remove('hidden');
  if (muteBtn) muteBtn.classList.remove('hidden');
  sound.init();
  sound.startMusic();
  if (!inputManager.isTouch && renderer.canvas.requestPointerLock) {
    try {
      const res = renderer.canvas.requestPointerLock();
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch {}
  }
}

if (startBtn) startBtn.addEventListener('click', beginMatch);

if (mpBtn && mpScreen && menuEl) {
  mpBtn.addEventListener('click', () => {
    menuEl.classList.add('hidden');
    mpScreen.classList.remove('hidden');
  });
}

if (mpBackBtn && mpScreen && menuEl) {
  mpBackBtn.addEventListener('click', () => {
    mpScreen.classList.add('hidden');
    menuEl.classList.remove('hidden');
  });
}

if (createRoomBtn) createRoomBtn.addEventListener('click', () => mp.createRoom());
if (joinRoomBtn && roomCodeInput) {
  joinRoomBtn.addEventListener('click', () => mp.joinRoom(roomCodeInput.value));
}
if (mpStartBtn) mpStartBtn.addEventListener('click', () => mp.startRoom({
  mode: selectedMode,
  botCount: botsEnabled ? selectedBotCount : 0,
}));

mp.onRoomJoined = ({ code, isAdmin, count }) => {
  if (mpError) mpError.textContent = '';
  if (mpLobby) mpLobby.classList.add('hidden');
  if (mpRoomInfo) mpRoomInfo.classList.remove('hidden');
  if (mpCodeDisplay) mpCodeDisplay.textContent = code;
  if (mpPlayerCount) mpPlayerCount.textContent = count;
  if (mpWaitMsg) mpWaitMsg.classList.toggle('hidden', isAdmin);
  if (mpStartBtn) mpStartBtn.classList.toggle('hidden', !isAdmin);
};
mp.onRoomUpdate = ({ count }) => {
  if (mpPlayerCount) mpPlayerCount.textContent = count;
};
mp.onRoomError = (err) => {
  if (mpError) mpError.textContent = err;
};
mp.onRoomStarted = (opts) => beginMatch(opts);
mp.onHitReceived = (damage, attackerId) => {
  const p = engine.state.player;
  if (!p.alive || p.invulnTimer > 0) return;
  p.hp = Math.max(0, p.hp - damage);
  p.timeSinceHit = 0;
  sound.play('hurt');
  if (p.hp <= 0) {
    p.alive = false;
    mp.sendKo(attackerId);
    sound.play('die');
  }
};
mp.onKoReceived = () => {
  engine.state.scoreKO += 1;
  sound.play('ko');
};

if (resumeBtn && pauseEl) {
  resumeBtn.addEventListener('click', () => {
    paused = false;
    pauseEl.classList.add('hidden');
  });
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && gameStarted && pauseEl) {
    paused = !paused;
    pauseEl.classList.toggle('hidden', !paused);
  }
});

let lastTime = performance.now();

function gameLoop(now) {
  const dt = (now - lastTime) / 1000;
  lastTime = now;

  if (!gameStarted || paused) {
    renderer.render(engine.state);
    requestAnimationFrame(gameLoop);
    return;
  }

  if (!engine.state.player.alive) {
    engine.respawnPlayer();
  }

  const playerInput = inputManager.getPlayerInput(engine.state);
  const state = engine.step(dt, playerInput);
  state.aimingGrenade = playerInput.aimingGrenade;
  state.remotePlayers = mp.remotePlayers;
  mp.sendState(state.player, now, playerName);

  if (playerInput.throwGrenade) {
    sound.play('throw');
  }

  sound.jet(state.player.jetpacking ? 1 : 0);

  for (const ev of state.events) {
    if (ev.type === 'shot') {
      const w = ev.ownerId === 'player' ? (ev.weapon || 'blaster') : 'blaster';
      const sfx = w === 'coconut' ? 'launch' : w === 'rocket' ? 'rocket' : 'blaster';
      sound.play(sfx, ev.ownerId === 'player' ? 1 : 0.35);
    } else if (ev.type === 'explosion') {
      sound.play('explode');
    } else if (ev.type === 'smoke') {
      sound.play('smoke');
    } else if (ev.type === 'net_hit') {
      mp.sendHit(ev.targetId, ev.damage);
    } else if (ev.type === 'hit') {
      sound.play('hit');
    } else if (ev.type === 'ko') {
      sound.play('ko');
    } else if (ev.type === 'pickup') {
      sound.play('pickup');
    }
  }

  renderer.render(state);
  hud.update(state);

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
