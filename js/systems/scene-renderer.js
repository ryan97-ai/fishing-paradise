/**
 * ==========================================================================
 * scene-renderer.js — 半寫實湖畔渲染器、離屏快取、三視角投影與進階魚竿繪製
 *
 * 【計算機概論重點展示】
 * 1. 離屏畫布快取 (Offscreen Caching)：將高解析度背景圖片預先裁切縮放至快取畫布，
 *    避免每幀重複進行圖片縮放運算，大幅提升筆電與手機端幀率。
 * 2. 座標投影轉換：將標準化湖泊座標 (nx, ny) 無縫映射至「剖面 / 水面 / 水下」三種視角。
 * 3. 多段式貝茲釣竿建模：依張力彎曲曲線的法向量繪製漸縮竿身、握把、捲線器與導環。
 * ==========================================================================
 */

(function (global) {
  'use strict';

  const FP = (global.FP = global.FP || {});

  class SceneRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = 1280;
      this.height = 720;
      this.time = 0;

      this.quality = FP.QUALITY_PRESETS.high;
      this.viewMode = FP.VIEW_MODES.SURFACE;
      this.environment = 'lake';

      // 動態粒子與環境物件
      this.ripples = [];
      this.particles = [];
      this.bubbles = this._createBubbles(30);
      this.motes = this._createMotes(36);
      this.mistBanks = this._createMistBanks();
      this.aquaticPlants = this._createAquaticPlants();

      // 離屏快取畫布
      this.bgCacheCanvas = document.createElement('canvas');
      this.bgCacheCtx = this.bgCacheCanvas.getContext('2d');
      this.cacheDirty = true;

      // 預載專案內原創背景圖
      this.assets = {
        above: this._loadImage('assets/images/morning_above_bg.jpg'),
        underwater: this._loadImage('assets/images/morning_underwater_bg.jpg')
      };
    }

    _loadImage(src) {
      const img = new Image();
      const entry = { img, loaded: false };
      img.onload = () => {
        entry.loaded = true;
        this.cacheDirty = true;
      };
      img.onerror = () => {
        console.warn('[SceneRenderer] 背景圖載入失敗，將使用漸層備援背景：', src);
      };
      img.src = src;
      return entry;
    }

    setQuality(qualityKey) {
      this.quality = FP.QUALITY_PRESETS[qualityKey] || FP.QUALITY_PRESETS.high;
      this.cacheDirty = true;
    }

    setEnvironment(environment) {
      if (environment !== 'lake' && environment !== 'ocean') return;
      if (environment === this.environment) return;
      this.environment = environment;
      this.cacheDirty = true;
    }

    setViewMode(viewMode) {
      if (Object.values(FP.VIEW_MODES).includes(viewMode)) {
        this.viewMode = viewMode;
        this.cacheDirty = true;
      }
    }

    resize(width, height, rawDpr) {
      const dpr = Math.min(rawDpr || 1, this.quality.dprMax);
      this.width = Math.max(320, width);
      this.height = Math.max(320, height);
      this.canvas.width = Math.floor(this.width * dpr);
      this.canvas.height = Math.floor(this.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      this.bgCacheCanvas.width = this.canvas.width;
      this.bgCacheCanvas.height = this.canvas.height;
      this.bgCacheCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.cacheDirty = true;
    }

    /**
     * 取得目前視角下的水面基準高度
     */
    getWaterY() {
      if (this.viewMode === FP.VIEW_MODES.SURFACE) {
        return this.height * 0.66;
      }
      if (this.viewMode === FP.VIEW_MODES.UNDERWATER) {
        return this.height * 0.06;
      }
      return this.height * FP.CONFIG.SPLIT_WATER_RATIO;
    }

    /**
     * 將標準化湖泊座標 (nx: 0..1 水平, ny: 0..1 水深) 轉換為當前視角的螢幕座標
     */
    projectWaterPoint(nx, ny) {
      const w = this.width;
      const h = this.height;
      const waterY = this.getWaterY();

      if (this.viewMode === FP.VIEW_MODES.UNDERWATER) {
        return {
          x: nx * w,
          y: waterY + ny * (h - waterY - 12),
          scale: 1.32,
          alphaScale: 1.0
        };
      }

      if (this.viewMode === FP.VIEW_MODES.SURFACE) {
        // 水面模式下，水下物體呈透視壓縮與微透明水中倒影感
        const surfaceBandTop = h * 0.56;
        const surfaceY = surfaceBandTop + (0.28 + nx * 0.16) * (h - surfaceBandTop) + ny * 34;
        return {
          x: nx * w,
          y: Math.min(h - 14, surfaceY),
          scale: 0.78,
          alphaScale: Math.max(0.10, 0.36 - ny * 0.24)
        };
      }

      // SPLIT 剖面模式
      return {
        x: nx * w,
        y: waterY + ny * (h - waterY - 12),
        scale: 1.0,
        alphaScale: 1.0
      };
    }

    /**
     * 計算水面浮標在當前視角的螢幕座標
     */
    projectSurfacePoint(nx, bobOffsetPx = 0) {
      const w = this.width;
      const h = this.height;
      if (this.viewMode === FP.VIEW_MODES.SURFACE) {
        const horizonY = h * FP.CONFIG.SURFACE_WATER_RATIO;
        // 越往右側拋投（nx 越大）呈現較遠透視感
        const depthT = 0.25 + (1 - Math.abs(nx - 0.6) * 0.45) * 0.45;
        return {
          x: nx * w,
          y: horizonY + depthT * (h - horizonY) * 0.72 + bobOffsetPx
        };
      }
      return {
        x: nx * w,
        y: this.getWaterY() + 2 + bobOffsetPx
      };
    }

    getRodAnchor() {
      const isNarrow = this.width < 640;
      if (this.viewMode === FP.VIEW_MODES.SURFACE) {
        return {
          baseX: isNarrow ? this.width * 0.16 : this.width * 0.20,
          baseY: this.height * 1.02,
          tipX: isNarrow ? this.width * 0.44 : this.width * 0.42,
          tipY: this.height * 0.46
        };
      }
      return {
        baseX: isNarrow ? this.width * 0.02 : this.width * 0.04,
        baseY: this.height * 1.045,
        tipX: isNarrow ? this.width * 0.45 : this.width * 0.34,
        tipY: this.getWaterY() - this.height * 0.22
      };
    }

    spawnRipple(nx, maxRadius = 46, strength = 1) {
      if (this.ripples.length > 26) this.ripples.shift();
      this.ripples.push({
        nx,
        radius: 4,
        maxRadius,
        alpha: 0.78 * strength,
        speed: 38 + 20 * strength
      });
    }

    spawnSplash(nx, count = 12, power = 1) {
      const cap = this.quality.maxParticles;
      const pos = this.projectSurfacePoint(nx, 0);
      for (let i = 0; i < count; i++) {
        if (this.particles.length >= cap) break;
        const angle = -Math.PI * (0.15 + Math.random() * 0.7);
        const speed = (65 + Math.random() * 115) * power;
        this.particles.push({
          x: pos.x + (Math.random() - 0.5) * 10,
          y: pos.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.5 + Math.random() * 2.2,
          alpha: 0.9,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.34
        });
      }
    }

    update(dt) {
      this.time += dt;

      // 更新氣泡上升
      const bubbleCap = this.quality.maxBubbles;
      for (let i = 0; i < bubbleCap; i++) {
        const b = this.bubbles[i];
        b.ny -= b.speed * dt;
        b.nx += Math.sin(this.time * 2.2 + b.phase) * 0.004 * dt;
        if (b.ny < 0.02) {
          b.ny = 0.96;
          b.nx = 0.08 + Math.random() * 0.84;
        }
      }

      // 更新水中浮游微粒
      const moteCap = this.quality.maxMotes;
      for (let i = 0; i < moteCap; i++) {
        const m = this.motes[i];
        m.nx += m.vx * dt;
        m.ny += Math.sin(this.time * 0.9 + m.phase) * 0.008 * dt;
        if (m.nx > 1.02) m.nx = -0.02;
        if (m.nx < -0.02) m.nx = 1.02;
      }

      // 更新晨霧飄移
      for (let i = 0; i < this.mistBanks.length; i++) {
        const mist = this.mistBanks[i];
        mist.x += mist.speed * dt;
        if (mist.x > 1.25) mist.x = -0.35;
      }

      // 更新水波紋
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.radius += r.speed * dt;
        const progress = r.radius / r.maxRadius;
        r.alpha = Math.max(0, (1 - progress) * 0.74);
        if (progress >= 1) this.ripples.splice(i, 1);
      }

      // 更新飛濺水花粒子
      const gravity = 380;
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        p.vy += gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.alpha = Math.max(0, 1 - p.life / p.maxLife);
        if (p.life >= p.maxLife) this.particles.splice(i, 1);
      }
    }

    /**
     * 重建靜態風景離屏快取
     */
    _rebuildBackdropCache() {
      const ctx = this.bgCacheCtx;
      const w = this.width;
      const h = this.height;
      const waterY = this.getWaterY();
      ctx.clearRect(0, 0, w, h);

      if (this.environment === "ocean") {
        if (this.viewMode === FP.VIEW_MODES.SURFACE) {
          this._drawOceanSurfaceBackdrop(ctx, w, h);
        } else if (this.viewMode === FP.VIEW_MODES.UNDERWATER) {
          this._drawOceanUnderwaterBackdrop(ctx, w, h, waterY);
        } else {
          this._drawOceanSurfaceBackdrop(ctx, w, waterY + 18);
          this._drawOceanUnderwaterBackdrop(ctx, w, h, waterY);
        }
      } else if (this.viewMode === FP.VIEW_MODES.SURFACE) {
        if (this.assets.above.loaded) {
          this._drawCoverImage(ctx, this.assets.above.img, 0, 0, w, h, 0, 1);
        } else {
          this._drawFallbackAbove(ctx, w, h * 0.56);
          this._drawFallbackWaterSurface(ctx, w, h * 0.56, h);
        }
      } else if (this.viewMode === FP.VIEW_MODES.UNDERWATER) {
        if (this.assets.underwater.loaded) {
          this._drawCoverImage(ctx, this.assets.underwater.img, 0, 0, w, h, 0, 1);
        } else {
          this._drawFallbackUnderwater(ctx, w, h, waterY);
        }
      } else {
        // SPLIT 剖面模式：上半部取晨曦湖山遠景（0 ~ 59% 圖高），下半部繪製水下生態背景
        if (this.assets.above.loaded) {
          this._drawLakePanorama(ctx, this.assets.above.img, w, waterY + 2);
        } else {
          this._drawFallbackAbove(ctx, w, waterY + 2);
        }

        if (this.assets.underwater.loaded) {
          this._drawCoverImage(ctx, this.assets.underwater.img, 0, waterY, w, h - waterY, 0.02, 1);
        } else {
          this._drawFallbackUnderwater(ctx, w, h, waterY);
        }
      }

      this.cacheDirty = false;
    }

    /**
     * 等比例滿版裁切繪製背景圖，避免不同長寬比造成變形
     */
    _drawLakePanorama(ctx, img, w, h) {
      // Preserve both the mountains and the reflected lake; crop only excess sky.
      const iw=img.naturalWidth, ih=img.naturalHeight;
      const sw=Math.min(iw, Math.max(iw*.50, w/h*ih*.70));
      ctx.drawImage(img,(iw-sw)/2,ih*.18,sw,ih*.82,0,0,w,h);
    }

    _drawCoverImage(ctx, img, dx, dy, dw, dh, srcYStartRatio, srcYEndRatio) {
      const swFull = img.naturalWidth || img.width;
      const shFull = img.naturalHeight || img.height;
      const syBase = shFull * srcYStartRatio;
      const shSpan = shFull * (srcYEndRatio - srcYStartRatio);

      const targetRatio = dw / Math.max(1, dh);
      const srcRatio = swFull / Math.max(1, shSpan);

      let sx = 0;
      let sy = syBase;
      let sw = swFull;
      let sh = shSpan;

      if (srcRatio > targetRatio) {
        sw = shSpan * targetRatio;
        sx = (swFull - sw) * 0.5;
      } else {
        sh = swFull / targetRatio;
        sy = syBase + (shSpan - sh) * 0.5;
      }

      ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    }

    /**
     * 主渲染入口
     */
    render(engineState, renderUnderwaterEntities, showRig = true) {
      if (this.cacheDirty) {
        this._rebuildBackdropCache();
      }

      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const waterY = this.getWaterY();

      ctx.clearRect(0, 0, w, h);

      // 1. 貼上預先快取的自然風景畫布
      ctx.drawImage(this.bgCacheCanvas, 0, 0, w, h);
      this._drawWaterRefraction(ctx,w,h,waterY);

      // 2. 動態環境霧氣、太陽光暈與水下動態光影
      if (this.viewMode !== FP.VIEW_MODES.UNDERWATER && this.quality.showMist) {
        this._drawMorningMistAndGlow(ctx, w, h, waterY);
      }

      if (this.viewMode !== FP.VIEW_MODES.SURFACE) {
        if (this.quality.showLightShafts) {
          this._drawAnimatedLightShafts(ctx, w, h, waterY);
        }
        this._drawCaustics(ctx,w,h,waterY);
        this._drawAquaticPlants(ctx, w, h, waterY);
        this._drawUnderwaterParticles(ctx);
      }

      // 3. 繪製游魚生態（水面模式會呈半透明水下隱約身影）
      if (this.viewMode !== FP.VIEW_MODES.SURFACE && typeof renderUnderwaterEntities === 'function') {
        renderUnderwaterEntities(ctx, w, h, waterY);
      }

      this._drawWaterGrade(ctx,w,h,waterY);

      // 4. 繪製水面波紋、反射與剖面交界水痕
      if (this.viewMode === FP.VIEW_MODES.SPLIT) {
        this._drawSplitWaterTransition(ctx, w, h, waterY);
      } else if (this.viewMode === FP.VIEW_MODES.SURFACE) {
        this._drawSurfaceDynamicShimmer(ctx, w, h);
      }

      this._drawRipplesAndSplashes(ctx);

      // 5. 繪製魚鉤、魚餌、釣線、浮標與多階精細魚竿
      if (showRig) this._drawFishingRigAndRod(ctx, engineState, waterY);
    }

    _drawWaterRefraction(ctx,w,h,waterY){
      if(this.quality.key==='low' || this.viewMode==='underwater') return;
      // Refract actual reflection pixels, not a painted line overlay.
      const start=this.viewMode==='surface'?h*.56:waterY-Math.min(100,h*.14),end=this.viewMode==='surface'?h:waterY;
      const d=this.bgCacheCanvas.width/w, step=this.quality.key==='high'?5:9;
      ctx.save();ctx.beginPath();ctx.rect(0,start,w,end-start);ctx.clip();ctx.globalAlpha=.74;
      for(let y=start;y<end;y+=step){const height=Math.min(step,end-y), depth=(y-start)/(end-start), shift=(Math.sin(y*.14+this.time*1.6)+.45*Math.sin(y*.06-this.time*1.1))*depth*3.5;ctx.drawImage(this.bgCacheCanvas,0,y*d,this.bgCacheCanvas.width,height*d,shift-5,y,w+10,height+.4);}
      ctx.restore();
    }
    _drawWaterGrade(ctx,w,h,waterY){
      if(this.viewMode==='surface')return;
      ctx.save();ctx.beginPath();ctx.rect(0,waterY,w,h-waterY);ctx.clip();
      const g=ctx.createLinearGradient(0,waterY,0,h);g.addColorStop(0,'rgba(2,48,43,.04)');g.addColorStop(.55,'rgba(3,42,36,.10)');g.addColorStop(1,'rgba(4,26,20,.24)');ctx.fillStyle=g;ctx.fillRect(0,waterY,w,h-waterY);
      const shade=ctx.createRadialGradient(w*.53,waterY+(h-waterY)*.3,w*.15,w*.53,waterY+(h-waterY)*.45,Math.max(w,h)*.68);shade.addColorStop(0,'transparent');shade.addColorStop(1,'rgba(2,22,17,.33)');ctx.fillStyle=shade;ctx.fillRect(0,waterY,w,h-waterY);ctx.restore();
    }

    _drawMorningMistAndGlow(ctx, w, h, waterY) {
      const horizonY = this.viewMode === FP.VIEW_MODES.SURFACE ? h * FP.CONFIG.SURFACE_WATER_RATIO : waterY;

      // 晨曦暖陽柔光呼吸
      const sunX = w * 0.22;
      const sunY = horizonY * 0.56;
      const pulse = 0.92 + Math.sin(this.time * 0.6) * 0.08;
      const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, w * 0.34 * pulse);
      glow.addColorStop(0, 'rgba(255, 232, 178, 0.20)');
      glow.addColorStop(0.45, 'rgba(255, 210, 145, 0.08)');
      glow.addColorStop(1, 'rgba(255, 210, 145, 0)');
      ctx.save();
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, horizonY + 20);

      // 湖岸飄移的柔和晨霧
      for (let i = 0; i < this.mistBanks.length; i++) {
        const m = this.mistBanks[i];
        const mx = m.x * w;
        const my = horizonY - m.yOffset;
        const mistGrad = ctx.createRadialGradient(mx, my, 4, mx, my, m.rx);
        mistGrad.addColorStop(0, `rgba(232, 240, 236, ${m.alpha})`);
        mistGrad.addColorStop(1, 'rgba(232, 240, 236, 0)');
        ctx.fillStyle = mistGrad;
        ctx.beginPath();
        ctx.ellipse(mx, my, m.rx, m.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    /**
     * 自然柔焦水下動態光束（使用柔邊扇形漸層與水底折射光斑，非固定硬邊長方形）
     */
    _drawAnimatedLightShafts(ctx, w, h, waterY) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      for (let i = 0; i < 4; i++) {
        const phase = this.time * 0.45 + i * 1.4;
        const topX = w * (0.28 + i * 0.16) + Math.sin(phase) * 18;
        const bottomX = topX + (i - 1.5) * 45 + Math.cos(phase * 0.8) * 14;
        const alpha = 0.018 + Math.sin(phase * 1.3) * 0.008;

        const coneGrad = ctx.createRadialGradient(
          topX,
          waterY,
          8,
          (topX + bottomX) * 0.5,
          h * 0.85,
          (h - waterY) * 0.95
        );
        coneGrad.addColorStop(0, `rgba(215, 250, 238, ${alpha * 1.5})`);
        coneGrad.addColorStop(0.55, `rgba(145, 224, 212, ${alpha * 0.65})`);
        coneGrad.addColorStop(1, 'rgba(145, 224, 212, 0)');

        ctx.fillStyle = coneGrad;
        ctx.beginPath();
        ctx.moveTo(topX - 24, waterY);
        ctx.lineTo(topX + 24, waterY);
        ctx.lineTo(bottomX + 115, h);
        ctx.lineTo(bottomX - 115, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    /**
     * 繪製三種不同型態的多層次搖曳水草（苦草、羽狀金魚藻、寬葉眼子菜）
     */
    _drawAquaticPlants(ctx, w, h, waterY) {
      ctx.save();
      const depthSpan = h - waterY;
      for (let i = 0; i < this.aquaticPlants.length; i++) {
        const plant = this.aquaticPlants[i];
        const rootX = plant.x * w;
        const rootY = h - plant.yBottom;
        const ph = Math.min(plant.height, depthSpan * 0.52);
        const sway = Math.sin(this.time * plant.speed + plant.phase) * plant.sway;

        if (plant.type === 'eelgrass') {
          ctx.beginPath();
          ctx.moveTo(rootX - plant.width * 0.5, rootY);
          ctx.quadraticCurveTo(rootX + sway * 0.45, rootY - ph * 0.55, rootX + sway, rootY - ph);
          ctx.quadraticCurveTo(rootX + sway * 0.45 + plant.width, rootY - ph * 0.5, rootX + plant.width * 0.5, rootY);
          ctx.closePath();
          ctx.fillStyle = plant.color;
          ctx.fill();
        } else if (plant.type === 'broadleaf') {
          // 主莖
          ctx.strokeStyle = plant.color;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(rootX, rootY);
          ctx.quadraticCurveTo(rootX + sway * 0.5, rootY - ph * 0.5, rootX + sway, rootY - ph);
          ctx.stroke();

          // 交錯寬葉片
          ctx.fillStyle = plant.color;
          for (let s = 0.25; s <= 0.92; s += 0.22) {
            const lx = rootX + sway * s * s;
            const ly = rootY - ph * s;
            const dir = Math.round(s * 10) % 2 === 0 ? 1 : -1;
            ctx.beginPath();
            ctx.ellipse(lx + dir * 8, ly, 9, 4, dir * 0.45, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // 羽狀金魚藻
          ctx.strokeStyle = plant.color;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(rootX, rootY);
          ctx.quadraticCurveTo(rootX + sway * 0.5, rootY - ph * 0.5, rootX + sway, rootY - ph);
          ctx.stroke();

          for (let s = 0.2; s <= 0.95; s += 0.12) {
            const lx = rootX + sway * s * s;
            const ly = rootY - ph * s;
            ctx.beginPath();
            ctx.moveTo(lx - 7, ly - 3);
            ctx.lineTo(lx, ly);
            ctx.lineTo(lx + 7, ly - 3);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    _drawCaustics(ctx,w,h,waterY) {
      if (!this.quality.showLightShafts) return;
      ctx.save();ctx.beginPath();ctx.rect(0,waterY,w,h-waterY);ctx.clip();
      ctx.globalCompositeOperation='screen';
      // Slowly changing soft light networks across the lake bed.
      const start=waterY+(h-waterY)*.66;
      for(let row=0;row<5;row++){
        const y=start+row*(h-start)/5;
        for(let i=0;i<11;i++){
          const x=(i+.35)*w/11+Math.sin(this.time*.65+i*1.7+row)*12;
          const r=w/24*(.7+row*.12);
          const g=ctx.createRadialGradient(x,y,0,x,y,r);
          g.addColorStop(0,'rgba(237,228,159,.12)');g.addColorStop(1,'rgba(237,228,159,0)');
          ctx.strokeStyle=g;ctx.lineWidth=1.5;ctx.beginPath();
          ctx.moveTo(x-r,y);ctx.bezierCurveTo(x-r*.2,y-12,x+r*.25,y+10,x+r,y-2);ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawUnderwaterParticles(ctx) {
      ctx.save();
      const moteCap = this.quality.maxMotes;
      for (let i = 0; i < moteCap; i++) {
        const m = this.motes[i];
        const pos = this.projectWaterPoint(m.nx, m.ny);
        ctx.fillStyle = `rgba(220, 248, 238, ${m.alpha})`;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, m.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      const bubbleCap = this.quality.maxBubbles;
      for (let i = 0; i < bubbleCap; i++) {
        const b = this.bubbles[i];
        const pos = this.projectWaterPoint(b.nx, b.ny);
        ctx.strokeStyle = 'rgba(235, 252, 250, 0.42)';
        ctx.fillStyle = 'rgba(205, 246, 244, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    /**
     * 剖面模式下的水面交界反光、折射波紋與山嵐倒影薄紗
     */
    _drawSplitWaterTransition(ctx, w, h, waterY) {
      ctx.save();

      // 水面下緣柔焦山影倒影帶
      const reflectH = Math.min(68, (h - waterY) * 0.20);
      const fadeGrad = ctx.createLinearGradient(0, waterY, 0, waterY + reflectH);
      fadeGrad.addColorStop(0, 'rgba(34, 86, 84, 0.18)');
      fadeGrad.addColorStop(1, 'rgba(20, 62, 62, 0)');
      ctx.fillStyle = fadeGrad;
      ctx.fillRect(0, waterY, w, reflectH);

      this._drawSurfaceShimmerLines(ctx, w, waterY);

      // 起伏水線彎月面
      ctx.strokeStyle = 'rgba(244, 240, 224, 0.58)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 24) {
        const waveY = waterY + Math.sin(x * 0.022 + this.time * 2.1) * 1.4;
        if (x === 0) ctx.moveTo(x, waveY);
        else ctx.lineTo(x, waveY);
      }
      ctx.stroke();
      ctx.restore();
    }

    _drawSurfaceDynamicShimmer(ctx, w, h) {
      ctx.save();
      const horizonY = h * FP.CONFIG.SURFACE_WATER_RATIO;
      this._drawSurfaceShimmerLines(ctx, w, horizonY + 18);
      ctx.restore();
    }

    _drawSurfaceShimmerLines(ctx, w, baseY) {
      const count = this.quality.shimmerLines;
      ctx.save();
      ctx.globalCompositeOperation='screen';
      for(let i=0;i<count*2;i++) {
        const depth=(i%17)/17;
        const x=((i*137.51+this.time*(7+depth*13))%(w+160))-80;
        const y=baseY- depth* Math.min(105,this.height*.14);
        const len=(12+depth*65)*(0.7+0.3*Math.sin(i*2.4+this.time*.9));
        const g=ctx.createLinearGradient(x-len/2,y,x+len/2,y);
        g.addColorStop(0,'rgba(255,229,172,0)');g.addColorStop(.5,`rgba(255,235,198,${.08+.18*(1-depth)})`);g.addColorStop(1,'rgba(255,229,172,0)');
        ctx.strokeStyle=g;ctx.lineWidth=.6+depth*.7;ctx.beginPath();ctx.moveTo(x-len/2,y);ctx.quadraticCurveTo(x,y+Math.sin(this.time+i)*1.5,x+len/2,y);ctx.stroke();
      }
      ctx.restore();
    }

    _drawRipplesAndSplashes(ctx) {
      if (this.viewMode === FP.VIEW_MODES.UNDERWATER) return;
      ctx.save();
      for (let i = 0; i < this.ripples.length; i++) {
        const r = this.ripples[i];
        const pos = this.projectSurfacePoint(r.nx, 0);
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y, r.radius, r.radius * 0.27, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(242, 250, 248, ${r.alpha})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(240, 250, 252, ${p.alpha})`;
        ctx.fill();
      }
      ctx.restore();
    }

    /**
     * 繪製浮標、水下釣線、金屬魚鉤、魚餌與多階寫實魚竿
     */
    _drawFishingRigAndRod(ctx, state, waterY) {
      const S = FP.STATES;
      const inWater =
        state.phase === S.CASTING ||
        state.phase === S.WAITING ||
        state.phase === S.BITING ||
        state.phase === S.FIGHTING;

      const anchor = this.getRodAnchor();
      let bendX = 0;
      let bendY = 0;

      if (state.phase === S.CHARGING) {
        bendX = -26 * state.castPower;
        bendY = -12 * state.castPower;
      } else if (state.phase === S.FIGHTING) {
        const tensionRatio = state.tension / 100;
        const shake = state.isFishSurging ? Math.sin(this.time * 32) * 5 : 0;
        bendX = 46 * tensionRatio + shake;
        bendY = 64 * tensionRatio + Math.abs(shake) * 0.5;
      } else if (state.phase === S.BITING) {
        const twitch = Math.sin(this.time * 28) * 6;
        bendX = 14 + twitch;
        bendY = 18 + Math.abs(twitch);
      }

      const tipX = anchor.tipX + bendX;
      const tipY = anchor.tipY + bendY;
      const ctrlX = anchor.baseX + (tipX-anchor.baseX)*.54 - 32;
      const ctrlY = anchor.baseY + (tipY-anchor.baseY)*.66 - 12;

      if (inWater) {
        // 計算浮標與水下魚鉤在當前視角的位置
        let bobberPt;
        if (state.phase === S.CASTING) {
          const arcY = -Math.sin(state.castFlightT * Math.PI) * (82 + state.castPower * 52);
          const startPt = { x: tipX, y: tipY };
          const endPt = this.projectSurfacePoint(state.castTargetNx, 0);
          bobberPt = {
            x: startPt.x + (endPt.x - startPt.x) * state.castFlightT,
            y: startPt.y + (endPt.y - startPt.y) * state.castFlightT + arcY
          };
        } else {
          bobberPt = this.projectSurfacePoint(state.bobberNorm.nx, state.bobberNorm.bobOffsetPx);
        }

        const hookPt = this.projectWaterPoint(state.hookNorm.nx, state.hookNorm.ny);

        // 繪製水下子線、金屬魚鉤與掛載魚餌
        if (state.phase !== S.CASTING && this.viewMode !== FP.VIEW_MODES.SURFACE) {
          const lineTopX = this.viewMode === FP.VIEW_MODES.UNDERWATER ? hookPt.x : bobberPt.x;
          const lineTopY = this.viewMode === FP.VIEW_MODES.UNDERWATER ? waterY : bobberPt.y + 8;

          ctx.save();
          ctx.strokeStyle = 'rgba(225, 245, 242, 0.52)';
          ctx.lineWidth = this.viewMode === FP.VIEW_MODES.UNDERWATER ? 1.8 : 1.2;
          ctx.beginPath();
          ctx.moveTo(lineTopX, lineTopY);
          ctx.quadraticCurveTo(
            (lineTopX + hookPt.x) * 0.5 - 4,
            (lineTopY + hookPt.y) * 0.5,
            hookPt.x,
            hookPt.y
          );
          ctx.stroke();

          this._drawHookAndBait(
            ctx,
            hookPt.x,
            hookPt.y,
            state.currentBait,
            this.viewMode === FP.VIEW_MODES.UNDERWATER ? 1.35 : 1.0
          );
          ctx.restore();
        }

        // 水下觀察模式下，於頂部水面繪製浮標底部剪影
        if (this.viewMode === FP.VIEW_MODES.UNDERWATER && state.phase !== S.CASTING) {
          ctx.save();
          ctx.fillStyle = 'rgba(24, 52, 48, 0.55)';
          ctx.beginPath();
          ctx.ellipse(hookPt.x, waterY + 2, 10, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          // 空中主釣線與水面浮標
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(tipX, tipY);
          if (state.phase === S.FIGHTING) {
            ctx.lineTo(bobberPt.x, bobberPt.y - 6);
            ctx.strokeStyle =
              state.tension > FP.CONFIG.DANGER_HIGH_THRESHOLD
                ? 'rgba(255, 118, 108, 0.92)'
                : 'rgba(245, 249, 247, 0.82)';
            ctx.lineWidth = 1.6;
          } else {
            const sagX = (tipX + bobberPt.x) * 0.5;
            const sagY = Math.max(tipY, bobberPt.y) + 18;
            ctx.quadraticCurveTo(sagX, sagY, bobberPt.x, bobberPt.y - 8);
            ctx.strokeStyle = 'rgba(235, 244, 242, 0.58)';
            ctx.lineWidth = 1.25;
          }
          ctx.stroke();
          ctx.restore();

          this._drawBobber(ctx, bobberPt.x, bobberPt.y, state.bobberNorm.tilt);
        }
      }

      // 非水下觀察模式才繪製前景真實多階魚竿
      if (this.viewMode !== FP.VIEW_MODES.UNDERWATER) {
        const rod = FP.getRodById(state.equippedRodId);
        this._drawDetailedRod(ctx, anchor.baseX, anchor.baseY, ctrlX, ctrlY, tipX, tipY, rod);
      }
    }

    _drawHookAndBait(ctx, x, y, bait, scale = 1) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      // 銀色金屬彎鉤
      ctx.strokeStyle = '#dce6ea';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 3);
      ctx.arc(3.2, 3, 3.2, Math.PI, 0, true);
      ctx.lineTo(6.4, 0.5);
      ctx.stroke();

      // 依當前魚餌類型繪製寫實魚餌外觀
      const baitColor = (bait && bait.color) || '#e8c47a';
      ctx.fillStyle = baitColor;
      if (bait && bait.id === 'worm') {
        ctx.strokeStyle = baitColor;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2, 4);
        ctx.quadraticCurveTo(3, 8, 6, 3);
        ctx.quadraticCurveTo(9, 7, 11, 4);
        ctx.stroke();
      } else if (bait && bait.id === 'lure') {
        ctx.beginPath();
        ctx.ellipse(2, 5, 7, 2.8, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(6.5, 4.5, 1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(2.5, 5, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawBobber(ctx, x, y, tilt) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt || 0);

      // 細長標尾天線
      ctx.strokeStyle = '#e9dfd1';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(0, 12);
      ctx.stroke();

      ctx.fillStyle = '#ff6a3d';
      ctx.beginPath();
      ctx.arc(0, -16, 2.1, 0, Math.PI * 2);
      ctx.fill();

      // 橘紅上浮標體
      ctx.fillStyle = '#e25338';
      ctx.beginPath();
      ctx.ellipse(0, -4, 4.8, 6.8, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();

      // 象牙白下浮標體
      ctx.fillStyle = '#f7efe3';
      ctx.beginPath();
      ctx.ellipse(0, -4, 4.8, 6.8, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();

      // 細金環裝飾
      ctx.strokeStyle = '#c89b44';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-4.6, -4);
      ctx.lineTo(4.6, -4);
      ctx.stroke();

      ctx.restore();
    }

    /**
     * 繪製具備漸縮竿身、材質握把、捲線器與導線環的高細緻度魚竿
     */
    // V1.4: use a tapered curved mesh with transverse material shading.
    _drawDetailedRod(ctx,x0,y0,cx,cy,x1,y1,rod) {
      const v=rod.visual, scale=Math.max(.72,Math.min(1.5,this.height/680));
      const pts=Array.from({length:49},(_,i)=>this._sampleQuadBezier(x0,y0,cx,cy,x1,y1,i/48));
      const normal=i=>{const a=pts[Math.max(0,i-1)], b=pts[Math.min(48,i+1)], d=Math.hypot(b.x-a.x,b.y-a.y)||1;return {x:-(b.y-a.y)/d,y:(b.x-a.x)/d};};
      const section=(start,end,radius,palette)=>{
        for(let i=start;i<end;i++){
          const a=pts[i],b=pts[i+1],n=normal(i),m=normal(i+1),r=radius(i/48)*scale,q=radius((i+1)/48)*scale;
          const grad=ctx.createLinearGradient(a.x-n.x*r,a.y-n.y*r,a.x+n.x*r,a.y+n.y*r);
          palette.forEach(([t,c])=>grad.addColorStop(t,c));ctx.fillStyle=grad;
          ctx.beginPath();ctx.moveTo(a.x-n.x*r,a.y-n.y*r);ctx.lineTo(b.x-m.x*q,b.y-m.y*q);ctx.lineTo(b.x+m.x*q,b.y+m.y*q);ctx.lineTo(a.x+n.x*r,a.y+n.y*r);ctx.closePath();ctx.fill();
        }
      };
      ctx.save();ctx.lineCap='round';
      const bamboo=rod.id==='bamboo';
      section(0,48,t=>Math.max(1.1,6.8*(1-t)**1.1),[[0,'#101716'],[.25,bamboo?'#9d763e':v.blankMid],[.38,bamboo?'#e3c17e':'#8dafa9'],[.55,bamboo?'#96703c':v.blankStart],[1,'#101b1a']]);
      section(0,10,()=>13,[[0,'#39251b'],[.23,'#a57a43'],[.38,'#d9b77c'],[.68,'#93683c'],[1,'#453021']]);
      // Fine deterministic cork / wood grain, clipped visually to the handle.
      for(let k=0;k<200;k++){
        const t=(k*.61803398875)%1*.19, i=Math.floor(t*48), a=this._sampleQuadBezier(x0,y0,cx,cy,x1,y1,t), n=normal(i), u=((k*.41421356237)%1-.5)*22*scale;
        ctx.fillStyle=k%3?'#38261b66':'#f7d8a266';ctx.beginPath();ctx.ellipse(a.x+n.x*u,a.y+n.y*u,(.4+k%4*.36)*scale,.55*scale,-.7,0,Math.PI*2);ctx.fill();
      }
      const ring=(i,r)=>{const a=pts[i],n=normal(i);ctx.lineWidth=2.6*scale;ctx.strokeStyle='#17201d';ctx.beginPath();ctx.moveTo(a.x-n.x*r*scale,a.y-n.y*r*scale);ctx.lineTo(a.x+n.x*r*scale,a.y+n.y*r*scale);ctx.stroke();ctx.lineWidth=1.1*scale;ctx.strokeStyle='#e2be75';ctx.stroke();};
      [2,9,11,13].forEach(i=>ring(i,i<=9?13:7));
      section(10,13,()=>7,[[0,'#101719'],[.3,'#74817c'],[.45,'#343f3c'],[1,'#080e10']]);
      const p=pts[11],q=pts[12];this._drawSpinningReel(ctx,p.x,p.y,Math.atan2(q.y-p.y,q.x-p.x),v);
      const guides=[15,21,27,33,39,44,48];
      guides.forEach((i,k)=>{const a=pts[i],n=normal(i),r=(5.8-k*.61)*scale,off=(10-k*.95)*scale;
        ctx.strokeStyle='#242b28';ctx.lineWidth=2*scale;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(a.x+n.x*off,a.y+n.y*off);ctx.stroke();
        ctx.beginPath();ctx.ellipse(a.x+n.x*off,a.y+n.y*off,r,r*.66,Math.atan2(n.y,n.x),0,Math.PI*2);ctx.strokeStyle='#1b201c';ctx.lineWidth=2.6*scale;ctx.stroke();ctx.strokeStyle='#e0bb77';ctx.lineWidth=1.2*scale;ctx.stroke();
      });
      ctx.restore();
    }
    _drawSpinningReel(ctx,x,y,angle,v){
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);const s=Math.max(.75,Math.min(1.55,this.height/630));ctx.scale(s,s);
      const metal=(x0,y0,x1,y1,colors)=>{const g=ctx.createLinearGradient(x0,y0,x1,y1);colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));return g;};
      const ellipse=(x,y,rx,ry,fill,stroke)=>{ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}};
      ctx.strokeStyle='#111b1d';ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(-5,1);ctx.quadraticCurveTo(-8,16,0,24);ctx.stroke();ctx.strokeStyle='#a0a6a0';ctx.lineWidth=2;ctx.stroke();
      ellipse(-5,26,15,11,metal(-20,15,10,37,['#11191b','#637271','#263030','#080d0e']),'#acb7af');
      ellipse(-8,26,7,7,metal(-15,20,0,32,['#1b2526','#d4c3a1','#424846']),'#12191b');
      ctx.fillStyle=metal(8,12,8,38,['#c79b4d','#f7dd9a','#614421','#e8c779','#342919']);ctx.fillRect(7,12,22,26);
      ctx.fillStyle=metal(12,15,12,34,['#283b35','#aec2a2','#526c54','#1b2d28']);ctx.fillRect(12,16,12,18);
      for(let i=0;i<11;i++){ctx.strokeStyle='#e1e5ca55';ctx.lineWidth=.65;ctx.beginPath();ctx.moveTo(12+i,16);ctx.lineTo(12+i,34);ctx.stroke();}
      ellipse(29,25,5,14,metal(24,11,33,39,['#594222','#f5d28b','#775a2a']),'#352a1b');
      ctx.beginPath();ctx.moveTo(6,13);ctx.bezierCurveTo(17,-1,39,5,34,24);ctx.strokeStyle='#111b1d';ctx.lineWidth=3;ctx.stroke();ctx.strokeStyle='#d7d9cf';ctx.lineWidth=1.4;ctx.stroke();
      ctx.strokeStyle='#c0c4be';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-9,27);ctx.lineTo(-24,42);ctx.lineTo(-31,43);ctx.stroke();ellipse(-34,43,8,5,'#17211f','#69726b');ctx.restore();
    }

    _sampleQuadBezier(x0, y0, cx, cy, x1, y1, t) {
      const mt = 1 - t;
      return {
        x: mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
        y: mt * mt * y0 + 2 * mt * t * cy + t * t * y1
      };
    }


    _drawOceanSurfaceBackdrop(ctx, w, h) {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.54);
      sky.addColorStop(0, '#5aa3d0');
      sky.addColorStop(0.58, '#9dd8ef');
      sky.addColorStop(1, '#eef4fb');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      const sea = ctx.createLinearGradient(0, h * 0.52, 0, h);
      sea.addColorStop(0, '#1f87a7');
      sea.addColorStop(1, '#0c445c');
      ctx.fillStyle = sea;
      ctx.fillRect(0, h * 0.52, w, h * 0.48);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        const y = h * (0.18 + i * 0.05);
        ctx.ellipse(w * (0.12 + i * 0.16), y, 68 + i * 9, 12 + i, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawOceanUnderwaterBackdrop(ctx, w, h, waterY) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#7ed8ec');
      g.addColorStop(0.14, '#4eb7d7');
      g.addColorStop(0.56, '#147da5');
      g.addColorStop(1, '#073f5f');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      const floor = ctx.createLinearGradient(0, h * 0.76, 0, h);
      floor.addColorStop(0, 'rgba(227, 204, 150, 0.15)');
      floor.addColorStop(1, 'rgba(164, 132, 89, 0.68)');
      ctx.fillStyle = floor;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.82);
      ctx.bezierCurveTo(w * 0.22, h * 0.74, w * 0.46, h * 0.88, w * 0.7, h * 0.8);
      ctx.bezierCurveTo(w * 0.84, h * 0.76, w * 0.94, h * 0.84, w, h * 0.79);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < 7; i++) {
        const x = w * (0.08 + i * 0.14);
        const y = h * (0.83 + (i % 3) * 0.012);
        ctx.fillStyle = i % 2 ? 'rgba(242, 140, 89, 0.7)' : 'rgba(171, 80, 126, 0.75)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.bezierCurveTo(x - 20, y - 36, x - 9, y - 60, x, y - 42);
        ctx.bezierCurveTo(x + 8, y - 62, x + 22, y - 30, x + 9, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(35, 112, 78, 0.58)';
        ctx.fillRect(x - 2, y - 26, 4, 28);
      }

      for (let i = 0; i < 4; i++) {
        const rx = w * (0.18 + i * 0.2);
        const ry = h * (0.82 + (i % 2) * 0.03);
        ctx.fillStyle = 'rgba(62, 92, 115, 0.58)';
        ctx.beginPath();
        ctx.ellipse(rx, ry, 38 + i * 10, 20 + i * 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawFallbackAbove(ctx, w, waterY) {
      const sky = ctx.createLinearGradient(0, 0, 0, waterY);
      sky.addColorStop(0, '#4f7f8c');
      sky.addColorStop(0.65, '#9abdb5');
      sky.addColorStop(1, '#f0d6a7');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, waterY);
    }

    _drawFallbackWaterSurface(ctx, w, topY, h) {
      const surf = ctx.createLinearGradient(0, topY, 0, h);
      surf.addColorStop(0, '#5a8f8f');
      surf.addColorStop(1, '#265352');
      ctx.fillStyle = surf;
      ctx.fillRect(0, topY, w, h - topY);
    }

    _drawFallbackUnderwater(ctx, w, h, waterY) {
      const uw = ctx.createLinearGradient(0, waterY, 0, h);
      uw.addColorStop(0, '#3a7a78');
      uw.addColorStop(0.6, '#1a4949');
      uw.addColorStop(1, '#0b2223');
      ctx.fillStyle = uw;
      ctx.fillRect(0, waterY, w, h - waterY);
    }

    _createBubbles(count) {
      const arr = [];
      for (let i = 0; i < count; i++) {
        arr.push({
          nx: 0.08 + Math.random() * 0.84,
          ny: Math.random(),
          radius: 1.4 + Math.random() * 2.5,
          speed: 0.04 + Math.random() * 0.08,
          phase: Math.random() * Math.PI * 2
        });
      }
      return arr;
    }

    _createMotes(count) {
      const arr = [];
      for (let i = 0; i < count; i++) {
        arr.push({
          nx: Math.random(),
          ny: 0.08 + Math.random() * 0.88,
          radius: 0.9 + Math.random() * 1.4,
          vx: (Math.random() - 0.5) * 0.015,
          alpha: 0.14 + Math.random() * 0.25,
          phase: Math.random() * Math.PI * 2
        });
      }
      return arr;
    }

    _createMistBanks() {
      return [
        { x: 0.18, yOffset: 10, rx: 190, ry: 26, speed: 0.008, alpha: 0.18 },
        { x: 0.56, yOffset: 14, rx: 240, ry: 30, speed: 0.006, alpha: 0.14 },
        { x: 0.88, yOffset: 8, rx: 170, ry: 24, speed: 0.010, alpha: 0.16 }
      ];
    }

    _createAquaticPlants() {
      const types = ['eelgrass', 'hornwort', 'broadleaf'];
      const colors = [
        'rgba(22, 68, 52, 0.72)',
        'rgba(32, 86, 63, 0.66)',
        'rgba(18, 54, 42, 0.78)'
      ];
      const list = [];
      const positions = [0.05, 0.08, 0.12, 0.24, 0.34, 0.68, 0.76, 0.84, 0.90, 0.94];
      for (let i = 0; i < positions.length; i++) {
        list.push({
          x: positions[i],
          yBottom: (i % 3) * 5,
          type: types[i % types.length],
          height: 55 + ((i * 27) % 62),
          width: 7 + (i % 3) * 2,
          sway: 10 + (i % 4) * 3.5,
          speed: 1.05 + (i % 3) * 0.25,
          phase: i * 0.85,
          color: colors[i % colors.length]
        });
      }
      return list;
    }
  }

  FP.SceneRenderer = SceneRenderer;
})(window);
