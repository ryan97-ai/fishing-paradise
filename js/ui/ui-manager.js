/**
 * ==========================================================================
 * ui-manager.js — 介面狀態更新、操作教學、畫質切換與結算顯示
 *
 * 【計算機概論重點展示】
 * 1. DOM 參考快取：於建構時一次取得所有需要操作的節點，減少效能損耗。
 * 2. 狀態驅動視覺：依有限狀態機動態切換按鈕文案、稀有度特效與教學視窗。
 * ==========================================================================
 */

(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  class UIManager {
    constructor(onQualityChange) {
      this.onQualityChange = onQualityChange;
      this.qualityOrder = ['high', 'medium', 'low'];
      this.currentQuality = 'high';
      this.isGameActive = false;

      this.els = {
        startScreen: document.getElementById('start-screen'),
        gameHud: document.getElementById('game-hud'),
        btnStartGame: document.getElementById('btn-start-game'),
        btnStartTutorial: document.getElementById('btn-start-tutorial'),
        btnHudTutorial: document.getElementById('btn-hud-tutorial'),
        btnHudQuality: document.getElementById('btn-hud-quality'),
        btnBackHome: document.getElementById('btn-back-home'),
        qualityBtns: document.querySelectorAll('.quality-btn'),

        catchCount: document.getElementById('hud-catch-count'),
        coins: document.getElementById('hud-coins'),

        statusBanner: document.getElementById('status-banner'),
        powerGaugeWrap: document.getElementById('power-gauge-wrap'),
        powerValueText: document.getElementById('power-value-text'),
        powerFill: document.getElementById('power-fill'),

        fightHud: document.getElementById('fight-hud'),
        fightFishHint: document.getElementById('fight-fish-hint'),
        fightDistanceText: document.getElementById('fight-distance-text'),
        staminaText: document.getElementById('stamina-text'),
        staminaFill: document.getElementById('stamina-fill'),
        tensionStatusText: document.getElementById('tension-status-text'),
        tensionFill: document.getElementById('tension-fill'),
        tensionNeedle: document.getElementById('tension-needle'),

        actionBtn: document.getElementById('main-action-btn'),
        actionBtnTitle: document.getElementById('action-btn-title'),
        actionBtnSub: document.getElementById('action-btn-sub'),

        tutorialModal: document.getElementById('tutorial-modal'),
        btnCloseTutorial: document.getElementById('btn-close-tutorial'),
        btnTutorialOk: document.getElementById('btn-tutorial-ok'),

        resultModal: document.getElementById('result-modal'),
        resultCard: document.getElementById('result-card'),
        resultBadge: document.getElementById('result-badge'),
        resultTitle: document.getElementById('result-title'),
        resultSubtitle: document.getElementById('result-subtitle'),
        resultPreviewBox: document.getElementById('result-fish-preview-box'),
        resultFishCanvas: document.getElementById('result-fish-canvas'),
        resultRecordTag: document.getElementById('result-record-tag'),
        resultDetails: document.getElementById('result-details'),
        resultSpecies: document.getElementById('result-species'),
        resultRarity: document.getElementById('result-rarity'),
        resultMeasure: document.getElementById('result-measure'),
        resultReward: document.getElementById('result-reward'),
        btnResultContinue: document.getElementById('btn-result-continue')
      };

      this._bindLocalEvents();
    }

    _bindLocalEvents() {
      this.els.btnStartTutorial.addEventListener('click', () => this.openTutorialModal());
      this.els.btnHudTutorial.addEventListener('click', () => this.openTutorialModal());
      this.els.btnCloseTutorial.addEventListener('click', () => this.closeTutorialModal());
      this.els.btnTutorialOk.addEventListener('click', () => this.closeTutorialModal());
      this.els.tutorialModal.addEventListener('click', (e) => {
        if (e.target === this.els.tutorialModal) this.closeTutorialModal();
      });

      this.els.qualityBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.setQuality(btn.dataset.quality || 'high');
        });
      });

      this.els.btnHudQuality.addEventListener('click', () => {
        const idx = this.qualityOrder.indexOf(this.currentQuality);
        const nextKey = this.qualityOrder[(idx + 1) % this.qualityOrder.length];
        this.setQuality(nextKey);
      });
    }

    setQuality(qualityKey) {
      const preset = FP.QUALITY_PRESETS[qualityKey] || FP.QUALITY_PRESETS.high;
      this.currentQuality = preset.key;
      this.els.btnHudQuality.textContent = `畫質：${preset.label}`;
      this.els.qualityBtns.forEach((b) => {
        b.classList.toggle('is-active', b.dataset.quality === preset.key);
      });
      if (typeof this.onQualityChange === 'function') {
        this.onQualityChange(preset.key);
      }
    }

    setScreenMode(inGame) {
      this.isGameActive = inGame;
      if (inGame) {
        this.els.startScreen.classList.add('is-hidden');
        this.els.gameHud.classList.remove('is-hidden');
        this.els.gameHud.setAttribute('aria-hidden', 'false');
      } else {
        this.els.startScreen.classList.remove('is-hidden');
        this.els.gameHud.classList.add('is-hidden');
        this.els.gameHud.setAttribute('aria-hidden', 'true');
        this.hideResultModal();
      }
    }

    openTutorialModal() {
      this.els.tutorialModal.classList.remove('is-hidden');
    }

    closeTutorialModal() {
      this.els.tutorialModal.classList.add('is-hidden');
    }

    hasAnyModalOpen() {
      return (
        !this.els.tutorialModal.classList.contains('is-hidden') ||
        !this.els.resultModal.classList.contains('is-hidden')
      );
    }

    onPhaseChanged(phase, snapshot) {
      const S = FP.STATES;
      const els = this.els;

      els.powerGaugeWrap.classList.toggle('is-hidden', phase !== S.CHARGING);
      els.fightHud.classList.toggle('is-hidden', phase !== S.FIGHTING);
      els.statusBanner.classList.toggle('is-biting', phase === S.BITING);

      els.actionBtn.className = 'action-btn';

      switch (phase) {
        case S.IDLE:
          els.statusBanner.textContent = '長按操作鈕或空白鍵蓄力，放開即可拋竿';
          els.actionBtn.classList.add('state-idle');
          els.actionBtnTitle.textContent = '長按拋竿';
          els.actionBtnSub.textContent = 'Hold to Cast';
          break;

        case S.CHARGING:
          els.statusBanner.textContent = '蓄力中…到達理想落點區間後放開！';
          els.actionBtn.classList.add('state-idle', 'is-pressed');
          els.actionBtnTitle.textContent = '放開拋竿！';
          els.actionBtnSub.textContent = '鬆開按鈕立即拋出';
          break;

        case S.CASTING:
          els.statusBanner.textContent = '釣線劃破微風飛向湖面…';
          els.actionBtn.classList.add('state-disabled');
          els.actionBtnTitle.textContent = '拋竿中';
          els.actionBtnSub.textContent = '請稍候浮標落水';
          break;

        case S.WAITING:
          els.statusBanner.textContent = '靜觀浮標動靜，等待魚兒靠近咬餌…';
          els.actionBtn.classList.add('state-waiting');
          els.actionBtnTitle.textContent = '收回釣線';
          els.actionBtnSub.textContent = '點擊可提前收竿重拋';
          break;

        case S.BITING:
          els.statusBanner.textContent = '浮標下沉！快點擊或按空白鍵提竿！';
          els.actionBtn.classList.add('state-biting');
          els.actionBtnTitle.textContent = '立即提竿！';
          els.actionBtnSub.textContent = '把握黃金時機拉起釣竿';
          break;

        case S.FIGHTING:
          els.statusBanner.textContent = '長按收線消耗魚體力，張力過高請放開洩力';
          els.actionBtn.classList.add('state-fighting');
          els.actionBtnTitle.textContent = '按住收線 / 放開洩力';
          els.actionBtnSub.textContent = '維持張力於綠色安全區';
          break;

        case S.CAUGHT:
        case S.FAILED:
          els.actionBtn.classList.add('state-disabled');
          break;

        default:
          break;
      }

      this.updateTopStats(snapshot.stats);
    }

    updateFrame(snapshot) {
      const S = FP.STATES;

      if (snapshot.phase === S.CHARGING) {
        const pct = Math.round(snapshot.castPower * 100);
        this.els.powerValueText.textContent = `${pct}%`;
        this.els.powerFill.style.width = `${pct}%`;
      } else if (snapshot.phase === S.FIGHTING) {
        const staminaPct = Math.max(
          0,
          Math.round((snapshot.fishStamina / snapshot.fishMaxStamina) * 100)
        );
        const tensionPct = Math.round(snapshot.tension);

        this.els.staminaText.textContent = `${staminaPct}%`;
        this.els.staminaFill.style.width = `${staminaPct}%`;
        this.els.fightDistanceText.textContent = `距離 ${snapshot.distance.toFixed(1)} 公尺`;

        this.els.tensionFill.style.width = `${tensionPct}%`;
        this.els.tensionNeedle.style.left = `${tensionPct}%`;

        if (snapshot.isFishSurging) {
          this.els.fightFishHint.textContent = '魚兒劇烈掙扎衝刺！注意放手洩力';
          this.els.fightFishHint.classList.add('is-surging');
        } else if (staminaPct <= 0) {
          this.els.fightFishHint.textContent = '魚兒已耗盡體力，持續收線拉上岸！';
          this.els.fightFishHint.classList.remove('is-surging');
        } else {
          this.els.fightFishHint.textContent = '保持張力於安全區穩定消耗體力';
          this.els.fightFishHint.classList.remove('is-surging');
        }

        const cfg = FP.CONFIG;
        const statusEl = this.els.tensionStatusText;
        statusEl.className = 'tension-status';
        if (snapshot.tension >= cfg.DANGER_HIGH_THRESHOLD) {
          statusEl.textContent = `過高警戒 (${tensionPct}%)`;
          statusEl.classList.add('status-danger');
        } else if (snapshot.tension <= cfg.DANGER_LOW_THRESHOLD) {
          statusEl.textContent = `過鬆易脫鉤 (${tensionPct}%)`;
          statusEl.classList.add('status-low');
        } else {
          statusEl.textContent = `安全控魚 (${tensionPct}%)`;
          statusEl.classList.add('status-safe');
        }
      }
    }

    updateTopStats(stats) {
      this.els.catchCount.textContent = String(stats.bagCount);
      this.els.coins.textContent = String(stats.coins);
    }

    showResultModal(result) {
      const els = this.els;
      els.resultBadge.className = 'result-rarity-badge';
      els.resultCard.className = 'modal-card result-card';

      if (result.success) {
        els.resultBadge.textContent = result.fish.rarity;
        els.resultBadge.classList.add(`rarity-${result.fish.rarityKey}`);
        els.resultCard.classList.add(`effect-${result.fish.rarityKey}`);
        els.resultTitle.textContent = result.fish.name;
        document.getElementById('btn-sell-catch').hidden = false;
        els.resultSubtitle.textContent = result.message;

        els.resultPreviewBox.classList.remove('is-hidden');
        els.resultDetails.classList.remove('is-hidden');
        els.resultRecordTag.classList.toggle('is-hidden', !result.isNewRecord);

        els.resultSpecies.textContent = result.fish.name;
        els.resultRarity.textContent = result.fish.rarity;
        els.resultMeasure.textContent = `${result.length.toFixed(1)} cm / ${result.weight.toFixed(2)} kg`;
        els.resultReward.textContent = `價值 ${result.value} 金幣 · +${result.exp} 經驗`;

        els.resultModal.classList.remove('is-hidden');
        FP.FishRenderer.drawSpeciesPreview(els.resultFishCanvas, result.fish);
      } else {
        els.resultBadge.textContent = '垂釣失敗';
        els.resultBadge.classList.add('rarity-failed');
        els.resultCard.classList.add('effect-failed');
        els.resultTitle.textContent = '魚兒跑掉了';
        document.getElementById('btn-sell-catch').hidden = true;
        els.resultSubtitle.textContent = result.message;

        els.resultPreviewBox.classList.add('is-hidden');
        els.resultDetails.classList.add('is-hidden');
        els.resultModal.classList.remove('is-hidden');
      }
    }

    hideResultModal() {
      this.els.resultModal.classList.add('is-hidden');
    }

    /**
     * 第一階段結算卡簡易魚類外型示意繪製（第二階段將串接正式多節點物種渲染器）
     */
    _drawStarterFishPreview(fish) {
      const canvas = this.els.resultFishCanvas;
      const ctx = canvas.getContext('2d');
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 320;
      const h = canvas.clientHeight || 92;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.52;
      const cy = h * 0.52;
      ctx.save();
      ctx.translate(cx, cy);

      // 尾鰭
      ctx.fillStyle = fish.previewColor;
      ctx.beginPath();
      ctx.moveTo(-42, 0);
      ctx.lineTo(-68, -18);
      ctx.lineTo(-58, 0);
      ctx.lineTo(-68, 18);
      ctx.closePath();
      ctx.fill();

      // 背鰭與腹鰭
      ctx.beginPath();
      ctx.moveTo(-20, -14);
      ctx.quadraticCurveTo(0, -28, 18, -12);
      ctx.closePath();
      ctx.fill();

      // 流線魚身漸層
      const grad = ctx.createLinearGradient(0, -18, 0, 18);
      grad.addColorStop(0, fish.previewColor);
      grad.addColorStop(0.55, '#a8bab0');
      grad.addColorStop(1, '#eef3ec');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(48, 0);
      ctx.quadraticCurveTo(18, -22, -46, -4);
      ctx.lineTo(-46, 4);
      ctx.quadraticCurveTo(18, 22, 48, 0);
      ctx.closePath();
      ctx.fill();

      // 眼睛
      ctx.fillStyle = '#f2e8c9';
      ctx.beginPath();
      ctx.arc(32, -4, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#121816';
      ctx.beginPath();
      ctx.arc(33, -4, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  FP.UIManager = UIManager;
})(window);
