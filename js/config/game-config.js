/**
 * ==========================================================================
 * game-config.js — 遊戲全域設定、三視角模式、畫質預設與狀態機列舉
 *
 * 【計算機概論重點展示】
 * 1. 常數與列舉 (Constants & Enums)：透過 Object.freeze 防止執行期間誤改設定。
 * 2. 有限狀態機 (FSM)：統一管理等待、蓄力、拋竿、候魚、咬餌、搏鬥與結算八個狀態。
 * ==========================================================================
 */

(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  /**
   * 釣魚有限狀態機列舉
   */
  FP.STATES = Object.freeze({
    IDLE: 'IDLE',
    CHARGING: 'CHARGING',
    CASTING: 'CASTING',
    WAITING: 'WAITING',
    BITING: 'BITING',
    FIGHTING: 'FIGHTING',
    CAUGHT: 'CAUGHT',
    FAILED: 'FAILED'
  });

  /**
   * 三種可自由切換的遊戲視角（共用同一套遊戲引擎狀態與標準化座標）
   */
  FP.VIEW_MODES = Object.freeze({
    SPLIT: 'split',           // 水面與水下剖面模式
    SURFACE: 'surface',       // 水面釣魚模式（第一人稱湖面視角）
    UNDERWATER: 'underwater'  // 水下觀察模式（沉浸式水底生態視角）
  });

  FP.VIEW_LABELS = Object.freeze({
    split: '剖面視角',
    surface: '水面視角',
    underwater: '水下視角'
  });

  /**
   * 高、中、低畫質預設（兼顧中低階筆記型電腦與手機流暢度）
   */
  FP.QUALITY_PRESETS = Object.freeze({
    low: {
      key: 'low',
      label: '低',
      dprMax: 1.0,
      useOffscreenCache: true,
      showLightShafts: false,
      showMist: false,
      shimmerLines: 5,
      maxBubbles: 8,
      maxMotes: 10,
      maxParticles: 20
    },
    medium: {
      key: 'medium',
      label: '中',
      dprMax: 1.5,
      useOffscreenCache: true,
      showLightShafts: true,
      showMist: true,
      shimmerLines: 10,
      maxBubbles: 18,
      maxMotes: 22,
      maxParticles: 42
    },
    high: {
      key: 'high',
      label: '高',
      dprMax: 2.0,
      useOffscreenCache: true,
      showLightShafts: true,
      showMist: true,
      shimmerLines: 16,
      maxBubbles: 30,
      maxMotes: 36,
      maxParticles: 75
    }
  });

  /**
   * 核心遊戲與物理平衡參數
   */
  FP.CONFIG = Object.freeze({
    SPLIT_WATER_RATIO: 0.42,     // 剖面模式的水面位置比例
    SURFACE_WATER_RATIO: 0.54,   // 水面模式的遠岸地平線比例
    HOOK_DEPTH_NORM: 0.22,       // 水下魚鉤於標準化水深 [0..1] 的懸垂深度

    CHARGE_SPEED: 0.90,
    MIN_CAST_POWER: 0.16,
    CAST_FLIGHT_DURATION: 0.68,

    MIN_WAIT_TIME: 2.0,
    MAX_WAIT_TIME: 5.0,
    BITE_WINDOW_SECONDS: 2.3,

    INITIAL_TENSION: 42,
    TENSION_REEL_RATE: 43,
    TENSION_RELEASE_RATE: 34,
    SAFE_TENSION_MIN: 28,
    SAFE_TENSION_MAX: 80,
    DANGER_HIGH_THRESHOLD: 88,
    DANGER_LOW_THRESHOLD: 14,
    BREAK_GRACE_SECONDS: 1.55,
    ESCAPE_GRACE_SECONDS: 2.15,
    REEL_DISTANCE_SPEED: 3.55,
    STAMINA_DRAIN_BASE: 16.0
  });
})(window);
