/**
 * ==========================================================================
 * fishing-engine.js — 核心釣魚有限狀態機與物理引擎
 *
 * 【計算機概論重點展示】
 * 1. 有限狀態機 (FSM)：明確定義等待、蓄力、拋竿、候魚、上鉤、搏鬥與結算流程。
 * 2. 水下魚鉤座標分離：精確追蹤 hookPos 與 bobber 位置，供後續階段魚群碰撞偵測使用。
 * 3. 防呆與數值計算：防止重複觸發結算，並透過加權隨機與體重比計算價值與經驗值。
 * ==========================================================================
 */

(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  class FishingEngine {
    constructor(sceneRenderer, callbacks = {}) {
      this.scene = sceneRenderer;
      this.callbacks = callbacks;

      this.phase = FP.STATES.IDLE;
      this.isHoldingInput = false;
      this.resultLocked = false; // 防止重複觸發領獎或重複失敗結算

      this.castPower = 0;
      this.chargeDir = 1;

      this.castElapsed = 0;
      this.castStart = { x: 0, y: 0 };
      this.castTarget = { x: 0, y: 0 };

      // 水面浮標與實際水下魚鉤座標
      this.bobber = { x: 0, y: 0, baseX: 0, baseY: 0, tilt: 0 };
      this.hookPos = { x: 0, y: 0 };

      this.waitTimer = 0;
      this.biteTimer = 0;
      this.rippleCooldown = 0;

      this.currentFish = null;
      this.tension = 0;
      this.fishStamina = 100;
      this.fishMaxStamina = 100;
      this.distance = 16;
      this.maxDistance = 16;
      this.highDangerTimer = 0;
      this.lowDangerTimer = 0;
      this.isFishSurging = false;
      this.surgeTimer = 0;

      this.stats = {
        catchCount: 0,
        coins: 0,
        exp: 0
      };

      // 本次遊玩個人最重紀錄表
      this.personalRecords = {};
      this.lastResult = null;
    }

    getSnapshot() {
      return {
        phase: this.phase,
        castPower: this.castPower,
        bobber: this.bobber,
        hookPos: this.hookPos,
        tension: this.tension,
        fishStamina: this.fishStamina,
        fishMaxStamina: this.fishMaxStamina,
        distance: this.distance,
        maxDistance: this.maxDistance,
        isFishSurging: this.isFishSurging,
        currentFish: this.currentFish,
        stats: this.stats,
        lastResult: this.lastResult
      };
    }

    handlePressStart() {
      if (this.isHoldingInput) return;
      this.isHoldingInput = true;

      const S = FP.STATES;
      if (this.phase === S.IDLE) {
        this.resultLocked = false;
        this.castPower = FP.CONFIG.MIN_CAST_POWER;
        this.chargeDir = 1;
        this._setPhase(S.CHARGING);
      } else if (this.phase === S.WAITING) {
        this.isHoldingInput = false;
        this._setPhase(S.IDLE);
      } else if (this.phase === S.BITING) {
        this._enterFightingPhase();
      }
    }

    handlePressEnd() {
      if (!this.isHoldingInput) return;
      this.isHoldingInput = false;

      if (this.phase === FP.STATES.CHARGING) {
        this._launchCast();
      }
    }

    /**
     * 安全中止按住狀態（用於視窗失焦、切換分頁或 pointercancel）
     */
    cancelHoldSafely() {
      if (!this.isHoldingInput) return;
      if (this.phase === FP.STATES.CHARGING) {
        this.handlePressEnd();
      } else {
        this.isHoldingInput = false;
      }
    }

    resetToIdle() {
      this.isHoldingInput = false;
      this.resultLocked = false;
      this.currentFish = null;
      this.lastResult = null;
      this._setPhase(FP.STATES.IDLE);
    }

    update(dt) {
      const S = FP.STATES;
      switch (this.phase) {
        case S.CHARGING:
          this._updateCharging(dt);
          break;
        case S.CASTING:
          this._updateCasting(dt);
          break;
        case S.WAITING:
          this._updateWaiting(dt);
          break;
        case S.BITING:
          this._updateBiting(dt);
          break;
        case S.FIGHTING:
          this._updateFighting(dt);
          break;
        default:
          break;
      }
    }

    _updateCharging(dt) {
      const cfg = FP.CONFIG;
      this.castPower += this.chargeDir * cfg.CHARGE_SPEED * dt;
      if (this.castPower >= 1) {
        this.castPower = 1;
        this.chargeDir = -1;
      } else if (this.castPower <= cfg.MIN_CAST_POWER) {
        this.castPower = cfg.MIN_CAST_POWER;
        this.chargeDir = 1;
      }
    }

    _launchCast() {
      const anchor = this.scene.getRodAnchor();
      const waterY = this.scene.getWaterY();
      const w = this.scene.width;

      const minX = w * 0.38;
      const maxX = w * 0.88;
      const targetX = minX + (maxX - minX) * this.castPower;

      this.castStart = { x: anchor.tipX, y: anchor.tipY };
      this.castTarget = { x: targetX, y: waterY + 2 };
      this.castElapsed = 0;
      this.bobber.x = this.castStart.x;
      this.bobber.y = this.castStart.y;
      this.bobber.tilt = 0;
      this.hookPos.x = this.bobber.x;
      this.hookPos.y = this.bobber.y;

      this.maxDistance = Number((8 + this.castPower * 16).toFixed(1));
      this.distance = this.maxDistance;

      this._setPhase(FP.STATES.CASTING);
    }

    _updateCasting(dt) {
      const duration = FP.CONFIG.CAST_FLIGHT_DURATION;
      this.castElapsed += dt;
      const t = Math.min(1, this.castElapsed / duration);

      const arcHeight = 85 + this.castPower * 55;
      this.bobber.x = this.castStart.x + (this.castTarget.x - this.castStart.x) * t;
      const linearY = this.castStart.y + (this.castTarget.y - this.castStart.y) * t;
      this.bobber.y = linearY - Math.sin(t * Math.PI) * arcHeight;
      this.bobber.tilt = (1 - t) * 0.45;
      this.hookPos.x = this.bobber.x;
      this.hookPos.y = this.bobber.y + 8;

      if (t >= 1) {
        this.bobber.baseX = this.castTarget.x;
        this.bobber.baseY = this.castTarget.y;
        this.bobber.x = this.castTarget.x;
        this.bobber.y = this.castTarget.y;
        this.bobber.tilt = 0;
        this.hookPos.x = this.bobber.x;
        this.hookPos.y = this.bobber.y + FP.CONFIG.HOOK_DEPTH_OFFSET;

        this.scene.spawnRipple(this.bobber.x, this.bobber.y, 56, 1.1);
        this.scene.spawnSplash(this.bobber.x, this.bobber.y, 12, 0.9);

        const cfg = FP.CONFIG;
        this.waitTimer =
          cfg.MIN_WAIT_TIME + Math.random() * (cfg.MAX_WAIT_TIME - cfg.MIN_WAIT_TIME);
        this.rippleCooldown = 0.8;
        this._setPhase(FP.STATES.WAITING);
      }
    }

    _updateWaiting(dt) {
      const t = this.scene.time;
      this.bobber.x = this.bobber.baseX + Math.sin(t * 1.4) * 2;
      this.bobber.y = this.bobber.baseY + Math.sin(t * 2.8) * 2.2;
      this.bobber.tilt = Math.sin(t * 1.9) * 0.06;

      this.hookPos.x = this.bobber.x + Math.sin(t * 1.1) * 3;
      this.hookPos.y = this.bobber.y + FP.CONFIG.HOOK_DEPTH_OFFSET;

      this.rippleCooldown -= dt;
      if (this.rippleCooldown <= 0) {
        this.scene.spawnRipple(this.bobber.x, this.bobber.y, 26, 0.45);
        this.rippleCooldown = 1.6 + Math.random() * 1.2;
      }

      this.waitTimer -= dt;
      if (this.waitTimer <= 0) {
        this.currentFish = this._pickRandomFish();
        this.biteTimer = FP.CONFIG.BITE_WINDOW_SECONDS;
        this.rippleCooldown = 0;
        this._setPhase(FP.STATES.BITING);
      }
    }

    _updateBiting(dt) {
      const t = this.scene.time;
      this.bobber.x = this.bobber.baseX + Math.sin(t * 28) * 3.5;
      this.bobber.y = this.bobber.baseY + 8 + Math.abs(Math.sin(t * 18)) * 6;
      this.bobber.tilt = Math.sin(t * 22) * 0.35;

      this.hookPos.x = this.bobber.x + Math.sin(t * 22) * 5;
      this.hookPos.y = this.bobber.y + FP.CONFIG.HOOK_DEPTH_OFFSET;

      this.rippleCooldown -= dt;
      if (this.rippleCooldown <= 0) {
        this.scene.spawnRipple(this.bobber.x, this.scene.getWaterY(), 42, 0.9);
        this.rippleCooldown = 0.32;
      }

      this.biteTimer -= dt;
      if (this.biteTimer <= 0) {
        this._triggerFail('提竿太慢，魚兒吃掉魚餌溜走了！');
      }
    }

    _enterFightingPhase() {
      const cfg = FP.CONFIG;
      this.tension = cfg.INITIAL_TENSION;
      this.fishMaxStamina = this.currentFish.stamina;
      this.fishStamina = this.fishMaxStamina;
      this.highDangerTimer = 0;
      this.lowDangerTimer = 0;
      this.isFishSurging = false;
      this.surgeTimer = 1.0 + Math.random() * 1.4;

      this.scene.spawnSplash(this.bobber.x, this.scene.getWaterY(), 18, 1.15);
      this.scene.spawnRipple(this.bobber.x, this.scene.getWaterY(), 64, 1.3);

      this._setPhase(FP.STATES.FIGHTING);
    }

    _updateFighting(dt) {
      const cfg = FP.CONFIG;
      const fish = this.currentFish;

      this.surgeTimer -= dt;
      if (this.surgeTimer <= 0) {
        this.isFishSurging = !this.isFishSurging;
        this.surgeTimer = this.isFishSurging
          ? 0.85 + Math.random() * 1.05
          : 1.4 + Math.random() * 1.6;

        if (this.isFishSurging) {
          this.scene.spawnSplash(this.bobber.x, this.scene.getWaterY(), 10, 0.8);
        }
      }

      const surgeMultiplier = this.isFishSurging ? 1.44 * fish.strength : 0.9;
      if (this.isHoldingInput) {
        this.tension += cfg.TENSION_REEL_RATE * surgeMultiplier * dt;
      } else {
        const releaseScale = this.isFishSurging ? 0.68 : 1.0;
        this.tension -= cfg.TENSION_RELEASE_RATE * releaseScale * dt;
      }
      this.tension = Math.max(0, Math.min(100, this.tension));

      if (this.tension >= cfg.DANGER_HIGH_THRESHOLD) {
        this.highDangerTimer += dt;
        this.lowDangerTimer = Math.max(0, this.lowDangerTimer - dt);
        if (this.highDangerTimer >= cfg.BREAK_GRACE_SECONDS) {
          this._triggerFail('魚線張力過高，啪的一聲斷線了！');
          return;
        }
      } else if (this.tension <= cfg.DANGER_LOW_THRESHOLD) {
        this.lowDangerTimer += dt;
        this.highDangerTimer = Math.max(0, this.highDangerTimer - dt);
        if (this.lowDangerTimer >= cfg.ESCAPE_GRACE_SECONDS) {
          this._triggerFail('魚線過於鬆弛，魚兒趁機脫鉤逃跑了！');
          return;
        }
      } else {
        this.highDangerTimer = Math.max(0, this.highDangerTimer - dt * 1.5);
        this.lowDangerTimer = Math.max(0, this.lowDangerTimer - dt * 1.5);
      }

      if (this.isHoldingInput && this.tension >= cfg.SAFE_TENSION_MIN) {
        const inSweetZone = this.tension <= cfg.SAFE_TENSION_MAX;
        const efficiency = inSweetZone ? 1.15 : 0.78;
        const staminaDrain = (cfg.STAMINA_DRAIN_BASE / fish.strength) * efficiency;
        this.fishStamina = Math.max(0, this.fishStamina - staminaDrain * dt);

        const tiredBonus = this.fishStamina <= 0 ? 1.9 : 1.0;
        this.distance = Math.max(0, this.distance - cfg.REEL_DISTANCE_SPEED * efficiency * tiredBonus * dt);
      } else if (this.isFishSurging && !this.isHoldingInput) {
        this.distance = Math.min(this.maxDistance + 2, this.distance + 1.15 * fish.strength * dt);
      }

      const anchor = this.scene.getRodAnchor();
      const waterY = this.scene.getWaterY();
      const progressRatio = Math.min(1, Math.max(0, this.distance / this.maxDistance));
      const nearShoreX = anchor.tipX + 45;
      const targetBobberX = nearShoreX + (this.bobber.baseX - nearShoreX) * progressRatio;
      const fightJitter = this.isFishSurging
        ? Math.sin(this.scene.time * 26) * 8
        : Math.sin(this.scene.time * 7) * 3;

      this.bobber.x = targetBobberX + fightJitter;
      this.bobber.y = waterY + 4 + (this.isFishSurging ? 5 : 1);
      this.bobber.tilt = -0.35;
      this.hookPos.x = this.bobber.x + 14;
      this.hookPos.y = waterY + FP.CONFIG.HOOK_DEPTH_OFFSET + 6;

      if (Math.random() < dt * (this.isFishSurging ? 5.5 : 1.8)) {
        this.scene.spawnRipple(this.bobber.x, waterY, 34, this.isFishSurging ? 0.9 : 0.45);
      }

      if (this.fishStamina <= 0 && this.distance <= 1.2) {
        this._triggerCatch();
      }
    }

    _triggerCatch() {
      if (this.resultLocked) return;
      this.resultLocked = true;
      this.isHoldingInput = false;

      const fish = this.currentFish;
      const ratio = Math.random();
      const weight = Number(
        (fish.minWeight + ratio * (fish.maxWeight - fish.minWeight)).toFixed(2)
      );
      const length = Number(
        (fish.minLength + ratio * (fish.maxLength - fish.minLength)).toFixed(1)
      );

      const midWeight = (fish.minWeight + fish.maxWeight) * 0.5;
      const weightFactor = 0.78 + (weight / midWeight) * 0.42;
      const value = Math.max(10, Math.round(fish.basePrice * weightFactor));
      const exp = Math.round(fish.expReward * (0.85 + ratio * 0.35));

      const prevBest = this.personalRecords[fish.id] || 0;
      const isNewRecord = weight > prevBest;
      if (isNewRecord) {
        this.personalRecords[fish.id] = weight;
      }

      this.stats.catchCount += 1;
      this.stats.coins += value;
      this.stats.exp += exp;

      this.lastResult = {
        success: true,
        fish,
        length,
        weight,
        value,
        exp,
        isNewRecord,
        message: isNewRecord ? '刷新個人體重紀錄！' : '成功將魚兒拉上岸！'
      };

      this._setPhase(FP.STATES.CAUGHT);
      if (typeof this.callbacks.onResult === 'function') {
        this.callbacks.onResult(this.lastResult);
      }
    }

    _triggerFail(reason) {
      if (this.resultLocked) return;
      this.resultLocked = true;
      this.isHoldingInput = false;

      this.lastResult = {
        success: false,
        fish: this.currentFish,
        message: reason
      };

      this._setPhase(FP.STATES.FAILED);
      if (typeof this.callbacks.onResult === 'function') {
        this.callbacks.onResult(this.lastResult);
      }
    }

    _pickRandomFish() {
      const pool = FP.STARTER_FISH_POOL;
      let totalWeight = 0;
      for (let i = 0; i < pool.length; i++) totalWeight += pool[i].weight;

      let roll = Math.random() * totalWeight;
      for (let i = 0; i < pool.length; i++) {
        roll -= pool[i].weight;
        if (roll <= 0) return pool[i];
      }
      return pool[0];
    }

    _setPhase(nextPhase) {
      this.phase = nextPhase;
      if (typeof this.callbacks.onStateChange === 'function') {
        this.callbacks.onStateChange(nextPhase, this.getSnapshot());
      }
    }
  }

  FP.FishingEngine = FishingEngine;
})(window);
