(function () {
  'use strict';

  /* =========================================================================
   * TrojanBlitz Core Engine + DemoLab Reactive Visual Runtime
   * Pure Vanilla ES6+, Zero Build Dependencies, Strictly XSS-Safe
   * ========================================================================= */

  const DEFAULT_DEADLINE_ISO = '2027-01-01T06:00:00Z';
  const DEFAULT_ACCENT = '#635BFF';
  const DEFAULT_STRIPE_PLACEHOLDER = 'REPLACE_WITH_STRIPE_PAYMENT_LINK';
  const HEX_COLOR_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;
  const MAX_CFG_HASH_LENGTH = 16384;

  const METRIC_BOUNDS = {
    seats: { min: 10, max: 2000, fallback: 180 },
    monthlySpend: { min: 5000, max: 500000, fallback: 55000 },
    manualHours: { min: 10, max: 1000, fallback: 160 },
    riskExposure: { min: 10, max: 100, fallback: 88 },
    priceTier: { min: 1000, max: 250000, fallback: 15000 }
  };

  /* Embedded fallback profile if ./t/_default.json is unreachable (e.g., file://). studio 2026-12-13 (crit W-0058 fixes): round placeholders, no vendor claims, no buyout. */
  const FALLBACK_CONFIG = {
    deadlineIso: DEFAULT_DEADLINE_ISO,
    stripePaymentLink: DEFAULT_STRIPE_PLACEHOLDER,
    targets: [
      {
        slug: 'template',
        company: 'Your company',
        vertical: 'Readiness calculator template',
        accent: '#635BFF',
        priceTier: 15000,
        headline: 'Readiness Calculator Template',
        subhead: 'A calculator with round placeholder numbers. Change them to yours. Not legal advice.',
        defaults: { seats: 200, monthlySpend: 50000, manualHours: 100, riskExposure: 50 },
        findings: [
          {
            severity: 'Note',
            title: 'This page is a template',
            impact: 'The starting numbers are round placeholders, not anyone\'s data. Change them to yours. Not legal advice.'
          }
        ]
      }
    ]
  };

  /* Runtime Application State */
  const state = {
    config: {
      deadlineIso: DEFAULT_DEADLINE_ISO,
      stripePaymentLink: DEFAULT_STRIPE_PLACEHOLDER
    },
    builtInSlugs: new Set(),
    pipeline: [], // Array<{ slug, status, dealValue, isCustom, profile }>
    activeTarget: null,
    activeMetrics: {
      seats: 200,
      monthlySpend: 50000,
      manualHours: 100,
      riskExposure: 50
    },
    kpiDisplay: {
      annualWaste: 0,
      recovery90d: 0,
      paybackDays: 0,
      riskScore: 0
    },
    latestCalculated: {
      annualWaste: 0,
      recovery90d: 0,
      paybackDays: 0,
      riskScore: 0
    },
    toastTimerId: null,
    visuals: null
  };

  /* Cached DOM References (bound strictly to Shared DOM ID Contract) */
  const dom = {};

  /* =========================================================================
   * 0. Self-Contained DemoLab Visual Engine Factory
   *    Zero outer closure references so it serializes 1:1 into JSZip exports!
   * ========================================================================= */

  function createDemoLabVisuals(env) {
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var HEX_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

    function clampNum(v, min, max) {
      var n = Number(v);
      if (!Number.isFinite(n)) return min;
      return Math.min(max, Math.max(min, n));
    }

    function fmtUSD(v) {
      var safe = Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0;
      return '$' + safe.toLocaleString('en-US');
    }

    function fmtSignedUSD(v) {
      var safe = Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0;
      if (safe > 0) return '+' + fmtUSD(safe);
      if (safe < 0) return '-' + fmtUSD(Math.abs(safe));
      return '$0';
    }

    function fmtCompactUSD(v) {
      var n = Number.isFinite(Number(v)) ? Number(v) : 0;
      var abs = Math.abs(n);
      var sign = n < 0 ? '-' : '';
      if (abs >= 1000000) {
        return sign + '$' + (abs / 1000000).toFixed(abs >= 10000000 ? 0 : 1) + 'M';
      }
      if (abs >= 1000) {
        return sign + '$' + (abs / 1000).toFixed(abs >= 100000 ? 0 : abs >= 10000 ? 0 : 1) + 'k';
      }
      return sign + '$' + Math.round(abs);
    }

    function fmtNum(v) {
      var safe = Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0;
      return safe.toLocaleString('en-US');
    }

    function hexToRgb(hex) {
      var clean = typeof hex === 'string' && HEX_RE.test(hex.trim()) ? hex.trim().slice(1) : '635BFF';
      if (clean.length === 3) {
        clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
      }
      var intVal = parseInt(clean, 16);
      return {
        r: (intVal >> 16) & 255,
        g: (intVal >> 8) & 255,
        b: intVal & 255
      };
    }

    function isReducedMotion() {
      return (
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    }

    function hasGsap() {
      return (
        typeof window.gsap === 'object' &&
        window.gsap !== null &&
        typeof window.gsap.to === 'function'
      );
    }

    function svgEl(tag, attrs) {
      var node = document.createElementNS(SVG_NS, tag);
      if (attrs) {
        Object.keys(attrs).forEach(function (k) {
          node.setAttribute(k, String(attrs[k]));
        });
      }
      return node;
    }

    function clearEl(el) {
      if (!el) return;
      while (el.firstChild) {
        el.removeChild(el.firstChild);
      }
    }

    function getVizMount(id) {
      var root = document.getElementById(id);
      if (!root) return null;
      var existingWrap = root.querySelector('.viz-canvas-wrap');
      if (existingWrap) return existingWrap;
      if (root.classList && root.classList.contains('viz-canvas-wrap')) return root;
      var hasHeader = root.querySelector('h2, h3, .viz-header, .viz-card-header, header');
      if (hasHeader) {
        var wrap = document.createElement('div');
        wrap.className = 'viz-canvas-wrap';
        root.appendChild(wrap);
        return wrap;
      }
      return root;
    }

    /* -----------------------------------------------------------------------
     * A. Photorealistic Ambient Backdrop Controller (#bg-stage / #bg-photo / #bg-canvas)
     * ----------------------------------------------------------------------- */
    var bgState = {
      stage: null,
      photo: null,
      canvas: null,
      ctx: null,
      mode: 'pending', // 'photo' | 'procedural'
      accentRgb: { r: 99, g: 91, b: 255 },
      grainPattern: null,
      canvasRafId: null,
      parallaxRafId: null,
      startTime: 0,
      lastTime: 0,
      width: 0,
      height: 0,
      parallax: { tx: 0, ty: 0, cx: 0, cy: 0 },
      resizeTimer: null
    };

    function createFilmGrainPattern(ctx) {
      try {
        var tile = document.createElement('canvas');
        tile.width = 128;
        tile.height = 128;
        var tctx = tile.getContext('2d');
        if (!tctx) return null;
        var img = tctx.createImageData(128, 128);
        var data = img.data;
        var seed = 1337;
        for (var i = 0; i < data.length; i += 4) {
          seed = (seed * 16807) % 2147483647;
          var shade = seed & 255;
          data[i] = shade;
          data[i + 1] = shade;
          data[i + 2] = shade;
          data[i + 3] = 5; // ~2% photographic film grain
        }
        tctx.putImageData(img, 0, 0);
        return ctx.createPattern(tile, 'repeat');
      } catch (_) {
        return null;
      }
    }

    function sizeBgCanvas() {
      if (!bgState.canvas) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      var rect = bgState.canvas.getBoundingClientRect();
      var w = Math.max(320, Math.round((rect && rect.width) || (window.innerWidth || 1280) * 1.07));
      var h = Math.max(320, Math.round((rect && rect.height) || (window.innerHeight || 720) * 1.07));
      bgState.width = w;
      bgState.height = h;
      bgState.canvas.width = Math.round(w * dpr);
      bgState.canvas.height = Math.round(h * dpr);
      if (bgState.ctx) {
        bgState.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    function drawProceduralStudioFrame(elapsedSec) {
      var ctx = bgState.ctx;
      if (!ctx) return;
      var w = bgState.width || window.innerWidth || 1280;
      var h = bgState.height || window.innerHeight || 720;
      var rgb = bgState.accentRgb;
      var t = elapsedSec || 0;

      // 1. Architectural luminous depth gradient (bright sunlit studio alabaster)
      var baseGrad = ctx.createLinearGradient(0, 0, w * 0.9, h);
      baseGrad.addColorStop(0, '#FBFBFE');
      baseGrad.addColorStop(0.48, '#F4F6FA');
      baseGrad.addColorStop(1, '#EBF0F7');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, w, h);

      // 2. Soft top-right architectural daylight window wash
      var sunX = w * (0.82 + Math.sin(t * 0.14) * 0.04);
      var sunY = h * (0.12 + Math.cos(t * 0.11) * 0.03);
      var sunGrad = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, Math.max(w, h) * 0.78);
      sunGrad.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
      sunGrad.addColorStop(0.42, 'rgba(255, 252, 245, 0.45)');
      sunGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, w, h);

      // 3. Brand-accent atmospheric prism bloom (subtle, high-trust)
      var a1x = w * (0.16 + Math.sin(t * 0.18) * 0.05);
      var a1y = h * (0.22 + Math.cos(t * 0.15) * 0.04);
      var a1r = Math.max(w, h) * 0.56;
      var accentGrad1 = ctx.createRadialGradient(a1x, a1y, 0, a1x, a1y, a1r);
      accentGrad1.addColorStop(0, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.085)');
      accentGrad1.addColorStop(0.55, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.025)');
      accentGrad1.addColorStop(1, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0)');
      ctx.fillStyle = accentGrad1;
      ctx.fillRect(0, 0, w, h);

      var a2x = w * (0.78 + Math.cos(t * 0.13) * 0.06);
      var a2y = h * (0.76 + Math.sin(t * 0.16) * 0.05);
      var a2r = Math.max(w, h) * 0.5;
      var accentGrad2 = ctx.createRadialGradient(a2x, a2y, 0, a2x, a2y, a2r);
      accentGrad2.addColorStop(0, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.065)');
      accentGrad2.addColorStop(0.5, 'rgba(148, 163, 184, 0.045)');
      accentGrad2.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = accentGrad2;
      ctx.fillRect(0, 0, w, h);

      // 4. Sunlit architectural glass caustic ribbons
      ctx.save();
      var caustics = [
        { x: 0.22, width: 0.26, angle: -0.44, phase: 0.0, alpha: 0.34, tint: 0.045 },
        { x: 0.52, width: 0.22, angle: -0.42, phase: 2.1, alpha: 0.28, tint: 0.055 },
        { x: 0.78, width: 0.28, angle: -0.46, phase: 4.0, alpha: 0.30, tint: 0.035 }
      ];
      for (var c = 0; c < caustics.length; c++) {
        var band = caustics[c];
        var drift = Math.sin(t * 0.22 + band.phase) * w * 0.03;
        var cx = w * band.x + drift;
        var cy = h * 0.5;
        var bw = w * band.width;
        var bh = Math.hypot(w, h) * 1.25;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(band.angle);
        var bGrad = ctx.createLinearGradient(-bw * 0.5, 0, bw * 0.5, 0);
        bGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        bGrad.addColorStop(0.32, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + band.tint + ')');
        bGrad.addColorStop(0.5, 'rgba(255, 255, 255, ' + band.alpha + ')');
        bGrad.addColorStop(0.68, 'rgba(255, 255, 255, ' + (band.alpha * 0.45).toFixed(3) + ')');
        bGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = bGrad;
        ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
        ctx.restore();
      }
      ctx.restore();

      // 5. Volumetric soft studio bokeh spheres
      var bokehs = [
        { bx: 0.14, by: 0.68, r: 170, sx: 0.025, sy: 0.02, p: 0.4, type: 'accent' },
        { bx: 0.38, by: 0.18, r: 135, sx: 0.02, sy: 0.03, p: 1.7, type: 'light' },
        { bx: 0.64, by: 0.42, r: 205, sx: 0.03, sy: 0.02, p: 2.8, type: 'slate' },
        { bx: 0.86, by: 0.30, r: 155, sx: 0.022, sy: 0.025, p: 4.1, type: 'light' },
        { bx: 0.50, by: 0.82, r: 185, sx: 0.028, sy: 0.018, p: 5.2, type: 'accent' },
        { bx: 0.28, by: 0.46, r: 115, sx: 0.018, sy: 0.022, p: 3.3, type: 'warm' }
      ];
      for (var k = 0; k < bokehs.length; k++) {
        var b = bokehs[k];
        var kx = w * (b.bx + Math.sin(t * 0.25 + b.p) * b.sx);
        var ky = h * (b.by + Math.cos(t * 0.21 + b.p) * b.sy);
        var kr = b.r * (w < 768 ? 0.65 : 1);
        var bg = ctx.createRadialGradient(kx, ky, kr * 0.08, kx, ky, kr);
        if (b.type === 'accent') {
          bg.addColorStop(0, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.065)');
          bg.addColorStop(0.65, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.02)');
          bg.addColorStop(1, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0)');
        } else if (b.type === 'warm') {
          bg.addColorStop(0, 'rgba(255, 251, 235, 0.42)');
          bg.addColorStop(0.7, 'rgba(255, 251, 235, 0.12)');
          bg.addColorStop(1, 'rgba(255, 251, 235, 0)');
        } else if (b.type === 'slate') {
          bg.addColorStop(0, 'rgba(148, 163, 184, 0.09)');
          bg.addColorStop(0.7, 'rgba(148, 163, 184, 0.025)');
          bg.addColorStop(1, 'rgba(148, 163, 184, 0)');
        } else {
          bg.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
          bg.addColorStop(0.65, 'rgba(255, 255, 255, 0.14)');
          bg.addColorStop(1, 'rgba(255, 255, 255, 0)');
        }
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(kx, ky, kr, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6. Subtle architectural glass louver highlight hairlines
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = 1;
      for (var l = 0; l < 4; l++) {
        var lx = w * (0.12 + l * 0.24) + Math.sin(t * 0.12 + l) * 14;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx - h * 0.36, h);
        ctx.stroke();
      }
      ctx.restore();

      // 7. 2% photographic film grain
      if (!bgState.grainPattern) {
        bgState.grainPattern = createFilmGrainPattern(ctx);
      }
      if (bgState.grainPattern) {
        ctx.fillStyle = bgState.grainPattern;
        ctx.fillRect(0, 0, w, h);
      }
    }

    function stopBgCanvasLoop() {
      if (bgState.canvasRafId !== null) {
        window.cancelAnimationFrame(bgState.canvasRafId);
        bgState.canvasRafId = null;
      }
    }

    function startBgCanvasLoop() {
      if (!bgState.ctx || bgState.mode !== 'procedural') return;
      stopBgCanvasLoop();
      sizeBgCanvas();
      if (isReducedMotion() || document.hidden) {
        drawProceduralStudioFrame(0);
        return;
      }
      bgState.startTime = performance.now();
      var step = function (now) {
        if (document.hidden || isReducedMotion() || bgState.mode !== 'procedural') {
          bgState.canvasRafId = null;
          return;
        }
        // Throttle procedural light-field to ~30fps for whisper-quiet GPU usage
        if (now - bgState.lastTime >= 32) {
          bgState.lastTime = now;
          drawProceduralStudioFrame((now - bgState.startTime) / 1000);
        }
        bgState.canvasRafId = window.requestAnimationFrame(step);
      };
      drawProceduralStudioFrame(0);
      bgState.canvasRafId = window.requestAnimationFrame(step);
    }

    function activatePhotoBackdrop() {
      bgState.mode = 'photo';
      if (bgState.stage) {
        bgState.stage.setAttribute('data-bg-mode', 'photo');
      }
      if (bgState.photo) {
        bgState.photo.classList.remove('is-hidden');
        bgState.photo.setAttribute('data-loaded', 'true');
        bgState.photo.style.opacity = '';
        bgState.photo.style.display = '';
      }
      if (bgState.canvas) {
        bgState.canvas.style.opacity = '0';
      }
      stopBgCanvasLoop();
    }

    function activateProceduralBackdrop() {
      bgState.mode = 'procedural';
      if (bgState.stage) {
        bgState.stage.setAttribute('data-bg-mode', 'procedural');
      }
      if (bgState.photo) {
        bgState.photo.classList.add('is-hidden');
        bgState.photo.setAttribute('data-loaded', 'false');
        bgState.photo.style.opacity = '0';
      }
      if (bgState.canvas) {
        bgState.canvas.style.opacity = '1';
      }
      startBgCanvasLoop();
    }

    function stopParallaxLoop() {
      if (bgState.parallaxRafId !== null) {
        window.cancelAnimationFrame(bgState.parallaxRafId);
        bgState.parallaxRafId = null;
      }
    }

    function tickParallax() {
      if (!bgState.stage || document.hidden || isReducedMotion()) {
        bgState.parallaxRafId = null;
        return;
      }
      var p = bgState.parallax;
      p.cx += (p.tx - p.cx) * 0.08;
      p.cy += (p.ty - p.cy) * 0.08;
      bgState.stage.style.setProperty('--px', p.cx.toFixed(2) + 'px');
      bgState.stage.style.setProperty('--py', p.cy.toFixed(2) + 'px');

      if (Math.abs(p.tx - p.cx) > 0.03 || Math.abs(p.ty - p.cy) > 0.03) {
        bgState.parallaxRafId = window.requestAnimationFrame(tickParallax);
      } else {
        bgState.parallaxRafId = null;
      }
    }

    function initBackdropController() {
      bgState.stage = document.getElementById('bg-stage');
      bgState.photo = document.getElementById('bg-photo');
      bgState.canvas = document.getElementById('bg-canvas');
      bgState.accentRgb = hexToRgb(env.getAccent());

      if (bgState.canvas && typeof bgState.canvas.getContext === 'function') {
        bgState.ctx = bgState.canvas.getContext('2d', { alpha: false });
        sizeBgCanvas();
      }

      if (bgState.photo) {
        var rawSrc = (bgState.photo.getAttribute('src') || '').trim();
        bgState.photo.addEventListener('load', function () {
          if (bgState.photo && bgState.photo.naturalWidth > 0) {
            activatePhotoBackdrop();
          } else {
            activateProceduralBackdrop();
          }
        });
        bgState.photo.addEventListener('error', function () {
          activateProceduralBackdrop();
        });

        if (!rawSrc) {
          activateProceduralBackdrop();
        } else if (bgState.photo.complete) {
          if (bgState.photo.naturalWidth > 0) {
            activatePhotoBackdrop();
          } else {
            activateProceduralBackdrop();
          }
        } else {
          // Paint one static studio frame while image loads so there is never a harsh flash
          if (bgState.ctx) {
            drawProceduralStudioFrame(0);
          }
        }
      } else if (bgState.canvas) {
        activateProceduralBackdrop();
      }

      // Mouse parallax (max ±10px via --px / --py on #bg-stage)
      if (bgState.stage) {
        bgState.stage.style.setProperty('--px', '0px');
        bgState.stage.style.setProperty('--py', '0px');
        window.addEventListener(
          'pointermove',
          function (e) {
            if (e.pointerType === 'touch' || isReducedMotion() || document.hidden) return;
            var nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
            var ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
            bgState.parallax.tx = clampNum(-nx * 10, -10, 10);
            bgState.parallax.ty = clampNum(-ny * 10, -10, 10);
            if (bgState.parallaxRafId === null) {
              bgState.parallaxRafId = window.requestAnimationFrame(tickParallax);
            }
          },
          { passive: true }
        );
      }

      // Pause/resume on visibilitychange
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          stopBgCanvasLoop();
          stopParallaxLoop();
        } else if (bgState.mode === 'procedural') {
          startBgCanvasLoop();
        }
      });

      // Debounced resize for crisp procedural studio canvas
      window.addEventListener(
        'resize',
        function () {
          if (bgState.resizeTimer) clearTimeout(bgState.resizeTimer);
          bgState.resizeTimer = setTimeout(function () {
            if (bgState.ctx) {
              sizeBgCanvas();
              if (bgState.mode === 'procedural') {
                drawProceduralStudioFrame((performance.now() - bgState.startTime) / 1000);
              }
            }
          }, 120);
        },
        { passive: true }
      );

      // Respond dynamically if OS reduced-motion preference changes
      if (typeof window.matchMedia === 'function') {
        var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        var onMotionChange = function () {
          if (isReducedMotion()) {
            stopBgCanvasLoop();
            stopParallaxLoop();
            if (bgState.stage) {
              bgState.stage.style.setProperty('--px', '0px');
              bgState.stage.style.setProperty('--py', '0px');
            }
            if (bgState.mode === 'procedural' && bgState.ctx) {
              drawProceduralStudioFrame(0);
            }
          } else if (bgState.mode === 'procedural' && !document.hidden) {
            startBgCanvasLoop();
          }
        };
        if (typeof mq.addEventListener === 'function') {
          mq.addEventListener('change', onMotionChange);
        } else if (typeof mq.addListener === 'function') {
          mq.addListener(onMotionChange);
        }
      }
    }

    /* -----------------------------------------------------------------------
     * B. Visualization 1: #viz-trajectory (12-Month Dual-Curve Bezier Area Chart)
     * ----------------------------------------------------------------------- */
    var traj = {
      mounted: false,
      mount: null,
      stage: null,
      svg: null,
      tooltip: null,
      tooltipTitle: null,
      tooltipBurn: null,
      tooltipRec: null,
      tooltipDelta: null,
      gridLines: [],
      yLabels: [],
      burnArea: null,
      recArea: null,
      burnLine: null,
      recLine: null,
      cliffLine: null,
      cliffBadgeGroup: null,
      cliffBadgeText: null,
      beaconGroup: null,
      crosshair: null,
      hoverBurnDot: null,
      hoverRecDot: null,
      activeMonth: null,
      currentBurn: new Array(13).fill(0),
      currentRec: new Array(13).fill(0),
      currentMax: 100000,
      targetBurn: new Array(13).fill(0),
      targetRec: new Array(13).fill(0),
      targetMax: 100000,
      tweenProxy: { t: 1 },
      dims: { w: 680, h: 260, padL: 58, padR: 22, padT: 28, padB: 32 }
    };

    function computeTrajectorySeries(calc) {
      var annualWaste = Math.max(1000, Number(calc.annualWaste) || 100000);
      var recovery90d = Math.max(250, Number(calc.recovery90d) || Math.round((annualWaste / 4) * 0.72));
      var annualRecovery = Math.round(annualWaste * 0.7);
      var burn = [];
      var rec = [];
      for (var m = 0; m <= 12; m++) {
        // Slightly compounding status-quo exposure reaching exact annualWaste at Month 12
        var frac = m / 12;
        var bVal = m === 12 ? annualWaste : Math.round(annualWaste * frac * (0.9 + 0.1 * frac));
        burn.push(bVal);

        // Smooth S-ramp hitting exact recovery90d at Month 3 (Jan 1 Cliff) and annualRecovery at Month 12
        var rVal = 0;
        if (m === 0) {
          rVal = 0;
        } else if (m === 1) {
          rVal = Math.round(recovery90d * 0.25);
        } else if (m === 2) {
          rVal = Math.round(recovery90d * 0.60);
        } else if (m === 3) {
          rVal = recovery90d;
        } else if (m === 12) {
          rVal = annualRecovery;
        } else {
          var k = (m - 3) / 9;
          var eased = Math.pow(k, 0.94);
          rVal = Math.round(recovery90d + (annualRecovery - recovery90d) * eased);
        }
        rec.push(rVal);
      }
      var peak = Math.max(annualWaste, annualRecovery, 1000);
      return { burn: burn, rec: rec, maxVal: peak * 1.12 };
    }

    function trajX(monthIdx) {
      var d = traj.dims;
      var plotW = d.w - d.padL - d.padR;
      return d.padL + (monthIdx / 12) * plotW;
    }

    function trajY(value, maxVal) {
      var d = traj.dims;
      var plotH = d.h - d.padT - d.padB;
      var ratio = maxVal > 0 ? clampNum(value / maxVal, 0, 1.05) : 0;
      return d.padT + plotH * (1 - ratio);
    }

    function buildSmoothBezierPath(points, baselineY) {
      if (!points || points.length === 0) return '';
      var d = 'M ' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1);
      for (var i = 0; i < points.length - 1; i++) {
        var p0 = points[i === 0 ? i : i - 1];
        var p1 = points[i];
        var p2 = points[i + 1];
        var p3 = points[i + 2 < points.length ? i + 2 : i + 1];

        var cp1x = p1.x + (p2.x - p0.x) / 6;
        var cp1y = p1.y + (p2.y - p0.y) / 6;
        var cp2x = p2.x - (p3.x - p1.x) / 6;
        var cp2y = p2.y - (p3.y - p1.y) / 6;

        // Clamp Y within plot floor so area curves never dip below baseline
        if (typeof baselineY === 'number') {
          cp1y = Math.min(baselineY, cp1y);
          cp2y = Math.min(baselineY, cp2y);
        }

        d +=
          ' C ' +
          cp1x.toFixed(1) +
          ' ' +
          cp1y.toFixed(1) +
          ', ' +
          cp2x.toFixed(1) +
          ' ' +
          cp2y.toFixed(1) +
          ', ' +
          p2.x.toFixed(1) +
          ' ' +
          p2.y.toFixed(1);
      }
      return d;
    }

    function paintTrajectory(burnArr, recArr, maxVal) {
      if (!traj.mounted) return;
      var d = traj.dims;
      var baseY = d.h - d.padB;
      var burnPts = [];
      var recPts = [];

      for (var m = 0; m <= 12; m++) {
        var x = trajX(m);
        burnPts.push({ x: x, y: trajY(burnArr[m], maxVal) });
        recPts.push({ x: x, y: trajY(recArr[m], maxVal) });
      }

      var burnStrokeD = buildSmoothBezierPath(burnPts, baseY);
      var recStrokeD = buildSmoothBezierPath(recPts, baseY);
      var lastX = burnPts[12].x.toFixed(1);
      var firstX = burnPts[0].x.toFixed(1);

      traj.burnLine.setAttribute('d', burnStrokeD);
      traj.recLine.setAttribute('d', recStrokeD);
      traj.burnArea.setAttribute(
        'd',
        burnStrokeD + ' L ' + lastX + ' ' + baseY.toFixed(1) + ' L ' + firstX + ' ' + baseY.toFixed(1) + ' Z'
      );
      traj.recArea.setAttribute(
        'd',
        recStrokeD + ' L ' + lastX + ' ' + baseY.toFixed(1) + ' L ' + firstX + ' ' + baseY.toFixed(1) + ' Z'
      );

      // Update Y-axis labels
      for (var i = 0; i < traj.yLabels.length; i++) {
        var tickFrac = i / (traj.yLabels.length - 1);
        traj.yLabels[i].textContent = fmtCompactUSD(maxVal * tickFrac);
      }

      // Position Month 3 (90-Day / Jan 1 Cliff) pulsing beacon
      var cliffX = trajX(3);
      var cliffY = trajY(recArr[3], maxVal);
      if (traj.beaconGroup) {
        traj.beaconGroup.setAttribute(
          'transform',
          'translate(' + cliffX.toFixed(1) + ',' + cliffY.toFixed(1) + ')'
        );
      }
      if (traj.cliffBadgeText) {
        traj.cliffBadgeText.textContent = '90 days · ' + fmtCompactUSD(recArr[3]);
      }

      // Keep active crosshair & tooltip live if user is hovering/touching
      if (traj.activeMonth !== null) {
        showTrajectoryMonth(traj.activeMonth, burnArr, recArr, maxVal);
      }
    }

    function showTrajectoryMonth(monthIdx, burnArr, recArr, maxVal) {
      if (!traj.mounted) return;
      var m = clampNum(Math.round(monthIdx), 0, 12);
      traj.activeMonth = m;
      var bArr = burnArr || traj.currentBurn;
      var rArr = recArr || traj.currentRec;
      var mVal = maxVal || traj.currentMax;

      var x = trajX(m);
      var yBurn = trajY(bArr[m], mVal);
      var yRec = trajY(rArr[m], mVal);

      traj.crosshair.setAttribute('x1', x.toFixed(1));
      traj.crosshair.setAttribute('x2', x.toFixed(1));
      traj.crosshair.setAttribute('opacity', '1');

      traj.hoverBurnDot.setAttribute('cx', x.toFixed(1));
      traj.hoverBurnDot.setAttribute('cy', yBurn.toFixed(1));
      traj.hoverBurnDot.setAttribute('opacity', '1');

      traj.hoverRecDot.setAttribute('cx', x.toFixed(1));
      traj.hoverRecDot.setAttribute('cy', yRec.toFixed(1));
      traj.hoverRecDot.setAttribute('opacity', '1');

      var target = env.getTarget();
      var tier = target && Number.isFinite(Number(target.priceTier)) ? Number(target.priceTier) : 15000;
      var burnVal = bArr[m] || 0;
      var recVal = rArr[m] || 0;
      var netAfterTier = recVal - tier;

      traj.tooltipTitle.textContent =
        m === 0
          ? 'Month 0 · Baseline Launch'
          : m === 3
            ? 'Month 3 · 90 days'
            : 'Month ' + m + ' Cumulative';
      traj.tooltipBurn.textContent = fmtUSD(burnVal);
      traj.tooltipRec.textContent = fmtUSD(recVal);
      traj.tooltipDelta.textContent =
        m === 0 ? fmtSignedUSD(-tier) + ' init' : fmtSignedUSD(netAfterTier) + ' net';
      traj.tooltipDelta.style.color = netAfterTier >= 0 ? '#0F766E' : '#B45309';

      // Position floating glass tooltip inside stage without overflowing edges
      if (traj.tooltip && traj.svg && traj.stage) {
        var svgRect = traj.svg.getBoundingClientRect();
        var stageRect = traj.stage.getBoundingClientRect();
        var relX = (x / traj.dims.w) * svgRect.width + (svgRect.left - stageRect.left);
        var relY =
          (Math.min(yBurn, yRec) / traj.dims.h) * svgRect.height + (svgRect.top - stageRect.top);
        var placeLeft = m >= 8;
        traj.tooltip.hidden = false;
        traj.tooltip.style.opacity = '1';
        traj.tooltip.style.left = Math.round(relX) + 'px';
        traj.tooltip.style.top = Math.max(8, Math.round(relY - 14)) + 'px';
        traj.tooltip.style.transform = placeLeft
          ? 'translate(calc(-100% - 14px), -18%)'
          : 'translate(14px, -18%)';
      }
    }

    function hideTrajectoryHover() {
      traj.activeMonth = null;
      if (!traj.mounted) return;
      traj.crosshair.setAttribute('opacity', '0');
      traj.hoverBurnDot.setAttribute('opacity', '0');
      traj.hoverRecDot.setAttribute('opacity', '0');
      if (traj.tooltip) {
        traj.tooltip.style.opacity = '0';
        traj.tooltip.hidden = true;
      }
    }

    function mountTrajectory() {
      var mount = getVizMount('viz-trajectory');
      if (!mount) return;
      clearEl(mount);
      traj.mount = mount;

      var d = traj.dims;
      var plotH = d.h - d.padT - d.padB;
      var baseY = d.h - d.padB;

      var stage = document.createElement('div');
      stage.className = 'viz-trajectory-stage';
      stage.setAttribute('data-viz-generated', 'true');
      stage.style.position = 'relative';
      stage.style.width = '100%';

      // Only render compact inline legend if card header does not already include .viz-legend
      var cardRoot = document.getElementById('viz-trajectory');
      var hasHeaderLegend = cardRoot && cardRoot.querySelector('.viz-card-header .viz-legend');
      if (!hasHeaderLegend) {
        var legend = document.createElement('div');
        legend.className = 'viz-legend';
        legend.style.display = 'flex';
        legend.style.flexWrap = 'wrap';
        legend.style.alignItems = 'center';
        legend.style.gap = '10px 18px';
        legend.style.marginBottom = '10px';
        legend.style.fontSize = '12px';
        legend.style.fontWeight = '600';
        legend.style.color = '#4B5563';

        function makeLegendItem(dotColor, text, isBeacon) {
          var item = document.createElement('span');
          item.style.display = 'inline-flex';
          item.style.alignItems = 'center';
          item.style.gap = '6px';
          var dot = document.createElement('span');
          dot.style.width = '9px';
          dot.style.height = '9px';
          dot.style.borderRadius = '999px';
          dot.style.background = dotColor;
          dot.style.display = 'inline-block';
          if (isBeacon) {
            dot.style.boxShadow = '0 0 0 3px rgba(15, 118, 110, 0.22)';
          }
          var label = document.createElement('span');
          label.textContent = text;
          item.appendChild(dot);
          item.appendChild(label);
          return item;
        }

        legend.appendChild(makeLegendItem('#DC2626', 'Status Quo Burn', false));
        legend.appendChild(makeLegendItem('var(--brand-accent, #635BFF)', 'Post-Deployment Recovery', false));
        legend.appendChild(makeLegendItem('#0F766E', 'Month 3 · 90 days', true));
        stage.appendChild(legend);
      }

      var svg = svgEl('svg', {
        class: 'viz-svg viz-trajectory-svg',
        viewBox: '0 0 ' + d.w + ' ' + d.h,
        role: 'img',
        'aria-label': '12-Month Cumulative Waste vs. Post-Deployment Recovery Chart'
      });
      svg.style.width = '100%';
      svg.style.height = 'auto';
      svg.style.display = 'block';
      svg.style.overflow = 'visible';
      svg.style.touchAction = 'pan-y';

      // Gradients
      var defs = svgEl('defs');
      var burnGrad = svgEl('linearGradient', { id: 'tb-grad-burn', x1: '0', y1: '0', x2: '0', y2: '1' });
      burnGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#DC2626', 'stop-opacity': '0.18' }));
      burnGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#DC2626', 'stop-opacity': '0.01' }));

      var recGrad = svgEl('linearGradient', { id: 'tb-grad-rec', x1: '0', y1: '0', x2: '0', y2: '1' });
      var recStopTop = svgEl('stop', { offset: '0%', 'stop-color': 'var(--brand-accent, #635BFF)', 'stop-opacity': '0.26' });
      var recStopBot = svgEl('stop', { offset: '100%', 'stop-color': 'var(--brand-accent, #635BFF)', 'stop-opacity': '0.02' });
      recGrad.appendChild(recStopTop);
      recGrad.appendChild(recStopBot);

      defs.appendChild(burnGrad);
      defs.appendChild(recGrad);
      svg.appendChild(defs);

      // Horizontal Gridlines & Y Labels
      var gridGroup = svgEl('g', { class: 'viz-gridlines' });
      traj.gridLines = [];
      traj.yLabels = [];
      for (var t = 0; t <= 4; t++) {
        var gy = baseY - (t / 4) * plotH;
        var line = svgEl('line', {
          class: 'viz-gridline',
          x1: d.padL,
          y1: gy.toFixed(1),
          x2: d.w - d.padR,
          y2: gy.toFixed(1),
          stroke: t === 0 ? '#CBD5E1' : '#E5E7EB',
          'stroke-width': '1',
          'stroke-dasharray': t === 0 ? 'none' : '3 4'
        });
        var yTxt = svgEl('text', {
          class: 'viz-axis-label',
          x: d.padL - 8,
          y: (gy + 4).toFixed(1),
          'text-anchor': 'end',
          fill: '#6B7280',
          'font-size': '10.5',
          'font-weight': '500'
        });
        yTxt.style.fontVariantNumeric = 'tabular-nums';
        yTxt.textContent = '$0';
        gridGroup.appendChild(line);
        gridGroup.appendChild(yTxt);
        traj.gridLines.push(line);
        traj.yLabels.push(yTxt);
      }
      svg.appendChild(gridGroup);

      // X-axis Month Labels
      var xGroup = svgEl('g', { class: 'viz-xaxis' });
      for (var m = 0; m <= 12; m++) {
        var mx = trajX(m);
        var isCliff = m === 3;
        var xTxt = svgEl('text', {
          class: 'viz-axis-label',
          x: mx.toFixed(1),
          y: (d.h - 8).toFixed(1),
          'text-anchor': 'middle',
          fill: isCliff ? '#0F766E' : '#6B7280',
          'font-size': isCliff ? '11' : '10.5',
          'font-weight': isCliff ? '700' : '500'
        });
        xTxt.textContent = m === 0 ? 'Now' : 'M' + m;
        xGroup.appendChild(xTxt);
      }
      svg.appendChild(xGroup);

      // Area Fills
      traj.burnArea = svgEl('path', { fill: 'url(#tb-grad-burn)', class: 'viz-area-waste' });
      traj.recArea = svgEl('path', { fill: 'url(#tb-grad-rec)', class: 'viz-area-recovery' });
      svg.appendChild(traj.burnArea);
      svg.appendChild(traj.recArea);

      // Month 3 (90-Day / Jan 1 Cliff) vertical milestone line & header pill
      var cliffX = trajX(3);
      traj.cliffLine = svgEl('line', {
        class: 'viz-milestone-line',
        x1: cliffX.toFixed(1),
        y1: d.padT - 6,
        x2: cliffX.toFixed(1),
        y2: baseY.toFixed(1),
        stroke: '#0F766E',
        'stroke-width': '1.4',
        'stroke-dasharray': '4 3',
        opacity: '0.68'
      });
      svg.appendChild(traj.cliffLine);

      traj.cliffBadgeGroup = svgEl('g', { class: 'viz-cliff-badge' });
      var badgeRect = svgEl('rect', {
        x: (cliffX - 60).toFixed(1),
        y: '4',
        width: '132',
        height: '20',
        rx: '6',
        fill: 'rgba(255, 255, 255, 0.92)',
        stroke: 'rgba(10, 37, 64, 0.12)',
        'stroke-width': '1'
      });
      traj.cliffBadgeText = svgEl('text', {
        x: (cliffX + 6).toFixed(1),
        y: '17.5',
        'text-anchor': 'middle',
        fill: '#0A2540',
        'font-size': '9.5',
        'font-weight': '600',
        'letter-spacing': '0.01em'
      });
      traj.cliffBadgeText.textContent = '90 days';
      traj.cliffBadgeGroup.appendChild(badgeRect);
      traj.cliffBadgeGroup.appendChild(traj.cliffBadgeText);
      svg.appendChild(traj.cliffBadgeGroup);

      // Curves
      traj.burnLine = svgEl('path', {
        fill: 'none',
        stroke: '#DC2626',
        'stroke-width': '2.35',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'stroke-dasharray': '6 4',
        opacity: '0.88',
        class: 'viz-curve-waste'
      });
      traj.recLine = svgEl('path', {
        fill: 'none',
        stroke: 'var(--brand-accent, #635BFF)',
        'stroke-width': '2.85',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        class: 'viz-curve-recovery'
      });
      svg.appendChild(traj.burnLine);
      svg.appendChild(traj.recLine);

      // Month 3 Pulsing Radar Beacon (uses @ui's .viz-beacon-ring @keyframes beacon-pulse)
      traj.beaconGroup = svgEl('g', {
        class: 'viz-cliff-beacon',
        transform: 'translate(' + cliffX.toFixed(1) + ',' + baseY.toFixed(1) + ')'
      });
      var beaconRing = svgEl('circle', {
        cx: '0',
        cy: '0',
        r: '8.5',
        class: 'viz-beacon-ring'
      });
      var beaconCore = svgEl('circle', {
        cx: '0',
        cy: '0',
        r: '4.2',
        class: 'viz-beacon'
      });
      traj.beaconGroup.appendChild(beaconRing);
      traj.beaconGroup.appendChild(beaconCore);
      svg.appendChild(traj.beaconGroup);

      // Interactive Hover Crosshair & Curve Markers
      traj.crosshair = svgEl('line', {
        x1: '0',
        y1: d.padT,
        x2: '0',
        y2: baseY,
        stroke: '#0A2540',
        'stroke-width': '1.2',
        'stroke-dasharray': '2 3',
        opacity: '0',
        class: 'viz-crosshair'
      });
      traj.hoverBurnDot = svgEl('circle', {
        cx: '0',
        cy: '0',
        r: '5',
        fill: '#DC2626',
        stroke: '#FFFFFF',
        'stroke-width': '2',
        opacity: '0'
      });
      traj.hoverRecDot = svgEl('circle', {
        cx: '0',
        cy: '0',
        r: '5.5',
        fill: 'var(--brand-accent, #635BFF)',
        stroke: '#FFFFFF',
        'stroke-width': '2.2',
        opacity: '0'
      });
      svg.appendChild(traj.crosshair);
      svg.appendChild(traj.hoverBurnDot);
      svg.appendChild(traj.hoverRecDot);

      // Transparent hit surface for pointer hover + iPad touch scrubbing
      var hitRect = svgEl('rect', {
        x: d.padL,
        y: d.padT - 8,
        width: d.w - d.padL - d.padR,
        height: plotH + 16,
        fill: 'transparent',
        cursor: 'crosshair'
      });
      svg.appendChild(hitRect);

      function handlePointerAt(clientX) {
        var rect = svg.getBoundingClientRect();
        if (!rect || rect.width <= 0) return;
        var svgX = ((clientX - rect.left) / rect.width) * d.w;
        var plotW = d.w - d.padL - d.padR;
        var ratio = clampNum((svgX - d.padL) / Math.max(1, plotW), 0, 1);
        var mIdx = Math.round(ratio * 12);
        showTrajectoryMonth(mIdx);
      }

      svg.addEventListener('pointermove', function (e) {
        handlePointerAt(e.clientX);
      });
      svg.addEventListener('pointerdown', function (e) {
        handlePointerAt(e.clientX);
      });
      svg.addEventListener('pointerleave', hideTrajectoryHover);
      svg.addEventListener('pointercancel', hideTrajectoryHover);

      // Floating Glass Tooltip (strictly textContent populated)
      var tip = document.createElement('div');
      tip.className = 'viz-tooltip';
      tip.hidden = true;
      tip.style.position = 'absolute';
      tip.style.pointerEvents = 'none';
      tip.style.zIndex = '10';
      tip.style.minWidth = '196px';
      tip.style.padding = '10px 12px';
      tip.style.borderRadius = '12px';
      tip.style.background = 'rgba(255, 255, 255, 0.94)';
      tip.style.backdropFilter = 'blur(16px) saturate(160%)';
      tip.style.border = '1px solid rgba(229, 231, 235, 0.95)';
      tip.style.boxShadow = '0 10px 28px rgba(10, 37, 64, 0.14)';
      tip.style.fontSize = '12px';
      tip.style.lineHeight = '1.45';
      tip.style.color = '#0A2540';
      tip.style.transition = 'opacity 0.14s ease';
      tip.style.opacity = '0';

      var tipTitle = document.createElement('div');
      tipTitle.style.fontWeight = '700';
      tipTitle.style.fontSize = '12px';
      tipTitle.style.marginBottom = '6px';
      tipTitle.style.paddingBottom = '5px';
      tipTitle.style.borderBottom = '1px solid #E5E7EB';
      tipTitle.style.color = '#0A2540';
      tip.appendChild(tipTitle);

      function makeTipRow(labelText, dotColor) {
        var row = document.createElement('div');
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.justifyContent = 'space-between';
        row.style.gap = '12px';
        row.style.marginTop = '3px';

        var left = document.createElement('span');
        left.style.display = 'inline-flex';
        left.style.alignItems = 'center';
        left.style.gap = '6px';
        left.style.color = '#4B5563';
        var dot = document.createElement('span');
        dot.style.width = '7px';
        dot.style.height = '7px';
        dot.style.borderRadius = '999px';
        dot.style.background = dotColor;
        var lbl = document.createElement('span');
        lbl.textContent = labelText;
        left.appendChild(dot);
        left.appendChild(lbl);

        var val = document.createElement('strong');
        val.style.fontVariantNumeric = 'tabular-nums';
        val.style.fontWeight = '700';
        val.style.color = '#0A2540';

        row.appendChild(left);
        row.appendChild(val);
        tip.appendChild(row);
        return val;
      }

      traj.tooltip = tip;
      traj.tooltipTitle = tipTitle;
      traj.tooltipBurn = makeTipRow('Status Quo Burn', '#DC2626');
      traj.tooltipRec = makeTipRow('Recovery Value', 'var(--brand-accent, #635BFF)');
      traj.tooltipDelta = makeTipRow('Net Dollar Delta', '#0F766E');

      stage.appendChild(svg);
      stage.appendChild(tip);
      mount.appendChild(stage);

      traj.stage = stage;
      traj.svg = svg;
      traj.mounted = true;
    }

    function updateTrajectory(animate) {
      if (!traj.mounted) return;
      var calc = env.getCalculated();
      var next = computeTrajectorySeries(calc);
      var startBurn = traj.currentBurn.slice();
      var startRec = traj.currentRec.slice();
      var startMax = traj.currentMax || next.maxVal;

      traj.targetBurn = next.burn;
      traj.targetRec = next.rec;
      traj.targetMax = next.maxVal;

      if (animate && hasGsap() && !isReducedMotion()) {
        traj.tweenProxy.t = 0;
        window.gsap.to(traj.tweenProxy, {
          t: 1,
          duration: 0.42,
          ease: 'power2.out',
          overwrite: 'auto',
          onUpdate: function () {
            var p = traj.tweenProxy.t;
            var interpBurn = [];
            var interpRec = [];
            for (var i = 0; i <= 12; i++) {
              interpBurn.push(startBurn[i] + (next.burn[i] - startBurn[i]) * p);
              interpRec.push(startRec[i] + (next.rec[i] - startRec[i]) * p);
            }
            var interpMax = startMax + (next.maxVal - startMax) * p;
            traj.currentBurn = interpBurn;
            traj.currentRec = interpRec;
            traj.currentMax = interpMax;
            paintTrajectory(interpBurn, interpRec, interpMax);
          },
          onComplete: function () {
            traj.currentBurn = next.burn.slice();
            traj.currentRec = next.rec.slice();
            traj.currentMax = next.maxVal;
            paintTrajectory(next.burn, next.rec, next.maxVal);
          }
        });
      } else {
        traj.currentBurn = next.burn.slice();
        traj.currentRec = next.rec.slice();
        traj.currentMax = next.maxVal;
        paintTrajectory(next.burn, next.rec, next.maxVal);
      }
    }

    /* -----------------------------------------------------------------------
     * C. Visualization 2: #viz-risk-gauge (Precision Architectural SVG Arc Gauge)
     * ----------------------------------------------------------------------- */
    var gauge = {
      mounted: false,
      arcLength: 0,
      arcPath: null,
      needleGroup: null,
      scoreText: null,
      statusPill: null,
      anim: { score: 0 }
    };

    function getRiskTone(score) {
      if (score >= 75) {
        return {
          color: '#DC2626',
          bg: '#FEF2F2',
          border: '#FECACA',
          label: 'High setting (illustrative)'
        };
      }
      if (score >= 45) {
        return {
          color: '#D97706',
          bg: '#FFFBEB',
          border: '#FDE68A',
          label: 'Medium setting (illustrative)'
        };
      }
      return {
        color: '#0F766E',
        bg: '#ECFDF5',
        border: '#A7F3D0',
        label: 'Low setting (illustrative)'
      };
    }

    function paintRiskGauge(scoreVal) {
      if (!gauge.mounted) return;
      var score = clampNum(scoreVal, 0, 100);
      var tone = getRiskTone(score);
      var offset = gauge.arcLength * (1 - score / 100);
      var needleDeg = -120 + (score / 100) * 240;

      if (gauge.arcPath) {
        gauge.arcPath.setAttribute('stroke-dashoffset', offset.toFixed(2));
        gauge.arcPath.setAttribute('stroke', tone.color);
      }
      if (gauge.needleGroup) {
        gauge.needleGroup.setAttribute('transform', 'rotate(' + needleDeg.toFixed(2) + ' 140 132)');
      }
      if (gauge.scoreText) {
        gauge.scoreText.textContent = String(Math.round(score));
        gauge.scoreText.setAttribute('fill', '#0A2540');
      }
      if (gauge.statusPill) {
        gauge.statusPill.textContent = tone.label;
        gauge.statusPill.style.color = tone.color;
      }
      if (gauge.statusDot) {
        gauge.statusDot.style.backgroundColor = tone.color;
      }
    }

    function mountRiskGauge() {
      var mount = getVizMount('viz-risk-gauge');
      if (!mount) return;
      clearEl(mount);

      var cx = 140;
      var cy = 132;
      var r = 84;
      var startRad = (150 * Math.PI) / 180;
      var endRad = (30 * Math.PI) / 180;
      var sx = cx + r * Math.cos(startRad);
      var sy = cy + r * Math.sin(startRad);
      var ex = cx + r * Math.cos(endRad);
      var ey = cy + r * Math.sin(endRad);
      var arcD =
        'M ' +
        sx.toFixed(2) +
        ' ' +
        sy.toFixed(2) +
        ' A ' +
        r +
        ' ' +
        r +
        ' 0 1 1 ' +
        ex.toFixed(2) +
        ' ' +
        ey.toFixed(2);
      gauge.arcLength = 2 * Math.PI * r * (240 / 360);

      var wrap = document.createElement('div');
      wrap.className = 'viz-gauge-wrap';
      wrap.setAttribute('data-viz-generated', 'true');
      wrap.style.display = 'flex';
      wrap.style.flexDirection = 'column';
      wrap.style.alignItems = 'center';
      wrap.style.justifyContent = 'center';
      wrap.style.width = '100%';
      wrap.style.gap = '10px';

      var svg = svgEl('svg', {
        class: 'viz-svg viz-gauge-svg',
        viewBox: '0 0 280 210',
        role: 'img',
        'aria-label': 'Compliance and Execution Risk Exposure Gauge'
      });
      svg.style.width = '100%';
      svg.style.maxWidth = '266px';
      svg.style.aspectRatio = '280 / 210';
      svg.style.height = 'auto';
      svg.style.display = 'block';

      // Segmented severity ticks (21 architectural ticks from 0 to 100 in 5-pt steps)
      var ticksGroup = svgEl('g', { class: 'viz-gauge-ticks' });
      for (var step = 0; step <= 20; step++) {
        var val = step * 5;
        var deg = 150 + (val / 100) * 240;
        var rad = (deg * Math.PI) / 180;
        var isMajor = val % 25 === 0;
        var rIn = isMajor ? r + 11 : r + 13;
        var rOut = isMajor ? r + 21 : r + 18;
        var tickColor = val >= 75 ? '#DC2626' : val >= 45 ? '#D97706' : '#0F766E';
        ticksGroup.appendChild(
          svgEl('line', {
            x1: (cx + rIn * Math.cos(rad)).toFixed(1),
            y1: (cy + rIn * Math.sin(rad)).toFixed(1),
            x2: (cx + rOut * Math.cos(rad)).toFixed(1),
            y2: (cy + rOut * Math.sin(rad)).toFixed(1),
            stroke: tickColor,
            'stroke-width': isMajor ? '2' : '1.25',
            'stroke-linecap': 'round',
            opacity: isMajor ? '0.88' : '0.45'
          })
        );
      }
      svg.appendChild(ticksGroup);

      // Background Track
      svg.appendChild(
        svgEl('path', {
          d: arcD,
          fill: 'none',
          stroke: '#E5E7EB',
          'stroke-width': '13',
          'stroke-linecap': 'round',
          class: 'viz-gauge-track'
        })
      );

      // Active Value Arc
      gauge.arcPath = svgEl('path', {
        d: arcD,
        fill: 'none',
        stroke: '#0F766E',
        'stroke-width': '13',
        'stroke-linecap': 'round',
        'stroke-dasharray': gauge.arcLength.toFixed(2),
        'stroke-dashoffset': gauge.arcLength.toFixed(2),
        class: 'viz-gauge-arc'
      });
      svg.appendChild(gauge.arcPath);

      // Scale Endpoint Labels (0 / 50 / 100 — cleanly offset outside arc caps)
      var lbl0 = svgEl('text', { x: '34', y: '198', fill: '#697386', 'font-size': '10', 'font-weight': '600', 'text-anchor': 'middle' });
      lbl0.textContent = '0';
      var lbl50 = svgEl('text', { x: '140', y: '14', fill: '#697386', 'font-size': '10', 'font-weight': '600', 'text-anchor': 'middle' });
      lbl50.textContent = '50';
      var lbl100 = svgEl('text', { x: '246', y: '198', fill: '#697386', 'font-size': '10', 'font-weight': '600', 'text-anchor': 'middle' });
      lbl100.textContent = '100';
      svg.appendChild(lbl0);
      svg.appendChild(lbl50);
      svg.appendChild(lbl100);

      // Precision Architectural Needle
      gauge.needleGroup = svgEl('g', {
        class: 'viz-gauge-needle',
        transform: 'rotate(-120 140 132)'
      });
      var needlePoly = svgEl('polygon', {
        points: '140,62 143.2,132 136.8,132',
        fill: '#0A2540'
      });
      var needleTail = svgEl('circle', {
        cx: '140',
        cy: '132',
        r: '7',
        fill: '#0A2540'
      });
      var needlePin = svgEl('circle', {
        cx: '140',
        cy: '132',
        r: '2.8',
        fill: '#FFFFFF'
      });
      gauge.needleGroup.appendChild(needlePoly);
      gauge.needleGroup.appendChild(needleTail);
      gauge.needleGroup.appendChild(needlePin);
      svg.appendChild(gauge.needleGroup);

      // Center Digital Readout
      gauge.scoreText = svgEl('text', {
        x: '140',
        y: '176',
        'text-anchor': 'middle',
        fill: '#0A2540',
        'font-size': '30',
        'font-weight': '650',
        'letter-spacing': '-0.035em'
      });
      gauge.scoreText.style.fontVariantNumeric = 'tabular-nums';
      gauge.scoreText.textContent = '0';

      var subTxt = svgEl('text', {
        x: '140',
        y: '194',
        'text-anchor': 'middle',
        fill: '#697386',
        'font-size': '10',
        'font-weight': '600',
        'letter-spacing': '0.08em'
      });
      subTxt.textContent = 'OUT OF 100';

      svg.appendChild(gauge.scoreText);
      svg.appendChild(subTxt);
      wrap.appendChild(svg);

      // Refined Editorial Status Line (no loud colored pill box)
      var statusRow = document.createElement('div');
      statusRow.style.display = 'inline-flex';
      statusRow.style.alignItems = 'center';
      statusRow.style.gap = '7px';
      statusRow.style.marginTop = '2px';

      var statusDot = document.createElement('span');
      statusDot.style.width = '7px';
      statusDot.style.height = '7px';
      statusDot.style.borderRadius = '999px';
      statusDot.style.backgroundColor = '#0F766E';
      gauge.statusDot = statusDot;

      var pill = document.createElement('span');
      pill.className = 'viz-gauge-status';
      pill.style.fontSize = '12px';
      pill.style.fontWeight = '600';
      pill.style.letterSpacing = '0.01em';
      pill.textContent = 'Controlled Readiness';
      gauge.statusPill = pill;

      statusRow.appendChild(statusDot);
      statusRow.appendChild(pill);
      wrap.appendChild(statusRow);

      // Compact Zone Legend
      var zoneLegend = document.createElement('div');
      zoneLegend.style.display = 'flex';
      zoneLegend.style.alignItems = 'center';
      zoneLegend.style.justifyContent = 'center';
      zoneLegend.style.gap = '12px';
      zoneLegend.style.fontSize = '11px';
      zoneLegend.style.fontWeight = '600';
      zoneLegend.style.color = '#6B7280';

      [
        { color: '#0F766E', label: '<45 Low' },
        { color: '#D97706', label: '45-74 Med' },
        { color: '#DC2626', label: '75+ High' }
      ].forEach(function (z) {
        var chip = document.createElement('span');
        chip.style.display = 'inline-flex';
        chip.style.alignItems = 'center';
        chip.style.gap = '4px';
        var dot = document.createElement('span');
        dot.style.width = '7px';
        dot.style.height = '7px';
        dot.style.borderRadius = '999px';
        dot.style.background = z.color;
        var txt = document.createElement('span');
        txt.textContent = z.label;
        chip.appendChild(dot);
        chip.appendChild(txt);
        zoneLegend.appendChild(chip);
      });
      wrap.appendChild(zoneLegend);

      mount.appendChild(wrap);
      gauge.mounted = true;
    }

    function updateRiskGauge(animate) {
      if (!gauge.mounted) return;
      var calc = env.getCalculated();
      var targetScore = clampNum(calc.riskScore, 0, 100);

      if (animate && hasGsap() && !isReducedMotion()) {
        window.gsap.to(gauge.anim, {
          score: targetScore,
          duration: 0.54,
          ease: 'back.out(1.2)',
          overwrite: 'auto',
          onUpdate: function () {
            paintRiskGauge(gauge.anim.score);
          },
          onComplete: function () {
            gauge.anim.score = targetScore;
            paintRiskGauge(targetScore);
          }
        });
      } else {
        gauge.anim.score = targetScore;
        paintRiskGauge(targetScore);
      }
    }

    /* -----------------------------------------------------------------------
     * D. Visualization 3: #viz-roi-waterfall (Payback & ROI Horizontal Waterfall)
     * ----------------------------------------------------------------------- */
    var wf = {
      mounted: false,
      roiBadge: null,
      paybackChip: null,
      costVal: null,
      costMeta: null,
      costBar: null,
      rec90Val: null,
      rec90Meta: null,
      rec90Bar: null,
      annualVal: null,
      annualMeta: null,
      annualBar: null,
      footnote: null
    };

    function mountRoiWaterfall() {
      var mount = getVizMount('viz-roi-waterfall');
      if (!mount) return;
      clearEl(mount);

      var cardRoot = document.getElementById('viz-roi-waterfall');
      var headerRoiBadge = cardRoot ? cardRoot.querySelector('.viz-card-header .viz-roi-badge') : null;

      var root = document.createElement('div');
      root.className = 'waterfall-list';
      root.setAttribute('data-viz-generated', 'true');

      var roiBadge = headerRoiBadge;
      var paybackChip = null;

      if (!roiBadge) {
        var topRow = document.createElement('div');
        topRow.style.display = 'flex';
        topRow.style.alignItems = 'center';
        topRow.style.justifyContent = 'space-between';
        topRow.style.flexWrap = 'wrap';
        topRow.style.gap = '10px';

        roiBadge = document.createElement('span');
        roiBadge.className = 'viz-roi-badge tabular-nums';
        roiBadge.textContent = '0.0x Year-1 ROI';
        topRow.appendChild(roiBadge);
        root.appendChild(topRow);
      }

      function buildWaterfallRow(titleText, barClass) {
        var row = document.createElement('div');
        row.className = 'waterfall-row';

        var metaLine = document.createElement('div');
        metaLine.className = 'waterfall-meta';

        var leftLbl = document.createElement('span');
        leftLbl.className = 'waterfall-label';
        leftLbl.textContent = titleText;

        var rightGroup = document.createElement('span');
        rightGroup.style.display = 'inline-flex';
        rightGroup.style.alignItems = 'baseline';
        rightGroup.style.gap = '8px';

        var valEl = document.createElement('strong');
        valEl.className = 'waterfall-value tabular-nums';
        valEl.textContent = '$0';

        var subMeta = document.createElement('span');
        subMeta.style.fontSize = '11.5px';
        subMeta.style.fontWeight = '600';
        subMeta.style.color = '#6B7280';
        subMeta.style.fontVariantNumeric = 'tabular-nums';
        subMeta.textContent = '';

        rightGroup.appendChild(valEl);
        rightGroup.appendChild(subMeta);
        metaLine.appendChild(leftLbl);
        metaLine.appendChild(rightGroup);

        var track = document.createElement('div');
        track.className = 'waterfall-track';
        track.style.height = '14px';

        var bar = document.createElement('div');
        bar.className = 'waterfall-bar ' + barClass;
        bar.style.width = '100%';
        bar.style.transition = 'none';
        bar.style.transformOrigin = 'left center';
        bar.style.transform = 'scaleX(0.03)';
        bar.style.willChange = 'transform';

        track.appendChild(bar);
        row.appendChild(metaLine);
        row.appendChild(track);
        root.appendChild(row);

        return { valEl: valEl, metaEl: subMeta, barEl: bar };
      }

      var rCost = buildWaterfallRow('Price', 'waterfall-bar-cost');
      var r90 = buildWaterfallRow('Illustrative 90-day recovery', 'waterfall-bar-recovery');
      var rAnn = buildWaterfallRow('Illustrative annual recovery', 'waterfall-bar-annual');

      var foot = document.createElement('div');
      foot.className = 'viz-wf-footnote';
      foot.style.display = 'flex';
      foot.style.alignItems = 'center';
      foot.style.justifyContent = 'space-between';
      foot.style.flexWrap = 'wrap';
      foot.style.gap = '8px 16px';
      foot.style.fontSize = '12px';
      foot.style.color = '#6B7280';
      foot.style.paddingTop = '8px';
      foot.style.borderTop = '1px solid rgba(229, 231, 235, 0.85)';

      var footText = document.createElement('span');
      paybackChip = document.createElement('span');
      paybackChip.style.fontWeight = '700';
      paybackChip.style.color = '#0A2540';
      paybackChip.style.fontVariantNumeric = 'tabular-nums';
      foot.appendChild(footText);
      foot.appendChild(paybackChip);
      root.appendChild(foot);

      mount.appendChild(root);

      wf.roiBadge = roiBadge;
      wf.paybackChip = paybackChip;
      wf.costVal = rCost.valEl;
      wf.costMeta = rCost.metaEl;
      wf.costBar = rCost.barEl;
      wf.rec90Val = r90.valEl;
      wf.rec90Meta = r90.metaEl;
      wf.rec90Bar = r90.barEl;
      wf.annualVal = rAnn.valEl;
      wf.annualMeta = rAnn.metaEl;
      wf.annualBar = rAnn.barEl;
      wf.footnote = footText;
      wf.mounted = true;
    }

    function updateRoiWaterfall(animate) {
      if (!wf.mounted) return;
      var calc = env.getCalculated();
      var target = env.getTarget();
      var priceTier = target && Number.isFinite(Number(target.priceTier)) ? Number(target.priceTier) : 15000;
      var annualWaste = Math.max(1000, Number(calc.annualWaste) || 0);
      var recovery90d = Math.max(250, Number(calc.recovery90d) || 0);
      var annualRecovery = Math.max(recovery90d * 3.4, Math.round(annualWaste * 0.72));
      var paybackDays = Math.max(1, Math.round(calc.paybackDays || 1));

      var roiMult = annualRecovery / Math.max(1, priceTier);
      var q1Mult = recovery90d / Math.max(1, priceTier);
      var costSharePct = (priceTier / Math.max(1, annualRecovery)) * 100;
      var netYear1 = annualRecovery - priceTier;

      wf.roiBadge.textContent = 'Illustrative ratio: ' + roiMult.toFixed(1) + 'x';
      wf.paybackChip.textContent = 'Illustrative payback: ' + paybackDays + (paybackDays === 1 ? ' day' : ' days');

      wf.costVal.textContent = fmtUSD(priceTier);
      wf.costMeta.textContent = costSharePct.toFixed(1) + '% of the illustrative Year-1 value';

      wf.rec90Val.textContent = fmtUSD(recovery90d);
      wf.rec90Meta.textContent = q1Mult.toFixed(1) + 'x ticket in 90d';

      wf.annualVal.textContent = fmtUSD(annualRecovery);
      wf.annualMeta.textContent = fmtSignedUSD(netYear1) + ' net Year 1';

      wf.footnote.textContent =
        'Illustrative only. Assumes 70% capture of ' +
        fmtUSD(annualWaste) +
        ' annual cost, against the ' +
        fmtUSD(priceTier) +
        ' price. Round assumptions ($100 per hour, 15% of spend, $200 per seat); not anyone\'s data, not a forecast.';

      var maxScale = Math.max(annualRecovery, recovery90d, priceTier, 1);
      var costScale = clampNum(priceTier / maxScale, 0.028, 1);
      var rec90Scale = clampNum(recovery90d / maxScale, 0.04, 1);
      var annualScale = clampNum(annualRecovery / maxScale, 0.06, 1);

      var bars = [
        { el: wf.costBar, scale: costScale },
        { el: wf.rec90Bar, scale: rec90Scale },
        { el: wf.annualBar, scale: annualScale }
      ];

      if (animate && hasGsap() && !isReducedMotion()) {
        bars.forEach(function (item, idx) {
          window.gsap.to(item.el, {
            scaleX: item.scale,
            duration: 0.44,
            delay: idx * 0.04,
            ease: 'power3.out',
            overwrite: 'auto'
          });
        });
      } else {
        bars.forEach(function (item) {
          item.el.style.transform = 'scaleX(' + item.scale.toFixed(4) + ')';
        });
      }
    }

    /* -----------------------------------------------------------------------
     * E. Micro-Interactions: Cursor Sheen, Slider Pills, Signal Flow, Emerald Pulse, Findings
     * ----------------------------------------------------------------------- */
    var sheenState = { rafId: null, latestEvent: null };
    var findingsObserver = null;

    function initMagneticSheen() {
      document.addEventListener(
        'pointermove',
        function (e) {
          if (e.pointerType === 'touch' || isReducedMotion() || document.hidden) return;
          sheenState.latestEvent = e;
          if (sheenState.rafId !== null) return;
          sheenState.rafId = window.requestAnimationFrame(function () {
            sheenState.rafId = null;
            var ev = sheenState.latestEvent;
            if (!ev || !ev.target || typeof ev.target.closest !== 'function') return;
            var card = ev.target.closest('.sheen-card');
            if (!card) return;
            var rect = card.getBoundingClientRect();
            if (!rect || rect.width <= 0 || rect.height <= 0) return;
            var x = clampNum(ev.clientX - rect.left, 0, rect.width);
            var y = clampNum(ev.clientY - rect.top, 0, rect.height);
            card.style.setProperty('--mx', x.toFixed(1) + 'px');
            card.style.setProperty('--my', y.toFixed(1) + 'px');
          });
        },
        { passive: true }
      );
    }

    function initSliderDragPills() {
      var draggingSliders = new Set();

      function setDragging(slider, active) {
        if (!slider) return;
        var metric = slider.getAttribute('data-metric');
        var wrap = slider.closest ? slider.closest('.slider-track-wrap') : null;
        var pill = metric
          ? document.querySelector('[data-metric-pill="' + metric + '"]')
          : null;
        if (active) {
          draggingSliders.add(slider);
          slider.classList.add('is-dragging');
          if (wrap) wrap.classList.add('is-dragging');
          if (pill) pill.classList.add('is-dragging');
        } else {
          draggingSliders.delete(slider);
          slider.classList.remove('is-dragging');
          if (wrap) wrap.classList.remove('is-dragging');
          if (pill) pill.classList.remove('is-dragging');
        }
      }

      var inputs = document.querySelectorAll('#diagnostic-inputs input[type="range"][data-metric]');
      inputs.forEach(function (slider) {
        slider.addEventListener('pointerdown', function () {
          setDragging(slider, true);
        });
        slider.addEventListener('focus', function () {
          setDragging(slider, true);
        });
        slider.addEventListener('blur', function () {
          setDragging(slider, false);
        });
      });

      function releaseAll() {
        draggingSliders.forEach(function (s) {
          setDragging(s, false);
        });
      }
      window.addEventListener('pointerup', releaseAll, { passive: true });
      window.addEventListener('pointercancel', releaseAll, { passive: true });
    }

    function syncSliderPills() {
      var metrics = env.getMetrics();
      var formatters = {
        seats: function (v) {
          return fmtNum(v);
        },
        monthlySpend: function (v) {
          return fmtUSD(v);
        },
        manualHours: function (v) {
          return fmtNum(v) + ' hrs/mo';
        },
        riskExposure: function (v) {
          return Math.round(v) + ' / 100';
        }
      };

      Object.keys(formatters).forEach(function (key) {
        var val = metrics[key];
        var formatted = formatters[key](val);
        var slider = document.querySelector(
          '#diagnostic-inputs input[type="range"][data-metric="' + key + '"]'
        );
        var pctStr = '50.0%';
        if (slider) {
          var min = Number(slider.min) || 0;
          var max = Number(slider.max) || 100;
          var pct = max > min ? clampNum(((val - min) / (max - min)) * 100, 0, 100) : 0;
          pctStr = pct.toFixed(1) + '%';
          slider.style.setProperty('--slider-pct', pctStr);
          slider.style.setProperty('--range-progress', pctStr);
          var wrap = slider.closest ? slider.closest('.slider-track-wrap') : null;
          if (wrap) {
            wrap.style.setProperty('--slider-pct', pctStr);
          }
        }
        document.querySelectorAll('[data-metric-pill="' + key + '"]').forEach(function (pill) {
          pill.textContent = formatted;
          pill.style.setProperty('--slider-pct', pctStr);
        });
      });
    }

    function syncSignalFlowVelocity() {
      var metrics = env.getMetrics();
      var risk = clampNum(metrics.riskExposure, 10, 100);
      // Higher risk -> faster signal pulse: 3.00s at risk 10 down to 0.90s at risk 100
      var norm = (risk - 10) / 90;
      var durationStr = (3.0 - norm * 2.1).toFixed(2) + 's';
      var sigSvg = document.getElementById('signal-flow-svg');
      if (sigSvg) {
        sigSvg.style.setProperty('--signal-duration', durationStr);
      }
      document.documentElement.style.setProperty('--signal-duration', durationStr);
    }

    function syncFastPaybackRing() {
      var calc = env.getCalculated();
      var card = document.getElementById('kpi-payback-card');
      if (!card) {
        var valEl = document.getElementById('kpi-payback-days');
        card = valEl && valEl.closest ? valEl.closest('.kpi-card') : null;
      }
      if (!card) return;
      var isFast = Number(calc.paybackDays) > 0 && Number(calc.paybackDays) < 30;
      card.classList.toggle('is-fast-payback', isFast);
    }

    function runChoreographedEntrance() {
      if (isReducedMotion() || !hasGsap() || typeof window.gsap.fromTo !== 'function') {
        return;
      }
      var targets = [];
      var selectors = [
        '.hero .container',
        '.inputs-card',
        '.kpi-card',
        '.viz-card',
        '#buyout-banner'
      ];
      selectors.forEach(function (sel) {
        document.querySelectorAll(sel).forEach(function (el) {
          targets.push(el);
        });
      });
      if (targets.length === 0) return;

      // Guarantee total entrance completes strictly under 900ms
      var duration = 0.46;
      var maxStaggerTotal = 0.36;
      var stagger = targets.length > 1 ? Math.min(0.055, maxStaggerTotal / (targets.length - 1)) : 0;

      window.gsap.fromTo(
        targets,
        { y: 24, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: duration,
          stagger: stagger,
          ease: 'power3.out',
          overwrite: 'auto',
          clearProps: 'transform,opacity'
        }
      );
    }

    function revealFindingCard(card, delaySec) {
      if (!card || card.getAttribute('data-revealed') === 'true') return;
      card.setAttribute('data-revealed', 'true');
      var bar = card.querySelector('.finding-severity-bar');

      if (isReducedMotion() || !hasGsap() || typeof window.gsap.fromTo !== 'function') {
        card.style.opacity = '1';
        card.style.transform = 'none';
        if (bar) {
          bar.style.transform = 'scaleX(1)';
        }
        return;
      }

      window.gsap.fromTo(
        card,
        { y: 18, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.42,
          delay: delaySec || 0,
          ease: 'power3.out',
          overwrite: 'auto',
          clearProps: 'transform,opacity'
        }
      );

      if (bar) {
        bar.style.transition = 'none';
        window.gsap.fromTo(
          bar,
          { scaleX: 0 },
          {
            scaleX: 1,
            duration: 0.56,
            delay: (delaySec || 0) + 0.08,
            ease: 'power3.out',
            overwrite: 'auto'
          }
        );
      }
    }

    function observeFindings(container) {
      if (!container) return;
      if (findingsObserver) {
        findingsObserver.disconnect();
        findingsObserver = null;
      }
      var cards = container.querySelectorAll('.finding-card');
      if (cards.length === 0) return;

      // Always keep executive findings cards visible (never trap at opacity: 0)
      cards.forEach(function (card) {
        card.style.opacity = '1';
      });

      if (isReducedMotion() || typeof window.IntersectionObserver !== 'function') {
        cards.forEach(function (card) {
          revealFindingCard(card, 0);
        });
        return;
      }

      findingsObserver = new window.IntersectionObserver(
        function (entries) {
          var batchIdx = 0;
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              revealFindingCard(entry.target, batchIdx * 0.06);
              batchIdx += 1;
              if (findingsObserver) findingsObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08 }
      );

      cards.forEach(function (card) {
        var bar = card.querySelector('.finding-severity-bar');
        if (bar) {
          bar.style.transform = 'scaleX(1)';
        }
        findingsObserver.observe(card);
      });
    }

    function renderFindingCards(container, findings) {
      if (!container) return;
      clearEl(container);
      if (!Array.isArray(findings)) return;

      findings.forEach(function (item) {
        var card = document.createElement('article');
        card.className = 'finding-card sheen-card';

        var sevClass =
          item.severity === 'High'
            ? 'severity-high'
            : item.severity === 'Quick Win'
              ? 'severity-quick-win'
              : 'severity-medium';

        var badge = document.createElement('span');
        badge.className = 'finding-badge ' + sevClass;
        badge.textContent = String(item.severity || 'Medium');

        var title = document.createElement('h3');
        title.className = 'finding-title';
        title.textContent = String(item.title || '');

        var impact = document.createElement('p');
        impact.className = 'finding-impact';
        impact.textContent = String(item.impact || '');

        // Animated severity indicator track + bar (strictly DOM-built, zero innerHTML)
        var track = document.createElement('div');
        track.className = 'finding-severity-track';
        track.setAttribute('aria-hidden', 'true');

        var bar = document.createElement('div');
        bar.className = 'finding-severity-bar ' + sevClass;
        bar.style.transformOrigin = 'left center';
        bar.style.transform = 'scaleX(1)';

        track.appendChild(bar);
        card.appendChild(badge);
        card.appendChild(title);
        card.appendChild(impact);
        card.appendChild(track);
        container.appendChild(card);
      });

      observeFindings(container);
    }

    return {
      init: function () {
        initBackdropController();
        initMagneticSheen();
        initSliderDragPills();
        mountTrajectory();
        mountRiskGauge();
        mountRoiWaterfall();
        runChoreographedEntrance();
      },
      updateAll: function (animate) {
        syncSliderPills();
        syncSignalFlowVelocity();
        syncFastPaybackRing();
        updateTrajectory(animate);
        updateRiskGauge(animate);
        updateRoiWaterfall(animate);
      },
      onAccentChange: function (hex) {
        bgState.accentRgb = hexToRgb(hex);
        if (bgState.mode === 'procedural' && bgState.ctx) {
          drawProceduralStudioFrame((performance.now() - bgState.startTime) / 1000);
        }
      },
      renderFindingCards: renderFindingCards,
      observeFindings: observeFindings
    };
  }

  /* =========================================================================
   * 1. Sanitization, Encoding & Formatting Utilities
   * ========================================================================= */

  function sanitizeHexColor(value) {
    if (typeof value !== 'string') return DEFAULT_ACCENT;
    const trimmed = value.trim();
    return HEX_COLOR_RE.test(trimmed) ? trimmed : DEFAULT_ACCENT;
  }

  function sanitizeString(value, maxLen, fallback) {
    if (typeof value !== 'string') return fallback;
    const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned) return fallback;
    return cleaned.slice(0, maxLen);
  }

  function sanitizeSlug(value, fallback) {
    const raw = typeof value === 'string' ? value : '';
    const normalized = raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    return normalized || fallback || 'custom-target';
  }

  function clampNumber(value, min, max, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, Math.round(num)));
  }

  function sanitizeStripeUrl(value) {
    if (typeof value !== 'string') return DEFAULT_STRIPE_PLACEHOLDER;
    const trimmed = value.trim();
    if (!trimmed || trimmed === DEFAULT_STRIPE_PLACEHOLDER) {
      return DEFAULT_STRIPE_PLACEHOLDER;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch (_) {
      // Invalid URL falls back safely to placeholder
    }
    return DEFAULT_STRIPE_PLACEHOLDER;
  }

  function sanitizeSeverity(value) {
    if (typeof value !== 'string') return 'Medium';
    const normalized = value.trim().toLowerCase();
    if (normalized === 'note') return 'Note';
    if (normalized === 'high') return 'High';
    if (normalized === 'quick win' || normalized === 'quick-win') return 'Quick Win';
    return 'Medium';
  }

  function buildDefaultFindings(company, vertical) {
    return [
      {
        severity: 'Note',
        title: 'This page is a template',
        impact: 'The starting numbers are round placeholders, not anyone\'s data. Change them to yours. Not legal advice.'
      }
    ];
  }

  function sanitizeFindings(rawFindings, company, vertical) {
    if (!Array.isArray(rawFindings) || rawFindings.length === 0) {
      return buildDefaultFindings(company, vertical);
    }
    const clean = [];
    for (let i = 0; i < Math.min(rawFindings.length, 6); i++) {
      const item = rawFindings[i];
      if (!item || typeof item !== 'object') continue;
      const title = sanitizeString(item.title, 140, '');
      const impact = sanitizeString(item.impact, 280, '');
      if (!title || !impact) continue;
      clean.push({
        severity: sanitizeSeverity(item.severity),
        title: title,
        impact: impact
      });
    }
    return clean.length > 0 ? clean : buildDefaultFindings(company, vertical);
  }

  function sanitizeTarget(raw, options) {
    const opts = options || {};
    const src = raw && typeof raw === 'object' ? raw : {};
    const company = sanitizeString(src.company, 100, 'Enterprise B2B Platform');
    const vertical = sanitizeString(src.vertical, 90, '2027 Compliance & Pipeline Readiness');
    const accent = sanitizeHexColor(src.accent);
    const priceTier = clampNumber(
      src.priceTier,
      METRIC_BOUNDS.priceTier.min,
      METRIC_BOUNDS.priceTier.max,
      METRIC_BOUNDS.priceTier.fallback
    );
    const headline = sanitizeString(
      src.headline,
      140,
      vertical + ' Executive Diagnostic Workbench'
    );
    const subhead = sanitizeString(
      src.subhead,
      280,
      'Interactive zero-backend readiness and ROI calculator engineered for ' + company + '.'
    );

    const rawDefaults = src.defaults && typeof src.defaults === 'object' ? src.defaults : {};
    const defaults = {
      seats: clampNumber(
        rawDefaults.seats,
        METRIC_BOUNDS.seats.min,
        METRIC_BOUNDS.seats.max,
        METRIC_BOUNDS.seats.fallback
      ),
      monthlySpend: clampNumber(
        rawDefaults.monthlySpend,
        METRIC_BOUNDS.monthlySpend.min,
        METRIC_BOUNDS.monthlySpend.max,
        METRIC_BOUNDS.monthlySpend.fallback
      ),
      manualHours: clampNumber(
        rawDefaults.manualHours,
        METRIC_BOUNDS.manualHours.min,
        METRIC_BOUNDS.manualHours.max,
        METRIC_BOUNDS.manualHours.fallback
      ),
      riskExposure: clampNumber(
        rawDefaults.riskExposure,
        METRIC_BOUNDS.riskExposure.min,
        METRIC_BOUNDS.riskExposure.max,
        METRIC_BOUNDS.riskExposure.fallback
      )
    };

    const slug = sanitizeSlug(src.slug || company, opts.fallbackSlug || 'target');
    const stripePaymentLink = sanitizeStripeUrl(
      src.stripePaymentLink || state.config.stripePaymentLink
    );

    return {
      slug: slug,
      company: company,
      vertical: vertical,
      accent: accent,
      priceTier: priceTier,
      headline: headline,
      subhead: subhead,
      defaults: defaults,
      findings: sanitizeFindings(src.findings, company, vertical),
      stripePaymentLink: stripePaymentLink,
      isCustom: Boolean(opts.isCustom || src.isCustom)
    };
  }

  function formatUSD(amount) {
    const safe = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : 0;
    return '$' + safe.toLocaleString('en-US');
  }

  function formatNumber(val) {
    const safe = Number.isFinite(Number(val)) ? Math.round(Number(val)) : 0;
    return safe.toLocaleString('en-US');
  }

  function clearElement(el) {
    if (!el) return;
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function encodeBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function decodeBase64Url(encoded) {
    if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length > MAX_CFG_HASH_LENGTH) {
      return null;
    }
    let normalized = encoded.trim();
    try {
      normalized = decodeURIComponent(normalized);
    } catch (_) {
      // Keep raw string if not URI-encoded
    }
    normalized = normalized.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    const pad = normalized.length % 4;
    if (pad === 1) return null;
    if (pad > 0) {
      normalized += '='.repeat(4 - pad);
    }
    try {
      const binary = atob(normalized);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder().decode(bytes);
    } catch (_) {
      return null;
    }
  }

  function parseCfgFromHash() {
    const hash = window.location.hash || '';
    if (!hash || hash.length > MAX_CFG_HASH_LENGTH + 10) return null;
    const match = hash.match(/^#(?:.*&)?cfg=([^&]+)/);
    if (!match || !match[1]) return null;
    const decoded = decodeBase64Url(match[1]);
    if (!decoded) return null;
    try {
      const parsed = JSON.parse(decoded);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return null;
      }
      return sanitizeTarget(parsed, { isCustom: true, fallbackSlug: 'custom-preview' });
    } catch (_) {
      return null;
    }
  }

  function escapeHtmlText(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeJsonForScript(obj) {
    return JSON.stringify(obj)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  }

  function prefersReducedMotion() {
    return (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  /* =========================================================================
   * 2. Toast & Clipboard Helpers
   * ========================================================================= */

  function showToast(message) {
    if (!dom.toast) return;
    dom.toast.textContent = sanitizeString(message, 160, 'Done');
    dom.toast.hidden = false;
    dom.toast.setAttribute('data-visible', 'true');
    if (state.toastTimerId) {
      clearTimeout(state.toastTimerId);
    }
    state.toastTimerId = setTimeout(function () {
      if (!dom.toast) return;
      dom.toast.setAttribute('data-visible', 'false');
      dom.toast.hidden = true;
    }, 3200);
  }

  async function copyToClipboard(text, successLabel) {
    const payload = typeof text === 'string' ? text : '';
    if (!payload) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(payload);
        showToast(successLabel || 'Copied to clipboard');
        return true;
      }
    } catch (_) {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = payload;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) {
        showToast(successLabel || 'Copied to clipboard');
        return true;
      }
    } catch (_) {
      // Clipboard blocked
    }
    showToast('Copy unavailable — select and copy text manually.');
    return false;
  }

  /* =========================================================================
   * 3. Deterministic Executive ROI & Risk Math + GSAP Tweening
   * ========================================================================= */

  function computeMetrics(sliders, target) {
    const seats = clampNumber(
      sliders.seats,
      METRIC_BOUNDS.seats.min,
      METRIC_BOUNDS.seats.max,
      METRIC_BOUNDS.seats.fallback
    );
    const monthlySpend = clampNumber(
      sliders.monthlySpend,
      METRIC_BOUNDS.monthlySpend.min,
      METRIC_BOUNDS.monthlySpend.max,
      METRIC_BOUNDS.monthlySpend.fallback
    );
    const manualHours = clampNumber(
      sliders.manualHours,
      METRIC_BOUNDS.manualHours.min,
      METRIC_BOUNDS.manualHours.max,
      METRIC_BOUNDS.manualHours.fallback
    );
    const riskExposure = clampNumber(
      sliders.riskExposure,
      METRIC_BOUNDS.riskExposure.min,
      METRIC_BOUNDS.riskExposure.max,
      METRIC_BOUNDS.riskExposure.fallback
    );
    const priceTier = target
      ? clampNumber(
          target.priceTier,
          METRIC_BOUNDS.priceTier.min,
          METRIC_BOUNDS.priceTier.max,
          METRIC_BOUNDS.priceTier.fallback
        )
      : METRIC_BOUNDS.priceTier.fallback;

    // 1. Illustrative annual spend waste: 15% of annual spend (round assumption, not data)
    const spendWasteRate = 0.15; // round illustrative assumption
    const spendWasteAnnual = monthlySpend * 12 * spendWasteRate;

    // 2. Illustrative manual labor cost at a round $100 per hour (assumption, not data)
    const manualLaborAnnual = manualHours * 100 * 12;

    // 3. Illustrative per-seat cost: a round $200 per seat per year (assumption, not data)
    const seatFrictionAnnual = seats * 200;

    const annualWaste = Math.round(spendWasteAnnual + manualLaborAnnual + seatFrictionAnnual);

    // 90-day recoverable value (70% assumed capture of a quarter of the annual cost; round assumption)
    const recovery90d = Math.round((annualWaste / 4) * 0.7);

    // Projected payback period (days) vs deployment priceTier
    const dailyRecovery = Math.max(1, recovery90d / 90);
    const paybackDays = Math.max(3, Math.min(365, Math.round(priceTier / dailyRecovery)));

    // Exposure setting: echoes the slider (studio 2026-12-13: the old composite score was invented)
    const riskScore = Math.round(riskExposure);

    return {
      annualWaste: annualWaste,
      recovery90d: recovery90d,
      paybackDays: paybackDays,
      riskScore: riskScore
    };
  }

  function renderKpiValues(values) {
    if (dom.kpiAnnualWaste) {
      dom.kpiAnnualWaste.textContent = formatUSD(values.annualWaste);
    }
    if (dom.kpi90dRecovery) {
      dom.kpi90dRecovery.textContent = formatUSD(values.recovery90d);
    }
    if (dom.kpiPaybackDays) {
      const days = Math.max(1, Math.round(values.paybackDays));
      dom.kpiPaybackDays.textContent = days + (days === 1 ? ' Day' : ' Days');
    }
    if (dom.kpiRiskScore) {
      dom.kpiRiskScore.textContent = Math.round(values.riskScore) + ' / 100';
    }
  }

  function updateSliderReadouts() {
    const metrics = state.activeMetrics;
    const formatters = {
      seats: function (v) {
        return formatNumber(v);
      },
      monthlySpend: function (v) {
        return formatUSD(v);
      },
      manualHours: function (v) {
        return formatNumber(v) + ' hrs/mo';
      },
      riskExposure: function (v) {
        return Math.round(v) + ' / 100';
      }
    };

    Object.keys(formatters).forEach(function (key) {
      const val = metrics[key];
      const formatted = formatters[key](val);
      const displayNodes = document.querySelectorAll('[data-metric-display="' + key + '"]');
      displayNodes.forEach(function (node) {
        node.textContent = formatted;
      });
      const slider = dom.sliders[key];
      let pctStr = '50.0%';
      if (slider) {
        const min = Number(slider.min) || 0;
        const max = Number(slider.max) || 100;
        const pct = max > min ? Math.min(100, Math.max(0, ((val - min) / (max - min)) * 100)) : 0;
        pctStr = pct.toFixed(1) + '%';
        slider.style.setProperty('--range-progress', pctStr);
        slider.style.setProperty('--slider-pct', pctStr);
        slider.style.background =
          'linear-gradient(to right, var(--brand-accent) 0%, var(--brand-accent) ' +
          pctStr +
          ', #E5E7EB ' +
          pctStr +
          ', #E5E7EB 100%)';
        const wrap = slider.closest ? slider.closest('.slider-track-wrap') : null;
        if (wrap) {
          wrap.style.setProperty('--slider-pct', pctStr);
        }
      }
      document.querySelectorAll('[data-metric-pill="' + key + '"]').forEach(function (pill) {
        pill.textContent = formatted;
        pill.style.setProperty('--slider-pct', pctStr);
      });
    });
  }

  function getCompanyMonogram(company) {
    if (typeof company !== 'string' || !company.trim()) return 'TB';
    const parts = company.split('—');
    const source = (parts.length > 1 ? parts[1] : parts[0]).trim();
    const words = source.replace(/[^A-Za-z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return (words[0][0] + words[1][0]).toUpperCase();
    }
    if (words.length === 1 && words[0].length >= 2) {
      return words[0].slice(0, 2).toUpperCase();
    }
    return 'TB';
  }

  function recalculateAndRenderKpis(animate) {
    const next = computeMetrics(state.activeMetrics, state.activeTarget);
    state.latestCalculated = next;

    const canTween =
      animate !== false &&
      !prefersReducedMotion() &&
      typeof window.gsap === 'object' &&
      window.gsap !== null &&
      typeof window.gsap.to === 'function';

    if (canTween) {
      window.gsap.to(state.kpiDisplay, {
        annualWaste: next.annualWaste,
        recovery90d: next.recovery90d,
        paybackDays: next.paybackDays,
        riskScore: next.riskScore,
        duration: 0.36,
        ease: 'power2.out',
        overwrite: 'auto',
        onUpdate: function () {
          renderKpiValues(state.kpiDisplay);
        },
        onComplete: function () {
          renderKpiValues(next);
        }
      });
    } else {
      state.kpiDisplay.annualWaste = next.annualWaste;
      state.kpiDisplay.recovery90d = next.recovery90d;
      state.kpiDisplay.paybackDays = next.paybackDays;
      state.kpiDisplay.riskScore = next.riskScore;
      renderKpiValues(next);
    }

    if (state.visuals) {
      state.visuals.updateAll(animate !== false);
    }

  }

  /* =========================================================================
   * 4. Target Hydration & Safe DOM Rendering
   * ========================================================================= */

  function renderFindings(findings) {
    if (!dom.findingsList) return;
    if (state.visuals) {
      state.visuals.renderFindingCards(dom.findingsList, findings);
      return;
    }
    clearElement(dom.findingsList);
    findings.forEach(function (item) {
      const card = document.createElement('article');
      card.className = 'finding-card sheen-card';

      const badge = document.createElement('span');
      const sevClass =
        item.severity === 'High'
          ? 'severity-high'
          : item.severity === 'Quick Win'
            ? 'severity-quick-win'
            : 'severity-medium';
      badge.className = 'finding-badge ' + sevClass;
      badge.textContent = item.severity;

      const title = document.createElement('h3');
      title.className = 'finding-title';
      title.textContent = item.title;

      const impact = document.createElement('p');
      impact.className = 'finding-impact';
      impact.textContent = item.impact;

      const track = document.createElement('div');
      track.className = 'finding-severity-track';
      track.setAttribute('aria-hidden', 'true');
      const bar = document.createElement('div');
      bar.className = 'finding-severity-bar ' + sevClass;
      const scale = item.severity === 'High' ? 0.92 : item.severity === 'Quick Win' ? 0.38 : 0.64;
      bar.style.transformOrigin = 'left center';
      bar.style.transform = 'scaleX(' + scale + ')';
      track.appendChild(bar);

      card.appendChild(badge);
      card.appendChild(title);
      card.appendChild(impact);
      card.appendChild(track);
      dom.findingsList.appendChild(card);
    });
  }

  function applyTarget(target, options) {
    const opts = options || {};
    const safeTarget = sanitizeTarget(target, { isCustom: target && target.isCustom });
    state.activeTarget = safeTarget;

    // 1. Dynamic brand accent (strictly regex-validated hex)
    document.documentElement.style.setProperty('--brand-accent', safeTarget.accent);
    if (state.visuals) {
      state.visuals.onAccentChange(safeTarget.accent);
    }

    // 2. Page title
    document.title = safeTarget.company + ' — ' + safeTarget.headline;

    // 3. Brand Hero & Monogram
    if (dom.brandBadge) dom.brandBadge.textContent = safeTarget.vertical;
    if (dom.brandName) dom.brandName.textContent = safeTarget.company;
    if (dom.brandHeadline) dom.brandHeadline.textContent = safeTarget.headline;
    if (dom.brandSubhead) dom.brandSubhead.textContent = safeTarget.subhead;
    const brandMark = document.querySelector('.brand-mark');
    if (brandMark) brandMark.textContent = getCompanyMonogram(safeTarget.company);

    // 4. Sliders
    state.activeMetrics = {
      seats: safeTarget.defaults.seats,
      monthlySpend: safeTarget.defaults.monthlySpend,
      manualHours: safeTarget.defaults.manualHours,
      riskExposure: safeTarget.defaults.riskExposure
    };

    Object.keys(state.activeMetrics).forEach(function (metric) {
      const slider = dom.sliders[metric];
      if (slider) {
        slider.value = String(state.activeMetrics[metric]);
      }
    });
    updateSliderReadouts();

    // 5. Findings (strict createElement + textContent + IntersectionObserver reveal)
    renderFindings(safeTarget.findings);

    // 6. Price tier (studio 2026-12-13: buyout and wire fields removed)
    const priceTierFormatted = formatUSD(safeTarget.priceTier);
    document.querySelectorAll('[data-price-tier]').forEach(function (el) {
      el.textContent = priceTierFormatted;
    });

    if (dom.btnStripeLock) {
      const safeStripe = sanitizeStripeUrl(
        safeTarget.stripePaymentLink || state.config.stripePaymentLink
      );
      dom.btnStripeLock.setAttribute('href', safeStripe);
      dom.btnStripeLock.setAttribute(
        'data-stripe-configured',
        safeStripe === DEFAULT_STRIPE_PLACEHOLDER ? 'false' : 'true'
      );
    }

    // 7. Recalculate KPIs + Reactive Charts
    recalculateAndRenderKpis(opts.animate !== false);
  }

  /* =========================================================================
   * 5. Target list (in memory, one target per page). studio 2026-12-13: the Founder War-Room, CRM pipeline,
   * close tracker, countdown clock, outreach-email and IP-agreement generators, wire modal and white-label ZIP export were removed (crit W-0058).
   * ========================================================================= */
  function hydratePipeline(builtInTargets) {
    const merged = [];
    builtInTargets.forEach(function (rawTarget, idx) {
      const clean = sanitizeTarget(rawTarget, { isCustom: false, fallbackSlug: 'target-' + (idx + 1) });
      state.builtInSlugs.add(clean.slug);
      merged.push({ slug: clean.slug, isCustom: false, profile: clean });
    });
    state.pipeline = merged;
  }

  function findRecordBySlug(slug) {
    if (!slug) return null;
    for (let i = 0; i < state.pipeline.length; i++) {
      if (state.pipeline[i].slug === slug) return state.pipeline[i];
    }
    return null;
  }

  /* =========================================================================
   * 10. Data Loading, DOM Binding & Bootstrap
   * ========================================================================= */

  async function loadConfigData() {
    if (typeof window.fetch === 'function') {
      try {
        // studio 2026-12-13: one JSON per target (./t/<slug>.json); no combined list is published.
        // Pages may answer a missing file with index.html (200), so parse defensively and fall back to _default.
        const qSlug = sanitizeSlug(new URLSearchParams(window.location.search).get('t') || '', '');
        const tryJson = async function (url) {
          try {
            const res = await window.fetch(url, { cache: 'no-store' });
            if (!res.ok) return null;
            return await res.json();
          } catch (_) {
            return null;
          }
        };
        let data = qSlug ? await tryJson('./t/' + encodeURIComponent(qSlug) + '.json') : null;
        if (!data || !Array.isArray(data.targets)) data = await tryJson('./t/_default.json');
        {
          if (
            data &&
            typeof data === 'object' &&
            Array.isArray(data.targets) &&
            data.targets.length > 0
          ) {
            return {
              deadlineIso: sanitizeString(data.deadlineIso, 40, DEFAULT_DEADLINE_ISO),
              stripePaymentLink: sanitizeStripeUrl(data.stripePaymentLink),
              targets: data.targets
            };
          }
        }
      } catch (_) {
        // File protocol or network failure falls back smoothly
      }
    }
    return FALLBACK_CONFIG;
  }

  function resolveInitialTarget() {
    // Priority 1: Stateless #cfg=<base64-or-base64url-json>
    const hashTarget = parseCfgFromHash();
    if (hashTarget) {
      return hashTarget;
    }

    // Priority 2: ?t=<slug> query param
    const params = new URLSearchParams(window.location.search);
    const requestedSlug = params.get('t');
    if (requestedSlug) {
      const cleanSlug = sanitizeSlug(requestedSlug, '');
      const match = findRecordBySlug(cleanSlug);
      if (match) return match.profile;
    }

    // Priority 3: First target in pipeline / targets.json
    if (state.pipeline.length > 0) {
      return state.pipeline[0].profile;
    }
    return sanitizeTarget(FALLBACK_CONFIG.targets[0], { isCustom: false });
  }

  function cacheDom() {
    dom.brandBadge = document.getElementById('brand-badge');
    dom.brandName = document.getElementById('brand-name');
    dom.brandHeadline = document.getElementById('brand-headline');
    dom.brandSubhead = document.getElementById('brand-subhead');

    dom.diagnosticInputs = document.getElementById('diagnostic-inputs');
    dom.sliders = {
      seats: document.querySelector('#diagnostic-inputs input[type="range"][data-metric="seats"]'),
      monthlySpend: document.querySelector(
        '#diagnostic-inputs input[type="range"][data-metric="monthlySpend"]'
      ),
      manualHours: document.querySelector(
        '#diagnostic-inputs input[type="range"][data-metric="manualHours"]'
      ),
      riskExposure: document.querySelector(
        '#diagnostic-inputs input[type="range"][data-metric="riskExposure"]'
      )
    };

    dom.kpiAnnualWaste = document.getElementById('kpi-annual-waste');
    dom.kpi90dRecovery = document.getElementById('kpi-90d-recovery');
    dom.kpiPaybackDays = document.getElementById('kpi-payback-days');
    dom.kpiRiskScore = document.getElementById('kpi-risk-score');

    dom.findingsList = document.getElementById('findings-list');

    dom.buyoutBanner = document.getElementById('buyout-banner');
    dom.btnStripeLock = document.getElementById('btn-stripe-lock');

    dom.toast = document.getElementById('toast');
  }

  function bindEvents() {
    // 1. Diagnostic sliders
    Object.keys(dom.sliders).forEach(function (metric) {
      const slider = dom.sliders[metric];
      if (!slider) return;
      slider.addEventListener('input', function () {
        const bounds = METRIC_BOUNDS[metric];
        state.activeMetrics[metric] = clampNumber(
          slider.value,
          bounds.min,
          bounds.max,
          bounds.fallback
        );
        updateSliderReadouts();
        recalculateAndRenderKpis(true);
      });
    });

    // 2. Stripe CTA (prevent broken placeholder navigation, allow real https:// links)
    if (dom.btnStripeLock) {
      dom.btnStripeLock.addEventListener('click', function (event) {
        const currentHref = dom.btnStripeLock.getAttribute('href') || '';
        if (currentHref === DEFAULT_STRIPE_PLACEHOLDER) {
          event.preventDefault();
          showToast('The payment link is not set up yet.');
        }
      });
    }

    // 10. Dynamic #cfg= hash changes
    window.addEventListener('hashchange', function () {
      const cfgTarget = parseCfgFromHash();
      if (cfgTarget) {
        applyTarget(cfgTarget, { animate: true });
        showToast('Loaded stateless #cfg preview');
      }
    });
  }

  async function init() {
    cacheDom();

    // Initialize DemoLab Visual Engine (backdrop, parallax, sheen, 3 SVG charts, entrance)
    state.visuals = createDemoLabVisuals({
      getAccent: function () {
        return state.activeTarget ? state.activeTarget.accent : DEFAULT_ACCENT;
      },
      getTarget: function () {
        return state.activeTarget;
      },
      getMetrics: function () {
        return state.activeMetrics;
      },
      getCalculated: function () {
        return state.latestCalculated;
      }
    });
    state.visuals.init();

    // Load ./t/<slug>.json (or embedded fallback)
    const loadedConfig = await loadConfigData();
    state.config = {
      deadlineIso: loadedConfig.deadlineIso || DEFAULT_DEADLINE_ISO,
      stripePaymentLink: sanitizeStripeUrl(loadedConfig.stripePaymentLink)
    };
    hydratePipeline(loadedConfig.targets);

    // Bind UI events
    bindEvents();

    // Hydrate initial target (?t= / #cfg= / first target)
    const initialTarget = resolveInitialTarget();
    applyTarget(initialTarget, { animate: false });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
