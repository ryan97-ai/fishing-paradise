/**
 * ==========================================================================
 * game-config.js — 遊戲全域設定、畫質預設與有限狀態機定義
 *
 * 【計算機概論重點展示】
 * 1. 物件與列舉常數：將狀態機名稱、畫質等級與物理參數集中管理。
 * 2. 有限狀態機 (FSM)：規範釣魚八個階段的狀態轉移，確保遊戲邏輯嚴謹。
 * ==========================================================================
 */

(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  /**
   * 釣魚核心有限狀態機狀態列舉
   */
  FP.STATES = Object.freeze({
    IDLE: 'IDLE',         // 等待拋竿
    CHARGING: 'CHARGING', // 長按蓄力中
    CASTING: 'CASTING',   // 拋竿飛行中
    WAITING: 'WAITING',   // 浮標落水候魚中
    BITING: 'BITING',     // 魚兒咬餌（提竿黃金視窗）
    FIGHTING: 'FIGHTING', // 搏鬥收線控制張力
    CAUGHT: 'CAUGHT',     // 捕獲結算
    FAILED: 'FAILED'      // 失敗結算（斷線/脫鉤/逾時）
  });

  /**
   * 畫質設定檔（兼顧一般筆記型電腦與手機效能）
   */
  FP.QUALITY_PRESETS = Object.freeze({
    low: {
      key: 'low',
      label: '低',
      dprMax: 1.0,
      showSunbeams: false,
      shimmerLines: 6,
      maxParticles: 24
    },
    medium: {
      key: 'medium',
      label: '中',
      dprMax: 1.5,
      showSunbeams: true,
      shimmerLines: 12,
      maxParticles: 45
    },
    high: {
      key: 'high',
      label: '高',
      dprMax: 2.0,
      showSunbeams: true,
      shimmerLines: 18,
      maxParticles: 80
    }
  });

  /**
   * 核心物理與數值常數
   */
  FP.CONFIG = Object.freeze({
    WATER_LEVEL_RATIO: 0.42,     // 水面位於畫面高度 42% 處
    HOOK_DEPTH_OFFSET: 46,       // 水下魚鉤位於浮標下方深度（邏輯像素）

    // 拋竿蓄力與飛行
    CHARGE_SPEED: 0.92,
    MIN_CAST_POWER: 0.15,
    CAST_FLIGHT_DURATION: 0.68,

    // 等待與咬餌時機
    MIN_WAIT_TIME: 2.0,
    MAX_WAIT_TIME: 5.2,
    BITE_WINDOW_SECONDS: 2.2,

    // 搏鬥張力控制參數
    INITIAL_TENSION: 42,
    TENSION_REEL_RATE: 44,
    TENSION_RELEASE_RATE: 34,
    SAFE_TENSION_MIN: 28,
    SAFE_TENSION_MAX: 80,
    DANGER_HIGH_THRESHOLD: 88,
    DANGER_LOW_THRESHOLD: 14,
    BREAK_GRACE_SECONDS: 1.5,
    ESCAPE_GRACE_SECONDS: 2.1,
    REEL_DISTANCE_SPEED: 3.5,
    STAMINA_DRAIN_BASE: 16.0
  });

  /**
   * 第一階段基礎魚池（第二階段將先實作吳郭魚、鯉魚與大口黑鱸的獨立骨骼動畫）
   */
  FP.STARTER_FISH_POOL = [
    {
      id: 'tilapia',
      name: '吳郭魚',
      rarity: '普通',
      rarityKey: 'common',
      minLength: 22,
      maxLength: 38,
      minWeight: 0.4,
      maxWeight: 2.2,
      basePrice: 25,
      expReward: 18,
      strength: 0.85,
      stamina: 72,
      weight: 42,
      previewColor: '#6f947f'
    },
    {
      id: 'crucian',
      name: '鯽魚',
      rarity: '普通',
      rarityKey: 'common',
      minLength: 18,
      maxLength: 32,
      minWeight: 0.3,
      maxWeight: 1.8,
      basePrice: 30,
      expReward: 20,
      strength: 0.78,
      stamina: 65,
      weight: 34,
      previewColor: '#b7c4b5'
    },
    {
      id: 'carp',
      name: '鯉魚',
      rarity: '普通',
      rarityKey: 'common',
      minLength: 34,
      maxLength: 68,
      minWeight: 1.0,
      maxWeight: 6.5,
      basePrice: 45,
      expReward: 28,
      strength: 1.05,
      stamina: 92,
      weight: 26,
      previewColor: '#cf9246'
    },
    {
      id: 'largemouth_bass',
      name: '大口黑鱸',
      rarity: '稀有',
      rarityKey: 'rare',
      minLength: 30,
      maxLength: 56,
      minWeight: 0.8,
      maxWeight: 4.5,
      basePrice: 120,
      expReward: 55,
      strength: 1.25,
      stamina: 112,
      weight: 16,
      previewColor: '#5c8456'
    }
  ];
})(window);
