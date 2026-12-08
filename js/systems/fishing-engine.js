/**
 * ==========================================================================
 * fishing-engine.js — 核心釣魚有限狀態機、標準化座標與持久化進度引擎
 *
 * 【計算機概論重點展示】
 * 1. 標準化空間運算：以 (nx, ny) 記錄浮標與水下魚鉤位置，實現三視角無縫切換。
 * 2. 碰撞與距離偵測：使魚群游向實際水下魚鉤 (hookNorm)，確保咬餌與捕獲物種一致。
 * 3. 交易與狀態原子性：防止重複領獎、重複出售背包魚獲與存檔狀態不同步。
 * ==========================================================================
 */

(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  class FishingEngine {
    constructor(sceneRenderer, fishSchool, callbacks = {}) {
      this.scene = sceneRenderer;
      this.fishSchool = fishSchool;
      this.callbacks = callbacks;

      // 從 localStorage 載入並驗證玩家進度
      this.saveData = FP.StorageSystem.load();
      this.scene.setQuality(this.saveData.settings.quality);
      this.scene.setViewMode(this.saveData.settings.viewMode);

      this.phase = FP.STATES.IDLE;
      this.isHoldingInput = false;
      this.resultLocked = false;

      this.castPower = 0;
      this.chargeDir = 1;
      this.castElapsed = 0;
      this.castFlightT = 0;
      this.castTargetNx = 0.62;

      // 標準化水面浮標與水下魚鉤座標 (nx: 0..1 水平, ny: 0..1 水深)
      this.bobberNorm = { nx: 0.62, baseNx: 0.62, bobOffsetPx: 0, tilt: 0 };
      this.hookNorm = { nx: 0.62, ny: FP.CONFIG.HOOK_DEPTH_NORM };

      this.waitTimer = 0;
      this.approachStarted = false;
      this.approachingFishEntity = null;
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

      this.lastResult = null;
    }

    _persist() {
      FP.StorageSystem.save(this.saveData);
    }

    setQuality(qualityKey) {
      if (!FP.QUALITY_PRESETS[qualityKey]) return;
      this.saveData.settings.quality = qualityKey;
      this.scene.setQuality(qualityKey);
      this._persist();
      this._notifyGearChange();
    }

    setViewMode(viewMode) {
      if (!Object.values(FP.VIEW_MODES).includes(viewMode)) return;
      this.saveData.settings.viewMode = viewMode;
      this.scene.setViewMode(viewMode);
      this._persist();
      this._notifyGearChange();
    }

    equipBait(baitId) {
      if (this.phase !== FP.STATES.IDLE) return false;
      const count = this.saveData.baitInventory[baitId];
      if (count === 0) return false;
      this.saveData.equippedBaitId = baitId;
      this._persist();
      this._notifyGearChange();
      return true;
    }

    buyBait(baitId) {
      const bait = FP.getBaitById(baitId);
      if (!bait || bait.price <= 0) return { ok: false, msg: '此魚餌無需購買' };
      if (this.saveData.coins < bait.price) return { ok: false, msg: '金幣不足！' };

      this.saveData.coins -= bait.price;
      this.saveData.baitInventory[baitId] = (this.saveData.baitInventory[baitId] || 0) + bait.packSize;
      this.saveData.equippedBaitId = baitId;
      this._persist();
      this._notifyGearChange();
      return { ok: true, msg: `已購買 ${bait.name} ×${bait.packSize} 並自動裝備！` };
    }

    buyOrEquipRod(rodId) {
      const rod = FP.getRodById(rodId);
      if (!rod) return { ok: false, msg: '找不到指定魚竿' };

      if (this.saveData.ownedRods.includes(rodId)) {
        this.saveData.equippedRodId = rodId;
        this._persist();
        this._notifyGearChange();
        return { ok: true, msg: `已裝備「${rod.name}」！` };
      }

      if (this.saveData.coins < rod.price) {
        return { ok: false, msg: '金幣不足，先多釣幾條魚吧！' };
      }

      this.saveData.coins -= rod.price;
      this.saveData.ownedRods.push(rodId);
      this.saveData.equippedRodId = rodId;
      this._persist();
      this._notifyGearChange();
      return { ok: true, msg: `成功購入並裝備「${rod.name}」！` };
    }

    sellBagItem(uid) {
      const idx = this.saveData.bag.findIndex((item) => item.uid === uid);
      if (idx === -1) return null; // 防止重複出售同一筆魚獲
      const [sold] = this.saveData.bag.splice(idx, 1);
      this.saveData.coins += sold.value;
      this._persist();
      this._notifyGearChange();
      return sold;
    }

    sellAllBagItems() {
      if (this.saveData.bag.length === 0) return 0;
      let total = 0;
      for (let i = 0; i < this.saveData.bag.length; i++) {
        total += this.saveData.bag[i].value;
      }
      this.saveData.bag = [];
      this.saveData.coins += total;
      this._persist();
      this._notifyGearChange();
      return total;
    }

    resetAllSaveData() {
      this.saveData = FP.StorageSystem.reset();
      this.scene.setQuality(this.saveData.settings.quality);
      this.scene.setViewMode(this.saveData.settings.viewMode);
      this.resetToIdle();
      this._notifyGearChange();
    }

    getSnapshot() {
      return {
        phase: this.phase,
        viewMode: this.saveData.settings.viewMode,
        quality: this.saveData.settings.quality,
        equippedRodId: this.saveData.equippedRodId,
        currentRod: FP.getRodById(this.saveData.equippedRodId),
        currentBait: FP.getBaitById(this.saveData.equippedBaitId),
        baitInventory: this.saveData.baitInventory,
        ownedRods: this.saveData.ownedRods,
        castPower: this.castPower,
        castFlightT: this.castFlightT,
        castTargetNx: this.castTargetNx,
        bobberNorm: this.bobberNorm,
        hookNorm: this.hookNorm,
        tension: this.tension,
        fishStamina: this.fishStamina,
        fishMaxStamina: this.fishMaxStamina,
        distance: this.distance,
        maxDistance: this.maxDistance,
        isFishSurging: this.isFishSurging,
        currentFish: this.currentFish,
        stats: {
          catchCount: this.saveData.catchCount,
          coins: this.saveData.coins,
          exp: this.saveData.exp,
          bagCount: this.saveData.bag.length
        },
        encyclopedia: this.saveData.encyclopedia,
        bag: this.saveData.bag,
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
        this.fishSchool.releaseHookedFish();
        this.approachingFishEntity = null;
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
      this.approachingFishEntity = null;
      this.lastResult = null;
      this.fishSchool.releaseHookedFish();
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
      // 消耗一份非免費魚餌（若數量耗盡自動切回麵糰餌）
      const baitId = this.saveData.equippedBaitId;
      const count = this.saveData.baitInventory[baitId];
      if (count > 0) {
        this.saveData.baitInventory[baitId] = count - 1;
        if (this.saveData.baitInventory[baitId] === 0) {
          this.saveData.equippedBaitId = 'dough';
        }
        this._persist();
        this._notifyGearChange();
      }

      this.castTargetNx = 0.38 + this.castPower * 0.48;
      this.castElapsed = 0;
      this.castFlightT = 0;
      this.bobberNorm.nx = this.castTargetNx;
      this.bobberNorm.baseNx = this.castTargetNx;
      this.bobberNorm.bobOffsetPx = 0;
      this.bobberNorm.tilt = 0;
      this.hookNorm.nx = this.castTargetNx;
      this.hookNorm.ny = FP.CONFIG.HOOK_DEPTH_NORM;

      this.maxDistance = Number((8 + this.castPower * 16).toFixed(1));
      this.distance = this.maxDistance;

      this._setPhase(FP.STATES.CASTING);
    }

    _updateCasting(dt) {
      const duration = FP.CONFIG.CAST_FLIGHT_DURATION;
      this.castElapsed += dt;
      this.castFlightT = Math.min(1, this.castElapsed / duration);

      if (this.castFlightT >= 1) {
        this.bobberNorm.nx = this.castTargetNx;
        this.bobberNorm.baseNx = this.castTargetNx;
        this.bobberNorm.bobOffsetPx = 0;
        this.bobberNorm.tilt = 0;
        this.hookNorm.nx = this.castTargetNx;
        this.hookNorm.ny = FP.CONFIG.HOOK_DEPTH_NORM;

        this.scene.spawnRipple(this.bobberNorm.nx, 56, 1.1);
        this.scene.spawnSplash(this.bobberNorm.nx, 12, 0.9);

        const cfg = FP.CONFIG;
        const bait = FP.getBaitById(this.saveData.equippedBaitId);
        const baseWait = cfg.MIN_WAIT_TIME + Math.random() * (cfg.MAX_WAIT_TIME - cfg.MIN_WAIT_TIME);
        this.waitTimer = baseWait / (bait.biteSpeed || 1);
        this.approachStarted = false;
        this.approachingFishEntity = null;
        this.currentFish = this._pickWeightedFish(bait);
        this.rippleCooldown = 0.8;

        this._setPhase(FP.STATES.WAITING);
      }
    }

    _updateWaiting(dt) {
      const t = this.scene.time;
      this.bobberNorm.nx = this.bobberNorm.baseNx + Math.sin(t * 1.4) * 0.002;
      this.bobberNorm.bobOffsetPx = Math.sin(t * 2.8) * 2.2;
      this.bobberNorm.tilt = Math.sin(t * 1.9) * 0.06;

      this.hookNorm.nx = this.bobberNorm.nx + Math.sin(t * 1.1) * 0.004;
      this.hookNorm.ny = FP.CONFIG.HOOK_DEPTH_NORM + Math.sin(t * 1.6) * 0.01;

      this.rippleCooldown -= dt;
      if (this.rippleCooldown <= 0) {
        this.scene.spawnRipple(this.bobberNorm.nx, 26, 0.45);
        this.rippleCooldown = 1.6 + Math.random() * 1.2;
      }

      this.waitTimer -= dt;
      if (!this.approachStarted && this.waitTimer <= 2.3) {
        this.approachStarted = true;
        this.approachingFishEntity = this.fishSchool.assignBiteFish(this.currentFish, this.hookNorm);
        // 確保最終結算魚種與實際游向魚鉤的魚完全一致
        this.currentFish = this.approachingFishEntity.species;
      }

      const fishAtHook =
        this.approachingFishEntity && this.approachingFishEntity.mode === 'NIBBLE';

      if (this.waitTimer <= 0 && (fishAtHook || this.waitTimer <= -1.4)) {
        this.biteTimer = FP.CONFIG.BITE_WINDOW_SECONDS;
        this.rippleCooldown = 0;
        this._setPhase(FP.STATES.BITING);
      }
    }

    _updateBiting(dt) {
      const t = this.scene.time;
      this.bobberNorm.nx = this.bobberNorm.baseNx + Math.sin(t * 28) * 0.004;
      this.bobberNorm.bobOffsetPx = 7 + Math.abs(Math.sin(t * 18)) * 6;
      this.bobberNorm.tilt = Math.sin(t * 22) * 0.35;

      this.hookNorm.nx = this.bobberNorm.nx + Math.sin(t * 22) * 0.006;
      this.hookNorm.ny = FP.CONFIG.HOOK_DEPTH_NORM + 0.025;

      this.rippleCooldown -= dt;
      if (this.rippleCooldown <= 0) {
        this.scene.spawnRipple(this.bobberNorm.nx, 42, 0.9);
        this.rippleCooldown = 0.32;
      }

      this.biteTimer -= dt;
      if (this.biteTimer <= 0) {
        this.fishSchool.releaseHookedFish();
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

      if (this.approachingFishEntity) {
        this.approachingFishEntity.mode = 'HOOKED';
      }

      this.scene.spawnSplash(this.bobberNorm.nx, 18, 1.15);
      this.scene.spawnRipple(this.bobberNorm.nx, 64, 1.3);

      this._setPhase(FP.STATES.FIGHTING);
    }

    _updateFighting(dt) {
      const cfg = FP.CONFIG;
      const fish = this.currentFish;
      const rod = FP.getRodById(this.saveData.equippedRodId);

      this.surgeTimer -= dt;
      if (this.surgeTimer <= 0) {
        this.isFishSurging = !this.isFishSurging;
        this.surgeTimer = this.isFishSurging
          ? 0.85 + Math.random() * 1.05
          : 1.4 + Math.random() * 1.6;

        if (this.isFishSurging) {
          this.scene.spawnSplash(this.bobberNorm.nx, 10, 0.8);
        }
      }

      const surgeMultiplier = this.isFishSurging ? 1.42 * fish.strength : 0.9;
      if (this.isHoldingInput) {
        this.tension += (cfg.TENSION_REEL_RATE * surgeMultiplier * dt) / rod.tensionStability;
      } else {
        const releaseScale = this.isFishSurging ? 0.68 : 1.0;
        this.tension -= cfg.TENSION_RELEASE_RATE * releaseScale * dt;
      }
      this.tension = Math.max(0, Math.min(100, this.tension));

      if (this.tension >= cfg.DANGER_HIGH_THRESHOLD) {
        this.highDangerTimer += dt;
        this.lowDangerTimer = Math.max(0, this.lowDangerTimer - dt);
        if (this.highDangerTimer >= cfg.BREAK_GRACE_SECONDS) {
          this.fishSchool.releaseHookedFish();
          this._triggerFail('魚線張力過高，啪的一聲斷線了！');
          return;
        }
      } else if (this.tension <= cfg.DANGER_LOW_THRESHOLD) {
        this.lowDangerTimer += dt;
        this.highDangerTimer = Math.max(0, this.highDangerTimer - dt);
        if (this.lowDangerTimer >= cfg.ESCAPE_GRACE_SECONDS) {
          this.fishSchool.releaseHookedFish();
          this._triggerFail('魚線過於鬆弛，魚兒趁機脫鉤逃跑了！');
          return;
        }
      } else {
        this.highDangerTimer = Math.max(0, this.highDangerTimer - dt * 1.5);
        this.lowDangerTimer = Math.max(0, this.lowDangerTimer - dt * 1.5);
      }

      if (this.isHoldingInput && this.tension >= cfg.SAFE_TENSION_MIN) {
        const inSweetZone = this.tension <= cfg.SAFE_TENSION_MAX;
        const efficiency = (inSweetZone ? 1.15 : 0.78) * rod.reelPower;
        const staminaDrain = (cfg.STAMINA_DRAIN_BASE / fish.strength) * efficiency;
        this.fishStamina = Math.max(0, this.fishStamina - staminaDrain * dt);

        const tiredBonus = this.fishStamina <= 0 ? 1.9 : 1.0;
        this.distance = Math.max(
          0,
          this.distance - cfg.REEL_DISTANCE_SPEED * efficiency * tiredBonus * dt
        );
      } else if (this.isFishSurging && !this.isHoldingInput) {
        this.distance = Math.min(this.maxDistance + 2, this.distance + 1.15 * fish.strength * dt);
      }

      const progressRatio = Math.min(1, Math.max(0, this.distance / this.maxDistance));
      const nearShoreNx = 0.29;
      const targetNx = nearShoreNx + (this.bobberNorm.baseNx - nearShoreNx) * progressRatio;
      const fightJitter = this.isFishSurging
        ? Math.sin(this.scene.time * 26) * 0.008
        : Math.sin(this.scene.time * 7) * 0.003;

      this.bobberNorm.nx = targetNx + fightJitter;
      this.bobberNorm.bobOffsetPx = this.isFishSurging ? 5 : 1;
      this.bobberNorm.tilt = -0.35;
      this.hookNorm.nx = this.bobberNorm.nx + 0.012;
      this.hookNorm.ny = FP.CONFIG.HOOK_DEPTH_NORM + 0.06 + (this.isFishSurging ? 0.04 : 0);

      if (Math.random() < dt * (this.isFishSurging ? 5.5 : 1.8)) {
        this.scene.spawnRipple(this.bobberNorm.nx, 34, this.isFishSurging ? 0.9 : 0.45);
      }

      if (this.fishStamina <= 0 && this.distance <= 1.2) {
        this._triggerCatch();
      }
    }

    _triggerCatch() {
      if (this.resultLocked) return;
      this.resultLocked = true;
      this.isHoldingInput = false;
      this.fishSchool.releaseHookedFish();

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

      // 更新圖鑑紀錄與個人最重紀錄
      const prevRec = this.saveData.encyclopedia[fish.id];
      const isNewDiscovery = !prevRec;
      const isNewRecord = !prevRec || weight > prevRec.maxWeight;
      this.saveData.encyclopedia[fish.id] = {
        count: (prevRec ? prevRec.count : 0) + 1,
        maxWeight: prevRec ? Math.max(prevRec.maxWeight, weight) : weight,
        maxLength: prevRec ? Math.max(prevRec.maxLength, length) : length
      };

      // 入袋魚籠（由玩家選擇於魚籠出售或立即賣出）
      const catchUid = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const bagItem = {
        uid: catchUid,
        fishId: fish.id,
        length,
        weight,
        value,
        exp
      };
      this.saveData.bag.unshift(bagItem);
      this.saveData.catchCount += 1;
      this.saveData.exp += exp;
      this._persist();

      this.lastResult = {
        success: true,
        uid: catchUid,
        fish,
        length,
        weight,
        value,
        exp,
        isNewDiscovery,
        isNewRecord,
        message: isNewDiscovery
          ? `首次捕獲「${fish.name}」，已登錄圖鑑！`
          : isNewRecord
            ? '打破個人歷史體重紀錄！'
            : '成功將魚兒收入魚籠！'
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

    _pickWeightedFish(bait) {
      const speciesList = FP.FISH_SPECIES;
      const weightedPool = [];
      let totalWeight = 0;

      for (let i = 0; i < speciesList.length; i++) {
        const fish = speciesList[i];
        let w = fish.spawnWeight;
        if (fish.preferredBaits.includes(bait.id)) {
          w *= 1.85;
        }
        if (fish.rarityKey !== 'common') {
          w *= bait.bonusRarity;
        }
        weightedPool.push({ fish, weight: w });
        totalWeight += w;
      }

      let roll = Math.random() * totalWeight;
      for (let i = 0; i < weightedPool.length; i++) {
        roll -= weightedPool[i].weight;
        if (roll <= 0) return weightedPool[i].fish;
      }
      return weightedPool[0].fish;
    }

    _notifyGearChange() {
      if (typeof this.callbacks.onGearChange === 'function') {
        this.callbacks.onGearChange(this.getSnapshot());
      }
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
