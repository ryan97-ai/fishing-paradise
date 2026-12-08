(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('game-canvas');
    const scene = new FP.SceneRenderer(canvas);
    const school = new FP.FishSchool();
    school.populate();

    const ui = new FP.UIManager((qualityKey) => {
      engine.setQuality(qualityKey);
      handleResize();
    });

    const engine = new FP.FishingEngine(scene, school, {
      onStateChange: (phase, snapshot) => {
        if (currentMode === 'fishing') ui.onPhaseChanged(phase, snapshot);
      },
      onGearChange: (snapshot) => {
        if (currentMode !== 'fishing') return;
        document.getElementById('hud-rod-name').textContent = snapshot.currentRod.name;
        document.getElementById('hud-bait-name').textContent = snapshot.currentBait.name;
        ui.updateTopStats(snapshot.stats);
      },
      onResult: (result) => {
        if (currentMode !== 'fishing') return;
        ui.updateTopStats(engine.getSnapshot().stats);
        document.getElementById('btn-sell-catch').hidden = false;
        document.getElementById('btn-result-continue').textContent = '繼續垂釣';
        ui.showResultModal(result);
      }
    });

    const spearfishing = new FP.SpearfishingEngine(scene);
    let currentMode = 'home';
    let activePointerId = null;
    const viewButton = document.getElementById('btn-view');
    const modeHelpButton = document.getElementById('btn-mode-help');
    const hudModeTag = document.getElementById('hud-mode-tag');
    const hudLeftStatLabel = document.getElementById('hud-left-stat-label');
    const hudRightStatLabel = document.getElementById('hud-right-stat-label');
    const btnStartSpearfishing = document.getElementById('btn-start-spearfishing');
    const btnCollection = document.getElementById('btn-collection');
    const btnShop = document.getElementById('btn-shop');
    const settings = document.querySelector('.hud-settings');

    function handleResize() {
      scene.resize(global.innerWidth, global.innerHeight, global.devicePixelRatio || 1);
    }

    ui.setQuality(engine.saveData.settings.quality);
    ui.updateTopStats(engine.getSnapshot().stats);
    handleResize();
    global.addEventListener('resize', handleResize);

    const views = ['surface', 'underwater', 'split'];
    const labels = { split: '剖面', surface: '水面', underwater: '水下' };
    engine.setViewMode('surface');
    function updateView() {
      viewButton.textContent = '視角：' + labels[engine.saveData.settings.viewMode];
    }
    updateView();

    function configureHudForFishing() {
      scene.setEnvironment('lake');
      hudModeTag.textContent = '湖泊垂釣';
      document.getElementById('hud-location-name').textContent = '晨曦微光池';
      document.getElementById('hud-rod-name').textContent = engine.getSnapshot().currentRod.name;
      document.getElementById('hud-bait-name').textContent = engine.getSnapshot().currentBait.name;
      hudLeftStatLabel.textContent = '魚籠';
      hudRightStatLabel.textContent = '金幣';
      btnCollection.hidden = false;
      btnShop.hidden = false;
      viewButton.hidden = false;
      modeHelpButton.hidden = false;
      updateView();
      document.getElementById('btn-result-continue').textContent = '繼續垂釣';
      document.getElementById('btn-sell-catch').hidden = false;
      ui.updateTopStats(engine.getSnapshot().stats);
      ui.els.statusBanner.textContent = '長按下方操作鈕或空白鍵蓄力，放開即可拋竿';
      ui.els.actionBtn.className = 'action-btn state-idle';
      ui.els.actionBtnTitle.textContent = '長按拋竿';
      ui.els.actionBtnSub.textContent = 'Hold to Cast';
    }

    function configureHudForSpearfishing() {
      scene.setEnvironment('ocean');
      hudModeTag.textContent = '海洋魚獵原型';
      document.getElementById('hud-location-name').textContent = '碧藍珊瑚灣';
      document.getElementById('hud-rod-name').textContent = '橡皮筋魚槍';
      document.getElementById('hud-bait-name').textContent = '自由潛水裝備';
      hudLeftStatLabel.textContent = '魚獲';
      hudRightStatLabel.textContent = '氧氣';
      btnCollection.hidden = true;
      btnShop.hidden = true;
      viewButton.hidden = true;
      modeHelpButton.hidden = false;
      ui.els.powerGaugeWrap.classList.add('is-hidden');
      ui.els.fightHud.classList.add('is-hidden');
      ui.els.statusBanner.textContent = '拖曳或移動準星瞄準魚群，點擊下方按鈕或畫面發射魚槍';
      ui.els.actionBtn.className = 'action-btn state-biting';
      ui.els.actionBtnTitle.textContent = '發射魚槍';
      ui.els.actionBtnSub.textContent = 'Tap / Space to Shoot';
      document.getElementById('hud-catch-count').textContent = '0';
      document.getElementById('hud-coins').textContent = '100%';
    }

    function updateSpearfishingHud() {
      const snap = spearfishing.getSnapshot();
      document.getElementById('hud-catch-count').textContent = String(snap.catches);
      document.getElementById('hud-coins').textContent = `${snap.oxygen}%`;
    }

    function enterFishingMode() {
      currentMode = 'fishing';
      spearfishing.stop();
      ui.setScreenMode(true);
      configureHudForFishing();
      engine.setViewMode('surface');
      updateView();
      engine.resetToIdle();
      ui.hideResultModal();
    }

    function enterSpearfishingMode() {
      currentMode = 'spearfishing';
      engine.resetToIdle();
      ui.setScreenMode(true);
      scene.setViewMode(FP.VIEW_MODES.UNDERWATER);
      spearfishing.start();
      configureHudForSpearfishing();
      ui.hideResultModal();
    }

    function returnHome() {
      currentMode = 'home';
      engine.resetToIdle();
      spearfishing.stop();
      scene.setEnvironment('lake');
      engine.setViewMode('surface');
      updateView();
      ui.setScreenMode(false);
      ui.hideResultModal();
    }

    // Collection / shop
    const sellButton = document.getElementById('btn-sell-catch');
    sellButton.onclick = () => {
      if (currentMode !== 'fishing') {
        ui.hideResultModal();
        return;
      }
      if (engine.lastResult?.success) {
        engine.sellBagItem(engine.lastResult.uid);
        ui.updateTopStats(engine.getSnapshot().stats);
        ui.hideResultModal();
        engine.resetToIdle();
      }
    };

    const dialog = document.getElementById('collection-dialog');
    function renderCollection() {
      const content = document.getElementById('collection-content');
      content.replaceChildren();
      const state = engine.getSnapshot();
      const heading = document.createElement('h3');
      heading.textContent = `魚類圖鑑 · ${Object.keys(state.encyclopedia).length}/${FP.FISH_SPECIES.length}`;
      content.append(heading);
      const grid = document.createElement('div');
      grid.className = 'collection-grid';
      content.append(grid);
      for (const fish of FP.FISH_SPECIES) {
        const rec = state.encyclopedia[fish.id];
        const tile = document.createElement('article');
        const c = document.createElement('canvas');
        const name = document.createElement('strong');
        name.textContent = rec ? fish.name : '尚未發現';
        const info = document.createElement('small');
        info.textContent = rec ? `捕獲 ${rec.count} 次 · 最重 ${rec.maxWeight} kg` : '等待探索';
        tile.append(c, name, info);
        grid.append(tile);
        FP.FishRenderer.drawSpeciesPreview(c, fish, { silhouette: !rec });
      }
      const bag = document.createElement('h3');
      bag.textContent = `魚籠 · ${state.bag.length} 尾`;
      content.append(bag);
      for (const item of state.bag) {
        const row = document.createElement('p');
        row.className = 'bag-row';
        row.textContent = `${FP.getFishById(item.fishId).name} · ${item.weight} kg`;
        const button = document.createElement('button');
        button.textContent = `出售 ${item.value} 金幣`;
        button.onclick = () => {
          engine.sellBagItem(item.uid);
          ui.updateTopStats(engine.getSnapshot().stats);
          renderCollection();
        };
        row.append(button);
        content.append(row);
      }
    }
    btnCollection.onclick = () => {
      if (currentMode !== 'fishing' || engine.phase !== FP.STATES.IDLE) return;
      dialog.showModal();
      renderCollection();
    };
    document.getElementById('close-collection').onclick = () => dialog.close();

    const shop = document.getElementById('shop-dialog');
    const shopContent = document.getElementById('shop-content');
    const shopMessage = document.getElementById('shop-message');
    function renderShop() {
      const state = engine.getSnapshot();
      shopContent.replaceChildren();
      function group(label, items, isRod) {
        const h = document.createElement('h3');
        h.textContent = label;
        shopContent.append(h);
        for (const item of items) {
          const row = document.createElement('article');
          row.className = 'shop-row';
          const info = document.createElement('div');
          const name = document.createElement('strong');
          name.textContent = item.name;
          const desc = document.createElement('small');
          desc.textContent = item.desc;
          info.append(name, desc);
          const button = document.createElement('button');
          const owned = isRod ? state.ownedRods.includes(item.id) : item.price === 0 || (state.baitInventory[item.id] || 0) > 0;
          const equipped = (isRod ? state.currentRod.id : state.currentBait.id) === item.id;
          button.textContent = equipped ? '使用中' : owned ? '裝備' : `購買 ${item.price} 金幣`;
          button.disabled = equipped;
          button.onclick = () => {
            if (engine.phase !== FP.STATES.IDLE) return;
            const result = isRod ? engine.buyOrEquipRod(item.id) : owned ? { ok: engine.equipBait(item.id), msg: '已切換魚餌' } : engine.buyBait(item.id);
            shopMessage.textContent = result.msg;
            ui.updateTopStats(engine.getSnapshot().stats);
            renderShop();
          };
          row.append(info, button);
          shopContent.append(row);
          if (!isRod && item.price > 0 && owned) {
            const refill = document.createElement('button');
            refill.className = 'refill';
            refill.textContent = `補充 ${item.packSize} 個 · ${item.price} 金幣`;
            refill.onclick = () => {
              if (engine.phase !== FP.STATES.IDLE) return;
              shopMessage.textContent = engine.buyBait(item.id).msg;
              ui.updateTopStats(engine.getSnapshot().stats);
              renderShop();
            };
            row.append(refill);
          }
        }
      }
      group('魚竿', FP.RODS, true);
      group('魚餌', FP.BAITS, false);
    }
    btnShop.onclick = () => {
      if (currentMode !== 'fishing' || engine.phase !== FP.STATES.IDLE) return;
      shopMessage.textContent = '目前金幣：' + engine.getSnapshot().stats.coins;
      renderShop();
      shop.showModal();
    };
    document.getElementById('close-shop').onclick = () => shop.close();

    settings.addEventListener('toggle', () => {
      if (settings.open) engine.cancelHoldSafely();
    });
    document.addEventListener('pointerdown', (e) => {
      if (settings.open && !settings.contains(e.target)) settings.open = false;
    });
    settings.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => (settings.open = false)));

    // Buttons
    ui.els.btnStartGame.addEventListener('click', enterFishingMode);
    btnStartSpearfishing.addEventListener('click', enterSpearfishingMode);
    ui.els.btnBackHome.addEventListener('click', returnHome);
    ui.els.btnResultContinue.addEventListener('click', () => {
      ui.hideResultModal();
      if (currentMode === 'fishing') engine.resetToIdle();
    });
    viewButton.onclick = () => {
      if (currentMode !== 'fishing') return;
      engine.setViewMode(views[(views.indexOf(engine.saveData.settings.viewMode) + 1) % 3]);
      updateView();
    };
    modeHelpButton.onclick = () => {
      if (currentMode === 'spearfishing') {
        ui.els.statusBanner.textContent = '魚槍模式提示：拖曳準星 → 點擊畫面或按鈕發射 → 命中後自動拉回。';
      } else {
        ui.openTutorialModal();
      }
    };

    // Pointer & keyboard interactions
    function uiBlocked() {
      return !ui.isGameActive || ui.hasAnyModalOpen() || settings.open || dialog.open || shop.open;
    }

    function beginHoldInteraction(e) {
      if (currentMode !== 'fishing' || uiBlocked()) return;
      if (engine.phase === FP.STATES.CAUGHT || engine.phase === FP.STATES.FAILED) return;
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      if (activePointerId !== null) return;
      activePointerId = e.pointerId;
      if (e.currentTarget && e.currentTarget.setPointerCapture) {
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
      }
      engine.handlePressStart();
    }

    function endHoldInteraction(e) {
      if (currentMode !== 'fishing') return;
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      activePointerId = null;
      if (e.type === 'pointercancel' || e.type === 'lostpointercapture') engine.cancelHoldSafely();
      else engine.handlePressEnd();
    }

    function spearfishingPointer(e) {
      if (currentMode !== 'spearfishing' || uiBlocked()) return;
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      spearfishing.setAimFromClient(e.clientX, e.clientY);
      if (e.type === 'pointerdown') spearfishing.fire();
    }

    [ui.els.actionBtn, canvas].forEach((target) => {
      target.addEventListener('pointerdown', (e) => {
        if (currentMode === 'spearfishing') {
          if (target === ui.els.actionBtn) spearfishing.fire();
          else spearfishingPointer(e);
        } else {
          beginHoldInteraction(e);
        }
      });
      target.addEventListener('pointerup', endHoldInteraction);
      target.addEventListener('pointercancel', endHoldInteraction);
      target.addEventListener('lostpointercapture', endHoldInteraction);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (currentMode === 'spearfishing') spearfishing.setAimFromClient(e.clientX, e.clientY);
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    ui.els.actionBtn.addEventListener('contextmenu', (e) => e.preventDefault());

    global.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      if (!ui.els.resultModal.classList.contains('is-hidden')) {
        e.preventDefault();
        ui.hideResultModal();
        if (currentMode === 'fishing') engine.resetToIdle();
        return;
      }
      if (uiBlocked()) return;
      e.preventDefault();
      if (currentMode === 'spearfishing') {
        if (!e.repeat) spearfishing.fire();
      } else if (!e.repeat) {
        engine.handlePressStart();
      }
    });

    global.addEventListener('keyup', (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      if (currentMode !== 'fishing' || !ui.isGameActive) return;
      e.preventDefault();
      engine.handlePressEnd();
    });

    let lastTime = performance.now();
    function handleFocusLoss() {
      activePointerId = null;
      engine.cancelHoldSafely();
    }
    global.addEventListener('blur', handleFocusLoss);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) handleFocusLoss();
      else lastTime = performance.now();
    });

    function maybeShowSpearfishingResult() {
      if (currentMode !== 'spearfishing') return;
      if (!ui.els.resultModal.classList.contains('is-hidden')) return;
      const snap = spearfishing.getSnapshot();
      if (!spearfishing.spear && snap.lastCatch) {
        const result = spearfishing.consumeResult();
        if (!result) return;
        document.getElementById('btn-result-continue').textContent = '繼續魚獵';
        ui.showResultModal(result);
        document.getElementById('btn-sell-catch').hidden = true;
      }
    }

    function gameLoop(now) {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      scene.update(dt);

      if (currentMode === 'spearfishing') {
        spearfishing.update(dt);
        scene.render(engine.getSnapshot(), null, false);
        spearfishing.render(scene.ctx);
        updateSpearfishingHud();
        maybeShowSpearfishingResult();
      } else {
        engine.update(dt);
        const snapshot = engine.getSnapshot();
        school.update(dt, snapshot);
        scene.render(snapshot, (ctx) => school.render(ctx, scene), ui.isGameActive);
        if (snapshot.phase === FP.STATES.CAUGHT && snapshot.lastResult?.success && !ui.els.resultModal.classList.contains('is-hidden')) {
          FP.FishRenderer.drawSpeciesPreview(ui.els.resultFishCanvas, snapshot.lastResult.fish, { time: now / 600 });
        }
        if (ui.isGameActive && currentMode === 'fishing') {
          ui.updateFrame(snapshot);
        }
      }

      global.requestAnimationFrame(gameLoop);
    }

    global.__observe = () => ({
      mode: currentMode,
      fishing: engine.getSnapshot(),
      spear: spearfishing.getSnapshot(),
      spearFishPositions: spearfishing.fishes ? spearfishing.fishes.filter((f) => !f.caught).map((f) => { const pt = scene.projectWaterPoint(f.nx, f.ny); return { nx: f.nx, ny: f.ny, x: pt.x, y: pt.y, id: f.species.id }; }) : []
    });

    global.requestAnimationFrame(gameLoop);
  });
})(window);
