/**
 * ==========================================================================
 * storage-system.js — localStorage 版本化存檔、資料驗證與防損毀保護
 *
 * 【計算機概論重點展示】
 * 1. 資料持久化 (Data Persistence)：將玩家進度序列化為 JSON 存入瀏覽器 localStorage。
 * 2. 防錯與版本控管：驗證欄位型別、數值範圍與版本號，避免損毀資料導致遊戲崩潰。
 * ==========================================================================
 */

(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  const STORAGE_KEY = 'fishing_paradise_save_v1';
  const SAVE_VERSION = 1;

  function createDefaultState() {
    return {
      version: SAVE_VERSION,
      coins: 60,
      exp: 0,
      catchCount: 0,
      equippedRodId: 'bamboo',
      equippedBaitId: 'dough',
      ownedRods: ['bamboo'],
      baitInventory: {
        dough: -1, // -1 代表無限免費
        worm: 5,   // 贈送新手 5 份紅蚯蚓體驗
        corn: 0,
        lure: 0
      },
      encyclopedia: {}, // { [fishId]: { count, maxWeight, maxLength } }
      bag: [],          // [{ uid, fishId, length, weight, value, exp }]
      settings: {
        quality: 'high',
        viewMode: 'surface'
      }
    };
  }

  function sanitizeLoadedState(raw) {
    const def = createDefaultState();
    if (!raw || typeof raw !== 'object') return def;

    const validRodIds = new Set(FP.RODS.map((r) => r.id));
    const validBaitIds = new Set(FP.BAITS.map((b) => b.id));
    const validFishIds = new Set(FP.FISH_SPECIES.map((f) => f.id));

    const coins = Number.isFinite(raw.coins) && raw.coins >= 0 ? Math.floor(raw.coins) : def.coins;
    const exp = Number.isFinite(raw.exp) && raw.exp >= 0 ? Math.floor(raw.exp) : def.exp;
    const catchCount =
      Number.isFinite(raw.catchCount) && raw.catchCount >= 0 ? Math.floor(raw.catchCount) : def.catchCount;

    const ownedRods = Array.isArray(raw.ownedRods)
      ? raw.ownedRods.filter((id) => validRodIds.has(id))
      : ['bamboo'];
    if (!ownedRods.includes('bamboo')) ownedRods.unshift('bamboo');

    const equippedRodId =
      typeof raw.equippedRodId === 'string' && ownedRods.includes(raw.equippedRodId)
        ? raw.equippedRodId
        : 'bamboo';

    const baitInventory = Object.assign({}, def.baitInventory);
    if (raw.baitInventory && typeof raw.baitInventory === 'object') {
      FP.BAITS.forEach((b) => {
        if (b.packSize === 0) {
          baitInventory[b.id] = -1;
        } else if (Number.isFinite(raw.baitInventory[b.id]) && raw.baitInventory[b.id] >= 0) {
          baitInventory[b.id] = Math.floor(raw.baitInventory[b.id]);
        }
      });
    }

    let equippedBaitId =
      typeof raw.equippedBaitId === 'string' && validBaitIds.has(raw.equippedBaitId)
        ? raw.equippedBaitId
        : 'dough';
    if (baitInventory[equippedBaitId] === 0) {
      equippedBaitId = 'dough';
    }

    const encyclopedia = {};
    if (raw.encyclopedia && typeof raw.encyclopedia === 'object') {
      Object.keys(raw.encyclopedia).forEach((fid) => {
        if (!validFishIds.has(fid)) return;
        const rec = raw.encyclopedia[fid];
        if (rec && typeof rec === 'object') {
          encyclopedia[fid] = {
            count: Math.max(0, Math.floor(Number(rec.count) || 0)),
            maxWeight: Math.max(0, Number(rec.maxWeight) || 0),
            maxLength: Math.max(0, Number(rec.maxLength) || 0)
          };
        }
      });
    }

    const bag = [];
    if (Array.isArray(raw.bag)) {
      const seenUids = new Set();
      raw.bag.forEach((item) => {
        if (!item || !validFishIds.has(item.fishId) || typeof item.uid !== 'string') return;
        if (seenUids.has(item.uid)) return;
        seenUids.add(item.uid);
        bag.push({
          uid: item.uid,
          fishId: item.fishId,
          length: Math.max(1, Number(item.length) || 10),
          weight: Math.max(0.1, Number(item.weight) || 0.5),
          value: Math.max(1, Math.floor(Number(item.value) || 10)),
          exp: Math.max(0, Math.floor(Number(item.exp) || 0))
        });
      });
    }

    const quality =
      raw.settings && FP.QUALITY_PRESETS[raw.settings.quality]
        ? raw.settings.quality
        : def.settings.quality;
    const validViews = Object.values(FP.VIEW_MODES);
    const viewMode =
      raw.settings && validViews.includes(raw.settings.viewMode)
        ? raw.settings.viewMode
        : def.settings.viewMode;

    return {
      version: SAVE_VERSION,
      coins,
      exp,
      catchCount,
      equippedRodId,
      equippedBaitId,
      ownedRods,
      baitInventory,
      encyclopedia,
      bag,
      settings: { quality, viewMode }
    };
  }

  class StorageSystem {
    static load() {
      try {
        const rawText = global.localStorage.getItem(STORAGE_KEY);
        if (!rawText) return createDefaultState();
        const parsed = JSON.parse(rawText);
        return sanitizeLoadedState(parsed);
      } catch (err) {
        console.warn('[StorageSystem] 讀取存檔失敗，已自動還原預設進度：', err);
        return createDefaultState();
      }
    }

    static save(state) {
      try {
        const clean = sanitizeLoadedState(state);
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
        return true;
      } catch (err) {
        console.warn('[StorageSystem] 存檔寫入失敗（可能空間不足或隱私模式）：', err);
        return false;
      }
    }

    static reset() {
      const fresh = createDefaultState();
      StorageSystem.save(fresh);
      return fresh;
    }
  }

  FP.StorageSystem = StorageSystem;
})(window);
