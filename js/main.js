/**
 * ==========================================================================
 * main.js — 遊戲進入點、requestAnimationFrame 主迴圈與跨平台防異常事件處理
 *
 * 【計算機概論重點展示】
 * 1. requestAnimationFrame 迴圈：依據幀間隔 deltaTime 平滑更新物理狀態並重繪畫面。
 * 2. 跨平台輸入保護：處理 pointercancel、鍵盤 e.repeat、視窗失焦 (blur) 與
 *    切換分頁 (visibilitychange)，防止長按狀態卡死或時間差暴衝。
 * ==========================================================================
 */

(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('game-canvas');
    const scene = new FP.SceneRenderer(canvas);

    const ui = new FP.UIManager((qualityKey) => {
      scene.setQuality(qualityKey);
      handleResize();
    });

    const engine = new FP.FishingEngine(scene, {
      onStateChange: (phase, snapshot) => {
        ui.onPhaseChanged(phase, snapshot);
      },
      onResult: (result) => {
        ui.updateTopStats(engine.stats);
        ui.showResultModal(result);
      }
    });

    // ----------------------------------------------------------------------
    // 視窗尺寸與畫質自適應縮放
    // ----------------------------------------------------------------------
    function handleResize() {
      scene.resize(global.innerWidth, global.innerHeight, global.devicePixelRatio || 1);
    }

    handleResize();
    global.addEventListener('resize', handleResize);

    // ----------------------------------------------------------------------
    // 主畫面與結算流程按鈕
    // ----------------------------------------------------------------------
    ui.els.btnStartGame.addEventListener('click', () => {
      ui.setScreenMode(true);
      engine.resetToIdle();
    });

    ui.els.btnBackHome.addEventListener('click', () => {
      engine.resetToIdle();
      ui.setScreenMode(false);
    });

    ui.els.btnResultContinue.addEventListener('click', () => {
      ui.hideResultModal();
      engine.resetToIdle();
    });

    // ----------------------------------------------------------------------
    // 跨平台操作綁定（Pointer Events 同時兼容滑鼠與 iOS/Android 觸控）
    // ----------------------------------------------------------------------
    let activePointerId = null;

    function beginHoldInteraction(e) {
      if (!ui.isGameActive || ui.hasAnyModalOpen()) return;
      if (engine.phase === FP.STATES.CAUGHT || engine.phase === FP.STATES.FAILED) return;
      if (e.button !== undefined && e.button !== 0) return;

      e.preventDefault();
      activePointerId = e.pointerId;
      if (e.currentTarget && e.currentTarget.setPointerCapture) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch (_) {
          // 部分瀏覽器不支援 capture 時安全略過
        }
      }
      engine.handlePressStart();
    }

    function endHoldInteraction(e) {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      activePointerId = null;
      if (e.type === 'pointercancel') {
        engine.cancelHoldSafely();
      } else {
        engine.handlePressEnd();
      }
    }

    [ui.els.actionBtn, canvas].forEach((target) => {
      target.addEventListener('pointerdown', beginHoldInteraction);
      target.addEventListener('pointerup', endHoldInteraction);
      target.addEventListener('pointercancel', endHoldInteraction);
      target.addEventListener('lostpointercapture', endHoldInteraction);
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    ui.els.actionBtn.addEventListener('contextmenu', (e) => e.preventDefault());

    // 鍵盤操作（過濾 e.repeat 長按連發事件）
    global.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;

      if (!ui.els.resultModal.classList.contains('is-hidden')) {
        e.preventDefault();
        if (!e.repeat) {
          ui.hideResultModal();
          engine.resetToIdle();
        }
        return;
      }

      if (!ui.isGameActive || ui.hasAnyModalOpen()) return;
      e.preventDefault();
      if (!e.repeat) {
        engine.handlePressStart();
      }
    });

    global.addEventListener('keyup', (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      if (!ui.isGameActive) return;
      e.preventDefault();
      engine.handlePressEnd();
    });

    // 視窗失焦或切換瀏覽器分頁時，立即釋放按住狀態並重置計時基準
    let lastTime = performance.now();

    function handleFocusLoss() {
      activePointerId = null;
      engine.cancelHoldSafely();
    }

    global.addEventListener('blur', handleFocusLoss);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        handleFocusLoss();
      } else {
        lastTime = performance.now();
      }
    });

    // ----------------------------------------------------------------------
    // requestAnimationFrame 遊戲主迴圈
    // ----------------------------------------------------------------------
    function gameLoop(now) {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      scene.update(dt);
      engine.update(dt);

      const snapshot = engine.getSnapshot();
      scene.render(snapshot);

      if (ui.isGameActive) {
        ui.updateFrame(snapshot);
      }

      global.requestAnimationFrame(gameLoop);
    }

    global.requestAnimationFrame(gameLoop);
  });
})(window);
