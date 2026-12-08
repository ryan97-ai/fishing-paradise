/**
 * ==========================================================================
 * fish-data.js — 統一魚種、魚餌與多階魚竿裝備資料庫
 *
 * 【計算機概論重點展示】
 * 1. 資料關聯一致性：魚種偏好魚餌與商店魚餌採用完全一致的 ID 與名稱。
 * 2. 物件導向資料定義：每支魚竿與魚種皆包含獨立的外觀渲染參數與數值屬性。
 * ==========================================================================
 */

(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  FP.RARITY_META = Object.freeze({
    common: { label: '普通', color: '#a8dec4' },
    rare: { label: '稀有', color: '#8ee3f5' },
    epic: { label: '史詩', color: '#d5a6ff' },
    legendary: { label: '傳說', color: '#ffd166' }
  });

  /**
   * 統一魚餌資料庫（商店、背包與魚類偏好共用此定義）
   */
  FP.BAITS = [
    {
      id: 'dough',
      name: '麵糰餌',
      type: '植物基礎餌',
      price: 0,
      packSize: 0, // 0 代表免費無限供應
      bonusRarity: 1.0,
      biteSpeed: 1.0,
      color: '#e8c47a',
      desc: '天然穀物揉製，免費無限使用，適合垂釣常見淡水魚。'
    },
    {
      id: 'worm',
      name: '紅蚯蚓',
      type: '天然活餌',
      price: 25,
      packSize: 8,
      bonusRarity: 1.25,
      biteSpeed: 1.18,
      color: '#c95c50',
      desc: '鮮活腥香誘魚效果佳，能加快魚兒上鉤並吸引吳郭魚與黑鱸。'
    },
    {
      id: 'corn',
      name: '甜玉米粒',
      type: '植物香餌',
      price: 30,
      packSize: 8,
      bonusRarity: 1.32,
      biteSpeed: 1.08,
      color: '#f0cf52',
      desc: '香甜飽滿的天然玉米，深受大型鯉魚與鯽魚青睞。'
    },
    {
      id: 'lure',
      name: '擬餌路亞',
      type: '擬餌假魚',
      price: 75,
      packSize: 10,
      bonusRarity: 1.75,
      biteSpeed: 1.02,
      color: '#5ec7b7',
      desc: '模擬小魚游動閃光，大幅提高大口黑鱸等掠食性魚類上鉤機率！'
    }
  ];

  /**
   * 多階魚竿裝備（各等級具備獨立外型配色、握把與捲線器造型）
   */
  FP.RODS = [
    {
      id: 'bamboo',
      name: '竹製入門竿',
      tierName: '入門級',
      price: 0,
      tensionStability: 1.0,
      reelPower: 1.0,
      desc: '手工打磨的天然老竹竿，柔韌輕便，適合初學湖畔垂釣。',
      visual: {
        blankStart: '#6b4928',
        blankMid: '#a57947',
        blankTip: '#dcc393',
        gripColor: '#3f2918',
        gripStyle: 'rattan',
        reelColor: '#9e7d47',
        reelSpool: '#d4c398',
        ringColor: '#c9a66b',
        hasNodes: true,
        accentColor: '#4c341f'
      }
    },
    {
      id: 'carbon',
      name: '碳纖輕量竿',
      tierName: '進階級',
      price: 180,
      tensionStability: 1.14,
      reelPower: 1.12,
      desc: '高密度碳纖維編織竿身，搭配鋁合金紡車輪，有效減緩張力飆升。',
      visual: {
        blankStart: '#222a30',
        blankMid: '#37464f',
        blankTip: '#89a3ad',
        gripColor: '#a67b52', // 軟木握把
        gripStyle: 'cork',
        reelColor: '#507285',
        reelSpool: '#d8e4ea',
        ringColor: '#a8c2cf',
        hasNodes: false,
        accentColor: '#58b4c9'
      }
    },
    {
      id: 'pro',
      name: '競技搏魚竿',
      tierName: '專業級',
      price: 450,
      tensionStability: 1.28,
      reelPower: 1.26,
      desc: '墨綠金屬漆面配金線纏繞導環，提供出色的搏鬥控線與收線效率。',
      visual: {
        blankStart: '#18362e',
        blankMid: '#265c4d',
        blankTip: '#7bc4a9',
        gripColor: '#1f2624',
        gripStyle: 'eva',
        reelColor: '#333b38',
        reelSpool: '#e3b454',
        ringColor: '#e5bc63',
        hasNodes: false,
        accentColor: '#e5bc63'
      }
    },
    {
      id: 'master',
      name: '曜金傳奇竿',
      tierName: '傳奇級',
      price: 950,
      tensionStability: 1.45,
      reelPower: 1.42,
      desc: '旗艦級曜石金紋複合竿身與精密黃金捲線器，從容制伏任何巨物。',
      visual: {
        blankStart: '#1b1715',
        blankMid: '#4f3b22',
        blankTip: '#f5d27b',
        gripColor: '#5c261d', // 紅木紋握把
        gripStyle: 'wood',
        reelColor: '#d9a441',
        reelSpool: '#fff0c4',
        ringColor: '#ffd470',
        hasNodes: false,
        accentColor: '#ffcf6b'
      }
    }
  ];

  /**
   * 晨曦微光池魚類資料庫（精雕吳郭魚、鯽魚、鯉魚、大口黑鱸真實比例、行為與花紋）
   */
  FP.FISH_SPECIES = [
    {
      id: 'tilapia',
      name: '吳郭魚',
      englishName: 'Tilapia',
      rarity: '普通',
      rarityKey: 'common',
      minLength: 22,
      maxLength: 38,
      minWeight: 0.4,
      maxWeight: 2.2,
      swimSpeed: 44,
      behaviorType: 'schooling',
      strength: 0.85,
      stamina: 72,
      difficultyLabel: '簡單',
      basePrice: 28,
      expReward: 20,
      spawnWeight: 40,
      preferredBaits: ['dough', 'worm'],
      habitats: ['晨曦微光池'],
      depthRange: [0.22, 0.70],
      description: '側扁高體型淡水魚，體側具多道深色垂直斑紋與長棘背鰭，喜好於中層水草附近成群覓食。',
      visual: {
        length: 64,
        bodyHeightRatio: 0.37,
        profile: [0.05, 0.21, 0.34, 0.37, 0.33, 0.24, 0.15, 0.10, 0.075],
        colors: {
          back: '#3e5c4d',
          side: '#769683',
          belly: '#cfd9cf',
          fin: '#5a7867',
          finRim: 'rgba(218, 128, 92, 0.45)',
          stripe: 'rgba(26, 42, 33, 0.42)',
          iris: '#d9b56a'
        },
        pattern: 'stripes',
        tailType: 'fan',
        dorsalStyle: 'longTilapia',
        jawStyle: 'normal',
        whiskers: 0
      }
    },
    {
      id: 'crucian',
      name: '鯽魚',
      englishName: 'Crucian Carp',
      rarity: '普通',
      rarityKey: 'common',
      minLength: 18,
      maxLength: 32,
      minWeight: 0.3,
      maxWeight: 1.8,
      swimSpeed: 40,
      behaviorType: 'schooling',
      strength: 0.78,
      stamina: 65,
      difficultyLabel: '簡單',
      basePrice: 32,
      expReward: 22,
      spawnWeight: 34,
      preferredBaits: ['worm', 'corn', 'dough'],
      habitats: ['晨曦微光池'],
      depthRange: [0.28, 0.78],
      description: '銀白體色透出淡青微光，尾鰭明顯分叉，動作輕巧謹慎，常在水草間緩慢巡游。',
      visual: {
        length: 56,
        bodyHeightRatio: 0.38,
        profile: [0.05, 0.20, 0.34, 0.38, 0.34, 0.24, 0.14, 0.09, 0.068],
        colors: {
          back: '#5d6e5f',
          side: '#bcc7bc',
          belly: '#eff3eb',
          fin: '#8b9687',
          finRim: 'rgba(255, 255, 255, 0.22)',
          stripe: 'rgba(92, 108, 92, 0.22)',
          iris: '#e5cf8e'
        },
        pattern: 'scales',
        tailType: 'forked',
        dorsalStyle: 'medium',
        jawStyle: 'normal',
        whiskers: 0
      }
    },
    {
      id: 'carp',
      name: '鯉魚',
      englishName: 'Common Carp',
      rarity: '普通',
      rarityKey: 'common',
      minLength: 34,
      maxLength: 68,
      minWeight: 1.0,
      maxWeight: 6.5,
      swimSpeed: 48,
      behaviorType: 'cruiser',
      strength: 1.06,
      stamina: 95,
      difficultyLabel: '普通',
      basePrice: 52,
      expReward: 34,
      spawnWeight: 26,
      preferredBaits: ['corn', 'dough'],
      habitats: ['晨曦微光池'],
      depthRange: [0.48, 0.88],
      description: '厚實流線的金橘色鱗身搭配口角雙鬚與寬長背鰭，喜於水底沙礫沉木間巡游覓食，耐力極佳。',
      visual: {
        length: 84,
        bodyHeightRatio: 0.31,
        profile: [0.055, 0.19, 0.28, 0.31, 0.29, 0.23, 0.15, 0.10, 0.075],
        colors: {
          back: '#7a5121',
          side: '#ce9144',
          belly: '#f3dcb0',
          fin: '#c46b33',
          finRim: 'rgba(235, 130, 68, 0.55)',
          stripe: 'rgba(105, 58, 16, 0.32)',
          iris: '#e8b85a'
        },
        pattern: 'scales',
        tailType: 'forked',
        dorsalStyle: 'longSail',
        jawStyle: 'normal',
        whiskers: 2
      }
    },
    {
      id: 'largemouth_bass',
      name: '大口黑鱸',
      englishName: 'Largemouth Bass',
      rarity: '稀有',
      rarityKey: 'rare',
      minLength: 30,
      maxLength: 56,
      minWeight: 0.8,
      maxWeight: 4.5,
      swimSpeed: 62,
      behaviorType: 'predator',
      strength: 1.32,
      stamina: 118,
      difficultyLabel: '中等',
      basePrice: 135,
      expReward: 68,
      spawnWeight: 16,
      preferredBaits: ['lure', 'worm'],
      habitats: ['晨曦微光池'],
      depthRange: [0.24, 0.68],
      description: '墨綠背脊與體側深色斑塊縱帶鮮明，下顎寬大突出的積極掠食魚種，會追逐小型魚群並猛烈咬餌。',
      visual: {
        length: 78,
        bodyHeightRatio: 0.29,
        profile: [0.075, 0.21, 0.28, 0.29, 0.27, 0.21, 0.14, 0.095, 0.072],
        colors: {
          back: '#2d4b31',
          side: '#6d9162',
          belly: '#e4ecd7',
          fin: '#476645',
          finRim: 'rgba(182, 209, 166, 0.35)',
          stripe: 'rgba(18, 34, 20, 0.58)',
          iris: '#d98f45'
        },
        pattern: 'bassSpots',
        tailType: 'broad',
        dorsalStyle: 'bass',
        jawStyle: 'wide',
        whiskers: 0
      }
    }
  ];

  FP.getFishById = function (id) {
    return FP.FISH_SPECIES.find((f) => f.id === id) || FP.FISH_SPECIES[0];
  };

  FP.getBaitById = function (id) {
    return FP.BAITS.find((b) => b.id === id) || FP.BAITS[0];
  };

  FP.getRodById = function (id) {
    return FP.RODS.find((r) => r.id === id) || FP.RODS[0];
  };
})(window);
