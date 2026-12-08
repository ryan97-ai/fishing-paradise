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
      engine.setQuality(qualityKey);
      handleResize();
    });

    const school = new FP.FishSchool();
    school.populate();
    const engine = new FP.FishingEngine(scene, school, {
      onStateChange: (phase, snapshot) => {
        ui.onPhaseChanged(phase, snapshot);
      },
      onGearChange: (snapshot) => {
        document.getElementById("hud-rod-name").textContent=snapshot.currentRod.name;
        document.getElementById("hud-bait-name").textContent=snapshot.currentBait.name;
        ui.updateTopStats(snapshot.stats);
      },
      onResult: (result) => {
        ui.updateTopStats(engine.getSnapshot().stats);
        ui.showResultModal(result);
      }
    });

    // ----------------------------------------------------------------------
    // 視窗尺寸與畫質自適應縮放
    // ----------------------------------------------------------------------
    function handleResize() {
      scene.resize(global.innerWidth, global.innerHeight, global.devicePixelRatio || 1);
    }

    ui.setQuality(engine.saveData.settings.quality);
    ui.updateTopStats(engine.getSnapshot().stats);
    const views = ["surface", "underwater", "split"];
    engine.setViewMode("surface");
    const labels = {split:"剖面", surface:"水面", underwater:"水下"};
    const viewButton = document.getElementById("btn-view");
    function updateView(){viewButton.textContent="視角："+labels[engine.saveData.settings.viewMode];}
    updateView();
    viewButton.onclick=()=>{engine.setViewMode(views[(views.indexOf(engine.saveData.settings.viewMode)+1)%3]);updateView();};
    const sellButton=document.getElementById("btn-sell-catch");
    sellButton.onclick=()=>{if(engine.lastResult?.success){engine.sellBagItem(engine.lastResult.uid);ui.updateTopStats(engine.getSnapshot().stats);ui.hideResultModal();engine.resetToIdle();}};
    const dialog=document.getElementById("collection-dialog");
    function renderCollection(){const content=document.getElementById("collection-content");content.replaceChildren();const state=engine.getSnapshot();const heading=document.createElement("h3");heading.textContent=`魚類圖鑑 · ${Object.keys(state.encyclopedia).length}/${FP.FISH_SPECIES.length}`;content.append(heading);const grid=document.createElement("div");grid.className="collection-grid";content.append(grid);for(const fish of FP.FISH_SPECIES){const rec=state.encyclopedia[fish.id];const tile=document.createElement("article");const c=document.createElement("canvas");const name=document.createElement("strong");name.textContent=rec?fish.name:"尚未發現";const info=document.createElement("small");info.textContent=rec?`捕獲 ${rec.count} 次 · 最重 ${rec.maxWeight} kg`:"等待探索";tile.append(c,name,info);grid.append(tile);FP.FishRenderer.drawSpeciesPreview(c,fish,{silhouette:!rec});}const bag=document.createElement("h3");bag.textContent=`魚籠 · ${state.bag.length} 尾`;content.append(bag);for(const item of state.bag){const row=document.createElement("p");row.className="bag-row";row.textContent=`${FP.getFishById(item.fishId).name} · ${item.weight} kg`;const button=document.createElement("button");button.textContent=`出售 ${item.value} 金幣`;button.onclick=()=>{engine.sellBagItem(item.uid);ui.updateTopStats(engine.getSnapshot().stats);renderCollection();};row.append(button);content.append(row);}}
    document.getElementById("btn-collection").onclick=()=>{if(engine.phase!==FP.STATES.IDLE)return;dialog.showModal();renderCollection();};
    document.getElementById("close-collection").onclick=()=>dialog.close();
    const shop=document.getElementById('shop-dialog');
    const shopContent=document.getElementById('shop-content');
    const shopMessage=document.getElementById('shop-message');
    function renderShop(){
      const state=engine.getSnapshot();shopContent.replaceChildren();
      function group(label,items,isRod){
        const h=document.createElement('h3');h.textContent=label;shopContent.append(h);
        for(const item of items){
          const row=document.createElement('article');row.className='shop-row';
          const info=document.createElement('div');const name=document.createElement('strong');name.textContent=item.name;
          const desc=document.createElement('small');desc.textContent=item.desc;info.append(name,desc);
          const button=document.createElement('button');
          const owned=isRod?state.ownedRods.includes(item.id):item.price===0||(state.baitInventory[item.id]||0)>0;
          const equipped=(isRod?state.currentRod.id:state.currentBait.id)===item.id;
          button.textContent=equipped?'使用中':owned?'裝備':`購買 ${item.price} 金幣`;
          button.disabled=equipped;
          button.onclick=()=>{if(engine.phase!==FP.STATES.IDLE)return;const result=isRod?engine.buyOrEquipRod(item.id):owned?{ok:engine.equipBait(item.id),msg:'已切換魚餌'}:engine.buyBait(item.id);shopMessage.textContent=result.msg;ui.updateTopStats(engine.getSnapshot().stats);renderShop();};
          row.append(info,button);shopContent.append(row);
          if(!isRod&&item.price>0&&owned){const refill=document.createElement('button');refill.className='refill';refill.textContent=`補充 ${item.packSize} 個 · ${item.price} 金幣`;refill.onclick=()=>{if(engine.phase!==FP.STATES.IDLE)return;shopMessage.textContent=engine.buyBait(item.id).msg;ui.updateTopStats(engine.getSnapshot().stats);renderShop();};row.append(refill);}
        }
      }
      group('魚竿',FP.RODS,true);group('魚餌',FP.BAITS,false);
    }
    document.getElementById('btn-shop').onclick=()=>{if(engine.phase!==FP.STATES.IDLE)return;shopMessage.textContent='目前金幣：'+engine.getSnapshot().stats.coins;renderShop();shop.showModal();};
    document.getElementById('close-shop').onclick=()=>shop.close();
    const settings = document.querySelector('.hud-settings');
    settings.addEventListener('toggle',()=>{if(settings.open) engine.cancelHoldSafely();});
    document.addEventListener('pointerdown', e=>{if(settings.open && !settings.contains(e.target)) settings.open=false;});
    settings.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>settings.open=false));
    handleResize();
    global.addEventListener('resize', handleResize);

    // ----------------------------------------------------------------------
    // 主畫面與結算流程按鈕
    // ----------------------------------------------------------------------
    ui.els.btnStartGame.addEventListener('click', () => {
      ui.setScreenMode(true);
      engine.setViewMode("surface");
      updateView();
      engine.resetToIdle();
    });

    ui.els.btnBackHome.addEventListener('click', () => {
      engine.resetToIdle();
      engine.setViewMode("surface");
      updateView();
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
      if (!ui.isGameActive || ui.hasAnyModalOpen() || document.querySelector(".hud-settings").open || (document.getElementById("collection-dialog").open || document.getElementById("shop-dialog").open)) return;
      if (engine.phase === FP.STATES.CAUGHT || engine.phase === FP.STATES.FAILED) return;
      if (e.button !== undefined && e.button !== 0) return;

      e.preventDefault();
      if (activePointerId !== null) return;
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
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      activePointerId = null;
      if (e.type === 'pointercancel' || e.type === 'lostpointercapture') {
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

      if (!ui.isGameActive || ui.hasAnyModalOpen() || document.querySelector(".hud-settings").open || (document.getElementById("collection-dialog").open || document.getElementById("shop-dialog").open)) return;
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
      school.update(dt, snapshot);
      scene.render(snapshot, (ctx) => school.render(ctx, scene), ui.isGameActive);
      if (snapshot.phase === FP.STATES.CAUGHT && snapshot.lastResult?.success && !ui.els.resultModal.classList.contains("is-hidden")) { FP.FishRenderer.drawSpeciesPreview(ui.els.resultFishCanvas, snapshot.lastResult.fish, {time: now / 600}); }

      if (ui.isGameActive) {
        ui.updateFrame(snapshot);
      }

      global.requestAnimationFrame(gameLoop);
    }

    global.requestAnimationFrame(gameLoop);
  });
})(window);
