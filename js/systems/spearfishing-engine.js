(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  class SpearfishingEngine {
    constructor(sceneRenderer) {
      this.scene = sceneRenderer;
      this.active = false;
      this._resetSession();
    }

    _resetSession() {
      this.time = 0;
      this.crosshair = { x: 0.5, y: 0.46 };
      this.fishes = [];
      this.spear = null;
      this.cooldown = 0;
      this.catches = 0;
      this.shots = 0;
      this.oxygen = 100;
      this.message = '移動準星後點擊「發射魚槍」，命中後會拖著魚返回。';
      this.lastCatch = null;
    }

    start() {
      this.active = true;
      this._resetSession();
      this._populate();
    }

    stop() {
      this.active = false;
      this.spear = null;
    }

    _populate() {
      const roster = ['tilapia', 'crucian', 'carp', 'largemouth_bass', 'tilapia', 'carp'];
      this.fishes = roster.map((id, i) => this._createFish(FP.getFishById(id), i));
    }

    _createFish(species, i) {
      const rightward = Math.random() > 0.5 ? 1 : -1;
      return {
        species,
        nx: 0.12 + Math.random() * 0.76,
        ny: 0.18 + Math.random() * 0.58,
        depth: 0.2 + Math.random() * 0.72,
        baseNy: 0.18 + Math.random() * 0.58,
        turnVisual: rightward,
        facing: rightward,
        pitch: (Math.random() - 0.5) * 0.08,
        scale: 0.82 + Math.random() * 0.35,
        speed: 0.035 + Math.random() * 0.05,
        swimPhase: Math.random() * Math.PI * 2,
        drift: 0.35 + Math.random() * 0.8,
        caught: false,
        uid: `${species.id}-${Date.now()}-${i}-${Math.round(Math.random() * 9999)}`
      };
    }

    setAimFromClient(clientX, clientY) {
      if (!this.active) return;
      const rect = this.scene.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      this.crosshair.x = Math.max(0.1, Math.min(0.9, (clientX - rect.left) / rect.width));
      this.crosshair.y = Math.max(0.12, Math.min(0.84, (clientY - rect.top) / rect.height));
    }

    fire() {
      if (!this.active || this.cooldown > 0 || this.spear) return false;
      const originNorm = { x: 0.78, y: 0.84 };
      this.shots += 1;
      this.cooldown = 0.65;
      this.message = '魚槍已發射，觀察魚群動向…';
      this.spear = {
        originNorm,
        targetNorm: { x: this.crosshair.x, y: this.crosshair.y },
        progress: 0,
        speed: 2.0,
        returning: false,
        retractSpeed: 2.8,
        hitFishUid: null,
        tipPx: null,
        lineAlpha: 1
      };
      return true;
    }

    update(dt) {
      if (!this.active) return;
      this.time += dt;
      this.cooldown = Math.max(0, this.cooldown - dt);
      this.oxygen = Math.max(0, this.oxygen - dt * 1.25);
      if (this.oxygen <= 0) {
        this.message = '氧氣不足，請返回水面（原型版暫不處理失敗結算）。';
        this.oxygen = 100;
      }

      for (const fish of this.fishes) {
        if (fish.caught) continue;
        fish.nx += fish.facing * fish.speed * dt;
        fish.ny = fish.baseNy + Math.sin(this.time * fish.drift + fish.uid.length) * 0.04;
        fish.pitch = Math.sin(this.time * fish.drift * 0.8 + fish.uid.length * 0.1) * 0.06;
        fish.swimPhase += dt * (4.4 + fish.speed * 30);
        if (fish.nx > 0.92) fish.facing = fish.turnVisual = -1;
        if (fish.nx < 0.08) fish.facing = fish.turnVisual = 1;
      }

      if (!this.spear) return;

      if (!this.spear.returning) {
        this.spear.progress += dt * this.spear.speed;
        if (!this.spear.hitFishUid) this._checkHit();
        if (this.spear.progress >= 1 || this.spear.hitFishUid) {
          this.spear.returning = true;
          if (!this.spear.hitFishUid) this.message = '沒有命中，重新瞄準再試一次。';
        }
      } else {
        this.spear.progress -= dt * this.spear.retractSpeed;
        this.spear.lineAlpha = Math.max(0.2, this.spear.progress + 0.2);
        if (this.spear.progress <= 0) {
          if (this.spear.hitFishUid && this.lastCatch) {
            this.message = `成功刺中 ${this.lastCatch.fish.name}，魚已拖回身邊！`;
          }
          this.spear = null;
        }
      }

      const hookedFish = this.spear && this.spear.hitFishUid
        ? this.fishes.find((f) => f.uid === this.spear.hitFishUid)
        : null;
      if (hookedFish) {
        const mix = Math.max(0, Math.min(1, this.spear.progress));
        hookedFish.nx = this.spear.originNorm.x + (this.spear.targetNorm.x - this.spear.originNorm.x) * mix;
        hookedFish.ny = this.spear.originNorm.y + (this.spear.targetNorm.y - this.spear.originNorm.y) * mix;
        hookedFish.turnVisual = -1;
        hookedFish.pitch = -0.08;
      }
    }

    _checkHit() {
      const tip = this._getSpearTipPx();
      this.spear.tipPx = tip;
      let closest = null;
      let closestDist = 999;
      for (const fish of this.fishes) {
        if (fish.caught) continue;
        const pt = this.scene.projectWaterPoint(fish.nx, fish.ny);
        const radius = 22 + fish.scale * 18;
        const dist = Math.hypot(pt.x - tip.x, pt.y - tip.y);
        if (dist < radius && dist < closestDist) {
          closest = fish;
          closestDist = dist;
        }
      }
      if (closest) {
        closest.caught = true;
        this.spear.hitFishUid = closest.uid;
        this.catches += 1;
        this.lastCatch = this._buildResult(closest.species);
        this.message = `命中 ${closest.species.name}！魚槍上的拉線正在回收。`;
      }
    }

    _buildResult(species) {
      const lerp = (a, b) => a + Math.random() * (b - a);
      const length = Number(lerp(species.minLength, species.maxLength).toFixed(1));
      const weight = Number(lerp(species.minWeight, species.maxWeight).toFixed(2));
      const value = Math.round(species.basePrice * (0.9 + weight * 0.55));
      return {
        success: true,
        fish: species,
        message: '魚槍成功命中，魚隻已沿著拉線拖回。',
        isNewRecord: false,
        length,
        weight,
        value,
        exp: species.expReward,
        uid: null,
        fromSpearfishing: true
      };
    }

    consumeResult() {
      const res = this.lastCatch;
      this.lastCatch = null;
      if (res) {
        const next = this._createFish(FP.getFishById(['tilapia', 'crucian', 'carp', 'largemouth_bass'][Math.floor(Math.random() * 4)]), this.fishes.length + 1);
        const idx = this.fishes.findIndex((f) => f.caught && f.uid !== (this.spear && this.spear.hitFishUid));
        if (idx >= 0) this.fishes[idx] = next;
        else {
          const caughtIdx = this.fishes.findIndex((f) => f.caught);
          if (caughtIdx >= 0) this.fishes[caughtIdx] = next;
        }
      }
      return res;
    }

    _getSpearTipPx() {
      const from = this.scene.projectWaterPoint(this.spear.originNorm.x, this.spear.originNorm.y);
      const to = this.scene.projectWaterPoint(this.spear.targetNorm.x, this.spear.targetNorm.y);
      const mix = Math.max(0, Math.min(1, this.spear.progress));
      return {
        x: from.x + (to.x - from.x) * mix,
        y: from.y + (to.y - from.y) * mix
      };
    }

    render(ctx) {
      if (!this.active) return;
      const ordered = [...this.fishes].sort((a, b) => a.depth - b.depth);
      for (const fish of ordered) {
        if (fish.caught && (!this.spear || this.spear.hitFishUid !== fish.uid)) continue;
        const pt = this.scene.projectWaterPoint(fish.nx, fish.ny);
        FP.FishRenderer.drawFish(ctx, fish.species, {
          x: pt.x,
          y: pt.y,
          scale: fish.scale * pt.scale * 1.4,
          swimPhase: fish.swimPhase,
          amplitude: fish.caught ? 3.6 : 4.6,
          turnVisual: fish.turnVisual,
          pitch: fish.pitch,
          alpha: 0.82
        });
      }

      this._drawCrosshair(ctx);
      this._drawSpeargun(ctx);
      this._drawSpearLine(ctx);
      this._drawHudOverlay(ctx);
    }

    _drawCrosshair(ctx) {
      const x = this.crosshair.x * this.scene.width;
      const y = this.crosshair.y * this.scene.height;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.moveTo(x - 24, y);
      ctx.lineTo(x - 7, y);
      ctx.moveTo(x + 7, y);
      ctx.lineTo(x + 24, y);
      ctx.moveTo(x, y - 24);
      ctx.lineTo(x, y - 7);
      ctx.moveTo(x, y + 7);
      ctx.lineTo(x, y + 24);
      ctx.stroke();
      ctx.restore();
    }

    _drawSpeargun(ctx) {
      const x = this.scene.width * 0.84;
      const y = this.scene.height * 0.85;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.18 + (this.crosshair.x - 0.5) * 0.22);
      ctx.scale(Math.max(0.95, this.scene.width / 900), Math.max(0.95, this.scene.width / 900));

      const wood = ctx.createLinearGradient(-90, 0, 20, 0);
      wood.addColorStop(0, '#654728');
      wood.addColorStop(0.5, '#9a6a3a');
      wood.addColorStop(1, '#c0914d');
      ctx.fillStyle = wood;
      ctx.beginPath();
      ctx.moveTo(-110, -10);
      ctx.lineTo(8, -8);
      ctx.lineTo(12, 4);
      ctx.lineTo(-72, 12);
      ctx.lineTo(-110, 10);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-112, -12);
      ctx.quadraticCurveTo(-78, -34, -44, -16);
      ctx.moveTo(-112, 14);
      ctx.quadraticCurveTo(-78, 34, -44, 16);
      ctx.stroke();

      ctx.fillStyle = '#31383d';
      ctx.fillRect(-4, -5, 64, 6);
      ctx.fillStyle = '#d7e6ec';
      ctx.fillRect(40, -3, 40, 2);
      ctx.fillStyle = '#232b31';
      ctx.fillRect(-54, 10, 22, 18);
      ctx.restore();
    }

    _drawSpearLine(ctx) {
      if (!this.spear) return;
      const from = this.scene.projectWaterPoint(this.spear.originNorm.x, this.spear.originNorm.y);
      const to = this._getSpearTipPx();
      ctx.save();
      ctx.strokeStyle = `rgba(245, 248, 255, ${this.spear.lineAlpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.fillStyle = '#dfe7ef';
      ctx.fillRect(to.x - 18, to.y - 2, 36, 4);
      ctx.restore();
    }

    _drawHudOverlay(ctx) {
      const w = this.scene.width;
      const h = this.scene.height;
      ctx.save();
      ctx.fillStyle = 'rgba(6, 22, 31, 0.44)';
      ctx.fillRect(w * 0.04, h * 0.88, w * 0.42, 46);
      ctx.fillStyle = '#dcebf2';
      ctx.font = '16px sans-serif';
      ctx.fillText(this.message, w * 0.05, h * 0.91 + 18);
      ctx.restore();
    }

    getSnapshot() {
      return {
        active: this.active,
        catches: this.catches,
        shots: this.shots,
        oxygen: Math.round(this.oxygen),
        fishCount: this.fishes.filter((f) => !f.caught).length,
        lastCatch: this.lastCatch,
        message: this.message
      };
    }
  }

  FP.SpearfishingEngine = SpearfishingEngine;
})(window);
