// Menus: main menu, solo setup, create / join room, lobby, customise (live 3D preview), results.
import * as THREE from 'three';
import { createCharacter, animateCharacter } from './characters.js';
import { ROSTER, SHIRT_COLORS, BOTTOM_COLORS, lookOpts } from './data.js';
import { Net } from './net.js';

const $ = id => document.getElementById(id);
const hex = n => '#' + (n >>> 0).toString(16).padStart(6, '0');

function loadProfile() {
  try { const p = JSON.parse(localStorage.getItem('pw_profile')); if (p && p.look) return p; } catch (e) { /* ignore */ }
  return { name: 'Player', look: { c: 0, shirt: null, bottom: null }, server: '', solo: { bots: 4, time: 180, diff: 'medium', map: 'island' } };
}
export const profile = loadProfile();
profile.solo = profile.solo || { bots: 4, time: 180, diff: 'medium' };
profile.solo.map = profile.solo.map || 'island';
const saveProfile = () => { try { localStorage.setItem('pw_profile', JSON.stringify(profile)); } catch (e) { /* ignore */ } };
export const net = new Net();

const OPT = {
  map: [{ v: 'island', l: '🏝️ Kerala Islands' }, { v: 'arena', l: '🪖 Militia Arena' }],
  bots: [0, 2, 4, 6].map(v => ({ v, l: String(v) })),
  time: [{ v: 120, l: '2 min' }, { v: 180, l: '3 min' }, { v: 300, l: '5 min' }],
  diff: [{ v: 'easy', l: 'Easy' }, { v: 'medium', l: 'Medium' }, { v: 'hard', l: 'Hard' }],
};

