import { WEAPONS } from '../game/constants.js';

export class HudManager {
  constructor() {
    this.hpBar = document.getElementById('hpFill');
    this.hpText = document.getElementById('hpNum');
    this.fuelBar = document.getElementById('fuelFill');
    this.fuelText = document.getElementById('fuelNum');
    this.weaponName = document.getElementById('wName');
    this.weaponAmmo = document.getElementById('wAmmo');
    this.scoreTxt = document.getElementById('scoreTxt');
    this.minimap = document.getElementById('mini');
    this.minimapCtx = this.minimap ? this.minimap.getContext('2d') : null;
    this.killFeed = document.getElementById('feed');
    this.matchTimer = document.getElementById('timer');
    this.gBomb = document.getElementById('gBomb');
    this.gSmoke = document.getElementById('gSmoke');
    this.winnerBanner = document.getElementById('end');
    this.winnerSummary = document.getElementById('endSub');
    this.playAgainBtn = document.getElementById('againBtn');
    this.whatsappBtn = document.getElementById('shareBtn');
    this.lastKoCount = 0;

    if (this.playAgainBtn) {
      this.playAgainBtn.addEventListener('click', () => window.location.reload());
    }
    if (this.whatsappBtn) {
      this.whatsappBtn.addEventListener('click', () => {
        const msg = encodeURIComponent(`I scored ${this.lastKoCount} KOs in Parambu Wars! Play now!`);
        window.open(`https://wa.me/?text=${msg}`, '_blank');
      });
    }
  }

  update(state) {
    const p = state.player;
    const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
    const fuelPct = Math.max(0, Math.min(100, (p.fuel / p.maxFuel) * 100));

    if (this.hpBar) this.hpBar.style.width = `${hpPct}%`;
    if (this.hpText) this.hpText.textContent = Math.ceil(p.hp);

    if (this.fuelBar) this.fuelBar.style.width = `${fuelPct}%`;
    if (this.fuelText) this.fuelText.textContent = Math.ceil(p.fuel);

    if (this.scoreTxt) {
      this.scoreTxt.textContent = `KOs ${state.scoreKO} · Bots ${state.bots.filter((b) => b.alive).length}`;
    }

    if (this.weaponName && p.weapon && WEAPONS[p.weapon]) {
      this.weaponName.textContent = WEAPONS[p.weapon].name;
      this.weaponAmmo.innerHTML = `${p.ammo[p.weapon]} <small>/ ${WEAPONS[p.weapon].maxAmmo}</small>`;
    }

    if (this.gBomb && this.gSmoke) {
      this.gBomb.textContent = `🥥 ×${p.grenades}`;
      this.gBomb.classList.toggle('cur', p.grenadeType === 'coconut');
      this.gSmoke.classList.toggle('cur', p.grenadeType === 'smoke');
    }

    if (this.matchTimer) {
      const remaining = Math.max(0, 180 - Math.floor(state.time));
      const mins = Math.floor(remaining / 60);
      const secs = String(remaining % 60).padStart(2, '0');
      this.matchTimer.textContent = `${mins}:${secs}`;
      if (remaining <= 15) this.matchTimer.classList.add('low');
      if (remaining === 0 && this.winnerBanner && this.winnerBanner.classList.contains('hidden')) {
        this.winnerBanner.classList.remove('hidden');
        if (this.winnerSummary) {
          this.winnerSummary.textContent = `Final KOs: ${state.scoreKO}`;
        }
      }
    }

    if (state.scoreKO > this.lastKoCount) {
      this.lastKoCount = state.scoreKO;
      this._pushKillFeed('Bot eliminated! (+1 KO)');
    }

    this._drawMinimap(state);
  }

  _pushKillFeed(text) {
    if (!this.killFeed) return;
    const el = document.createElement('div');
    el.className = 'me';
    el.textContent = text;
    this.killFeed.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  _drawMinimap(state) {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const size = 152;
    const worldSize = 110;
    const toMap = (v) => ((v + worldSize / 2) / worldSize) * size;

    ctx.clearRect(0, 0, size, size);

    ctx.fillStyle = '#ff4d4d';
    for (const bot of state.bots) {
      if (!bot.alive) continue;
      ctx.beginPath();
      ctx.arc(toMap(bot.x), toMap(bot.z), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state.player.alive) {
      ctx.fillStyle = '#ffd25a';
      ctx.beginPath();
      ctx.arc(toMap(state.player.x), toMap(state.player.z), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
