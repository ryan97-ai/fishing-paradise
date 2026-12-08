/**
 * ==========================================================================
 * scene-renderer.js — Canvas 2D 自然湖畔場景渲染器
 *
 * 【計算機概論重點展示】
 * 1. 分層渲染管線：天空遠景 -> 水下光線與水草 -> 水面波光與倒影 -> 岸邊 -> 釣竿與魚鉤。
 * 2. 效能分級設計：支援高/中/低三段畫質，調整 DPR、透光光束與最大粒子數。
 * 3. 數學曲線繪圖：使用二次貝茲曲線模擬釣竿彎曲，正弦波驅動水草與波紋律動。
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
      this.ripples = [];
      this.particles = [];

      this.clouds = this._createClouds();
      this.weeds = this._createWeeds();
      this.pebbles = this._createPebbles();
      this.reeds = this._createReeds();
    }

    setQuality(qualityKey) {
      this.quality = FP.QUALITY_PRESETS[qualityKey] || FP.QUALITY_PRESETS.high;
    }

    resize(width, height, rawDpr) {
      const dpr = Math.min(rawDpr || 1, this.quality.dprMax);
      this.width = Math.max(320, width);
      this.height = Math.max(320, height);
      this.canvas.width = Math.floor(this.width * dpr);
      this.canvas.height = Math.floor(this.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    getWaterY() {
      return this.height * FP.CONFIG.WATER_LEVEL_RATIO;
    }

    getRodAnchor() {
      const isNarrow = this.width < 640;
      return {
        baseX: isNarrow ? this.width * 0.06 : this.width * 0.09,
        baseY: this.height * 0.96,
        tipX: isNarrow ? this.width * 0.30 : this.width * 0.27,
        tipY: this.getWaterY() - this.height * 0.14
      };
    }

    spawnRipple(x, y, maxRadius = 46, strength = 1) {
      if (this.ripples.length > 24) this.ripples.shift();
      this.ripples.push({
        x,
        y,
        radius: 4,
        maxRadius,
        alpha: 0.75 * strength,
        speed: 36 + 20 * strength
      });
    }

    spawnSplash(x, y, count = 12, power = 1) {
      const cap = this.quality.maxParticles;
      for (let i = 0; i < count; i++) {
        if (this.particles.length >= cap) break;
        const angle = -Math.PI * (0.15 + Math.random() * 0.7);
        const speed = (65 + Math.random() * 115) * power;
        this.particles.push({
          x: x + (Math.random() - 0.5) * 10,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.6 + Math.random() * 2.3,
          alpha: 0.9,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.35
        });
      }
    }

    update(dt) {
      this.time += dt;

      for (let i = 0; i < this.clouds.length; i++) {
        const c = this.clouds[i];
        c.x += c.speed * dt;
        if (c.x > 1.2) c.x = -0.25;
      }

      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.radius += r.speed * dt;
        const progress = r.radius / r.maxRadius;
        r.alpha = Math.max(0, (1 - progress) * 0.72);
        if (progress >= 1) this.ripples.splice(i, 1);
      }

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

    render(engineState, renderUnderwaterEntities) {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const waterY = this.getWaterY();

      ctx.clearRect(0, 0, w, h);

      this._drawSkyAndSun(ctx, w, waterY);
      this._drawClouds(ctx, w, waterY);
      this._drawMountains(ctx, w, waterY);

      this._drawUnderwater(ctx, w, h, waterY);
      if (this.quality.showSunbeams) {
        this._drawSunbeams(ctx, w, h, waterY);
      }
      this._drawLakebedAndWeeds(ctx, w, h, waterY);

      if (typeof renderUnderwaterEntities === 'function') {
        renderUnderwaterEntities(ctx, w, h, waterY);
      }

      this._drawWaterSurfaceAndReflection(ctx, w, h, waterY);
      this._drawShoreAndReeds(ctx, w, h, waterY);
      this._drawRipplesAndParticles(ctx);
      this._drawRodLineAndBobber(ctx, engineState, waterY);
    }

    _drawSkyAndSun(ctx, w, waterY) {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, waterY);
      skyGrad.addColorStop(0, '#4f7f8c');
      skyGrad.addColorStop(0.52, '#8eb5b0');
      skyGrad.addColorStop(0.86, '#dce0c6');
      skyGrad.addColorStop(1, '#f3d8a7');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, waterY + 2);

      const sunX = w * 0.74;
      const sunY = waterY * 0.48;
      const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, waterY * 0.72);
      halo.addColorStop(0, 'rgba(255, 248, 214, 0.92)');
      halo.addColorStop(0.18, 'rgba(255, 224, 152, 0.45)');
      halo.addColorStop(0.55, 'rgba(247, 198, 126, 0.14)');
      halo.addColorStop(1, 'rgba(247, 198, 126, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, waterY);

      ctx.beginPath();
      ctx.arc(sunX, sunY, Math.min(28, waterY * 0.11), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 249, 226, 0.95)';
      ctx.fill();
    }

    _drawClouds(ctx, w, waterY) {
      ctx.save();
      for (let i = 0; i < this.clouds.length; i++) {
        const c = this.clouds[i];
        const cx = c.x * w;
        const cy = c.y * waterY;
        const rx = c.scale * 68;
        const ry = c.scale * 16;

        ctx.fillStyle = 'rgba(255, 247, 232, 0.28)';
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.ellipse(cx - rx * 0.42, cy + 4, rx * 0.6, ry * 0.75, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + rx * 0.45, cy + 5, rx * 0.55, ry * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawMountains(ctx, w, waterY) {
      ctx.beginPath();
      ctx.moveTo(0, waterY);
      const farPeaks = [
        [0, 0.72], [0.14, 0.52], [0.28, 0.63], [0.45, 0.44],
        [0.62, 0.61], [0.78, 0.48], [0.92, 0.58], [1, 0.50]
      ];
      for (let i = 0; i < farPeaks.length; i++) {
        ctx.lineTo(w * farPeaks[i][0], waterY * farPeaks[i][1]);
      }
      ctx.lineTo(w, waterY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(72, 108, 104, 0.62)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, waterY);
      const nearPeaks = [
        [0, 0.80], [0.10, 0.68], [0.22, 0.76], [0.36, 0.65],
        [0.52, 0.78], [0.68, 0.69], [0.84, 0.74], [1, 0.67]
      ];
      for (let i = 0; i < nearPeaks.length; i++) {
        ctx.lineTo(w * nearPeaks[i][0], waterY * nearPeaks[i][1]);
      }
      ctx.lineTo(w, waterY);
      ctx.closePath();
      ctx.fillStyle = '#2d5348';
      ctx.fill();

      ctx.fillStyle = '#1e3c34';
      ctx.fillRect(0, waterY - 6, w, 7);
    }

    _drawUnderwater(ctx, w, h, waterY) {
      const waterGrad = ctx.createLinearGradient(0, waterY, 0, h);
      waterGrad.addColorStop(0, '#3a7a78');
      waterGrad.addColorStop(0.28, '#235958');
      waterGrad.addColorStop(0.72, '#133839');
      waterGrad.addColorStop(1, '#0b2223');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, waterY, w, h - waterY);
    }

    _drawSunbeams(ctx, w, h, waterY) {
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const baseX = w * (0.45 + i * 0.13) + Math.sin(this.time * 0.35 + i) * 14;
        const beamGrad = ctx.createLinearGradient(baseX, waterY, baseX - 90, h);
        beamGrad.addColorStop(0, 'rgba(255, 240, 195, 0.11)');
        beamGrad.addColorStop(0.65, 'rgba(170, 226, 214, 0.04)');
        beamGrad.addColorStop(1, 'rgba(170, 226, 214, 0)');

        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(baseX - 18, waterY);
        ctx.lineTo(baseX + 26, waterY);
        ctx.lineTo(baseX - 45, h);
        ctx.lineTo(baseX - 135, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawLakebedAndWeeds(ctx, w, h, waterY) {
      const bedY = h - 28;
      const bedGrad = ctx.createLinearGradient(0, bedY - 20, 0, h);
      bedGrad.addColorStop(0, 'rgba(15, 36, 33, 0)');
      bedGrad.addColorStop(0.45, 'rgba(20, 42, 36, 0.72)');
      bedGrad.addColorStop(1, '#0e201b');
      ctx.fillStyle = bedGrad;
      ctx.fillRect(0, bedY - 20, w, h - bedY + 20);

      for (let i = 0; i < this.pebbles.length; i++) {
        const p = this.pebbles[i];
        ctx.beginPath();
        ctx.ellipse(p.x * w, h - p.yOffset, p.rx, p.ry, p.angle, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }

      ctx.save();
      for (let i = 0; i < this.weeds.length; i++) {
        const weed = this.weeds[i];
        const rootX = weed.x * w;
        const rootY = h - 4;
        const weedH = Math.min(weed.height, (h - waterY) * 0.46);
        const sway = Math.sin(this.time * weed.speed + weed.phase) * weed.sway;

        ctx.beginPath();
        ctx.moveTo(rootX - weed.width * 0.5, rootY);
        ctx.quadraticCurveTo(rootX + sway * 0.5, rootY - weedH * 0.52, rootX + sway, rootY - weedH);
        ctx.quadraticCurveTo(rootX + sway * 0.5 + weed.width, rootY - weedH * 0.48, rootX + weed.width * 0.5, rootY);
        ctx.closePath();
        ctx.fillStyle = weed.color;
        ctx.fill();
      }
      ctx.restore();
    }

    _drawWaterSurfaceAndReflection(ctx, w, h, waterY) {
      ctx.save();
      const reflectH = Math.min(95, (h - waterY) * 0.25);
      const refGrad = ctx.createLinearGradient(0, waterY, 0, waterY + reflectH);
      refGrad.addColorStop(0, 'rgba(243, 216, 167, 0.26)');
      refGrad.addColorStop(0.4, 'rgba(56, 102, 95, 0.16)');
      refGrad.addColorStop(1, 'rgba(35, 89, 88, 0)');
      ctx.fillStyle = refGrad;
      ctx.fillRect(0, waterY, w, reflectH);

      const sunX = w * 0.74;
      for (let i = 0; i < 10; i++) {
        const y = waterY + 4 + i * 7.5;
        const shimmerW = Math.max(12, 74 - i * 5) + Math.sin(this.time * 2.2 + i) * 9;
        const offsetX = Math.sin(this.time * 1.7 + i * 1.3) * 10;
        ctx.fillStyle = `rgba(255, 238, 190, ${0.26 - i * 0.022})`;
        ctx.fillRect(sunX - shimmerW * 0.5 + offsetX, y, shimmerW, 2);
      }

      const lineCount = this.quality.shimmerLines;
      for (let i = 0; i < lineCount; i++) {
        const lineY = waterY + 3 + (i % 6) * 9;
        const lineX = ((i * 197 + this.time * (18 + (i % 4) * 6)) % (w + 160)) - 80;
        const len = 34 + (i % 5) * 18;
        ctx.fillStyle = 'rgba(225, 245, 240, 0.14)';
        ctx.fillRect(lineX, lineY, len, 1.5);
      }

      ctx.strokeStyle = 'rgba(246, 238, 212, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, waterY);
      ctx.lineTo(w, waterY);
      ctx.stroke();
      ctx.restore();
    }

    _drawShoreAndReeds(ctx, w, h, waterY) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, h * 0.76);
      ctx.quadraticCurveTo(w * 0.11, h * 0.78, w * 0.22, h);
      ctx.closePath();
      ctx.fillStyle = '#1d2b24';
      ctx.fill();

      for (let i = 0; i < this.reeds.length; i++) {
        const reed = this.reeds[i];
        const rx = reed.x * w;
        const ry = waterY + 6;
        const sway = Math.sin(this.time * 1.4 + reed.phase) * 7;

        ctx.strokeStyle = '#335744';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.quadraticCurveTo(rx + sway * 0.4, ry - reed.h * 0.5, rx + sway, ry - reed.h);
        ctx.stroke();

        ctx.fillStyle = '#8b6f47';
        ctx.beginPath();
        ctx.ellipse(rx + sway, ry - reed.h, 2.5, 7, 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawRipplesAndParticles(ctx) {
      ctx.save();
      for (let i = 0; i < this.ripples.length; i++) {
        const r = this.ripples[i];
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, r.radius, r.radius * 0.28, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(235, 248, 245, ${r.alpha})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(235, 248, 250, ${p.alpha})`;
        ctx.fill();
      }
      ctx.restore();
    }

    _drawRodLineAndBobber(ctx, state, waterY) {
      const anchor = this.getRodAnchor();
      const S = FP.STATES;

      let bendX = 0;
      let bendY = 0;

      if (state.phase === S.CHARGING) {
        bendX = -28 * state.castPower;
        bendY = -12 * state.castPower;
      } else if (state.phase === S.FIGHTING) {
        const tensionRatio = state.tension / 100;
        const shake = state.isFishSurging ? Math.sin(this.time * 32) * 5 : 0;
        bendX = 48 * tensionRatio + shake;
        bendY = 66 * tensionRatio + Math.abs(shake) * 0.5;
      } else if (state.phase === S.BITING) {
        const twitch = Math.sin(this.time * 28) * 6;
        bendX = 14 + twitch;
        bendY = 18 + Math.abs(twitch);
      }

      const tipX = anchor.tipX + bendX;
      const tipY = anchor.tipY + bendY;
      const ctrlX = (anchor.baseX + tipX) * 0.5 - 12;
      const ctrlY = (anchor.baseY + tipY) * 0.5 - 22;

      if (
        state.phase === S.CASTING ||
        state.phase === S.WAITING ||
        state.phase === S.BITING ||
        state.phase === S.FIGHTING
      ) {
        const bobberX = state.bobber.x;
        const bobberY = state.bobber.y;
        const hookX = state.hookPos.x;
        const hookY = state.hookPos.y;

        // 繪製水下釣線與實際魚鉤位置（魚餌碰撞與距離偵測的精確座標點）
        if (state.phase !== S.CASTING) {
          ctx.save();
          ctx.strokeStyle = 'rgba(220, 240, 238, 0.42)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(bobberX, bobberY + 8);
          ctx.lineTo(hookX, hookY);
          ctx.stroke();

          // 金屬彎鉤與魚餌
          ctx.strokeStyle = '#d4dde0';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(hookX + 2.5, hookY + 2, 3.2, 0.1, Math.PI * 1.15);
          ctx.stroke();

          ctx.fillStyle = '#e7b96b';
          ctx.beginPath();
          ctx.arc(hookX, hookY + 1, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 空中主釣線
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        if (state.phase === S.FIGHTING) {
          ctx.lineTo(bobberX, bobberY - 6);
          ctx.strokeStyle =
            state.tension > FP.CONFIG.DANGER_HIGH_THRESHOLD
              ? 'rgba(255, 118, 108, 0.92)'
              : 'rgba(244, 248, 246, 0.78)';
          ctx.lineWidth = 1.6;
        } else {
          const sagX = (tipX + bobberX) * 0.5;
          const sagY = Math.max(tipY, bobberY) + 18;
          ctx.quadraticCurveTo(sagX, sagY, bobberX, bobberY - 8);
          ctx.strokeStyle = 'rgba(235, 244, 242, 0.55)';
          ctx.lineWidth = 1.2;
        }
        ctx.stroke();
        ctx.restore();

        this._drawBobber(ctx, bobberX, bobberY, waterY, state.bobber.tilt);
      }

      // 前景釣竿
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(anchor.baseX + 3, anchor.baseY + 3);
      ctx.quadraticCurveTo(ctrlX + 3, ctrlY + 3, tipX + 2, tipY + 2);
      ctx.stroke();

      const rodGrad = ctx.createLinearGradient(anchor.baseX, anchor.baseY, tipX, tipY);
      rodGrad.addColorStop(0, '#5a3d24');
      rodGrad.addColorStop(0.35, '#8c6239');
      rodGrad.addColorStop(0.75, '#46382c');
      rodGrad.addColorStop(1, '#d8c29d');

      ctx.strokeStyle = rodGrad;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(anchor.baseX, anchor.baseY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
      ctx.stroke();

      ctx.fillStyle = '#e6cf9b';
      for (let t = 0.35; t <= 0.98; t += 0.21) {
        const pt = this._sampleQuadBezier(anchor.baseX, anchor.baseY, ctrlX, ctrlY, tipX, tipY, t);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawBobber(ctx, x, y, waterY, tilt) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt || 0);

      ctx.strokeStyle = '#e9dfd1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 12);
      ctx.stroke();

      ctx.fillStyle = '#e2563c';
      ctx.beginPath();
      ctx.ellipse(0, -4, 4.5, 6.5, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#f6efe4';
      ctx.beginPath();
      ctx.ellipse(0, -4, 4.5, 6.5, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(-1.3, -6.5, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (Math.abs(y - waterY) < 18) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x, waterY + 1, 7, 2.2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    _sampleQuadBezier(x0, y0, cx, cy, x1, y1, t) {
      const mt = 1 - t;
      return {
        x: mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
        y: mt * mt * y0 + 2 * mt * t * cy + t * t * y1
      };
    }

    _createClouds() {
      return [
        { x: 0.14, y: 0.25, scale: 1.0, speed: 0.008 },
        { x: 0.48, y: 0.18, scale: 1.3, speed: 0.005 },
        { x: 0.82, y: 0.30, scale: 0.9, speed: 0.010 }
      ];
    }

    _createWeeds() {
      const list = [];
      const colors = ['rgba(24, 72, 58, 0.72)', 'rgba(32, 86, 68, 0.68)', 'rgba(18, 56, 46, 0.78)'];
      for (let i = 0; i < 18; i++) {
        list.push({
          x: 0.06 + i * 0.052 + (i % 3) * 0.01,
          height: 62 + ((i * 29) % 58),
          width: 7 + (i % 4) * 2,
          sway: 10 + (i % 5) * 3,
          speed: 1.1 + (i % 4) * 0.25,
          phase: i * 0.9,
          color: colors[i % colors.length]
        });
      }
      return list;
    }

    _createPebbles() {
      const list = [];
      const colors = ['#1b332d', '#243e37', '#2f4b42', '#172b26'];
      for (let i = 0; i < 16; i++) {
        list.push({
          x: 0.05 + (i / 15) * 0.9,
          yOffset: 6 + (i % 4) * 4,
          rx: 9 + (i % 5) * 4,
          ry: 4 + (i % 3) * 1.5,
          angle: ((i % 5) - 2) * 0.08,
          color: colors[i % colors.length]
        });
      }
      return list;
    }

    _createReeds() {
      const list = [];
      for (let i = 0; i < 7; i++) {
        list.push({
          x: 0.018 + i * 0.014,
          h: 36 + (i % 3) * 16,
          phase: i * 0.7
        });
      }
      return list;
    }
  }

  FP.SceneRenderer = SceneRenderer;
})(window);