export function initUI(env) {
  let room = null;       // latest room info from the server
  let inMatch = false;
  let customFrom = 's-main';
  let lastResults = null;

  // ---------- screens ----------
  const screens = [...document.querySelectorAll('.screen')];
  const backStack = [];
  function show(id) {
    screens.forEach(s => s.classList.toggle('hidden', s.id !== id));
    if (id === 's-custom') startPreview(); else stopPreview();
    env.onScreen && env.onScreen(id);
  }
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => show('s-main')));
  document.body.addEventListener('click', e => { if (e.target.closest('button')) { env.sound.init(); env.sound.play('select', 0.5); } }, true);

  // ---------- option chips ----------
  const groups = {};
  function group(name, opts, get, set) {
    const host = document.querySelector(`[data-group="${name}"]`);
    groups[name] = { host, opts, get, set, disabled: false };
    host.innerHTML = '';
    opts.forEach(o => {
      const b = document.createElement('button'); b.className = 'chip'; b.textContent = o.l; b.dataset.v = o.v;
      b.addEventListener('click', () => { if (groups[name].disabled) return; set(o.v); refreshGroup(name); });
      host.appendChild(b);
    });
    refreshGroup(name);
  }
  function refreshGroup(name) {
    const g = groups[name]; const cur = g.get();
    [...g.host.children].forEach(b => { b.classList.toggle('on', String(b.dataset.v) === String(cur)); b.disabled = g.disabled; });
  }
  const solo = profile.solo;
  group('soloBots', OPT.bots, () => solo.bots, v => { solo.bots = v; saveProfile(); });
  group('soloTime', OPT.time, () => solo.time, v => { solo.time = v; saveProfile(); });
  group('soloMap', OPT.map, () => solo.map, v => { solo.map = v; saveProfile(); });
  group('soloDiff', OPT.diff, () => solo.diff, v => { solo.diff = v; saveProfile(); });
  const lobbySet = () => (room && room.settings) || { bots: 2, time: 180, diff: 'medium', map: 'island' };
  const pushSettings = (k, v) => { const s = { ...lobbySet(), [k]: v }; room.settings = s; net.send({ t: 'settings', settings: s }); };
  group('lbBots', OPT.bots, () => lobbySet().bots, v => pushSettings('bots', v));
  group('lbTime', OPT.time, () => lobbySet().time, v => pushSettings('time', v));
  group('lbMap', OPT.map, () => lobbySet().map || 'island', v => pushSettings('map', v));
  group('lbDiff', OPT.diff, () => lobbySet().diff, v => pushSettings('diff', v));

  // ---------- main ----------
  function refreshMain() {
    $('mainWho').textContent = `${profile.name} (${ROSTER[profile.look.c].name})`;
    try { $('best').textContent = localStorage.getItem('pw_best') || '0'; } catch (e) { /* ignore */ }
  }
  refreshMain();
  $('btnSolo').onclick = () => show('s-solo');
  $('btnHow').onclick = () => show('s-how');
  $('btnCustom').onclick = () => { customFrom = 's-main'; show('s-custom'); };
  $('btnSoloStart').onclick = () => startSolo();
  $('btnCreate').onclick = async () => {
    $('mainErr').textContent = 'Connecting…';
    try { await connect(); } catch (e) { $('mainErr').textContent = serverHelp(); return; }
    $('mainErr').textContent = '';
    net.send({ t: 'create', name: profile.name, look: profile.look, settings: { bots: 2, time: 180, diff: 'medium', map: 'island' } });
  };
  $('btnJoin').onclick = () => { $('joinErr').textContent = ''; $('serverInput').value = profile.server || defaultServer(); show('s-join'); refreshRooms(); };

  function defaultServer() {
    if (location.protocol === 'file:') return 'ws://localhost:8080';
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
  }
  const serverHelp = () => 'Cannot reach the game server. Start it with "npm start" and open the game from that address (see README).';
  async function connect() {
    const url = (profile.server || defaultServer());
    await net.connect(url);
  }

  // ---------- join ----------
  async function joinRoom(code) {
    code = String(code || '').toUpperCase().trim();
    if (code.length !== 4) { $('joinErr').textContent = 'Enter the 4-letter code.'; return; }
    $('joinErr').textContent = 'Joining…';
    const typed = $('serverInput').value.trim();
    profile.server = typed && typed !== defaultServer() ? typed : ''; saveProfile();
    try { await connect(); } catch (e) { $('joinErr').textContent = serverHelp(); return; }
    net.send({ t: 'join', code, name: profile.name, look: profile.look });
  }
  $('btnJoinGo').onclick = () => joinRoom($('codeInput').value);
  $('codeInput').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
  $('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom($('codeInput').value); e.stopPropagation(); });
  $('serverInput').addEventListener('keydown', e => e.stopPropagation());
  $('btnRefresh').onclick = () => refreshRooms();
  async function refreshRooms() {
    try { await connect(); net.send({ t: 'list' }); } catch (e) { $('roomsList').innerHTML = `<small style="opacity:.7">${serverHelp()}</small>`; }
  }

  // ---------- server messages ----------
  net.on('hello', m => { net.id = m.id; });
  net.on('rooms', m => {
    const box = $('roomsList'); box.innerHTML = '';
    if (!m.rooms.length) { box.innerHTML = '<small style="opacity:.6">No open rooms found.</small>'; return; }
    m.rooms.forEach(r => {
      const b = document.createElement('button'); b.innerHTML = `<b>${r.code}</b> &nbsp; ${esc(r.host)}'s room <span style="float:right;opacity:.7">${r.n}/${r.max}</span>`;
      b.onclick = () => { $('codeInput').value = r.code; joinRoom(r.code); }; box.appendChild(b);
    });
  });
  net.on('joined', m => { room = m; show('s-lobby'); renderLobby(); });
  net.on('players', m => { room = m; if (!inMatch) renderLobby(); });
  net.on('error', m => { $('joinErr').textContent = m.msg; $('mainErr').textContent = m.msg; $('lobbyMsg').textContent = m.msg; });
  net.on('start', m => { room = { ...room, started: true }; inMatch = true; show(null); env.startMatch({ online: true, net, myId: net.id, hostId: m.hostId, players: m.players, settings: m.settings, seed: m.seed }); });
  net.on('lobby', () => { inMatch = false; env.endMatchSilently && env.endMatchSilently(); show('s-lobby'); renderLobby(); });
  net.on('m', m => { if (inMatch) env.netMsg(m.from, m.d); });
  net.on('left', m => { if (inMatch) env.netLeft(m.id); });
  net.on('closed', () => { if (inMatch) { inMatch = false; env.endMatchSilently && env.endMatchSilently(); } room = null; net.close(); show('s-main'); $('mainErr').textContent = 'The host closed the room.'; });
  net.on('close', () => { if (room) { room = null; if (inMatch) { inMatch = false; env.endMatchSilently && env.endMatchSilently(); } show('s-main'); $('mainErr').textContent = 'Disconnected from the server.'; } });

  // ---------- lobby ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function renderLobby() {
    if (!room) return;
    const isHost = room.host === net.id;
    $('lobbyCode').textContent = room.code;
    $('lobbyCount').textContent = room.players.length;
    $('lobbyPlayers').innerHTML = room.players.map(p => {
      const col = hex(lookOpts(p.look).shirt);
      return `<div class="p"><span class="dot" style="background:${col}"></span><b>${esc(p.name)}</b>${p.id === net.id ? ' (you)' : ''}${p.host ? ' 👑' : ''}<small>${ROSTER[p.look.c].name}</small></div>`;
    }).join('');
    ['lbBots', 'lbTime', 'lbDiff', 'lbMap'].forEach(g => { groups[g].disabled = !isHost; refreshGroup(g); });
    $('btnStart').classList.toggle('hidden', !isHost);
    const s = room.settings;
    $('lobbyMsg').textContent = isHost ? (room.players.length === 1 && s.bots === 0 ? 'Add bots or wait for friends to join.' : 'Share the code, then press Start when everyone is in.') : 'Waiting for the host to start…';
  }
  $('btnStart').onclick = () => net.send({ t: 'start' });
  $('btnLeave').onclick = () => { net.send({ t: 'leave' }); net.close(); room = null; show('s-main'); };
  $('btnCopy').onclick = async () => {
    const link = `${location.origin}${location.pathname}?room=${room.code}`;
    try { await navigator.clipboard.writeText(link); $('btnCopy').textContent = 'Copied!'; } catch (e) { prompt('Copy this link', link); }
    setTimeout(() => { $('btnCopy').textContent = 'Copy invite link'; }, 1600);
  };
  $('btnLobbyCustom').onclick = () => { customFrom = 's-lobby'; show('s-custom'); };

  // ---------- solo ----------
  function startSolo() {
    inMatch = true; show(null);
    env.startMatch({ online: false, net: null, myId: 'me', hostId: 'me', players: [{ id: 'me', name: profile.name, look: profile.look }], settings: { ...solo }, seed: 1 + Math.floor(Math.random() * 1e6) });
  }

  // ---------- results ----------
  function showResults(data) {
    lastResults = data; inMatch = false;
    $('resTitle').textContent = data.win ? 'YOU WIN! 🏆' : 'MATCH OVER';
    $('resSub').textContent = data.sub || '';
    $('resTable').innerHTML = '<tr><th>#</th><th>Fighter</th><th>KOs</th><th>Deaths</th></tr>' + data.rows.map((r, i) =>
      `<tr class="${r.you ? 'you' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.kos}</td><td>${r.deaths}</td></tr>`).join('');
    const online = data.online, isHost = online && room && room.host === net.id;
    $('btnAgain').classList.toggle('hidden', online && !isHost);
    $('btnAgain').textContent = online ? 'BACK TO LOBBY' : 'PLAY AGAIN';
    show('s-results');
  }
  $('btnAgain').onclick = () => { if (lastResults && lastResults.online) net.send({ t: 'lobby' }); else startSolo(); };
  $('btnMenu').onclick = () => { if (net.connected) { net.send({ t: 'leave' }); net.close(); } room = null; show('s-main'); refreshMain(); };
  $('btnShare').onclick = () => {
    const me = lastResults && lastResults.rows.find(r => r.you);
    const text = `I got ${me ? me.kos : 0} KOs in Parambu Wars! Can you beat me? ${location.origin}${location.pathname}`;
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  };

  // ---------- customise ----------
  let pv = null, pvOn = false, drag = null;
  function buildSwatches() {
    const mk = (hostId, colors, key) => {
      const host = $(hostId); host.innerHTML = '';
      [null, ...colors].forEach(c => {
        const b = document.createElement('button'); b.className = 'sw';
        const def = c === null;
        b.style.background = def ? 'conic-gradient(#fff 0 25%,#999 0 50%,#fff 0 75%,#999 0)' : hex(c);
        b.title = def ? 'Default' : '';
        b.onclick = () => { profile.look[key] = c; refreshCustom(); pvSet(); };
        b.dataset.c = def ? '' : c; host.appendChild(b);
      });
    };
    mk('shirtSw', SHIRT_COLORS, 'shirt'); mk('bottomSw', BOTTOM_COLORS, 'bottom');
  }
  function refreshCustom() {
    const r = ROSTER[profile.look.c];
    $('cName').textContent = r.name; $('cTag').textContent = r.tag; $('cIdx').textContent = `${profile.look.c + 1} / ${ROSTER.length}`;
    $('nameInput').value = profile.name;
    [['shirtSw', 'shirt'], ['bottomSw', 'bottom']].forEach(([id, key]) => [...$(id).children].forEach(b => b.classList.toggle('on', (b.dataset.c === '' ? null : Number(b.dataset.c)) === profile.look[key])));
  }
  buildSwatches();
  const cycle = d => { profile.look.c = (profile.look.c + d + ROSTER.length) % ROSTER.length; profile.look.shirt = null; profile.look.bottom = null; refreshCustom(); pvSet(); };
  $('cPrev').onclick = () => cycle(-1); $('cNext').onclick = () => cycle(1);
  $('btnResetColors').onclick = () => { profile.look.shirt = null; profile.look.bottom = null; refreshCustom(); pvSet(); };
  $('btnRandom').onclick = () => {
    profile.look.c = Math.floor(Math.random() * ROSTER.length);
    profile.look.shirt = SHIRT_COLORS[Math.floor(Math.random() * SHIRT_COLORS.length)];
    profile.look.bottom = Math.random() < 0.5 ? null : BOTTOM_COLORS[Math.floor(Math.random() * BOTTOM_COLORS.length)];
    refreshCustom(); pvSet();
  };
  $('nameInput').addEventListener('input', e => { profile.name = e.target.value.replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 14) || 'Player'; });
  $('nameInput').addEventListener('keydown', e => e.stopPropagation());
  $('btnCustomDone').onclick = () => {
    saveProfile(); refreshMain();
    if (net.connected && room) net.send({ t: 'look', name: profile.name, look: profile.look });
    show(customFrom);
  };

  function startPreview() {
    refreshCustom();
    if (!pv) {
      const cv = $('pvCanvas');
      const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(300, 360, false);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xdff0ff, 0x557744, 1.7));
      const d = new THREE.DirectionalLight(0xfff0d0, 2.4); d.position.set(2, 3, 3); scene.add(d);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.1, 24), new THREE.MeshStandardMaterial({ color: 0x62b53c, flatShading: true }));
      disc.position.y = -0.05; scene.add(disc);
      const cam = new THREE.PerspectiveCamera(32, 300 / 360, 0.1, 50); cam.position.set(0, 1.2, 4.6); cam.lookAt(0, 0.95, 0);
      pv = { renderer, scene, cam, ch: null, rot: 0.5, w: 0, last: performance.now() };
      cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, moved: 0 }; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', e => { if (drag) { pv.rot += (e.clientX - drag.x) * 0.01; drag.moved += Math.abs(e.clientX - drag.x); drag.x = e.clientX; } });
      cv.addEventListener('pointerup', () => { if (drag && drag.moved < 4) { pv.w = (pv.w + 1) % 3; pv.ch.setWeapon(pv.w); } drag = null; });
    }
    pvSet(); pvOn = true; pv.last = performance.now(); requestAnimationFrame(pvLoop);
  }
  function stopPreview() { pvOn = false; }
  function pvSet() {
    if (!pv) return;
    if (pv.ch) pv.scene.remove(pv.ch.root);
    pv.ch = createCharacter(THREE, lookOpts(profile.look)); pv.ch.setWeapon(pv.w); pv.scene.add(pv.ch.root);
  }
  function pvLoop(now) {
    if (!pvOn) return;
    requestAnimationFrame(pvLoop);
    const dt = Math.min(0.05, (now - pv.last) / 1000); pv.last = now;
    if (!drag) pv.rot += dt * 0.5;
    animateCharacter(pv.ch, { speed: 0, onGround: true, thrusting: false, pitch: 0, kick: 0, reloadP: -1, throwP: -1, moveFwd: 0, moveRight: 0, dead: false, vy: 0 }, dt);
    pv.ch.root.rotation.y = pv.rot;
    pv.renderer.render(pv.scene, pv.cam);
  }

  // invite link ?room=CODE
  const rq = new URLSearchParams(location.search).get('room');
  if (rq) { $('codeInput').value = rq.toUpperCase().slice(0, 4); $('serverInput').value = profile.server || defaultServer(); show('s-join'); }

  return { show, showResults, refreshMain, profile, net, get room() { return room; }, setInMatch(v) { inMatch = v; } };
}
