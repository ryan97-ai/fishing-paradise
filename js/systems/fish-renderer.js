/**
 * ==========================================================================
 * fish-renderer.js — 進階魚類物種繪製、多節點推進與自然生態魚群系統
 *
 * 【計算機概論重點展示】
 * 1. 生物力學運動模擬：以 9 節點脊椎結合二次方振幅曲線，維持頭部穩定並由後身擺尾推進。
 * 2. 狀態機與生態 AI：實作巡游、減速懸停、魚群聚集、大口黑鱸掠食追逐與閃避行為。
 * 3. 標準化座標與魚鉤碰撞偵測：於標準化水體空間 (nx, ny) 計算游魚吻端與魚鉤的距離，
 *    確保切換三種視角時魚群與咬餌狀態完全同步且不重置。
 * ==========================================================================
 */

(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  // Independently moving sprites derived from the project's original concept art.
  const portraits = {};
  ['tilapia','carp','largemouth_bass','crucian'].forEach(id=>{
    const img=new Image(); img.src='assets/fish/'+id+'.png'; portraits[id]=img;
  });
  class FishRenderer {
    static drawTexturedFish(ctx,img,length,phase,amp,turn){
      // Warp narrow texture slices along the spine, keeping the head steady.
      const width=length*1.17*(.34+.66*Math.abs(turn));
      const height=length*1.17*img.naturalHeight/img.naturalWidth;
      // Compose the animated texture at full opacity, then blend once into the scene.
      // This prevents dark vertical seams caused by overlapping translucent strips.
      const pad=Math.ceil(Math.abs(amp)+4), bw=Math.ceil(width+8), bh=Math.ceil(height+2*pad+4);
      const layer=FishRenderer.textureLayer||(FishRenderer.textureLayer=document.createElement('canvas'));
      const density=2;
      if(layer.width<bw*density||layer.height<bh*density){layer.width=Math.max(layer.width,bw*density);layer.height=Math.max(layer.height,bh*density);}
      const c=layer.getContext('2d');c.setTransform(density,0,0,density,0,0);c.clearRect(0,0,bw,bh);
      const strips=32, sw=img.naturalWidth/strips, dw=width/strips;
      for(let i=0;i<strips;i++){
        const u=1-(i+.5)/strips, tail=Math.max(0,(u-.28)/.72);
        const y=amp*tail*tail*Math.sin(phase-u*2.55);
        const sx=Math.round(i*sw), ex=Math.round((i+1)*sw), extra=i<strips-1?Math.min(3,img.naturalWidth-ex):0;
        c.drawImage(img,sx,0,ex-sx+extra,img.naturalHeight,4+i*dw,pad+y,(ex-sx+extra)*width/img.naturalWidth+.6,height);
      }
      ctx.drawImage(layer,0,0,bw*density,bh*density,-width*.51-4,-height*.5-pad,bw,bh);
    }

    /**
     * 計算魚體 9 個脊椎控制點（前段 28% 保持穩定，推進波動集中於後段與尾鰭）
     */
    static computeSpine(length, swimPhase, amplitude, turnVisual) {
      const nodes = [];
      const count = 9;
      const foreshorten = 0.34 + 0.66 * Math.abs(turnVisual);

      for (let i = 0; i < count; i++) {
        const u = i / (count - 1); // 0 = 吻端, 1 = 尾柄
        const x = (0.48 - u) * length * foreshorten;
        let dy = 0;
        if (u > 0.28) {
          const ratio = (u - 0.28) / 0.72;
          // 單波峰推進（相位差小於 2.55 rad），徹底避免像蛇一樣多段扭曲
          dy = amplitude * (ratio * ratio) * Math.sin(swimPhase - u * 2.55);
        }
        nodes.push({ x, y: dy, u });
      }
      return nodes;
    }

    /**
     * 繪製高精細度單尾魚類
     */
    static drawFish(ctx, species, options = {}) {
      const v = species.visual;
      const scale = options.scale || 1;
      const length = v.length * scale;
      const swimPhase = options.swimPhase || 0;
      const amplitude = (options.amplitude !== undefined ? options.amplitude : 5.2) * scale;
      const turnVisual = options.turnVisual !== undefined ? options.turnVisual : 1;
      const pitch = options.pitch || 0;
      const alpha = options.alpha !== undefined ? options.alpha : 1;
      const silhouette = Boolean(options.silhouette);

      const spine = FishRenderer.computeSpine(length, swimPhase, amplitude, turnVisual);
      const dirSign = turnVisual >= 0 ? 1 : -1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(options.x || 0, options.y || 0);
      ctx.rotate(pitch * dirSign);
      ctx.scale(dirSign, 1);

      const art=portraits[species.id];
      if (art && art.complete && art.naturalWidth) {
        if (silhouette) ctx.filter='brightness(0) opacity(0.65)';
        FishRenderer.drawTexturedFish(ctx,art,length,swimPhase,amplitude,turnVisual);
      }
      // Never substitute a mismatched geometric fish for an unavailable texture.
      ctx.restore();return;
    }

    /**
     * 繪製圖鑑或結算卡的高畫質魚種預覽圖
     */
    static drawSpeciesPreview(canvas, species, options = {}) {
      const ctx = canvas.getContext('2d');
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || 180;
      const cssH = canvas.clientHeight || 92;
      if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
        canvas.width = Math.floor(cssW * dpr);
        canvas.height = Math.floor(cssH * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const targetLen = Math.min(cssW * 0.78, cssH * 1.85, 520);
      const scale = targetLen / species.visual.length;
      FishRenderer.drawFish(ctx, species, {
        x: cssW * 0.52,
        y: cssH * 0.52,
        scale,
        swimPhase: options.time !== undefined ? options.time : 0.75,
        amplitude: 2.4,
        turnVisual: 1,
        silhouette: Boolean(options.silhouette)
      });
    }

    static _traceBodyPath(ctx, dorsalPts, ventralPts) {
      ctx.beginPath();
      ctx.moveTo(dorsalPts[0].x, (dorsalPts[0].y + ventralPts[0].y) * 0.5);

      for (let i = 0; i < dorsalPts.length - 1; i++) {
        const xc = (dorsalPts[i].x + dorsalPts[i + 1].x) * 0.5;
        const yc = (dorsalPts[i].y + dorsalPts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(dorsalPts[i].x, dorsalPts[i].y, xc, yc);
      }
      const last = dorsalPts.length - 1;
      ctx.lineTo(dorsalPts[last].x, dorsalPts[last].y);
      ctx.lineTo(ventralPts[last].x, ventralPts[last].y);

      for (let i = ventralPts.length - 1; i > 0; i--) {
        const xc = (ventralPts[i].x + ventralPts[i - 1].x) * 0.5;
        const yc = (ventralPts[i].y + ventralPts[i - 1].y) * 0.5;
        ctx.quadraticCurveTo(ventralPts[i].x, ventralPts[i].y, xc, yc);
      }
      ctx.closePath();
    }

    static _drawTailFin(ctx, v, spine, length, finColor, swimPhase, amplitude, silhouette) {
      const tailBase = spine[spine.length - 1];
      const prev = spine[spine.length - 2];
      const angle = Math.atan2(tailBase.y - prev.y, prev.x - tailBase.x);
      const tailLen = length * 0.23;
      const tailHalfH = length * Math.max(0.14, v.bodyHeightRatio * 0.46);
      const wag = Math.sin(swimPhase - 2.9) * amplitude * 0.42;

      ctx.save();
      ctx.translate(tailBase.x, tailBase.y);
      ctx.rotate(-angle * 0.45);
      ctx.fillStyle = finColor;

      ctx.beginPath();
      ctx.moveTo(2, 0);
      if (v.tailType === 'forked') {
        ctx.quadraticCurveTo(-tailLen * 0.45, -tailHalfH * 0.72, -tailLen, -tailHalfH + wag);
        ctx.quadraticCurveTo(-tailLen * 0.54, wag * 0.38, -tailLen * 0.42, wag * 0.18);
        ctx.quadraticCurveTo(-tailLen * 0.54, wag * 0.38, -tailLen, tailHalfH + wag);
        ctx.quadraticCurveTo(-tailLen * 0.45, tailHalfH * 0.72, 2, 0);
      } else {
        ctx.lineTo(-tailLen * 0.92, -tailHalfH * 0.86 + wag);
        ctx.quadraticCurveTo(-tailLen * 0.72, wag, -tailLen * 0.92, tailHalfH * 0.86 + wag);
        ctx.closePath();
      }
      ctx.fill();

      if (!silhouette) {
        // 精緻半透明尾鰭鰭條紋理
        ctx.strokeStyle = v.colors.finRim || 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = Math.max(0.7, length * 0.01);
        for (let r = -3; r <= 3; r++) {
          const frac = r / 3.5;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-tailLen * 0.82, frac * tailHalfH * 0.8 + wag * 0.85);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    static _drawDorsalAndAnalFins(ctx, v, dorsalPts, ventralPts, length, finColor, silhouette) {
      ctx.save();
      ctx.fillStyle = finColor;
      const h = length * 0.14;

      // 背鰭
      ctx.beginPath();
      if (v.dorsalStyle === 'longTilapia' || v.dorsalStyle === 'longSail') {
        ctx.moveTo(dorsalPts[2].x, dorsalPts[2].y + 2);
        ctx.quadraticCurveTo(dorsalPts[4].x, dorsalPts[4].y - h * 1.25, dorsalPts[6].x, dorsalPts[6].y + 1);
        ctx.closePath();
      } else if (v.dorsalStyle === 'bass') {
        ctx.moveTo(dorsalPts[2].x, dorsalPts[2].y + 2);
        ctx.quadraticCurveTo(dorsalPts[3].x, dorsalPts[3].y - h * 1.15, dorsalPts[4].x, dorsalPts[4].y);
        ctx.quadraticCurveTo(dorsalPts[5].x, dorsalPts[5].y - h * 1.05, dorsalPts[6].x, dorsalPts[6].y + 2);
        ctx.closePath();
      } else {
        ctx.moveTo(dorsalPts[3].x, dorsalPts[3].y + 2);
        ctx.quadraticCurveTo(dorsalPts[4].x, dorsalPts[4].y - h * 1.1, dorsalPts[5].x, dorsalPts[5].y + 2);
        ctx.closePath();
      }
      ctx.fill();

      if (!silhouette && v.colors.finRim) {
        ctx.strokeStyle = v.colors.finRim;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // 臀鰭
      ctx.beginPath();
      ctx.moveTo(ventralPts[5].x, ventralPts[5].y - 2);
      ctx.quadraticCurveTo(ventralPts[6].x, ventralPts[6].y + h * 0.72, ventralPts[7].x, ventralPts[7].y - 1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    static _drawBodyPattern(ctx, species, spine, dorsalPts, ventralPts, length) {
      const v = species.visual;
      ctx.save();

      if (v.pattern === 'stripes') {
        ctx.fillStyle = v.colors.stripe;
        for (let i = 1; i <= 6; i++) {
          const x = spine[1].x - i * length * 0.10;
          ctx.fillRect(x, dorsalPts[3].y - 4, length * 0.032, length * 0.52);
        }
      } else if (v.pattern === 'scales') {
        ctx.strokeStyle = v.colors.stripe;
        ctx.lineWidth = 1;
        const stepX = Math.max(4.5, length * 0.075);
        const stepY = Math.max(3.8, length * 0.058);
        for (let row = -2; row <= 2; row++) {
          for (let col = 0; col < 8; col++) {
            const sx = spine[1].x - col * stepX - (row % 2) * (stepX * 0.5);
            const sy = spine[3].y + row * stepY;
            ctx.beginPath();
            ctx.arc(sx, sy, stepX * 0.45, -Math.PI * 0.42, Math.PI * 0.42);
            ctx.stroke();
          }
        }
      } else if (v.pattern === 'bassSpots') {
        ctx.fillStyle = v.colors.stripe;
        for (let i = 0; i < 7; i++) {
          const sx = spine[1].x - i * length * 0.10;
          const sy = spine[Math.min(7, 1 + i)].y;
          ctx.beginPath();
          ctx.ellipse(sx, sy, length * 0.038, length * 0.028, 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    static _drawPectoralAndPelvicFins(ctx, v, spine, ventralPts, length, swimPhase) {
      const flutter = Math.sin(swimPhase * 1.35) * 0.18;
      ctx.save();
      ctx.fillStyle = v.colors.fin;
      ctx.globalAlpha *= 0.86;

      const pBase = spine[2];
      ctx.save();
      ctx.translate(pBase.x, pBase.y + length * 0.045);
      ctx.rotate(0.48 + flutter);
      ctx.beginPath();
      ctx.ellipse(-length * 0.05, 0, length * 0.078, length * 0.032, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const vBase = ventralPts[3];
      ctx.save();
      ctx.translate(vBase.x, vBase.y - 2);
      ctx.rotate(0.62 + flutter * 0.6);
      ctx.beginPath();
      ctx.ellipse(-length * 0.032, 0, length * 0.052, length * 0.024, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    static _drawHeadDetails(ctx, v, spine, dorsalPts, ventralPts, length, swimPhase) {
      const nose = spine[0];
      const gill = spine[2];
      const midY = (dorsalPts[0].y + ventralPts[0].y) * 0.5;

      ctx.save();

      // 雙層立體鰓蓋弧線
      ctx.strokeStyle = 'rgba(18, 28, 24, 0.44)';
      ctx.lineWidth = Math.max(1.1, length * 0.018);
      ctx.beginPath();
      ctx.arc(gill.x - length * 0.02, gill.y, length * v.bodyHeightRatio * 0.34, -0.78, 0.92);
      ctx.stroke();

      // 嘴巴與大口黑鱸寬下顎刻畫
      ctx.strokeStyle = 'rgba(18, 24, 20, 0.68)';
      ctx.lineWidth = Math.max(1.1, length * 0.016);
      ctx.beginPath();
      if (v.jawStyle === 'wide') {
        ctx.moveTo(nose.x - length * 0.01, midY + length * 0.018);
        ctx.lineTo(nose.x - length * 0.12, midY + length * 0.042);
      } else {
        ctx.moveTo(nose.x, midY + length * 0.012);
        ctx.lineTo(nose.x - length * 0.06, midY + length * 0.022);
      }
      ctx.stroke();

      // 鯉魚專屬口角雙鬚
      if (v.whiskers > 0) {
        const wLen = length * 0.085;
        const sway = Math.sin(swimPhase * 1.1) * 2.5;
        ctx.strokeStyle = '#9c7848';
        ctx.lineWidth = Math.max(1, length * 0.014);
        ctx.beginPath();
        ctx.moveTo(nose.x - length * 0.02, midY + length * 0.02);
        ctx.quadraticCurveTo(nose.x + wLen * 0.35, midY + wLen * 0.45 + sway, nose.x + wLen * 0.15, midY + wLen * 0.82 + sway);
        ctx.stroke();
      }

      // 虹膜 + 瞳孔 + 濕潤反光高光
      const eyeX = nose.x - length * 0.10;
      const eyeY = spine[1].y - length * v.bodyHeightRatio * 0.11;
      const eyeR = Math.max(2.3, length * 0.034);

      ctx.fillStyle = v.colors.iris || '#e5d49c';
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#101614';
      ctx.beginPath();
      ctx.arc(eyeX + eyeR * 0.12, eyeY, eyeR * 0.58, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.beginPath();
      ctx.arc(eyeX - eyeR * 0.22, eyeY - eyeR * 0.24, eyeR * 0.24, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  /**
   * 自然生態魚群控制器（運作於標準化座標 nx:0..1, ny:0..1）
   */
  class FishSchool {
    constructor() {
      this.fishes = [];
      this.predatorCooldown = 4.5;
    }

    populate() {
      this.fishes = [];
      // 在晨曦微光池產生均衡的魚群生態：3 尾吳郭魚、2 尾鯽魚、2 尾鯉魚、1 尾大口黑鱸
      const roster = [
        'tilapia', 'tilapia', 'tilapia',
        'crucian', 'crucian',
        'carp', 'carp',
        'largemouth_bass'
      ];
      for (let i = 0; i < roster.length; i++) {
        const sp = FP.getFishById(roster[i]);
        this.fishes.push(this._createFishEntity(sp, true));
      }
    }

    _createFishEntity(species, randomX) {
      const ny = species.depthRange[0] + Math.random() * (species.depthRange[1] - species.depthRange[0]);
      const facing = Math.random() < 0.5 ? 1 : -1;
      const nx = randomX ? 0.12 + Math.random() * 0.76 : facing === 1 ? 0.08 : 0.92;

      return {
        species,
        scale: 0.76 + Math.random() * 0.22,
        nx,
        ny,
        facing,
        turnVisual: facing,
        pitch: 0,
        // 換算為標準化水平速度（約 0.035 ~ 0.065 / sec）
        normSpeed: (species.swimSpeed / 1000) * (0.85 + Math.random() * 0.3),
        swimPhase: Math.random() * Math.PI * 2,
        targetNx: 0.16 + Math.random() * 0.68,
        targetNy: ny,
        retargetTimer: 2.5 + Math.random() * 3.5,
        hoverTimer: 0,
        mode: 'CRUISE', // CRUISE | HOVER | CHASE | FLEE | APPROACH | NIBBLE | HOOKED
        chaseTarget: null,
        chaseTimer: 0
      };
    }

    /**
     * 指派將咬鉤的目標魚隻游向水下魚鉤實際位置 (hookNorm)
     */
    assignBiteFish(species, hookNorm) {
      let chosen = this.fishes.find((f) => f.species.id === species.id && f.mode !== 'HOOKED');
      if (!chosen) {
        chosen = this._createFishEntity(species, false);
        chosen.nx = hookNorm.nx + (hookNorm.nx > 0.5 ? -0.18 : 0.18);
        chosen.ny = Math.min(0.88, Math.max(0.18, hookNorm.ny + 0.08));
        this.fishes[0] = chosen;
      }
      chosen.mode = 'APPROACH';
      chosen.hoverTimer = 0;
      chosen.chaseTarget = null;
      return chosen;
    }

    releaseHookedFish() {
      for (let i = 0; i < this.fishes.length; i++) {
        const f = this.fishes[i];
        if (f.mode === 'HOOKED' || f.mode === 'APPROACH' || f.mode === 'NIBBLE') {
          f.mode = 'FLEE';
          f.chaseTimer = 1.6;
          f.targetNx = f.nx < 0.5 ? 0.85 : 0.15;
          f.targetNy = f.species.depthRange[0] + 0.15;
        }
      }
    }

    update(dt, engineState) {
      const S = FP.STATES;
      const hookNorm = engineState.hookNorm;
      const isBaitInWater = engineState.phase === S.WAITING || engineState.phase === S.BITING;

      // 大口黑鱸（掠食者）偶發性追逐小型魚群，展現自然生態互動
      this.predatorCooldown -= dt;
      if (this.predatorCooldown <= 0 && !isBaitInWater) {
        this.predatorCooldown = 7.5 + Math.random() * 5.0;
        const predator = this.fishes.find(
          (f) => f.species.behaviorType === 'predator' && f.mode === 'CRUISE'
        );
        const prey = this.fishes.find(
          (f) =>
            f.species.behaviorType === 'schooling' &&
            f.mode === 'CRUISE' &&
            Math.hypot(f.nx - (predator ? predator.nx : 0), f.ny - (predator ? predator.ny : 0)) < 0.34
        );
        if (predator && prey) {
          predator.mode = 'CHASE';
          predator.chaseTarget = prey;
          predator.chaseTimer = 1.9;
          prey.mode = 'FLEE';
          prey.chaseTimer = 2.0;
        }
      }

      for (let i = 0; i < this.fishes.length; i++) {
        const fish = this.fishes[i];

        // 搏鬥中：咬餌的魚固定連結於水下魚鉤端掙扎
        if (engineState.phase === S.FIGHTING && fish.mode === 'HOOKED') {
          fish.nx += (hookNorm.nx + 0.015 - fish.nx) * Math.min(1, dt * 8);
          fish.ny += (hookNorm.ny - fish.ny) * Math.min(1, dt * 8);
          fish.facing = 1;
          fish.turnVisual = 1;
          fish.pitch = engineState.isFishSurging ? 0.15 : -0.07;
          fish.swimPhase += dt * (engineState.isFishSurging ? 18 : 10);
          continue;
        }

        if (
          (engineState.phase === S.IDLE || engineState.phase === S.CAUGHT || engineState.phase === S.FAILED) &&
          (fish.mode === 'HOOKED' || fish.mode === 'APPROACH' || fish.mode === 'NIBBLE')
        ) {
          fish.mode = 'CRUISE';
        }

        // 1. 決定行為目標點
        if (isBaitInWater && (fish.mode === 'APPROACH' || fish.mode === 'NIBBLE')) {
          // 游魚吻端對準實際水下魚鉤位置 (hookNorm)
          const mouthOffset = fish.facing * 0.024;
          fish.targetNx = hookNorm.nx - mouthOffset;
          fish.targetNy = hookNorm.ny;
          const distToHook = Math.hypot(fish.targetNx - fish.nx, fish.targetNy - fish.ny);
          fish.mode = distToHook < 0.032 ? 'NIBBLE' : 'APPROACH';
        } else if (fish.mode === 'CHASE' && fish.chaseTarget) {
          fish.chaseTimer -= dt;
          fish.targetNx = fish.chaseTarget.nx;
          fish.targetNy = fish.chaseTarget.ny;
          if (fish.chaseTimer <= 0) {
            fish.mode = 'CRUISE';
            fish.chaseTarget = null;
          }
        } else if (fish.mode === 'FLEE') {
          fish.chaseTimer -= dt;
          if (fish.chaseTimer <= 0) {
            fish.mode = 'CRUISE';
          }
        } else if (fish.mode === 'HOVER') {
          fish.hoverTimer -= dt;
          if (fish.hoverTimer <= 0) {
            fish.mode = 'CRUISE';
            fish.retargetTimer = 2.5 + Math.random() * 3.0;
          }
        } else {
          fish.retargetTimer -= dt;
          const dist = Math.hypot(fish.targetNx - fish.nx, fish.targetNy - fish.ny);
          if (fish.retargetTimer <= 0 || dist < 0.04) {
            // 偶爾短暫停駐懸停觀察，增添真實魚類節奏感
            if (Math.random() < 0.28) {
              fish.mode = 'HOVER';
              fish.hoverTimer = 1.0 + Math.random() * 1.4;
            } else {
              this._pickNextCruiseTarget(fish);
            }
          }
        }

        // 2. 平滑轉向與俯仰限制（絕不原地旋轉或瞬間折返）
        const dx = fish.targetNx - fish.nx;
        const dy = fish.targetNy - fish.ny;
        const dist = Math.hypot(dx, dy) || 1;
        const desiredFacing = dx >= 0 ? 1 : -1;

        if (Math.abs(dx) > 0.025 && desiredFacing !== fish.facing) {
          fish.facing = desiredFacing;
        }

        const turnRate = 3.2;
        if (fish.turnVisual < fish.facing) {
          fish.turnVisual = Math.min(fish.facing, fish.turnVisual + turnRate * dt);
        } else if (fish.turnVisual > fish.facing) {
          fish.turnVisual = Math.max(fish.facing, fish.turnVisual - turnRate * dt);
        }

        const rawPitch = Math.atan2(dy, Math.abs(dx) + 0.03);
        const clampedPitch = Math.max(-0.24, Math.min(0.24, rawPitch));
        fish.pitch += (clampedPitch - fish.pitch) * Math.min(1, dt * 3.0);

        // 3. 速度調控（減速停駐、近餌試探、追逐加速）
        let speedScale = 0.60 + 0.40 * Math.abs(fish.turnVisual);
        if (fish.mode === 'HOVER') speedScale = 0.08;
        else if (fish.mode === 'APPROACH') speedScale *= dist < 0.08 ? 0.65 : 1.15;
        else if (fish.mode === 'NIBBLE') speedScale = dist > 0.012 ? 0.35 : 0.04;
        else if (fish.mode === 'CHASE') speedScale *= 1.48;
        else if (fish.mode === 'FLEE') speedScale *= 1.65;

        const moveSpeed = fish.normSpeed * speedScale;
        fish.nx += Math.cos(fish.pitch) * fish.turnVisual * moveSpeed * dt;
        fish.ny += Math.sin(fish.pitch) * moveSpeed * 1.45 * dt;

        fish.nx = Math.max(0.06, Math.min(0.94, fish.nx));
        fish.ny = Math.max(0.14, Math.min(0.90, fish.ny));

        const tailFreq = 3.6 + (moveSpeed / 0.05) * 3.8;
        fish.swimPhase += tailFreq * dt;
      }
    }

    _pickNextCruiseTarget(fish) {
      const sp = fish.species;
      // 成群魚種稍微往同類聚集位置偏移
      if (sp.behaviorType === 'schooling' && Math.random() < 0.5) {
        const mate = this.fishes.find((o) => o !== fish && o.species.id === sp.id);
        if (mate) {
          fish.targetNx = Math.max(0.10, Math.min(0.90, mate.nx + (Math.random() - 0.5) * 0.18));
          fish.targetNy = Math.max(sp.depthRange[0], Math.min(sp.depthRange[1], mate.ny + (Math.random() - 0.5) * 0.12));
          fish.retargetTimer = 2.8 + Math.random() * 2.5;
          return;
        }
      }

      fish.targetNx = 0.12 + Math.random() * 0.76;
      fish.targetNy = sp.depthRange[0] + Math.random() * (sp.depthRange[1] - sp.depthRange[0]);
      fish.retargetTimer = 3.2 + Math.random() * 3.6;
    }

    render(ctx, sceneRenderer) {
      for (const fish of [...this.fishes].sort((a,b)=>a.ny-b.ny)) {
        const pt = sceneRenderer.projectWaterPoint(fish.nx, fish.ny);
        const waterAlpha = (0.72 + fish.ny * 0.24) * pt.alphaScale;
        const amp = fish.mode === 'HOOKED' ? 9.2 : fish.mode === 'CHASE' || fish.mode === 'FLEE' ? 6.8 : 4.8;

        FishRenderer.drawFish(ctx, fish.species, {
          x: pt.x,
          y: pt.y,
          scale: fish.scale * pt.scale * Math.min(2.35, Math.max(.90,sceneRenderer.width/600)) * (.68+fish.ny*.86),
          swimPhase: fish.swimPhase,
          amplitude: amp,
          turnVisual: fish.turnVisual,
          pitch: fish.pitch,
          alpha: waterAlpha
        });
      }
    }
  }

  FP.FishRenderer = FishRenderer;
  FP.FishSchool = FishSchool;
})(window);
