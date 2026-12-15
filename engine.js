(function () {
  'use strict';

  /* =========================================================================
   * TrojanBlitz Core Engine + DemoLab Reactive Visual Runtime
   * Pure Vanilla ES6+, Zero Build Dependencies, Strictly XSS-Safe
   * ========================================================================= */

  const STORAGE_KEY = 'trojanblitz_pipeline_v1';
  const DEFAULT_DEADLINE_ISO = '2026-12-15T23:30:00Z';
  const DEFAULT_REVENUE_GOAL = 47000;
  const DEFAULT_ACCENT = '#635BFF';
  const DEFAULT_STRIPE_PLACEHOLDER = 'REPLACE_WITH_STRIPE_PAYMENT_LINK';
  const ALLOWED_STRIPE_HOSTS = new Set(['buy.stripe.com', 'checkout.stripe.com']);
  const DEFAULT_WIRE_CONFIG = {
    beneficiary: 'TrojanBlitz Studio — IP Settlement Desk',
    bank: 'Mercury / Column N.A. (San Francisco, CA)',
    routing: '',
    account: '',
    settlementEmail: ''
  };
  const HEX_COLOR_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;
  const ALLOWED_STATUSES = ['Queued', 'Built', 'Sent', 'Call', 'Closed'];
  const MAX_CFG_HASH_LENGTH = 16384;

  const METRIC_BOUNDS = {
    seats: { min: 10, max: 2000, fallback: 180 },
    monthlySpend: { min: 5000, max: 500000, fallback: 55000 },
    manualHours: { min: 10, max: 1000, fallback: 160 },
    riskExposure: { min: 10, max: 100, fallback: 88 },
    priceTier: { min: 1000, max: 250000, fallback: 15000 },
    buyoutPrice: { min: 1000, max: 500000, fallback: 47000 }
  };

  /* Embedded fallback profile if ./targets.json is unreachable (e.g., file://) */
  const FALLBACK_CONFIG = {
    deadlineIso: DEFAULT_DEADLINE_ISO,
    revenueGoal: DEFAULT_REVENUE_GOAL,
    stripePaymentLink: DEFAULT_STRIPE_PLACEHOLDER,
    wireConfig: Object.assign({}, DEFAULT_WIRE_CONFIG),
    targets: [
      {
        slug: 'admt-hr-screening',
        company: 'Archetype 01 — AI Recruiting & Talent Screening SaaS',
        vertical: 'CA CCPA ADMT & Colorado AI Act (Jan 1, 2027)',
        accent: '#4F46E5',
        priceTier: 15000,
        buyoutPrice: 47000,
        headline: 'Jan 1 ADMT Notice & Adverse-Decision Compliance Bench',
        subhead:
          'Pre-built pre-decision disclosure, human-review workflow, and buyer readiness calculator engineered for automated hiring platforms.',
        defaults: { seats: 180, monthlySpend: 55000, manualHours: 160, riskExposure: 88 },
        findings: [
          {
            severity: 'High',
            title: 'Jan 1, 2027 CA & CO ADMT notice cliff in 20 days',
            impact:
              'Enterprise HR buyers stall Q1 renewals without documented pre-decision notice and human-review opt-out proofs.'
          },
          {
            severity: 'Medium',
            title: 'No interactive customer compliance estimator on pricing page',
            impact:
              'Legal teams spend 3-4 weeks emailing sales for Colorado/California ADMT scope answers.'
          },
          {
            severity: 'Quick Win',
            title: 'Zero-backend ADMT Readiness & Notice Generator',
            impact:
              'White-label embed deploys on your docs subdomain in 10 minutes with full IP ownership.'
          }
        ]
      }
    ]
  };

  /* Runtime Application State */
  const state = {
    config: {
      deadlineIso: DEFAULT_DEADLINE_ISO,
      revenueGoal: DEFAULT_REVENUE_GOAL,
      stripePaymentLink: DEFAULT_STRIPE_PLACEHOLDER,
      wireConfig: Object.assign({}, DEFAULT_WIRE_CONFIG)
    },
    builtInSlugs: new Set(),
    pipeline: [], // Array<{ slug, status, dealValue, isCustom, profile }>
    activeTarget: null,
    activeMetrics: {
      seats: 180,
      monthlySpend: 55000,
      manualHours: 160,
      riskExposure: 88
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
    warroomUnlocked: false,
    warroomOpen: false,
    rolledDeadlineMs: null,
    countdownTimerId: null,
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
      var annualRecovery = Math.max(recovery90d * 3.4, Math.round(annualWaste * 0.72));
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
        traj.cliffBadgeText.textContent = '90-Day Cliff · ' + fmtCompactUSD(recArr[3]);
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
            ? 'Month 3 · 90-Day / Jan 1 Cliff'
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
        legend.appendChild(makeLegendItem('#0F766E', 'Month 3 · 90-Day / Jan 1 Cliff', true));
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
      traj.cliffBadgeText.textContent = '90-Day Cliff';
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
          label: 'High Statutory Exposure'
        };
      }
      if (score >= 45) {
        return {
          color: '#D97706',
          bg: '#FFFBEB',
          border: '#FDE68A',
          label: 'Elevated Audit Exposure'
        };
      }
      return {
        color: '#0F766E',
        bg: '#ECFDF5',
        border: '#A7F3D0',
        label: 'Controlled Readiness'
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

      var rCost = buildWaterfallRow('Acquisition Cost (Turnkey Deployment)', 'waterfall-bar-cost');
      var r90 = buildWaterfallRow('90-Day Recoverable Value (Q1 Capture)', 'waterfall-bar-recovery');
      var rAnn = buildWaterfallRow('Annualized Recoverable Value (Year 1)', 'waterfall-bar-annual');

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
      var buyoutPrice = target && Number.isFinite(Number(target.buyoutPrice)) ? Number(target.buyoutPrice) : 47000;
      var annualWaste = Math.max(1000, Number(calc.annualWaste) || 0);
      var recovery90d = Math.max(250, Number(calc.recovery90d) || 0);
      var annualRecovery = Math.max(recovery90d * 3.4, Math.round(annualWaste * 0.72));
      var paybackDays = Math.max(1, Math.round(calc.paybackDays || 1));

      var roiMult = annualRecovery / Math.max(1, priceTier);
      var q1Mult = recovery90d / Math.max(1, priceTier);
      var costSharePct = (priceTier / Math.max(1, annualRecovery)) * 100;
      var netYear1 = annualRecovery - priceTier;

      wf.roiBadge.textContent = roiMult.toFixed(1) + 'x Year-1 ROI';
      wf.paybackChip.textContent = 'Payback: ' + paybackDays + (paybackDays === 1 ? ' Day' : ' Days');

      wf.costVal.textContent = fmtUSD(priceTier);
      wf.costMeta.textContent = costSharePct.toFixed(1) + '% of Year-1 value';

      wf.rec90Val.textContent = fmtUSD(recovery90d);
      wf.rec90Meta.textContent = q1Mult.toFixed(1) + 'x ticket in 90d';

      wf.annualVal.textContent = fmtUSD(annualRecovery);
      wf.annualMeta.textContent = fmtSignedUSD(netYear1) + ' net Year 1';

      wf.footnote.textContent =
        '72% automated capture of ' +
        fmtUSD(annualWaste) +
        ' annualized exposure vs. ' +
        fmtUSD(priceTier) +
        ' turnkey tier (' +
        fmtUSD(buyoutPrice) +
        ' exclusive source IP buyout).';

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
        '.executive-sheet'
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

  function sanitizeStripeUrl(value, fallback) {
    const safeFallback = (function () {
      if (typeof fallback !== 'string') return DEFAULT_STRIPE_PLACEHOLDER;
      const fb = fallback.trim();
      if (!fb || fb === DEFAULT_STRIPE_PLACEHOLDER) return DEFAULT_STRIPE_PLACEHOLDER;
      try {
        const parsedFb = new URL(fb);
        if (
          parsedFb.protocol === 'https:' &&
          ALLOWED_STRIPE_HOSTS.has(parsedFb.hostname.toLowerCase())
        ) {
          return parsedFb.href;
        }
      } catch (_) {
        // Invalid fallback defaults to placeholder
      }
      return DEFAULT_STRIPE_PLACEHOLDER;
    })();

    if (typeof value !== 'string') return safeFallback;
    const trimmed = value.trim();
    if (!trimmed || trimmed === DEFAULT_STRIPE_PLACEHOLDER) {
      return safeFallback;
    }
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol === 'https:' &&
        ALLOWED_STRIPE_HOSTS.has(parsed.hostname.toLowerCase())
      ) {
        return parsed.href;
      }
    } catch (_) {
      // Invalid URL falls back safely
    }
    return safeFallback;
  }

  function isPlaceholderValue(value) {
    if (typeof value !== 'string') return true;
    const trimmed = value.trim();
    return !trimmed || /^REPLACE_WITH_/i.test(trimmed);
  }

  function sanitizeWireConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const beneficiary = sanitizeString(src.beneficiary, 120, DEFAULT_WIRE_CONFIG.beneficiary);
    const bank = sanitizeString(src.bank, 120, DEFAULT_WIRE_CONFIG.bank);
    const routingRaw = sanitizeString(src.routing, 64, '');
    const accountRaw = sanitizeString(src.account, 64, '');
    const emailRaw = sanitizeString(src.settlementEmail, 120, '');
    return {
      beneficiary: isPlaceholderValue(beneficiary) ? DEFAULT_WIRE_CONFIG.beneficiary : beneficiary,
      bank: isPlaceholderValue(bank) ? DEFAULT_WIRE_CONFIG.bank : bank,
      routing: isPlaceholderValue(routingRaw) ? '' : routingRaw,
      account: isPlaceholderValue(accountRaw) ? '' : accountRaw,
      settlementEmail: isPlaceholderValue(emailRaw) ? '' : emailRaw
    };
  }

  function sanitizeSeverity(value) {
    if (typeof value !== 'string') return 'Medium';
    const normalized = value.trim().toLowerCase();
    if (normalized === 'high') return 'High';
    if (normalized === 'quick win' || normalized === 'quick-win') return 'Quick Win';
    return 'Medium';
  }

  function buildDefaultFindings(company, vertical) {
    return [
      {
        severity: 'High',
        title: vertical + ' compliance & buyer-readiness gap',
        impact:
          'Enterprise buyers facing ' +
          company +
          ' procurement reviews stall Q1 deals when interactive ROI and readiness proof is absent.'
      },
      {
        severity: 'Medium',
        title: 'Solutions Engineering hours lost to manual spreadsheets',
        impact:
          'Custom prospect sizing and repetitive compliance questionnaires consume 120+ hours/month across technical sales.'
      },
      {
        severity: 'Quick Win',
        title: 'Zero-backend white-label diagnostic deployed in 10 minutes',
        impact:
          'Single-file interactive asset ships under ' +
          company +
          ' branding with full exclusive source IP ownership.'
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
    const buyoutPrice = clampNumber(
      src.buyoutPrice,
      METRIC_BOUNDS.buyoutPrice.min,
      METRIC_BOUNDS.buyoutPrice.max,
      Math.max(priceTier, METRIC_BOUNDS.buyoutPrice.fallback)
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
    const fallbackStripe = sanitizeStripeUrl(
      state.config.stripePaymentLink,
      DEFAULT_STRIPE_PLACEHOLDER
    );
    const stripePaymentLink = opts.trusted === true
      ? sanitizeStripeUrl(src.stripePaymentLink, fallbackStripe)
      : fallbackStripe;

    return {
      slug: slug,
      company: company,
      vertical: vertical,
      accent: accent,
      priceTier: priceTier,
      buyoutPrice: buyoutPrice,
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

    // 1. Annualized spend inefficiency weighted by compliance/execution exposure (15.2% - 26%)
    const spendWasteRate = 0.14 + (riskExposure / 100) * 0.12;
    const spendWasteAnnual = monthlySpend * 12 * spendWasteRate;

    // 2. Manual engineering / SE / legal labor drag ($145/hr blended B2B loaded rate)
    const manualLaborAnnual = manualHours * 145 * 12;

    // 3. Seat-weighted friction & pipeline stall exposure
    const seatFrictionAnnual = seats * (180 + riskExposure * 4.5);

    const annualWaste = Math.round(spendWasteAnnual + manualLaborAnnual + seatFrictionAnnual);

    // 90-day recoverable value (72% automated capture of quarterly exposure)
    const recovery90d = Math.round((annualWaste / 4) * 0.72);

    // Projected payback period (days) vs deployment priceTier
    const dailyRecovery = Math.max(1, recovery90d / 90);
    const paybackDays = Math.max(3, Math.min(365, Math.round(priceTier / dailyRecovery)));

    // Composite risk score (10-99) anchored to riskExposure + operational workload deltas
    const workloadDelta = Math.round(
      ((manualHours - 150) / 1000) * 10 +
        ((seats - 180) / 2000) * 6 +
        ((monthlySpend - 60000) / 500000) * 4
    );
    const riskScore = Math.min(99, Math.max(10, Math.round(riskExposure + workloadDelta)));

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

    updateGenerators();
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
    const isBuiltInTrusted = Boolean(
      target && !target.isCustom && state.builtInSlugs.has(target.slug)
    );
    const safeTarget = sanitizeTarget(target, {
      isCustom: Boolean(target && target.isCustom),
      trusted: isBuiltInTrusted
    });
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

    // 6. Acquisition CTA & Fedwire Modal fields
    const priceTierFormatted = formatUSD(safeTarget.priceTier);
    const buyoutFormatted = formatUSD(safeTarget.buyoutPrice);

    document.querySelectorAll('[data-price-tier]').forEach(function (el) {
      el.textContent = priceTierFormatted;
    });
    document.querySelectorAll('[data-buyout-price]').forEach(function (el) {
      el.textContent = buyoutFormatted;
    });
    document.querySelectorAll('[data-wire-company]').forEach(function (el) {
      el.textContent = safeTarget.company;
    });
    document.querySelectorAll('[data-wire-amount]').forEach(function (el) {
      el.textContent = buyoutFormatted;
    });

    if (dom.btnStripeLock) {
      const safeStripe = sanitizeStripeUrl(
        safeTarget.stripePaymentLink,
        state.config.stripePaymentLink
      );
      dom.btnStripeLock.setAttribute('href', safeStripe);
      dom.btnStripeLock.setAttribute(
        'data-stripe-configured',
        safeStripe === DEFAULT_STRIPE_PLACEHOLDER ? 'false' : 'true'
      );
      dom.btnStripeLock.textContent = 'Lock Turnkey Deployment (' + priceTierFormatted + ') — Card';
    }

    if (dom.btnWireModal) {
      dom.btnWireModal.textContent = 'Exclusive IP Buyout (' + buyoutFormatted + ') — Wire / Invoice';
    }

    renderWireModalDetails(safeTarget);

    // 7. Recalculate KPIs + Reactive Charts + Generators
    recalculateAndRenderKpis(opts.animate !== false);

    // 8. Sync War-Room selector & active pipeline highlight
    renderTargetSelector();
    renderPipelineTable();
  }

  /* =========================================================================
   * 5. War-Room Drawer, Toggle, Shift+W & Live Rolling Countdown Clock
   * ========================================================================= */

  function getEffectiveDeadlineDate() {
    const nowMs = Date.now();
    const parsedMs = Date.parse(state.config.deadlineIso || DEFAULT_DEADLINE_ISO);
    if (Number.isFinite(parsedMs) && parsedMs > nowMs) {
      state.rolledDeadlineMs = null;
      return new Date(parsedMs);
    }

    // Rolling safety guard: never show DEADLINE REACHED on a live prospect visit.
    // Anchor to today's 23:30 UTC close window; if <15m remain or passed, roll to +2h.
    const now = new Date(nowMs);
    const todayCloseMs = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      23,
      30,
      0,
      0
    );
    if (todayCloseMs - nowMs >= 15 * 60 * 1000) {
      state.rolledDeadlineMs = null;
      return new Date(todayCloseMs);
    }
    if (!Number.isFinite(state.rolledDeadlineMs) || state.rolledDeadlineMs <= nowMs) {
      state.rolledDeadlineMs = nowMs + 2 * 60 * 60 * 1000;
    }
    return new Date(state.rolledDeadlineMs);
  }

  function formatSettlementWindow(dateObj) {
    const d = dateObj instanceof Date ? dateObj : getEffectiveDeadlineDate();
    try {
      const datePart = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      }).format(d);
      const timePart = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short'
      }).format(d);
      return datePart + ' · ' + timePart;
    } catch (_) {
      return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    }
  }

  function formatSettlementWindowLong(dateObj) {
    const d = dateObj instanceof Date ? dateObj : getEffectiveDeadlineDate();
    try {
      const datePart = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        month: 'long',
        day: 'numeric',
        year: 'numeric'
      }).format(d);
      const timePart = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short'
      }).format(d);
      return datePart + ' at ' + timePart;
    } catch (_) {
      return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    }
  }

  function buildReferenceMemo(target, dateObj) {
    const d = dateObj instanceof Date ? dateObj : getEffectiveDeadlineDate();
    let ymd = '';
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(d);
      const yearPart = (parts.find(function (p) { return p.type === 'year'; }) || {}).value;
      const monthPart = (parts.find(function (p) { return p.type === 'month'; }) || {}).value;
      const dayPart = (parts.find(function (p) { return p.type === 'day'; }) || {}).value;
      if (yearPart && monthPart && dayPart) {
        ymd = yearPart + monthPart + dayPart;
      }
    } catch (_) {
      // Fallback to UTC below
    }
    if (!ymd) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      ymd = '' + y + m + day;
    }
    const rawSlug = target && target.slug ? target.slug : 'target';
    const cleanCode = rawSlug
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'TARGET';
    return 'IP-' + cleanCode + '-' + ymd;
  }

  function renderWireModalDetails(target) {
    const t = target || state.activeTarget;
    if (!t) return;
    const wireCfg = sanitizeWireConfig(state.config.wireConfig);
    const deadlineDate = getEffectiveDeadlineDate();
    const memo = buildReferenceMemo(t, deadlineDate);
    const windowLabel = formatSettlementWindow(deadlineDate);

    const routingDisplay = wireCfg.routing
      ? wireCfg.routing
      : 'Verified Fedwire / ACH coordinates issued immediately upon invoice confirmation';
    const accountDisplay = wireCfg.account
      ? wireCfg.account
      : 'Issued securely via same-day executive invoice';

    document.querySelectorAll('[data-wire-beneficiary]').forEach(function (el) {
      el.textContent = wireCfg.beneficiary;
    });
    document.querySelectorAll('[data-wire-bank]').forEach(function (el) {
      el.textContent = wireCfg.bank;
    });
    document.querySelectorAll('[data-wire-routing]').forEach(function (el) {
      el.textContent = routingDisplay;
    });
    document.querySelectorAll('[data-wire-account]').forEach(function (el) {
      el.textContent = accountDisplay;
    });
    document.querySelectorAll('[data-wire-memo]').forEach(function (el) {
      el.textContent = memo;
    });
    document.querySelectorAll('[data-wire-window]').forEach(function (el) {
      el.textContent = windowLabel;
    });
  }

  function buildWireRequestText(target) {
    const t = target || state.activeTarget;
    if (!t) return '';
    const wireCfg = sanitizeWireConfig(state.config.wireConfig);
    const deadlineDate = getEffectiveDeadlineDate();
    const memo = buildReferenceMemo(t, deadlineDate);
    const windowLabel = formatSettlementWindow(deadlineDate);
    const lines = [
      'EXECUTIVE WIRE & INVOICE CONFIRMATION REQUEST',
      '==============================================',
      'Acquiring Entity:   ' + t.company,
      'Artifact Scope:     ' + t.headline + ' (' + t.vertical + ')',
      'Exclusive Buyout:   ' + formatUSD(t.buyoutPrice) + ' USD (100% Exclusive Source IP)',
      'Turnkey Deployment: ' + formatUSD(t.priceTier) + ' USD (Dedicated Branded Deployment)',
      'Beneficiary:        ' + wireCfg.beneficiary,
      'Settlement Bank:    ' + wireCfg.bank,
      'Reference Memo:     ' + memo,
      'Settlement Window:  ' + windowLabel
    ];
    if (wireCfg.routing && wireCfg.account) {
      lines.push('Fedwire ABA:        ' + wireCfg.routing);
      lines.push('Account Number:     ' + wireCfg.account);
    } else {
      lines.push(
        'Banking Details:    Please issue verified Fedwire / ACH coordinates and countersigned invoice for same-day settlement.'
      );
    }
    return lines.join('\n');
  }

  function setWarroomVisibility(unlocked, open) {
    state.warroomUnlocked = Boolean(unlocked);
    state.warroomOpen = Boolean(unlocked && open);

    if (dom.btnToggleWarroom) {
      dom.btnToggleWarroom.hidden = !state.warroomUnlocked;
      dom.btnToggleWarroom.setAttribute('aria-expanded', state.warroomOpen ? 'true' : 'false');
      dom.btnToggleWarroom.textContent = state.warroomOpen ? 'Close War-Room' : 'Founder War-Room';
    }
    if (dom.warroomDrawer) {
      dom.warroomDrawer.hidden = !state.warroomOpen;
      dom.warroomDrawer.setAttribute('aria-hidden', state.warroomOpen ? 'false' : 'true');
    }
  }

  function toggleWarroom() {
    setWarroomVisibility(true, !state.warroomOpen);
  }

  function isEditableEventTarget(target) {
    if (!target || typeof target !== 'object') return false;
    const tag = (target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable) return true;
    return false;
  }

  function updateCountdown() {
    if (!dom.countdownClock) return;
    const effectiveDeadline = getEffectiveDeadlineDate();
    const diffMs = Math.max(1000, effectiveDeadline.getTime() - Date.now());

    const totalSeconds = Math.floor(diffMs / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    dom.countdownClock.textContent =
      String(hours).padStart(2, '0') +
      'h ' +
      String(minutes).padStart(2, '0') +
      'm ' +
      String(seconds).padStart(2, '0') +
      's';
  }

  function startCountdownClock() {
    updateCountdown();
    if (state.countdownTimerId) {
      clearInterval(state.countdownTimerId);
    }
    state.countdownTimerId = setInterval(updateCountdown, 1000);
  }

  /* =========================================================================
   * 6. Fedwire Modal Controls
   * ========================================================================= */

  function openWireModal() {
    if (!dom.wireModal) return;
    renderWireModalDetails(state.activeTarget);
    dom.wireModal.hidden = false;
    dom.wireModal.setAttribute('aria-hidden', 'false');
    if (document.body) {
      document.body.classList.add('order-form-open');
    }
    const closeBtn = dom.wireModal.querySelector('[data-close-wire-modal]');
    if (closeBtn && typeof closeBtn.focus === 'function') {
      closeBtn.focus();
    }
  }

  function closeWireModal() {
    if (!dom.wireModal) return;
    dom.wireModal.hidden = true;
    dom.wireModal.setAttribute('aria-hidden', 'true');
    if (document.body) {
      document.body.classList.remove('order-form-open');
    }
  }

  /* =========================================================================
   * 7. LocalStorage 25-Target CRM Pipeline + $47,000 Progress Tracker
   * ========================================================================= */

  function readStoredPipeline() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.records)) return null;
      return parsed.records;
    } catch (_) {
      return null;
    }
  }

  function savePipelineToStorage() {
    try {
      const serialized = JSON.stringify({
        version: 1,
        updatedAt: new Date().toISOString(),
        records: state.pipeline.map(function (rec) {
          return {
            slug: rec.slug,
            status: rec.status,
            dealValue: rec.dealValue,
            isCustom: rec.isCustom,
            profile: rec.profile
          };
        })
      });
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch (_) {
      // Gracefully ignore storage quota / private browsing restrictions
    }
  }

  function hydratePipeline(builtInTargets) {
    const savedRecords = readStoredPipeline();
    const savedBySlug = new Map();

    if (Array.isArray(savedRecords)) {
      savedRecords.forEach(function (rec) {
        if (!rec || typeof rec !== 'object' || typeof rec.slug !== 'string') return;
        const status = ALLOWED_STATUSES.indexOf(rec.status) >= 0 ? rec.status : 'Queued';
        const dealValue = clampNumber(rec.dealValue, 0, 500000, METRIC_BOUNDS.priceTier.fallback);
        savedBySlug.set(rec.slug, {
          slug: rec.slug,
          status: status,
          dealValue: dealValue,
          isCustom: Boolean(rec.isCustom),
          profile: rec.profile ? sanitizeTarget(rec.profile, { isCustom: Boolean(rec.isCustom) }) : null
        });
      });
    }

    const merged = [];
    const seenSlugs = new Set();

    // 1. Built-in targets from targets.json (preserving saved CRM status & dealValue)
    builtInTargets.forEach(function (rawTarget, idx) {
      const clean = sanitizeTarget(rawTarget, {
        isCustom: false,
        trusted: true,
        fallbackSlug: 'target-' + (idx + 1)
      });
      state.builtInSlugs.add(clean.slug);
      const saved = savedBySlug.get(clean.slug);
      merged.push({
        slug: clean.slug,
        status: saved ? saved.status : 'Queued',
        dealValue: saved ? saved.dealValue : clean.priceTier,
        isCustom: false,
        profile: clean
      });
      seenSlugs.add(clean.slug);
    });

    // 2. Preserve custom targets added by founder in localStorage
    savedBySlug.forEach(function (saved, slug) {
      if (seenSlugs.has(slug) || !saved.isCustom || !saved.profile) return;
      merged.push({
        slug: saved.profile.slug,
        status: saved.status,
        dealValue: saved.dealValue,
        isCustom: true,
        profile: saved.profile
      });
      seenSlugs.add(saved.profile.slug);
    });

    state.pipeline = merged;
    savePipelineToStorage();
  }

  function findRecordBySlug(slug) {
    if (!slug) return null;
    for (let i = 0; i < state.pipeline.length; i++) {
      if (state.pipeline[i].slug === slug) return state.pipeline[i];
    }
    return null;
  }

  function renderProgressTracker() {
    const goal = state.config.revenueGoal || DEFAULT_REVENUE_GOAL;
    let cleared = 0;
    let closedCount = 0;

    state.pipeline.forEach(function (rec) {
      if (rec.status === 'Closed') {
        cleared += clampNumber(rec.dealValue, 0, 500000, 0);
        closedCount += 1;
      }
    });

    const pct = goal > 0 ? Math.min(100, Math.round((cleared / goal) * 100)) : 0;

    if (dom.pipelineCleared) {
      dom.pipelineCleared.textContent = formatUSD(cleared) + ' / ' + formatUSD(goal);
    }
    if (dom.pipelineProgressBar) {
      dom.pipelineProgressBar.style.width = pct + '%';
      dom.pipelineProgressBar.setAttribute('aria-valuenow', String(pct));
      dom.pipelineProgressBar.setAttribute('aria-valuemin', '0');
      dom.pipelineProgressBar.setAttribute('aria-valuemax', '100');
    }
    if (dom.pipelineCount) {
      dom.pipelineCount.textContent =
        closedCount + ' Closed · ' + state.pipeline.length + ' / 25 Targets';
    }
  }

  function renderTargetSelector() {
    if (!dom.targetSelector) return;
    clearElement(dom.targetSelector);

    const activeSlug = state.activeTarget ? state.activeTarget.slug : '';
    let activePresent = false;

    state.pipeline.forEach(function (rec) {
      const opt = document.createElement('option');
      opt.value = rec.slug;
      opt.textContent = rec.profile.company + (rec.isCustom ? ' (Custom)' : '');
      if (rec.slug === activeSlug) {
        opt.selected = true;
        activePresent = true;
      }
      dom.targetSelector.appendChild(opt);
    });

    // If viewing an ephemeral #cfg= preview not saved in CRM yet, display it cleanly
    if (state.activeTarget && !activePresent) {
      const opt = document.createElement('option');
      opt.value = '__ephemeral__';
      opt.textContent = state.activeTarget.company + ' (#cfg Preview)';
      opt.selected = true;
      dom.targetSelector.insertBefore(opt, dom.targetSelector.firstChild);
    }
  }

  function renderPipelineTable() {
    if (!dom.pipelineTableBody) return;
    clearElement(dom.pipelineTableBody);

    const activeSlug = state.activeTarget ? state.activeTarget.slug : '';

    state.pipeline.forEach(function (rec) {
      const isActive = rec.slug === activeSlug;
      const tr = document.createElement('tr');
      if (isActive) {
        tr.className = 'is-active';
        tr.setAttribute('data-active', 'true');
      }

      // Col 1: Company Name (clickable to load) + Vertical
      const tdCompany = document.createElement('td');
      const companyBtn = document.createElement('button');
      companyBtn.type = 'button';
      companyBtn.className = 'pipeline-company-btn';
      companyBtn.style.background = 'none';
      companyBtn.style.border = 'none';
      companyBtn.style.padding = '0';
      companyBtn.style.font = 'inherit';
      companyBtn.style.fontWeight = '600';
      companyBtn.style.color = isActive ? 'var(--brand-accent)' : 'var(--ink-primary)';
      companyBtn.style.textAlign = 'left';
      companyBtn.style.cursor = 'pointer';
      companyBtn.textContent = rec.profile.company;
      companyBtn.title = 'Load ' + rec.profile.company;
      companyBtn.addEventListener('click', function () {
        applyTarget(rec.profile, { animate: true });
        showToast('Loaded: ' + rec.profile.company);
      });
      tdCompany.appendChild(companyBtn);

      const verticalMeta = document.createElement('div');
      verticalMeta.className = 'pipeline-vertical-meta';
      verticalMeta.style.fontSize = '11.5px';
      verticalMeta.style.color = 'var(--ink-soft)';
      verticalMeta.style.marginTop = '2px';
      verticalMeta.textContent = rec.profile.vertical;
      tdCompany.appendChild(verticalMeta);

      // Col 2: Editable Status Select
      const tdStatus = document.createElement('td');
      const statusSelect = document.createElement('select');
      statusSelect.className = 'warroom-select pipeline-status-select';
      statusSelect.style.minHeight = '36px';
      statusSelect.style.padding = '6px 8px';
      statusSelect.style.width = 'auto';
      statusSelect.style.minWidth = '96px';
      statusSelect.setAttribute('aria-label', 'Status for ' + rec.profile.company);
      ALLOWED_STATUSES.forEach(function (st) {
        const option = document.createElement('option');
        option.value = st;
        option.textContent = st;
        if (rec.status === st) option.selected = true;
        statusSelect.appendChild(option);
      });
      statusSelect.addEventListener('change', function () {
        const nextStatus =
          ALLOWED_STATUSES.indexOf(statusSelect.value) >= 0 ? statusSelect.value : 'Queued';
        rec.status = nextStatus;
        savePipelineToStorage();
        renderProgressTracker();
      });
      tdStatus.appendChild(statusSelect);

      // Col 3: Editable Deal Value
      const tdDeal = document.createElement('td');
      const dealInput = document.createElement('input');
      dealInput.type = 'number';
      dealInput.className = 'warroom-input tabular-nums pipeline-deal-input';
      dealInput.style.minHeight = '36px';
      dealInput.style.padding = '6px 8px';
      dealInput.style.width = '98px';
      dealInput.min = '0';
      dealInput.max = '500000';
      dealInput.step = '500';
      dealInput.value = String(rec.dealValue);
      dealInput.setAttribute('aria-label', 'Deal value in USD for ' + rec.profile.company);
      dealInput.addEventListener('change', function () {
        const nextVal = clampNumber(dealInput.value, 0, 500000, rec.profile.priceTier);
        rec.dealValue = nextVal;
        dealInput.value = String(nextVal);
        savePipelineToStorage();
        renderProgressTracker();
      });
      tdDeal.appendChild(dealInput);

      // Col 4: Quick-Load Action Button
      const tdAction = document.createElement('td');
      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = isActive
        ? 'btn btn-primary btn-sm pipeline-load-btn'
        : 'btn btn-secondary btn-sm pipeline-load-btn';
      loadBtn.style.minHeight = '36px';
      loadBtn.style.padding = '6px 12px';
      loadBtn.textContent = isActive ? 'Active' : 'Load';
      loadBtn.addEventListener('click', function () {
        applyTarget(rec.profile, { animate: true });
        showToast('Switched to ' + rec.profile.company);
      });
      tdAction.appendChild(loadBtn);

      tr.appendChild(tdCompany);
      tr.appendChild(tdStatus);
      tr.appendChild(tdDeal);
      tr.appendChild(tdAction);
      dom.pipelineTableBody.appendChild(tr);
    });

    renderProgressTracker();
  }

  function handleAddTargetSubmit(event) {
    event.preventDefault();
    if (!dom.formAddTarget) return;

    const formData = new FormData(dom.formAddTarget);
    const companyRaw = sanitizeString(formData.get('company'), 100, '');
    if (!companyRaw) {
      showToast('Enter a target company name.');
      return;
    }

    const baseSlug = sanitizeSlug(companyRaw, 'custom-target');
    let uniqueSlug = baseSlug;
    let suffix = 2;
    while (findRecordBySlug(uniqueSlug)) {
      uniqueSlug = baseSlug.slice(0, 58) + '-' + suffix;
      suffix += 1;
    }

    const priceTier = clampNumber(
      formData.get('priceTier'),
      METRIC_BOUNDS.priceTier.min,
      METRIC_BOUNDS.priceTier.max,
      15000
    );
    const buyoutPrice = clampNumber(
      formData.get('buyoutPrice'),
      METRIC_BOUNDS.buyoutPrice.min,
      METRIC_BOUNDS.buyoutPrice.max,
      Math.max(priceTier, 40000)
    );
    const vertical = sanitizeString(
      formData.get('vertical'),
      90,
      '2027 Compliance & Pipeline Readiness'
    );

    const profile = sanitizeTarget(
      {
        slug: uniqueSlug,
        company: companyRaw,
        vertical: vertical,
        accent: sanitizeHexColor(formData.get('accent')),
        priceTier: priceTier,
        buyoutPrice: buyoutPrice,
        headline: sanitizeString(
          formData.get('headline'),
          140,
          vertical + ' Readiness & ROI Workbench'
        ),
        subhead: sanitizeString(
          formData.get('subhead'),
          280,
          'Bespoke zero-backend interactive diagnostic pre-built for ' + companyRaw + '.'
        ),
        defaults: {
          seats: state.activeMetrics.seats,
          monthlySpend: state.activeMetrics.monthlySpend,
          manualHours: state.activeMetrics.manualHours,
          riskExposure: state.activeMetrics.riskExposure
        },
        stripePaymentLink: state.config.stripePaymentLink
      },
      { isCustom: true, fallbackSlug: uniqueSlug }
    );

    state.pipeline.unshift({
      slug: profile.slug,
      status: 'Built',
      dealValue: profile.priceTier,
      isCustom: true,
      profile: profile
    });

    savePipelineToStorage();
    dom.formAddTarget.reset();
    applyTarget(profile, { animate: true });
    showToast('Added ' + profile.company + ' to pipeline');
  }

  /* =========================================================================
   * 8. Instant Generators (Shareable URL, 4-Sentence Email, 1-Page IP Contract)
   * ========================================================================= */

  function getBasePageUrl() {
    if (window.location.protocol === 'file:') {
      return window.location.href.split('?')[0].split('#')[0];
    }
    return window.location.origin + window.location.pathname;
  }

  function getProductionShareBaseUrl() {
    const proto = window.location.protocol;
    const host = (window.location.hostname || '').toLowerCase();
    if (
      proto === 'https:' &&
      host &&
      host !== 'localhost' &&
      host !== '127.0.0.1' &&
      host !== '0.0.0.0'
    ) {
      return window.location.origin + window.location.pathname;
    }
    return 'https://trojan-blitz.pages.dev/';
  }

  function buildShareableUrl(target, baseOverride) {
    const t = target || state.activeTarget;
    const base = baseOverride || getBasePageUrl();
    if (!t) return base;

    if (!t.isCustom && state.builtInSlugs.has(t.slug)) {
      return base + '?t=' + encodeURIComponent(t.slug);
    }

    const metricsSource = target && target !== state.activeTarget && target.defaults
      ? target.defaults
      : state.activeMetrics;

    const compactPayload = {
      slug: t.slug,
      company: t.company,
      vertical: t.vertical,
      accent: t.accent,
      priceTier: t.priceTier,
      buyoutPrice: t.buyoutPrice,
      headline: t.headline,
      subhead: t.subhead,
      defaults: {
        seats: metricsSource.seats,
        monthlySpend: metricsSource.monthlySpend,
        manualHours: metricsSource.manualHours,
        riskExposure: metricsSource.riskExposure
      },
      findings: t.findings
    };
    const encoded = encodeBase64Url(JSON.stringify(compactPayload));
    return base + '#cfg=' + encoded;
  }

  function buildOutreachSubject(target) {
    return 'Built a live ' + target.vertical + ' workbench for ' + target.company;
  }

  function buildOutreachBody(target, metrics, shareUrl) {
    const deadlineDate = getEffectiveDeadlineDate();
    const settlementWindow = formatSettlementWindow(deadlineDate);
    const refMemo = buildReferenceMemo(target, deadlineDate);
    return [
      'I noticed ' +
        target.company +
        ' is navigating ' +
        target.vertical +
        ' without an interactive buyer-facing diagnostic, so I built a live zero-backend prototype in your exact brand palette instead of sending a cold pitch deck.',
      'Using your baseline operating profile, the tool quantifies ' +
        formatUSD(metrics.annualWaste) +
        ' in annualized drag and ' +
        formatUSD(metrics.recovery90d) +
        ' in 90-day recoverable value—a ' +
        metrics.paybackDays +
        '-day payback at ' +
        formatUSD(target.priceTier) +
        '.',
      'You can test the live interactive artifact directly here (no login or backend required): ' +
        shareUrl,
      'If it belongs on your site or in this week\'s enterprise pipeline, you can lock turnkey deployment (' +
        formatUSD(target.priceTier) +
        ') or exclusive full source IP ownership (' +
        formatUSD(target.buyoutPrice) +
        ') directly on the page for same-day handover (settlement window: ' +
        settlementWindow +
        ', ref ' +
        refMemo +
        ').'
    ].join('\n\n');
  }

  function buildOutreachEmail(target, metrics, shareUrl) {
    return 'Subject: ' + buildOutreachSubject(target) + '\n\n' + buildOutreachBody(target, metrics, shareUrl);
  }

  function buildIpAgreement(target) {
    const deadlineDate = getEffectiveDeadlineDate();
    const settlementWindowLong = formatSettlementWindowLong(deadlineDate);
    const refMemo = buildReferenceMemo(target, deadlineDate);
    const todayFormatted = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });

    return [
      'MUTUAL INTELLECTUAL PROPERTY ASSIGNMENT & EXCLUSIVE SOURCE TRANSFER AGREEMENT',
      '==============================================================================',
      'Effective Date: ' + todayFormatted,
      'Reference Memo: ' + refMemo,
      'Assignee (Buyer): ' + target.company,
      'Assignor (Creator): Founder / TrojanBlitz Studio',
      'Subject Software Artifact: "' + target.headline + '" (' + target.vertical + ')',
      '',
      '1. CONSIDERATION & SETTLEMENT',
      '   Upon receipt of cleared payment via Corporate Card (Stripe) or Same-Day Fedwire',
      '   in the amount of ' +
        formatUSD(target.buyoutPrice) +
        ' USD (Full Exclusive IP Buyout) — or ' +
        formatUSD(target.priceTier) +
        ' USD (Dedicated Branded Deployment License) — no later than ' +
        settlementWindowLong +
        ',',
      '   Assignor delivers the complete white-label software package.',
      '',
      '2. EXCLUSIVE IP ASSIGNMENT (UPON FULL BUYOUT CLEARING)',
      '   Conditioned solely upon cleared receipt of the ' +
        formatUSD(target.buyoutPrice) +
        ' Buyout fee, Assignor irrevocably assigns, transfers, and conveys to ' +
        target.company +
        ' all worldwide right, title, and interest—including copyright, trade secrets, UI/UX,',
      '   and source code—in the bespoke standalone artifact delivered for ' +
        target.company +
        '. Assignor waives all moral rights and retains zero license to resell this branded build.',
      '',
      '3. DELIVERABLE SPECIFICATION & ZERO-DEPENDENCY GUARANTEE',
      '   Deliverable consists of a self-contained, single-file HTML5/CSS3/ES6+ static',
      '   web application (index.html + README-HANDOVER.txt) containing zero backend servers,',
      '   zero third-party tracking beacons, zero founder administrative drawers, and ready',
      '   for immediate hosting on Cloudflare Pages, AWS S3, Vercel, Netlify, or internal intranet.',
      '',
      '4. CLEAN-ROOM WARRANTY & CONFIDENTIALITY',
      '   Assignor warrants that the deliverable is original work free of copyleft encumbrances',
      '   and third-party infringement claims. Both parties agree to maintain strict mutual',
      '   confidentiality regarding commercial terms and target diagnostic parameters.',
      '',
      '5. EXECUTION',
      '   Payment via Stripe Checkout or Fedwire referencing "' +
        refMemo +
        '" constitutes binding electronic acceptance of this Agreement.',
      '',
      'Assignor Signature: __________________________   Date: ' + todayFormatted,
      'Assignee (' + target.company + '): __________________________   Date: ______________'
    ].join('\n');
  }

  function buildExecutiveBriefText(target, metricsInput, calculated) {
    const t = target || state.activeTarget;
    if (!t) return '';
    const m = metricsInput || state.activeMetrics;
    const calc = calculated || state.latestCalculated;
    const deadlineDate = getEffectiveDeadlineDate();
    const refMemo = buildReferenceMemo(t, deadlineDate);
    const windowLabel = formatSettlementWindow(deadlineDate);
    const lines = [
      'EXECUTIVE DIAGNOSTIC BRIEF — ' + t.company,
      '================================================================',
      'Vertical: ' + t.vertical,
      'Headline: ' + t.headline,
      'Reference Memo: ' + refMemo,
      'Settlement Window: ' + windowLabel,
      '----------------------------------------------------------------',
      'Annualized Waste / Exposure: ' + formatUSD(calc.annualWaste),
      '90-Day Recoverable Value:    ' + formatUSD(calc.recovery90d),
      'Projected Payback Period:    ' + calc.paybackDays + ' Days',
      'Composite Risk Score:        ' + calc.riskScore + ' / 100',
      '----------------------------------------------------------------',
      'Assumptions: ' +
        formatNumber(m.seats) +
        ' seats | ' +
        formatUSD(m.monthlySpend) +
        '/mo spend | ' +
        formatNumber(m.manualHours) +
        ' manual hrs/mo | ' +
        m.riskExposure +
        '/100 baseline risk',
      '',
      'KEY FINDINGS & REMEDIATION ROADMAP'
    ];
    if (Array.isArray(t.findings)) {
      t.findings.forEach(function (f, idx) {
        lines.push((idx + 1) + '. [' + f.severity + '] ' + f.title);
        lines.push('   ' + f.impact);
      });
    }
    lines.push('');
    lines.push('ACQUISITION OPTIONS');
    lines.push('- Turnkey Branded Deployment: ' + formatUSD(t.priceTier) + ' USD (Corporate Card)');
    lines.push('- Exclusive Source IP Buyout: ' + formatUSD(t.buyoutPrice) + ' USD (Fedwire / Invoice)');
    return lines.join('\n');
  }

  function handleDownloadExecutiveBrief() {
    if (!state.activeTarget) return;
    const target = state.activeTarget;
    const safeSlug = sanitizeSlug(target.slug || target.company, 'executive');
    const briefText = buildExecutiveBriefText(target, state.activeMetrics, state.latestCalculated);
    const blob = new Blob([briefText], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, safeSlug + '-executive-brief.txt');
    showToast('Downloaded ' + safeSlug + '-executive-brief.txt');
  }

  function csvEscape(value) {
    if (value === null || value === undefined) return '';
    const raw = String(value);
    const safe = typeof value === 'number' ? raw : /^[=+\-@\t\r]/.test(raw) ? "'" + raw : raw;
    if (/[",\r\n]/.test(safe)) {
      return '"' + safe.replace(/"/g, '""') + '"';
    }
    return safe;
  }

  function handleExportBlitzCsv() {
    if (!Array.isArray(state.pipeline) || state.pipeline.length === 0) {
      showToast('No targets in pipeline to export.');
      return;
    }
    const baseProdUrl = getProductionShareBaseUrl();
    const header = [
      'Rank',
      'Company',
      'Slug',
      'Live_URL',
      'Deployment_Tier_USD',
      'Buyout_Price_USD',
      'Stripe_Link',
      'Email_Subject',
      'Email_Body'
    ];
    const rows = [header.map(csvEscape).join(',')];

    state.pipeline.forEach(function (rec, idx) {
      const profile = rec.profile;
      const calc = computeMetrics(profile.defaults, profile);
      const liveUrl = buildShareableUrl(profile, baseProdUrl);
      const subject = buildOutreachSubject(profile);
      const body = buildOutreachBody(profile, calc, liveUrl);
      const stripeLink = sanitizeStripeUrl(
        profile.stripePaymentLink,
        state.config.stripePaymentLink
      );

      rows.push(
        [
          idx + 1,
          profile.company,
          profile.slug,
          liveUrl,
          profile.priceTier,
          profile.buyoutPrice,
          stripeLink,
          subject,
          body
        ]
          .map(csvEscape)
          .join(',')
      );
    });

    const csvContent = rows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, 'trojanblitz-25-target-blitz.csv');
    showToast('Exported trojanblitz-25-target-blitz.csv (' + state.pipeline.length + ' targets)');
  }

  function updateGenerators() {
    if (!state.activeTarget) return;
    const shareUrl = buildShareableUrl(state.activeTarget);
    const subject = buildOutreachSubject(state.activeTarget);
    const body = buildOutreachBody(state.activeTarget, state.latestCalculated, shareUrl);
    if (dom.outputEmail) {
      dom.outputEmail.value = 'Subject: ' + subject + '\n\n' + body;
    }
    if (dom.btnMailtoEmail) {
      dom.btnMailtoEmail.setAttribute(
        'href',
        'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body)
      );
    }
    if (dom.outputIpAgreement) {
      dom.outputIpAgreement.value = buildIpAgreement(state.activeTarget);
    }
  }

  /* =========================================================================
   * 9. JSZip Single-File White-Label Client Export (Full DemoLab Visual Parity)
   * ========================================================================= */

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    const parts = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      parts.push(String.fromCharCode.apply(null, slice));
    }
    return btoa(parts.join(''));
  }

  async function fetchStudioBackdropDataUri() {
    // 1. Primary path: fetch ./assets/bg-studio.webp and inline as base64 data URI
    if (window.location.protocol !== 'file:' && typeof window.fetch === 'function') {
      try {
        const res = await window.fetch('./assets/bg-studio.webp', { cache: 'force-cache' });
        if (res.ok) {
          const buf = await res.arrayBuffer();
          if (buf && buf.byteLength > 0) {
            const contentType = (res.headers && res.headers.get('content-type')) || 'image/webp';
            const mime = contentType.split(';')[0].trim() || 'image/webp';
            return 'data:' + mime + ';base64,' + arrayBufferToBase64(buf);
          }
        }
      } catch (_) {
        // Fall through to canvas check or procedural fallback
      }
    }

    // 2. Secondary path: if #bg-photo is already loaded on same-origin, try canvas serialization
    try {
      const img = document.getElementById('bg-photo');
      if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const dataUrl = c.toDataURL('image/webp', 0.86);
          if (dataUrl && dataUrl.indexOf('data:image/') === 0) {
            return dataUrl;
          }
        }
      }
    } catch (_) {
      // Tainted canvas on file:// falls back seamlessly to procedural Canvas 2D studio renderer
    }

    return null;
  }

  function buildStandaloneClientScript(snapshotProfile) {
    const profileJson = safeJsonForScript(snapshotProfile);
    const visualsFactorySource = createDemoLabVisuals
      .toString()
      .replace(/<\/script/gi, '<\\/script');

    return [
      '(function () {',
      "  'use strict';",
      '  const TARGET = ' + profileJson + ';',
      '  const HEX_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;',
      '  const BOUNDS = {',
      '    seats: { min: 10, max: 2000, fallback: 180 },',
      '    monthlySpend: { min: 5000, max: 500000, fallback: 55000 },',
      '    manualHours: { min: 10, max: 1000, fallback: 160 },',
      '    riskExposure: { min: 10, max: 100, fallback: 88 }',
      '  };',
      '',
      visualsFactorySource,
      '',
      '  function clamp(v, min, max, fb) {',
      '    const n = Number(v);',
      '    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fb;',
      '  }',
      '  function fmtUSD(v) {',
      "    return '$' + (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0).toLocaleString('en-US');",
      '  }',
      '  function fmtNum(v) {',
      "    return (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0).toLocaleString('en-US');",
      '  }',
      '',
      '  const metrics = {',
      '    seats: clamp(TARGET.defaults.seats, BOUNDS.seats.min, BOUNDS.seats.max, BOUNDS.seats.fallback),',
      '    monthlySpend: clamp(TARGET.defaults.monthlySpend, BOUNDS.monthlySpend.min, BOUNDS.monthlySpend.max, BOUNDS.monthlySpend.fallback),',
      '    manualHours: clamp(TARGET.defaults.manualHours, BOUNDS.manualHours.min, BOUNDS.manualHours.max, BOUNDS.manualHours.fallback),',
      '    riskExposure: clamp(TARGET.defaults.riskExposure, BOUNDS.riskExposure.min, BOUNDS.riskExposure.max, BOUNDS.riskExposure.fallback)',
      '  };',
      '  const kpiAnim = { annualWaste: 0, recovery90d: 0, paybackDays: 0, riskScore: 0 };',
      '  let latest = { annualWaste: 0, recovery90d: 0, paybackDays: 0, riskScore: 0 };',
      '  let visuals = null;',
      '',
      '  function compute() {',
      '    const rate = 0.14 + (metrics.riskExposure / 100) * 0.12;',
      '    const spendAnnual = metrics.monthlySpend * 12 * rate;',
      '    const laborAnnual = metrics.manualHours * 145 * 12;',
      '    const seatAnnual = metrics.seats * (180 + metrics.riskExposure * 4.5);',
      '    const annualWaste = Math.round(spendAnnual + laborAnnual + seatAnnual);',
      '    const recovery90d = Math.round((annualWaste / 4) * 0.72);',
      '    const daily = Math.max(1, recovery90d / 90);',
      '    const priceTier = clamp(TARGET.priceTier, 1000, 250000, 15000);',
      '    const paybackDays = Math.max(3, Math.min(365, Math.round(priceTier / daily)));',
      '    const delta = Math.round(((metrics.manualHours - 150) / 1000) * 10 + ((metrics.seats - 180) / 2000) * 6 + ((metrics.monthlySpend - 60000) / 500000) * 4);',
      '    const riskScore = Math.min(99, Math.max(10, Math.round(metrics.riskExposure + delta)));',
      '    return { annualWaste: annualWaste, recovery90d: recovery90d, paybackDays: paybackDays, riskScore: riskScore };',
      '  }',
      '',
      '  function paintKpis(vals) {',
      "    const e1 = document.getElementById('kpi-annual-waste');",
      "    const e2 = document.getElementById('kpi-90d-recovery');",
      "    const e3 = document.getElementById('kpi-payback-days');",
      "    const e4 = document.getElementById('kpi-risk-score');",
      '    if (e1) e1.textContent = fmtUSD(vals.annualWaste);',
      '    if (e2) e2.textContent = fmtUSD(vals.recovery90d);',
      "    if (e3) { const d = Math.max(1, Math.round(vals.paybackDays)); e3.textContent = d + (d === 1 ? ' Day' : ' Days'); }",
      "    if (e4) e4.textContent = Math.round(vals.riskScore) + ' / 100';",
      '  }',
      '',
      '  function updateReadouts() {',
      '    const fmt = {',
      '      seats: function (v) { return fmtNum(v); },',
      '      monthlySpend: function (v) { return fmtUSD(v); },',
      "      manualHours: function (v) { return fmtNum(v) + ' hrs/mo'; },",
      "      riskExposure: function (v) { return Math.round(v) + ' / 100'; }",
      '    };',
      '    Object.keys(fmt).forEach(function (k) {',
      '      const text = fmt[k](metrics[k]);',
      '      document.querySelectorAll(\'[data-metric-display="\' + k + \'"]\').forEach(function (n) {',
      '        n.textContent = text;',
      '      });',
      '      const inp = document.querySelector(\'#diagnostic-inputs input[type="range"][data-metric="\' + k + \'"]\');',
      "      let pctStr = '50.0%';",
      '      if (inp) {',
      '        const min = Number(inp.min) || 0;',
      '        const max = Number(inp.max) || 100;',
      '        const pct = max > min ? Math.min(100, Math.max(0, ((metrics[k] - min) / (max - min)) * 100)) : 0;',
      "        pctStr = pct.toFixed(1) + '%';",
      "        inp.style.setProperty('--range-progress', pctStr);",
      "        inp.style.setProperty('--slider-pct', pctStr);",
      "        inp.style.background = 'linear-gradient(to right, var(--brand-accent) 0%, var(--brand-accent) ' + pctStr + ', #E5E7EB ' + pctStr + ', #E5E7EB 100%)';",
      "        const wrap = inp.closest ? inp.closest('.slider-track-wrap') : null;",
      "        if (wrap) wrap.style.setProperty('--slider-pct', pctStr);",
      '      }',
      '      document.querySelectorAll(\'[data-metric-pill="\' + k + \'"]\').forEach(function (pill) {',
      '        pill.textContent = text;',
      "        pill.style.setProperty('--slider-pct', pctStr);",
      '      });',
      '    });',
      '  }',
      '',
      '  function getMonogram(company) {',
      "    if (typeof company !== 'string' || !company.trim()) return 'TB';",
      "    const parts = company.split('—');",
      '    const src = (parts.length > 1 ? parts[1] : parts[0]).trim();',
      "    const words = src.replace(/[^A-Za-z0-9\\s]/g, ' ').trim().split(/\\s+/).filter(Boolean);",
      '    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();',
      '    if (words.length === 1 && words[0].length >= 2) return words[0].slice(0, 2).toUpperCase();',
      "    return 'TB';",
      '  }',
      '',
      '  function recalc(animate) {',
      '    latest = compute();',
      '    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;',
      '    if (animate && !reduced && window.gsap && typeof window.gsap.to === "function") {',
      '      window.gsap.to(kpiAnim, {',
      '        annualWaste: latest.annualWaste,',
      '        recovery90d: latest.recovery90d,',
      '        paybackDays: latest.paybackDays,',
      '        riskScore: latest.riskScore,',
      '        duration: 0.32,',
      "        ease: 'power2.out',",
      "        overwrite: 'auto',",
      '        onUpdate: function () { paintKpis(kpiAnim); },',
      '        onComplete: function () { paintKpis(latest); }',
      '      });',
      '    } else {',
      '      Object.assign(kpiAnim, latest);',
      '      paintKpis(latest);',
      '    }',
      '    if (visuals) visuals.updateAll(Boolean(animate));',
      '  }',
      '',
      '  function init() {',
      "    const accent = typeof TARGET.accent === 'string' && HEX_RE.test(TARGET.accent) ? TARGET.accent : '#635BFF';",
      "    document.documentElement.style.setProperty('--brand-accent', accent);",
      "    document.title = TARGET.company + ' — ' + TARGET.headline;",
      '',
      '    visuals = createDemoLabVisuals({',
      '      getAccent: function () { return accent; },',
      '      getTarget: function () { return TARGET; },',
      '      getMetrics: function () { return metrics; },',
      '      getCalculated: function () { return latest; }',
      '    });',
      '    visuals.init();',
      '',
      "    const bBadge = document.getElementById('brand-badge');",
      "    const bName = document.getElementById('brand-name');",
      "    const bHead = document.getElementById('brand-headline');",
      "    const bSub = document.getElementById('brand-subhead');",
      "    const bMark = document.querySelector('.brand-mark');",
      '    if (bBadge) bBadge.textContent = TARGET.vertical;',
      '    if (bName) bName.textContent = TARGET.company;',
      '    if (bHead) bHead.textContent = TARGET.headline;',
      '    if (bSub) bSub.textContent = TARGET.subhead;',
      '    if (bMark) bMark.textContent = getMonogram(TARGET.company);',
      '',
      "    const list = document.getElementById('findings-list');",
      '    if (list && Array.isArray(TARGET.findings)) {',
      '      visuals.renderFindingCards(list, TARGET.findings);',
      '    }',
      '',
      '    Object.keys(BOUNDS).forEach(function (key) {',
      '      const slider = document.querySelector(\'#diagnostic-inputs input[type="range"][data-metric="\' + key + \'"]\');',
      '      if (!slider) return;',
      '      slider.value = String(metrics[key]);',
      "      slider.addEventListener('input', function () {",
      '        metrics[key] = clamp(slider.value, BOUNDS[key].min, BOUNDS[key].max, BOUNDS[key].fallback);',
      '        updateReadouts();',
      '        recalc(true);',
      '      });',
      '    });',
      '',
      '    updateReadouts();',
      '    recalc(false);',
      '  }',
      '',
      "  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }",
      '})();'
    ].join('\n');
  }

  function buildHandoverReadme(target, metrics) {
    return [
      target.company + ' — White-Label Interactive Diagnostic Handover',
      '================================================================',
      '',
      'Artifact: ' + target.headline,
      'Vertical: ' + target.vertical,
      'Snapshot Metrics: ' +
        formatUSD(metrics.annualWaste) +
        ' Annualized Exposure | ' +
        formatUSD(metrics.recovery90d) +
        ' 90-Day Recovery | ' +
        metrics.paybackDays +
        ' Days Payback',
      '',
      'WHAT IS INCLUDED',
      '----------------',
      '1. index.html — 100% self-contained single-file HTML5/CSS3/ES6+ application.',
      '   - Zero backend servers, zero database, zero cookies, zero tracking beacons.',
      '   - Full DemoLab reactive data visualizations, photorealistic backdrop (inlined',
      '     or procedural Canvas 2D studio light-field), and GSAP motion choreography.',
      '   - All internal studio tools and seller acquisition banners have been completely stripped.',
      '   - Works directly by double-clicking index.html locally OR hosting on any static CDN.',
      '2. README-HANDOVER.txt — This deployment guide.',
      '',
      'INSTANT 60-SECOND DEPLOYMENT',
      '----------------------------',
      '- Cloudflare Pages: Create project -> Upload Assets -> drag & drop index.html.',
      '- AWS S3 / CloudFront: Upload index.html to bucket root with Content-Type text/html.',
      '- Vercel / Netlify: Drag this folder into the dashboard for instant HTTPS hosting.',
      '- Corporate Trust Center / Docs Subdomain: Host at /diagnostic or embed via iframe.',
      '',
      'CUSTOMIZATION',
      '-------------',
      '- Open index.html in any text editor and locate `const TARGET = {...}` near the bottom',
      '  to adjust brand hex color, copy, findings, or default metrics.',
      ''
    ].join('\n');
  }

  async function obtainCleanBaseHtml() {
    if (window.location.protocol !== 'file:' && typeof window.fetch === 'function') {
      try {
        const res = await window.fetch('./index.html', { cache: 'no-store' });
        if (res.ok) {
          const text = await res.text();
          if (text && text.indexOf('<html') !== -1) {
            return text;
          }
        }
      } catch (_) {
        // Fallback to live DOM serialization below
      }
    }

    // Fallback (e.g., opened via file://): clone live DOM, strip War-Room, seller CTAs & generated viz nodes
    const clone = document.documentElement.cloneNode(true);
    clone
      .querySelectorAll(
        '[data-warroom-only], [data-seller-only], #warroom-drawer, #btn-toggle-warroom, #buyout-banner, #wire-modal, [data-viz-generated]'
      )
      .forEach(function (node) {
        if (node.parentNode) node.parentNode.removeChild(node);
      });
    const bgStageClone = clone.querySelector('#bg-stage');
    if (bgStageClone) {
      bgStageClone.removeAttribute('data-bg-mode');
      bgStageClone.removeAttribute('style');
    }
    const bgPhotoClone = clone.querySelector('#bg-photo');
    if (bgPhotoClone) {
      bgPhotoClone.removeAttribute('style');
    }
    const bgCanvasClone = clone.querySelector('#bg-canvas');
    if (bgCanvasClone) {
      bgCanvasClone.removeAttribute('style');
    }
    clone.querySelectorAll('script').forEach(function (sc) {
      const src = (sc.getAttribute('src') || '').toLowerCase();
      if (src.indexOf('jszip') !== -1 || src.indexOf('engine.js') !== -1) {
        if (sc.parentNode) sc.parentNode.removeChild(sc);
      }
    });
    clone.querySelectorAll('style').forEach(function (st) {
      st.textContent = (st.textContent || '')
        .replace(
          /\/\*[\s]*WARROOM_CSS_START[\s]*\*\/[\s\S]*?\/\*[\s]*WARROOM_CSS_END[\s]*\*\//g,
          ''
        )
        .replace(
          /\/\*[\s]*SELLER_CSS_START[\s]*\*\/[\s\S]*?\/\*[\s]*SELLER_CSS_END[\s]*\*\//g,
          ''
        );
    });

    const serializer = new XMLSerializer();
    const serialized = serializer
      .serializeToString(clone)
      .replace(/\s+xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g, '');
    return '<!DOCTYPE html>\n' + serialized;
  }

  function inlineBackdropImageInHtml(html, dataUri) {
    if (!dataUri) return html;
    // Match <img ... id="bg-photo" ... src="..." ...> regardless of attribute order
    return html.replace(/<img\b[^>]*\bid=["']bg-photo["'][^>]*>/i, function (imgTag) {
      if (/\bsrc=["'][^"']*["']/i.test(imgTag)) {
        return imgTag.replace(/\bsrc=["'][^"']*["']/i, function () {
          return 'src="' + dataUri + '"';
        });
      }
      return imgTag.replace(/\/?>$/, function (end) {
        return ' src="' + dataUri + '"' + end;
      });
    });
  }

  async function compileWhiteLabelHtml(target) {
    const results = await Promise.all([obtainCleanBaseHtml(), fetchStudioBackdropDataUri()]);
    let html = results[0];
    const backdropDataUri = results[1];

    // 1. Strip War-Room & Seller CSS blocks
    html = html.replace(
      /\/\*[\s]*WARROOM_CSS_START[\s]*\*\/[\s\S]*?\/\*[\s]*WARROOM_CSS_END[\s]*\*\//g,
      ''
    );
    html = html.replace(
      /\/\*[\s]*SELLER_CSS_START[\s]*\*\/[\s\S]*?\/\*[\s]*SELLER_CSS_END[\s]*\*\//g,
      ''
    );

    // 2. Strip War-Room HTML block
    html = html.replace(
      /<!--[\s]*WARROOM_START[\s]*-->[\s\S]*?<!--[\s]*WARROOM_END[\s]*-->/g,
      ''
    );

    // 2b. Strip Seller Acquisition Banner & Fedwire Modal blocks
    html = html.replace(
      /<!--[\s]*SELLER_CTA_START[\s]*-->[\s\S]*?<!--[\s]*SELLER_CTA_END[\s]*-->/g,
      ''
    );

    // 3. Strip JSZip & engine.js script tags (leave GSAP CDN for smooth animations)
    html = html.replace(/<script\b[^>]*jszip[^>]*>[\s\S]*?<\/script>/gi, '');
    html = html.replace(/<script\b[^>]*engine\.js[^>]*>[\s\S]*?<\/script>/gi, '');

    // 4. Inline ./assets/bg-studio.webp as base64 data URI on #bg-photo if available
    if (backdropDataUri) {
      html = inlineBackdropImageInHtml(html, backdropDataUri);
    }

    // 5. Update <title> safely
    const safeTitle = escapeHtmlText(target.company + ' — ' + target.headline);
    html = html.replace(/<title>[\s\S]*?<\/title>/i, function () {
      return '<title>' + safeTitle + '</title>';
    });

    // 6. Bake target's sanitized brand accent into :root default so there is zero paint flash
    const safeAccent = sanitizeHexColor(target.accent);
    html = html.replace(/--brand-accent\s*:\s*#[0-9A-Fa-f]{3,6}\s*;/, function () {
      return '--brand-accent: ' + safeAccent + ';';
    });

    // 7. Build sanitized buyer-only snapshot profile reflecting current slider values
    const snapshot = {
      slug: target.slug,
      company: target.company,
      vertical: target.vertical,
      accent: safeAccent,
      priceTier: target.priceTier,
      headline: target.headline,
      subhead: target.subhead,
      defaults: {
        seats: state.activeMetrics.seats,
        monthlySpend: state.activeMetrics.monthlySpend,
        manualHours: state.activeMetrics.manualHours,
        riskExposure: state.activeMetrics.riskExposure
      },
      findings: target.findings
    };

    const standaloneScript = buildStandaloneClientScript(snapshot);
    const scriptTag = '\n<script>\n' + standaloneScript + '\n</script>\n';

    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, function () {
        return scriptTag + '</body>';
      });
    } else {
      html += scriptTag;
    }

    return html;
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
  }

  async function handleExportWhiteLabelZip() {
    if (!state.activeTarget) return;
    const target = state.activeTarget;
    const safeSlug = sanitizeSlug(target.slug || target.company, 'client');

    try {
      const standaloneHtml = await compileWhiteLabelHtml(target);

      if (typeof window.JSZip === 'function') {
        const zip = new window.JSZip();
        zip.file('index.html', standaloneHtml);
        zip.file('README-HANDOVER.txt', buildHandoverReadme(target, state.latestCalculated));
        const zipBlob = await zip.generateAsync({
          type: 'blob',
          compression: 'DEFLATE',
          compressionOptions: { level: 9 }
        });
        triggerBlobDownload(zipBlob, safeSlug + '-trojan-artifact.zip');
        showToast('Exported ' + safeSlug + '-trojan-artifact.zip');
      } else {
        // Graceful offline fallback when JSZip CDN is unavailable
        const htmlBlob = new Blob([standaloneHtml], { type: 'text/html;charset=utf-8' });
        triggerBlobDownload(htmlBlob, safeSlug + '-standalone.html');
        showToast('JSZip offline — exported standalone HTML directly.');
      }
    } catch (_) {
      showToast('Export failed — check browser download permissions.');
    }
  }

  /* =========================================================================
   * 10. Data Loading, DOM Binding & Bootstrap
   * ========================================================================= */

  async function loadConfigData() {
    if (typeof window.fetch === 'function') {
      try {
        const response = await window.fetch('./targets.json', { cache: 'no-store' });
        if (response.ok) {
          const data = await response.json();
          if (
            data &&
            typeof data === 'object' &&
            Array.isArray(data.targets) &&
            data.targets.length > 0
          ) {
            return {
              deadlineIso: sanitizeString(data.deadlineIso, 40, DEFAULT_DEADLINE_ISO),
              revenueGoal: clampNumber(data.revenueGoal, 1000, 10000000, DEFAULT_REVENUE_GOAL),
              stripePaymentLink: sanitizeStripeUrl(data.stripePaymentLink),
              wireConfig: sanitizeWireConfig(data.wireConfig),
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
    dom.btnWireModal = document.getElementById('btn-wire-modal');
    dom.btnExportPreview = document.getElementById('btn-export-preview');

    dom.wireModal = document.getElementById('wire-modal');
    dom.btnCopyWireRequest = document.getElementById('btn-copy-wire-request');
    dom.btnPrintOrderForm = document.getElementById('btn-print-order-form');

    dom.warroomDrawer = document.getElementById('warroom-drawer');
    dom.btnToggleWarroom = document.getElementById('btn-toggle-warroom');
    dom.countdownClock = document.getElementById('countdown-clock');

    dom.pipelineCleared = document.getElementById('pipeline-cleared');
    dom.pipelineProgressBar = document.getElementById('pipeline-progress-bar');
    dom.pipelineCount = document.getElementById('pipeline-count');
    dom.targetSelector = document.getElementById('target-selector');
    dom.pipelineTableBody = document.getElementById('pipeline-table-body');
    dom.formAddTarget = document.getElementById('form-add-target');

    dom.outputEmail = document.getElementById('output-email');
    dom.outputIpAgreement = document.getElementById('output-ip-agreement');
    dom.btnCopyEmail = document.getElementById('btn-copy-email');
    dom.btnMailtoEmail = document.getElementById('btn-mailto-email');
    dom.btnCopyIp = document.getElementById('btn-copy-ip');
    dom.btnCopyUrl = document.getElementById('btn-copy-url');
    dom.btnExportZip = document.getElementById('btn-export-zip');
    dom.btnExportCsv = document.getElementById('btn-export-csv');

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

    // 2. Stripe Lock CTA (prevent broken placeholder navigation, allow real https:// Stripe links)
    if (dom.btnStripeLock) {
      dom.btnStripeLock.addEventListener('click', function (event) {
        const currentHref = dom.btnStripeLock.getAttribute('href') || '';
        if (currentHref === DEFAULT_STRIPE_PLACEHOLDER) {
          event.preventDefault();
          showToast('Configure Stripe Payment Link in targets.json or use Same-Day Fedwire / Invoice.');
          openWireModal();
        }
      });
    }

    // 3. Fedwire Modal open / close & executive actions
    if (dom.btnWireModal) {
      dom.btnWireModal.addEventListener('click', openWireModal);
    }
    if (dom.wireModal) {
      dom.wireModal.querySelectorAll('[data-close-wire-modal]').forEach(function (btn) {
        btn.addEventListener('click', closeWireModal);
      });
      dom.wireModal.addEventListener('click', function (event) {
        if (event.target === dom.wireModal) {
          closeWireModal();
        }
      });
    }
    if (dom.btnCopyWireRequest) {
      dom.btnCopyWireRequest.addEventListener('click', function () {
        const text = buildWireRequestText(state.activeTarget);
        if (text) {
          copyToClipboard(text, 'Copied wire & invoice confirmation request');
        }
      });
    }
    if (dom.btnPrintOrderForm) {
      dom.btnPrintOrderForm.addEventListener('click', function () {
        if (typeof window.print === 'function') {
          window.print();
        }
      });
    }

    // 4. Public Executive Brief (.txt) vs. War-Room Exclusive White-Label ZIP Export
    if (dom.btnExportPreview) {
      dom.btnExportPreview.addEventListener('click', handleDownloadExecutiveBrief);
    }
    if (dom.btnExportZip) {
      dom.btnExportZip.addEventListener('click', handleExportWhiteLabelZip);
    }
    if (dom.btnExportCsv) {
      dom.btnExportCsv.addEventListener('click', handleExportBlitzCsv);
    }

    // 5. War-Room Drawer Toggle & Optional Close Buttons
    if (dom.btnToggleWarroom) {
      dom.btnToggleWarroom.addEventListener('click', toggleWarroom);
    }
    if (dom.warroomDrawer) {
      dom.warroomDrawer.querySelectorAll('[data-close-warroom]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          setWarroomVisibility(true, false);
        });
      });
    }

    // 6. Global Keyboard Shortcuts (Shift+W for War-Room, Escape for modals/drawer)
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (dom.wireModal && !dom.wireModal.hidden) {
          closeWireModal();
          return;
        }
        if (state.warroomOpen) {
          setWarroomVisibility(true, false);
          return;
        }
      }

      if (
        event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        (event.key === 'W' || event.key === 'w') &&
        !isEditableEventTarget(event.target)
      ) {
        event.preventDefault();
        toggleWarroom();
      }
    });

    // 7. War-Room Target Selector
    if (dom.targetSelector) {
      dom.targetSelector.addEventListener('change', function () {
        const selectedSlug = dom.targetSelector.value;
        const rec = findRecordBySlug(selectedSlug);
        if (rec) {
          applyTarget(rec.profile, { animate: true });
          showToast('Switched to ' + rec.profile.company);
        }
      });
    }

    // 8. War-Room Add Target Form
    if (dom.formAddTarget) {
      dom.formAddTarget.addEventListener('submit', handleAddTargetSubmit);
    }

    // 9. War-Room Copy Email, Copy IP Agreement & Copy Shareable URL
    if (dom.btnCopyEmail) {
      dom.btnCopyEmail.addEventListener('click', function () {
        if (dom.outputEmail) {
          copyToClipboard(dom.outputEmail.value, 'Copied 4-sentence executive outreach email');
        }
      });
    }
    if (dom.btnCopyIp) {
      dom.btnCopyIp.addEventListener('click', function () {
        if (dom.outputIpAgreement) {
          copyToClipboard(
            dom.outputIpAgreement.value,
            'Copied 1-page Mutual IP Assignment Agreement'
          );
        }
      });
    }
    if (dom.btnCopyUrl) {
      dom.btnCopyUrl.addEventListener('click', function () {
        const url = buildShareableUrl(state.activeTarget);
        copyToClipboard(url, 'Copied shareable custom preview URL');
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

    // Enforce hidden-by-default War-Room immediately so prospects never glimpse it
    const params = new URLSearchParams(window.location.search);
    const warroomFromQuery = params.get('mode') === 'warroom';
    setWarroomVisibility(warroomFromQuery, warroomFromQuery);

    // Ensure wire modal starts closed
    closeWireModal();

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

    // Load targets.json (or embedded fallback) and seed CRM pipeline
    const loadedConfig = await loadConfigData();
    state.config = {
      deadlineIso: loadedConfig.deadlineIso || DEFAULT_DEADLINE_ISO,
      revenueGoal: loadedConfig.revenueGoal || DEFAULT_REVENUE_GOAL,
      stripePaymentLink: sanitizeStripeUrl(loadedConfig.stripePaymentLink),
      wireConfig: sanitizeWireConfig(loadedConfig.wireConfig)
    };
    hydratePipeline(loadedConfig.targets);

    // Bind UI events
    bindEvents();

    // Start live rolling countdown clock
    startCountdownClock();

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
