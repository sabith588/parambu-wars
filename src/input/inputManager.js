export class InputManager {
  constructor(canvas, camera, onRespawn) {
    this.canvas = canvas;
    this.camera = camera;
    this.onRespawn = onRespawn;

    this.keys = new Set();
    this.mouseDown = false;
    this.yaw = 0;
    this.pitch = -0.05;
    this.isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

    this.touchControlsEl = document.getElementById('touch');
    this.leftZone = document.getElementById('joy');
    this.leftKnob = document.getElementById('joyKnob');
    this.lookZone = document.getElementById('look');
    this.fireBtn = document.getElementById('bFire');
    this.jetBtn = document.getElementById('bJump');

    this.leftStick = { active: false, touchId: null, x: 0, y: 0 };
    this.lookTouch = { active: false, touchId: null, lastX: 0, lastY: 0 };
    this.touchFire = false;
    this.touchJet = false;
    this.pendingSwitchWeapon = false;
    this.pendingSelectWeapon = null;
    this.pendingReload = false;
    this.pendingGrenade = false;
    this.pendingToggleGrenadeType = false;
    this.holdingGrenade = false;

    const weaponBtn = document.getElementById('weapon-btn');
    if (weaponBtn) {
      weaponBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.pendingSwitchWeapon = true;
      });
    }
    const reloadBtn = document.getElementById('reload-btn');
    if (reloadBtn) {
      reloadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.pendingReload = true;
      });
    }
    const mobSwap = document.getElementById('bSwitch');
    if (mobSwap) {
      mobSwap.addEventListener('touchstart', (e) => { e.preventDefault(); this.pendingSwitchWeapon = true; }, { passive: false });
    }
    const mobReload = document.getElementById('bReload');
    if (mobReload) {
      mobReload.addEventListener('touchstart', (e) => { e.preventDefault(); this.pendingReload = true; }, { passive: false });
    }
    const mobGren = document.getElementById('bGren');
    if (mobGren) {
      mobGren.addEventListener('touchstart', (e) => { e.preventDefault(); this.holdingGrenade = true; }, { passive: false });
      mobGren.addEventListener('touchend', () => { if (this.holdingGrenade) { this.holdingGrenade = false; this.pendingGrenade = true; } });
    }
    const grenadeBtn = document.getElementById('grenade-btn');
    if (grenadeBtn) {
      grenadeBtn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.holdingGrenade = true;
      });
      grenadeBtn.addEventListener('pointerup', (e) => {
        e.stopPropagation();
        if (this.holdingGrenade) {
          this.holdingGrenade = false;
          this.pendingGrenade = true;
        }
      });
    }

    this._bindKeyboard();
    this._bindMouse();
    this._bindTouch();
  }

  _clampPitch(p) {
    return Math.max(-0.35, Math.min(0.35, p));
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'Enter' && this.onRespawn) {
        this.onRespawn();
      }
      if (e.code === 'KeyR') this.pendingReload = true;
      if (e.code === 'Digit1') this.pendingSelectWeapon = 0;
      if (e.code === 'Digit2') this.pendingSelectWeapon = 1;
      if (e.code === 'Digit3') this.pendingSelectWeapon = 2;
      if (e.code === 'Digit4') this.pendingSelectWeapon = 3;
      if (e.code === 'KeyQ') this.pendingSwitchWeapon = true;
      if (e.code === 'KeyT') this.pendingToggleGrenadeType = true;
      if (e.code === 'KeyG') this.holdingGrenade = true;
    });

    window.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > 0) {
        this.pendingSwitchWeapon = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyG' && this.holdingGrenade) {
        this.holdingGrenade = false;
        this.pendingGrenade = true;
      }
    });
  }

  _bindMouse() {
    this.canvas.addEventListener('click', () => {
      if (!this.isTouch && document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
        try {
          const res = this.canvas.requestPointerLock();
          if (res && typeof res.catch === 'function') res.catch(() => {});
        } catch {}
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === this.canvas) {
        const sens = 0.0024;
        this.yaw -= e.movementX * sens;
        this.pitch = this._clampPitch(this.pitch - e.movementY * sens);
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouseDown = true;
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
  }

  _bindTouch() {
    const showTouch = () => {
      this.isTouch = true;
      if (this.touchControlsEl) {
        this.touchControlsEl.classList.remove('hidden');
      }
    };

    if (this.isTouch) showTouch();

    // Left movement joystick
    this.leftZone.addEventListener('touchstart', (e) => {
      showTouch();
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (!this.leftStick.active) {
          this.leftStick.active = true;
          this.leftStick.touchId = t.identifier;
          this._updateStick(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });

    this.leftZone.addEventListener('touchmove', (e) => {
      if (!this.leftStick.active) return;
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this.leftStick.touchId) {
          this._updateStick(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });

    const endLeft = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.leftStick.touchId) {
          this.leftStick.active = false;
          this.leftStick.touchId = null;
          this.leftStick.x = 0;
          this.leftStick.y = 0;
          this.leftKnob.style.transform = 'translate(0px, 0px)';
          break;
        }
      }
    };
    this.leftZone.addEventListener('touchend', endLeft);
    this.leftZone.addEventListener('touchcancel', endLeft);

    // Right-side drag to look & aim
    if (this.lookZone) {
      this.lookZone.addEventListener('touchstart', (e) => {
        showTouch();
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (!this.lookTouch.active) {
            this.lookTouch.active = true;
            this.lookTouch.touchId = t.identifier;
            this.lookTouch.lastX = t.clientX;
            this.lookTouch.lastY = t.clientY;
            break;
          }
        }
      }, { passive: false });

      this.lookZone.addEventListener('touchmove', (e) => {
        if (!this.lookTouch.active) return;
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier === this.lookTouch.touchId) {
            const dx = t.clientX - this.lookTouch.lastX;
            const dy = t.clientY - this.lookTouch.lastY;
            this.lookTouch.lastX = t.clientX;
            this.lookTouch.lastY = t.clientY;
            this.yaw -= dx * 0.0055;
            this.pitch = this._clampPitch(this.pitch - dy * 0.0045);
            break;
          }
        }
      }, { passive: false });

      const endLook = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === this.lookTouch.touchId) {
            this.lookTouch.active = false;
            this.lookTouch.touchId = null;
            break;
          }
        }
      };
      this.lookZone.addEventListener('touchend', endLook);
      this.lookZone.addEventListener('touchcancel', endLook);
    }

    // Large Fire button
    if (this.fireBtn) {
      this.fireBtn.addEventListener('touchstart', (e) => {
        showTouch();
        e.preventDefault();
        this.touchFire = true;
      }, { passive: false });
      this.fireBtn.addEventListener('touchend', () => { this.touchFire = false; });
      this.fireBtn.addEventListener('touchcancel', () => { this.touchFire = false; });
    }

    // Large Jetpack button
    if (this.jetBtn) {
      this.jetBtn.addEventListener('touchstart', (e) => {
        showTouch();
        e.preventDefault();
        this.touchJet = true;
      }, { passive: false });
      this.jetBtn.addEventListener('touchend', () => { this.touchJet = false; });
      this.jetBtn.addEventListener('touchcancel', () => { this.touchJet = false; });
    }
  }

  _updateStick(clientX, clientY) {
    const rect = this.leftZone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = 42;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }

    this.leftKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.leftStick.x = dx / maxRadius;
    this.leftStick.y = dy / maxRadius;
  }

  _applyGentleAimAssist(state) {
    if (!this.isTouch || !state) return;
    const p = state.player;
    let bestBot = null;
    let bestAngleDiff = 0.28;

    for (const bot of state.bots) {
      if (!bot.alive) continue;
      const dx = bot.x - p.x;
      const dz = bot.z - p.z;
      const targetYaw = Math.atan2(-dx, -dz);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < bestAngleDiff) {
        bestAngleDiff = Math.abs(diff);
        bestBot = { bot, diff, dx, dz };
      }
    }

    if (bestBot) {
      this.yaw += bestBot.diff * 0.12;
      const horiz = Math.hypot(bestBot.dx, bestBot.dz);
      const targetPitch = Math.atan2(bestBot.bot.y - p.y, Math.max(0.1, horiz));
      this.pitch = this._clampPitch(this.pitch + (targetPitch - this.pitch) * 0.1);
    }
  }

  getPlayerInput(state) {
    let moveX = 0;
    let moveZ = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ -= 1;

    const jumpOrJet = this.keys.has('Space') || this.touchJet;
    const shoot = this.mouseDown || this.touchFire;

    if (this.leftStick.active) {
      if (Math.abs(this.leftStick.x) > 0.15) moveX = this.leftStick.x;
      if (Math.abs(this.leftStick.y) > 0.15) moveZ = -this.leftStick.y;
    }

    this._applyGentleAimAssist(state);

    const switchWeapon = this.pendingSwitchWeapon;
    const selectWeapon = this.pendingSelectWeapon;
    const reload = this.pendingReload;
    const throwGrenade = this.pendingGrenade;
    const toggleGrenadeType = this.pendingToggleGrenadeType;
    this.pendingSwitchWeapon = false;
    this.pendingSelectWeapon = null;
    this.pendingReload = false;
    this.pendingGrenade = false;
    this.pendingToggleGrenadeType = false;

    return {
      moveX: Math.max(-1, Math.min(1, moveX)),
      moveZ: Math.max(-1, Math.min(1, moveZ)),
      jump: jumpOrJet,
      jetpack: jumpOrJet,
      yaw: this.yaw,
      pitch: this.pitch,
      shoot,
      switchWeapon,
      selectWeapon,
      reload,
      throwGrenade,
      toggleGrenadeType,
      aimingGrenade: this.holdingGrenade,
    };
  }
}
