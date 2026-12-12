(function () {
  'use strict';

  /* =========================================================================
   * TrojanBlitz Core Engine (Pure Vanilla ES6+, Zero Dependencies, XSS-Safe)
   * ========================================================================= */

  const STORAGE_KEY = 'trojanblitz_pipeline_v1';
  const DEFAULT_DEADLINE_ISO = '2026-12-14T23:30:00Z';
  const DEFAULT_REVENUE_GOAL = 47000;
  const DEFAULT_ACCENT = '#635BFF';
  const DEFAULT_STRIPE_PLACEHOLDER = 'REPLACE_WITH_STRIPE_PAYMENT_LINK';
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
      stripePaymentLink: DEFAULT_STRIPE_PLACEHOLDER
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
    countdownTimerId: null,
    toastTimerId: null
  };

  /* Cached DOM References (bound strictly to Shared DOM ID Contract) */
  const dom = {};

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
    const stripePaymentLink = sanitizeStripeUrl(
      src.stripePaymentLink || state.config.stripePaymentLink
    );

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
      const displayNodes = document.querySelectorAll('[data-metric-display="' + key + '"]');
      displayNodes.forEach(function (node) {
        node.textContent = formatters[key](val);
      });
      const slider = dom.sliders[key];
      if (slider) {
        const min = Number(slider.min) || 0;
        const max = Number(slider.max) || 100;
        const pct = max > min ? Math.min(100, Math.max(0, ((val - min) / (max - min)) * 100)) : 0;
        const pctStr = pct.toFixed(1) + '%';
        slider.style.setProperty('--range-progress', pctStr);
        slider.style.setProperty('--slider-pct', pctStr);
        slider.style.background =
          'linear-gradient(to right, var(--brand-accent) 0%, var(--brand-accent) ' +
          pctStr +
          ', #E5E7EB ' +
          pctStr +
          ', #E5E7EB 100%)';
      }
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

    updateGenerators();
  }

  /* =========================================================================
   * 4. Target Hydration & Safe DOM Rendering
   * ========================================================================= */

  function renderFindings(findings) {
    if (!dom.findingsList) return;
    clearElement(dom.findingsList);

    findings.forEach(function (item) {
      const card = document.createElement('article');
      card.className = 'finding-card';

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

      card.appendChild(badge);
      card.appendChild(title);
      card.appendChild(impact);
      dom.findingsList.appendChild(card);
    });
  }

  function animateTargetEntrance() {
    if (
      prefersReducedMotion() ||
      typeof window.gsap !== 'object' ||
      window.gsap === null ||
      typeof window.gsap.fromTo !== 'function'
    ) {
      return;
    }
    const cards = dom.findingsList ? dom.findingsList.querySelectorAll('.finding-card') : [];
    if (cards.length > 0) {
      window.gsap.fromTo(
        cards,
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.34,
          stagger: 0.06,
          ease: 'power2.out',
          overwrite: 'auto'
        }
      );
    }
  }

  function applyTarget(target, options) {
    const opts = options || {};
    const safeTarget = sanitizeTarget(target, { isCustom: target && target.isCustom });
    state.activeTarget = safeTarget;

    // 1. Dynamic brand accent (strictly regex-validated hex)
    document.documentElement.style.setProperty('--brand-accent', safeTarget.accent);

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

    // 5. Findings (strict createElement + textContent)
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
        safeTarget.stripePaymentLink || state.config.stripePaymentLink
      );
      dom.btnStripeLock.setAttribute('href', safeStripe);
      dom.btnStripeLock.setAttribute('data-stripe-configured', safeStripe === DEFAULT_STRIPE_PLACEHOLDER ? 'false' : 'true');
    }

    // 7. Recalculate KPIs + Generators
    recalculateAndRenderKpis(opts.animate !== false);
    if (opts.animate !== false) {
      animateTargetEntrance();
    }

    // 8. Sync War-Room selector & active pipeline highlight
    renderTargetSelector();
    renderPipelineTable();
  }

  /* =========================================================================
   * 5. War-Room Drawer, Toggle, Shift+W & 72-Hour Countdown Clock
   * ========================================================================= */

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
    const deadlineMs = Date.parse(state.config.deadlineIso || DEFAULT_DEADLINE_ISO);
    const targetMs = Number.isFinite(deadlineMs) ? deadlineMs : Date.parse(DEFAULT_DEADLINE_ISO);
    const diffMs = targetMs - Date.now();

    if (diffMs <= 0) {
      dom.countdownClock.textContent = '00h 00m 00s — DEADLINE REACHED';
      return;
    }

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
    dom.wireModal.hidden = false;
    dom.wireModal.setAttribute('aria-hidden', 'false');
    const closeBtn = dom.wireModal.querySelector('[data-close-wire-modal]');
    if (closeBtn && typeof closeBtn.focus === 'function') {
      closeBtn.focus();
    }
  }

  function closeWireModal() {
    if (!dom.wireModal) return;
    dom.wireModal.hidden = true;
    dom.wireModal.setAttribute('aria-hidden', 'true');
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
        tr.style.backgroundColor = 'rgba(99, 91, 255, 0.05)';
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
      loadBtn.className = isActive ? 'btn btn-primary btn-sm pipeline-load-btn' : 'btn btn-secondary btn-sm pipeline-load-btn';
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

  function buildShareableUrl(target) {
    const t = target || state.activeTarget;
    if (!t) return getBasePageUrl();
    const base = getBasePageUrl();

    if (!t.isCustom && state.builtInSlugs.has(t.slug)) {
      return base + '?t=' + encodeURIComponent(t.slug);
    }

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
        seats: state.activeMetrics.seats,
        monthlySpend: state.activeMetrics.monthlySpend,
        manualHours: state.activeMetrics.manualHours,
        riskExposure: state.activeMetrics.riskExposure
      },
      findings: t.findings
    };
    const encoded = encodeBase64Url(JSON.stringify(compactPayload));
    return base + '#cfg=' + encoded;
  }

  function buildOutreachEmail(target, metrics, shareUrl) {
    return [
      'Subject: Built a live ' + target.vertical + ' workbench for ' + target.company,
      '',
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
      'If it belongs on your site or in Monday\'s pipeline, you can lock deployment (' +
        formatUSD(target.priceTier) +
        ') or exclusive full source IP ownership (' +
        formatUSD(target.buyoutPrice) +
        ') directly on the page for same-day Monday 5:30 PM CST handover.'
    ].join('\n\n');
  }

  function buildIpAgreement(target) {
    const todayFormatted = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });

    return [
      'MUTUAL INTELLECTUAL PROPERTY ASSIGNMENT & EXCLUSIVE SOURCE TRANSFER AGREEMENT',
      '==============================================================================',
      'Effective Date: ' + todayFormatted,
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
        ' USD (Dedicated Branded Deployment License) — no later than Monday, December 14, 2026',
      '   at 5:30 PM CST, Assignor delivers the complete white-label software package.',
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
        target.company +
        ' — IP Transfer" constitutes binding electronic acceptance of this Agreement.',
      '',
      'Assignor Signature: __________________________   Date: ' + todayFormatted,
      'Assignee (' + target.company + '): __________________________   Date: ______________'
    ].join('\n');
  }

  function updateGenerators() {
    if (!state.activeTarget) return;
    const shareUrl = buildShareableUrl(state.activeTarget);
    if (dom.outputEmail) {
      dom.outputEmail.value = buildOutreachEmail(
        state.activeTarget,
        state.latestCalculated,
        shareUrl
      );
    }
    if (dom.outputIpAgreement) {
      dom.outputIpAgreement.value = buildIpAgreement(state.activeTarget);
    }
  }

  /* =========================================================================
   * 9. JSZip Single-File White-Label Client Export
   * ========================================================================= */

  function buildStandaloneClientScript(snapshotProfile) {
    const profileJson = safeJsonForScript(snapshotProfile);
    return [
      '(function () {',
      "  'use strict';",
      '  const TARGET = ' + profileJson + ';',
      '  const HEX_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;',
      "  const STRIPE_PLACEHOLDER = 'REPLACE_WITH_STRIPE_PAYMENT_LINK';",
      '  const BOUNDS = {',
      '    seats: { min: 10, max: 2000, fallback: 180 },',
      '    monthlySpend: { min: 5000, max: 500000, fallback: 55000 },',
      '    manualHours: { min: 10, max: 1000, fallback: 160 },',
      '    riskExposure: { min: 10, max: 100, fallback: 88 }',
      '  };',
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
      '  function safeUrl(u) {',
      "    if (typeof u !== 'string') return STRIPE_PLACEHOLDER;",
      '    const t = u.trim();',
      '    if (!t || t === STRIPE_PLACEHOLDER) return STRIPE_PLACEHOLDER;',
      "    try { const p = new URL(t); return p.protocol === 'https:' ? p.href : STRIPE_PLACEHOLDER; } catch (_) { return STRIPE_PLACEHOLDER; }",
      '  }',
      '  function clearNode(el) {',
      '    if (!el) return;',
      '    while (el.firstChild) el.removeChild(el.firstChild);',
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
      '      document.querySelectorAll(\'[data-metric-display="\' + k + \'"]\').forEach(function (n) {',
      '        n.textContent = fmt[k](metrics[k]);',
      '      });',
      '      const inp = document.querySelector(\'#diagnostic-inputs input[type="range"][data-metric="\' + k + \'"]\');',
      '      if (inp) {',
      '        const min = Number(inp.min) || 0;',
      '        const max = Number(inp.max) || 100;',
      '        const pct = max > min ? Math.min(100, Math.max(0, ((metrics[k] - min) / (max - min)) * 100)) : 0;',
      "        const pctStr = pct.toFixed(1) + '%';",
      "        inp.style.setProperty('--range-progress', pctStr);",
      "        inp.style.setProperty('--slider-pct', pctStr);",
      "        inp.style.background = 'linear-gradient(to right, var(--brand-accent) 0%, var(--brand-accent) ' + pctStr + ', #E5E7EB ' + pctStr + ', #E5E7EB 100%)';",
      '      }',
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
      '  }',
      '',
      '  function showToast(msg) {',
      "    const t = document.getElementById('toast');",
      '    if (!t) return;',
      '    t.textContent = msg;',
      '    t.hidden = false;',
      "    t.setAttribute('data-visible', 'true');",
      "    setTimeout(function () { t.setAttribute('data-visible', 'false'); t.hidden = true; }, 3000);",
      '  }',
      '',
      '  function init() {',
      "    const accent = typeof TARGET.accent === 'string' && HEX_RE.test(TARGET.accent) ? TARGET.accent : '#635BFF';",
      "    document.documentElement.style.setProperty('--brand-accent', accent);",
      "    document.title = TARGET.company + ' — ' + TARGET.headline;",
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
      '      clearNode(list);',
      '      TARGET.findings.forEach(function (item) {',
      "        const card = document.createElement('article');",
      "        card.className = 'finding-card';",
      "        const badge = document.createElement('span');",
      "        const sev = item.severity === 'High' ? 'severity-high' : item.severity === 'Quick Win' ? 'severity-quick-win' : 'severity-medium';",
      "        badge.className = 'finding-badge ' + sev;",
      '        badge.textContent = item.severity;',
      "        const h = document.createElement('h3');",
      "        h.className = 'finding-title';",
      '        h.textContent = item.title;',
      "        const p = document.createElement('p');",
      "        p.className = 'finding-impact';",
      '        p.textContent = item.impact;',
      '        card.appendChild(badge); card.appendChild(h); card.appendChild(p);',
      '        list.appendChild(card);',
      '      });',
      '    }',
      '',
      '    document.querySelectorAll("[data-price-tier]").forEach(function (el) { el.textContent = fmtUSD(TARGET.priceTier); });',
      '    document.querySelectorAll("[data-buyout-price]").forEach(function (el) { el.textContent = fmtUSD(TARGET.buyoutPrice); });',
      '    document.querySelectorAll("[data-wire-company]").forEach(function (el) { el.textContent = TARGET.company; });',
      '    document.querySelectorAll("[data-wire-amount]").forEach(function (el) { el.textContent = fmtUSD(TARGET.buyoutPrice); });',
      '',
      "    const stripeBtn = document.getElementById('btn-stripe-lock');",
      '    if (stripeBtn) {',
      '      const href = safeUrl(TARGET.stripePaymentLink);',
      "      stripeBtn.setAttribute('href', href);",
      '      if (href === STRIPE_PLACEHOLDER) {',
      "        stripeBtn.addEventListener('click', function (e) {",
      '          e.preventDefault();',
      "          showToast('Use Monday Fedwire Transfer or configure Stripe Payment Link.');",
      '        });',
      '      }',
      '    }',
      '',
      "    const wireModal = document.getElementById('wire-modal');",
      "    const wireOpen = document.getElementById('btn-wire-modal');",
      '    function closeWire() { if (wireModal) { wireModal.hidden = true; wireModal.setAttribute("aria-hidden", "true"); } }',
      '    if (wireOpen && wireModal) {',
      "      wireOpen.addEventListener('click', function () { wireModal.hidden = false; wireModal.setAttribute('aria-hidden', 'false'); });",
      "      wireModal.querySelectorAll('[data-close-wire-modal]').forEach(function (btn) { btn.addEventListener('click', closeWire); });",
      "      wireModal.addEventListener('click', function (e) { if (e.target === wireModal) closeWire(); });",
      "      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !wireModal.hidden) closeWire(); });",
      '    }',
      '',
      "    const exportBtn = document.getElementById('btn-export-preview');",
      '    if (exportBtn) {',
      "      exportBtn.addEventListener('click', function () {",
      '        const brief = [',
      "          'EXECUTIVE DIAGNOSTIC BRIEF — ' + TARGET.company,",
      "          'Vertical: ' + TARGET.vertical,",
      "          'Headline: ' + TARGET.headline,",
      "          '--------------------------------------------------',",
      "          'Annualized Waste / Exposure: ' + fmtUSD(latest.annualWaste),",
      "          '90-Day Recoverable Value:    ' + fmtUSD(latest.recovery90d),",
      "          'Projected Payback Period:    ' + latest.paybackDays + ' Days',",
      "          'Composite Risk Score:        ' + latest.riskScore + ' / 100',",
      "          '--------------------------------------------------',",
      "          'Assumptions: ' + fmtNum(metrics.seats) + ' seats | ' + fmtUSD(metrics.monthlySpend) + '/mo spend | ' + fmtNum(metrics.manualHours) + ' manual hrs/mo | ' + metrics.riskExposure + '/100 baseline risk'",
      "        ].join('\\n');",
      "        const blob = new Blob([brief], { type: 'text/plain;charset=utf-8' });",
      '        const url = URL.createObjectURL(blob);',
      "        const a = document.createElement('a');",
      '        a.href = url;',
      "        a.download = TARGET.slug + '-executive-brief.txt';",
      '        document.body.appendChild(a); a.click(); document.body.removeChild(a);',
      '        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);',
      "        showToast('Downloaded executive brief');",
      '      });',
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
      '   - All internal studio tools have been completely stripped.',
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
      '  to adjust brand hex color, copy, findings, default metrics, or your Stripe checkout link.',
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

    // Fallback (e.g., opened via file://): clone live DOM, strip War-Room nodes & scripts, serialize via XMLSerializer
    const clone = document.documentElement.cloneNode(true);
    clone
      .querySelectorAll('[data-warroom-only], #warroom-drawer, #btn-toggle-warroom')
      .forEach(function (node) {
        if (node.parentNode) node.parentNode.removeChild(node);
      });
    clone.querySelectorAll('script').forEach(function (sc) {
      const src = (sc.getAttribute('src') || '').toLowerCase();
      if (src.indexOf('jszip') !== -1 || src.indexOf('engine.js') !== -1) {
        if (sc.parentNode) sc.parentNode.removeChild(sc);
      }
    });
    clone.querySelectorAll('style').forEach(function (st) {
      st.textContent = (st.textContent || '').replace(
        /\/\*[\s]*WARROOM_CSS_START[\s]*\*\/[\s\S]*?\/\*[\s]*WARROOM_CSS_END[\s]*\*\//g,
        ''
      );
    });

    const serializer = new XMLSerializer();
    const serialized = serializer
      .serializeToString(clone)
      .replace(/\s+xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g, '');
    return '<!DOCTYPE html>\n' + serialized;
  }

  async function compileWhiteLabelHtml(target) {
    let html = await obtainCleanBaseHtml();

    // 1. Strip War-Room CSS block
    html = html.replace(
      /\/\*[\s]*WARROOM_CSS_START[\s]*\*\/[\s\S]*?\/\*[\s]*WARROOM_CSS_END[\s]*\*\//g,
      ''
    );

    // 2. Strip War-Room HTML block
    html = html.replace(
      /<!--[\s]*WARROOM_START[\s]*-->[\s\S]*?<!--[\s]*WARROOM_END[\s]*-->/g,
      ''
    );

    // 3. Strip JSZip & engine.js script tags (leave GSAP CDN for smooth animations)
    html = html.replace(/<script\b[^>]*jszip[^>]*>[\s\S]*?<\/script>/gi, '');
    html = html.replace(/<script\b[^>]*engine\.js[^>]*>[\s\S]*?<\/script>/gi, '');

    // 4. Update <title> safely
    const safeTitle = escapeHtmlText(target.company + ' — ' + target.headline);
    html = html.replace(/<title>[\s\S]*?<\/title>/i, '<title>' + safeTitle + '</title>');

    // 5. Bake target's sanitized brand accent into :root default so there is zero paint flash
    const safeAccent = sanitizeHexColor(target.accent);
    html = html.replace(/--brand-accent\s*:\s*#[0-9A-Fa-f]{3,6}\s*;/, '--brand-accent: ' + safeAccent + ';');

    // 6. Build sanitized snapshot profile reflecting current slider values
    const snapshot = {
      slug: target.slug,
      company: target.company,
      vertical: target.vertical,
      accent: safeAccent,
      priceTier: target.priceTier,
      buyoutPrice: target.buyoutPrice,
      headline: target.headline,
      subhead: target.subhead,
      stripePaymentLink: sanitizeStripeUrl(
        target.stripePaymentLink || state.config.stripePaymentLink
      ),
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
          if (data && typeof data === 'object' && Array.isArray(data.targets) && data.targets.length > 0) {
            return {
              deadlineIso: sanitizeString(data.deadlineIso, 40, DEFAULT_DEADLINE_ISO),
              revenueGoal: clampNumber(data.revenueGoal, 1000, 10000000, DEFAULT_REVENUE_GOAL),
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
      monthlySpend: document.querySelector('#diagnostic-inputs input[type="range"][data-metric="monthlySpend"]'),
      manualHours: document.querySelector('#diagnostic-inputs input[type="range"][data-metric="manualHours"]'),
      riskExposure: document.querySelector('#diagnostic-inputs input[type="range"][data-metric="riskExposure"]')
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
    dom.btnCopyUrl = document.getElementById('btn-copy-url');
    dom.btnExportZip = document.getElementById('btn-export-zip');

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

    // 2. Stripe Lock CTA (prevent broken placeholder navigation, allow real https:// links)
    if (dom.btnStripeLock) {
      dom.btnStripeLock.addEventListener('click', function (event) {
        const currentHref = dom.btnStripeLock.getAttribute('href') || '';
        if (currentHref === DEFAULT_STRIPE_PLACEHOLDER) {
          event.preventDefault();
          showToast('Configure Stripe Payment Link in targets.json or use Monday Fedwire Transfer.');
          openWireModal();
        }
      });
    }

    // 3. Fedwire Modal open / close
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

    // 4. White-Label ZIP Export buttons
    if (dom.btnExportPreview) {
      dom.btnExportPreview.addEventListener('click', handleExportWhiteLabelZip);
    }
    if (dom.btnExportZip) {
      dom.btnExportZip.addEventListener('click', handleExportWhiteLabelZip);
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

    // 9. War-Room Copy Email & Copy Shareable URL
    if (dom.btnCopyEmail) {
      dom.btnCopyEmail.addEventListener('click', function () {
        if (dom.outputEmail) {
          copyToClipboard(dom.outputEmail.value, 'Copied 4-sentence executive outreach email');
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

    // Load targets.json (or embedded fallback) and seed CRM pipeline
    const loadedConfig = await loadConfigData();
    state.config = {
      deadlineIso: loadedConfig.deadlineIso || DEFAULT_DEADLINE_ISO,
      revenueGoal: loadedConfig.revenueGoal || DEFAULT_REVENUE_GOAL,
      stripePaymentLink: sanitizeStripeUrl(loadedConfig.stripePaymentLink)
    };
    hydratePipeline(loadedConfig.targets);

    // Bind UI events
    bindEvents();

    // Start 72-hour countdown clock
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
