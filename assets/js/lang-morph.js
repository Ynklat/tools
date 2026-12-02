/* Ynklat's Hub — 中英切换文字粒子化爆破与重塑引擎（与 Newsroom 同款） */
(function () {
  "use strict";

  var SITE = window.ToolsSite = window.ToolsSite || {};
  var scrollToInstant = SITE.scrollToInstant || function (y) { window.scrollTo(0, y); };

  var langFxCanvas = null;
  var langFxCtx = null;
  var langMorphRaf = null;
  var langMorphActiveEls = [];
  var langMorphHeightTimers = [];
  var sharedSampleCanvas = null;
  var sharedSampleCtx = null;
  var activeMorph = null;

  /* 仅选中互不嵌套的顶级块容器，避免父子双重高度锁定互相打架 */
  var HEIGHT_SELECTOR = ".hero, .stats-grid, .panel, .grid > .card";
  var BADGE_SELECTOR = ".badge";

  function isPillBox(el) {
    return !!(el && el.classList && (
      el.classList.contains("badge") ||
      el.classList.contains("btn") ||
      el.classList.contains("pill")
    ));
  }

  function ensureLangCanvas() {
    if (!langFxCanvas) {
      langFxCanvas = document.createElement("canvas");
      langFxCanvas.className = "lang-fx-canvas";
      langFxCanvas.setAttribute("aria-hidden", "true");
      document.body.appendChild(langFxCanvas);
      langFxCtx = langFxCanvas.getContext("2d", { alpha: true });
    }
    var w = window.innerWidth;
    var h = window.innerHeight;
    var dpr = w <= 900 ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    langFxCanvas.width = Math.round(w * dpr);
    langFxCanvas.height = Math.round(h * dpr);
    langFxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: w, h: h };
  }

  function clearMorphStyles(el) {
    el.classList.remove("i18n-morphing");
    el.style.opacity = "";
    el.style.color = "";
    el.style.clipPath = "";
    el.style.webkitClipPath = "";
    el.style.transition = "";
  }

  function clearHeightAnimations() {
    for (var h = 0; h < langMorphHeightTimers.length; h++) langMorphHeightTimers[h]();
    langMorphHeightTimers = [];
  }

  function cancelLangMorph() {
    if (langMorphRaf) {
      window.cancelAnimationFrame(langMorphRaf);
      langMorphRaf = null;
    }
    for (var i = 0; i < langMorphActiveEls.length; i++) clearMorphStyles(langMorphActiveEls[i]);
    langMorphActiveEls = [];
    clearHeightAnimations();
    if (langFxCtx && langFxCanvas) langFxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }

  function finishActiveMorph() {
    activeMorph = null;
    cancelLangMorph();
  }

  function collectMorphTargets() {
    var nodes = Array.prototype.slice.call(
      document.querySelectorAll("[data-i18n], [data-i18n-html], [data-i18n-morph]")
    );
    var vh = window.innerHeight;
    var vw = window.innerWidth;
    var seen = [];
    var result = [];

    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (seen.indexOf(el) !== -1) continue;
      seen.push(el);
      if (el.hidden) continue;
      /* .badge 使用专属丝滑宽度+交叉淡入动画，不参与文字粒子爆破 */
      if (el.classList && el.classList.contains("badge")) continue;
      if (el.closest && (el.closest(".nav-menu") || el.classList.contains("skip-link"))) continue;
      var cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) continue;
      var rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      if (rect.bottom < -260 || rect.top > vh + 160 || rect.right < 0 || rect.left > vw) continue;
      if (!(el.textContent || "").trim()) continue;
      result.push(el);
    }
    return result;
  }

  function extractVisualLines(el) {
    var lines = [];
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var range = document.createRange();
    var node;

    while ((node = walker.nextNode())) {
      var val = node.nodeValue || "";
      if (!val.trim()) continue;
      range.selectNodeContents(node);
      var nodeRects = range.getClientRects();
      if (!nodeRects || !nodeRects.length) continue;

      if (nodeRects.length === 1) {
        var r0 = nodeRects[0];
        if (r0.width > 0 && r0.height > 0) {
          lines.push({ text: val.replace(/[\r\n]+/g, ""), left: r0.left, top: r0.top, height: r0.height });
        }
        continue;
      }

      var start = 0;
      var len = val.length;
      while (start < len) {
        while (start < len && (val[start] === "\n" || val[start] === "\r")) start++;
        if (start >= len) break;
        range.setStart(node, start);
        range.setEnd(node, start + 1);
        var firstRects = range.getClientRects();
        if (!firstRects || !firstRects.length) { start++; continue; }
        var lineTop = firstRects[0].top;
        var lineLeft = firstRects[0].left;
        var lineH = firstRects[0].height;
        var tol = Math.max(4, lineH * 0.45);

        var lo = start + 1;
        var hi = len;
        while (lo < hi) {
          var mid = (lo + hi + 1) >> 1;
          range.setStart(node, mid - 1);
          range.setEnd(node, mid);
          var mr = range.getClientRects();
          if (mr && mr.length && Math.abs(mr[0].top - lineTop) <= tol) lo = mid;
          else hi = mid - 1;
        }
        var slice = val.slice(start, lo).replace(/[\r\n]+/g, "");
        if (slice) lines.push({ text: slice, left: lineLeft, top: lineTop, height: lineH });
        start = lo;
      }
    }
    return lines;
  }

  function sampleElementPixels(el, maxPts, keepSnapshot, isMobile) {
    var rect = el.getBoundingClientRect();
    var cs = window.getComputedStyle(el);
    var lines = extractVisualLines(el);
    if (!lines.length) return { pts: [], snap: null, color: cs.color || "#35304a" };

    var pad = 6;
    var cw = Math.min(1200, Math.ceil(rect.width + pad * 2));
    var ch = Math.min(720, Math.ceil(rect.height + pad * 2));
    if (cw <= 0 || ch <= 0) return { pts: [], snap: null, color: cs.color || "#35304a" };

    var off, octx;
    if (keepSnapshot) {
      off = document.createElement("canvas");
      off.width = cw;
      off.height = ch;
      octx = off.getContext("2d", { willReadFrequently: true });
    } else {
      if (!sharedSampleCanvas) {
        sharedSampleCanvas = document.createElement("canvas");
        sharedSampleCtx = sharedSampleCanvas.getContext("2d", { willReadFrequently: true });
      }
      off = sharedSampleCanvas;
      if (off.width < cw) off.width = cw;
      if (off.height < ch) off.height = ch;
      octx = sharedSampleCtx;
      octx.clearRect(0, 0, cw, ch);
    }

    var fontSize = parseFloat(cs.fontSize) || 15;
    octx.font = (cs.fontStyle !== "normal" ? cs.fontStyle + " " : "") +
      cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
    var sampleColor = cs.color && cs.color !== "rgba(0, 0, 0, 0)" && cs.color !== "transparent"
      ? cs.color
      : "#826cc2";
    octx.fillStyle = sampleColor;
    octx.textBaseline = "alphabetic";
    octx.textAlign = "left";
    if ("letterSpacing" in octx && cs.letterSpacing && cs.letterSpacing !== "normal") {
      try { octx.letterSpacing = cs.letterSpacing; } catch (e) {}
    }

    var refMetrics = octx.measureText("汉Ag");
    var hasFontBox = refMetrics &&
      typeof refMetrics.fontBoundingBoxAscent === "number" &&
      typeof refMetrics.fontBoundingBoxDescent === "number" &&
      (refMetrics.fontBoundingBoxAscent + refMetrics.fontBoundingBoxDescent) > 0;
    var ascent = hasFontBox
      ? refMetrics.fontBoundingBoxAscent
      : (refMetrics && refMetrics.actualBoundingBoxAscent ? refMetrics.actualBoundingBoxAscent : fontSize * 0.85);
    var descent = hasFontBox
      ? refMetrics.fontBoundingBoxDescent
      : (refMetrics && refMetrics.actualBoundingBoxDescent ? refMetrics.actualBoundingBoxDescent : fontSize * 0.15);
    var glyphH = ascent + descent;

    for (var li = 0; li < lines.length; li++) {
      var ln = lines[li];
      var drawX = ln.left - rect.left + pad;
      var baselineY = ln.top - rect.top + pad + (ln.height - glyphH) * 0.5 + ascent;
      octx.fillText(ln.text, drawX, baselineY);
    }

    var imgData;
    try { imgData = octx.getImageData(0, 0, cw, ch).data; }
    catch (e) { return { pts: [], snap: null, color: sampleColor }; }

    var step = isMobile ? (fontSize >= 28 ? 3 : 2) : (fontSize >= 34 ? 2 : 1);
    var dotSz = step >= 3 ? 2.4 : (step === 2 ? 1.7 : 1.1);
    var pts = [];

    for (var y = 0; y < ch; y += step) {
      for (var x = 0; x < cw; x += step) {
        var idx = (y * cw + x) * 4;
        var a = imgData[idx + 3];
        if (a > 72) {
          pts.push({ x: rect.left - pad + x, y: rect.top - pad + y, a: a / 255, sz: dotSz });
        }
      }
    }

    if (pts.length > maxPts) {
      var stride = pts.length / maxPts;
      var trimmed = [];
      for (var k = 0; k < maxPts; k++) trimmed.push(pts[Math.floor(k * stride)]);
      pts = trimmed;
    }

    return {
      pts: pts,
      color: sampleColor,
      snap: keepSnapshot ? { canvas: off, x: rect.left - pad, y: rect.top - pad, w: cw, h: ch } : null
    };
  }

  function hideMorphTarget(el) {
    el.style.transition = "none";
    if (isPillBox(el)) {
      el.style.color = "transparent";
    } else {
      el.style.opacity = "0";
    }
  }

  /* 为 .badge 胶囊提供丝滑的宽度缓动 + 文字平滑交叉淡变 */
  function animateBadges(badgeEntries) {
    var active = [];
    for (var i = 0; i < badgeEntries.length; i++) {
      var b = badgeEntries[i];
      if (b.oldText === b.newText && Math.abs(b.newW - b.oldW) < 0.5) continue;
      active.push(b);
    }
    if (!active.length) return;

    for (var j = 0; j < active.length; j++) {
      (function (entry) {
        var el = entry.el;
        var prevW = el.style.width;
        var prevOverflow = el.style.overflow;
        var prevTrans = el.style.transition;
        var prevColor = el.style.color;

        el.style.transition = "none";
        el.style.width = entry.oldW.toFixed(2) + "px";
        el.style.overflow = "hidden";
        el.style.color = "transparent";
        void el.offsetWidth;

        el.style.transition =
          "width 520ms cubic-bezier(0.22, 1, 0.36, 1), color 320ms cubic-bezier(0.22, 1, 0.36, 1) 140ms";
        el.style.width = entry.newW.toFixed(2) + "px";
        el.style.color = prevColor;

        var cleaned = false;
        var cleanup = function () {
          if (cleaned) return;
          cleaned = true;
          el.style.transition = "none";
          el.style.width = prevW;
          el.style.overflow = prevOverflow;
          el.style.color = prevColor;
          void el.offsetWidth;
          el.style.transition = prevTrans;
        };
        var tid = window.setTimeout(cleanup, 580);
        langMorphHeightTimers.push(function () { window.clearTimeout(tid); cleanup(); });
      })(active[j]);
    }
  }

  function animateHeights(heightEntries, durationMs) {
    var lockedH = [];
    for (var i = 0; i < heightEntries.length; i++) {
      var he = heightEntries[i];
      if (Math.abs(he.newH - he.oldH) >= 1) {
        lockedH.push({
          el: he.el, oldH: he.oldH, newH: he.newH,
          prevOverflow: he.el.style.overflow, prevTransition: he.el.style.transition
        });
        he.el.style.height = he.oldH.toFixed(2) + "px";
        he.el.style.overflow = "hidden";
      }
    }

    if (lockedH.length) void document.body.offsetHeight;

    for (var hi = 0; hi < lockedH.length; hi++) {
      (function (entry) {
        var node = entry.el;
        node.style.transition = "height " + durationMs + "ms cubic-bezier(0.22, 1, 0.36, 1)";
        node.style.height = entry.newH.toFixed(2) + "px";
        var cleaned = false;
        var cleanup = function () {
          if (cleaned) return;
          cleaned = true;
          node.style.transition = "none";
          node.style.height = "";
          node.style.overflow = entry.prevOverflow;
          void node.offsetHeight;
          node.style.transition = entry.prevTransition;
        };
        var tid = window.setTimeout(cleanup, durationMs + 60);
        langMorphHeightTimers.push(function () { window.clearTimeout(tid); cleanup(); });
      })(lockedH[hi]);
    }

    return lockedH.length > 0;
  }

  function buildElementParticleTargets(el, afterRect, afterPts, br) {
    var inkMinX = afterRect.left;
    var inkMaxX = afterRect.right;
    if (afterPts.length) {
      inkMinX = afterPts[0].x;
      inkMaxX = afterPts[0].x;
      for (var ai = 1; ai < afterPts.length; ai++) {
        if (afterPts[ai].x < inkMinX) inkMinX = afterPts[ai].x;
        if (afterPts[ai].x > inkMaxX) inkMaxX = afterPts[ai].x;
      }
      inkMinX = Math.max(afterRect.left, inkMinX - 3);
      inkMaxX = Math.min(afterRect.right, inkMaxX + 5);
    }
    var inkW = Math.max(12, inkMaxX - inkMinX);

    var fs = parseFloat(window.getComputedStyle(el).fontSize) || 15;
    var padBox = Math.min(54, Math.max(22, fs * 0.95));
    var maxDist = Math.min(52, Math.max(20, fs * 0.92));
    var minX = Math.min(br.left, inkMinX) - padBox;
    var maxX = Math.max(br.right, inkMaxX) + padBox;
    var minY = Math.min(br.top, afterRect.top) - padBox;
    var maxY = Math.max(br.bottom, afterRect.bottom) + padBox;

    return { inkMinX: inkMinX, inkMaxX: inkMaxX, inkW: inkW, minX: minX, maxX: maxX, minY: minY, maxY: maxY, maxDist: maxDist };
  }

  function switchLangWithParticles(nextLang) {
    var applyLang = SITE.applyLang;
    if (!applyLang) return;

    var isMobile = window.innerWidth <= 900;
    var MELT_DUR = 70;
    var DISPERSE_DUR = 520;
    var HOLD_DUR = 70;
    var TAP_HOLD_DUR = 320;
    var WAVE_SPAN = 260;
    var REFORM_DUR = 280;

    /* 连续点击：保持粒子悬浮直接转向新目标 */
    if (activeMorph) {
      var st = activeMorph;
      for (var m0 = 0; m0 < st.morphEls.length; m0++) hideMorphTarget(st.morphEls[m0]);
      st.revealTriggered = false;
      st.reformStarted = false;
      st.morphSnaps = [];

      var curHeights = st.heightEls.map(function (node) {
        return { el: node, curH: node.getBoundingClientRect().height };
      });
      var curBadges = (st.badgeEls || []).map(function (node) {
        return { el: node, curW: node.getBoundingClientRect().width, oldText: node.textContent };
      });
      clearHeightAnimations();

      var savedY2 = window.scrollY;
      applyLang(nextLang);
      if (window.scrollY !== savedY2) scrollToInstant(savedY2);

      var newHeights = curHeights.map(function (entry) {
        return { el: entry.el, oldH: entry.curH, newH: entry.el.getBoundingClientRect().height };
      });
      var newBadges = curBadges.map(function (entry) {
        return {
          el: entry.el,
          oldW: entry.curW,
          newW: entry.el.getBoundingClientRect().width,
          oldText: entry.oldText,
          newText: entry.el.textContent
        };
      });
      st.revealDomEls = [];

      for (var gi = 0; gi < st.groups.length; gi++) {
        var g = st.groups[gi];
        var el = g.el;
        var pillMode = isPillBox(el);
        var prevColor = el.style.color;
        if (pillMode) el.style.color = "";
        var afterRect = el.getBoundingClientRect();
        var sampled = sampleElementPixels(el, g.cap, false, isMobile);
        if (pillMode) el.style.color = prevColor;
        var afterPts = sampled.pts;
        if (!afterPts.length) continue;

        afterPts.sort(function (a, b) { return (a.x - b.x) + (Math.random() - 0.5) * 14; });
        var bounds = buildElementParticleTargets(el, afterRect, afterPts, afterRect);

        var startRightPx = Math.max(0, Math.ceil(afterRect.right - bounds.inkMinX));
        var endRightPx = Math.max(0, Math.floor(afterRect.right - bounds.inkMaxX));
        st.revealDomEls.push({ el: el, startRightPx: startRightPx, endRightPx: endRightPx, pill: pillMode });
        if (!pillMode) {
          el.style.clipPath = "inset(0 " + startRightPx + "px 0 0)";
          el.style.webkitClipPath = "inset(0 " + startRightPx + "px 0 0)";
        }

        g.color = sampled.color;
        var oldList = g.list;
        var newTotal = Math.max(oldList.length, afterPts.length);
        var nextList = [];
        for (var k = 0; k < newTotal; k++) {
          var dp = afterPts[k % afterPts.length];
          var prev = oldList[k % oldList.length];
          var curX = prev ? prev.cx : dp.x;
          var curY = prev ? prev.cy : dp.y;
          var ang = Math.random() * Math.PI * 2;
          var dist = (0.3 + Math.random() * 0.7) * bounds.maxDist;
          var fx = Math.max(bounds.minX, Math.min(bounds.maxX, dp.x + Math.cos(ang) * dist));
          var fy = Math.max(bounds.minY, Math.min(bounds.maxY, dp.y + Math.sin(ang) * dist));
          var reformDelay = Math.max(0, Math.min(1, (dp.x - bounds.inkMinX) / bounds.inkW)) * WAVE_SPAN + Math.random() * 20;

          nextList.push({
            sx: curX, sy: curY, mx: fx, my: fy, rx: fx, ry: fy, cx: curX, cy: curY,
            tx: dp.x, ty: dp.y, ox: dp.x - afterRect.left, oy: dp.y - afterRect.top,
            sz: dp.sz,
            seed: prev ? prev.seed : Math.random() * Math.PI * 2,
            isExtra: !prev, disperseDelay: 0, reformDelay: reformDelay
          });
        }
        g.list = nextList;
      }

      animateBadges(newBadges);
      var anyHeightChange = animateHeights(newHeights, 640);
      if (window.scrollY !== savedY2) scrollToInstant(savedY2);

      st.hasHeightAnim = anyHeightChange;
      st.phase = "floating";
      st.floatStartTs = performance.now();
      st.reformAt = st.floatStartTs + TAP_HOLD_DUR;
      st.totalEndAt = st.reformAt + WAVE_SPAN + REFORM_DUR + 45;
      return;
    }

    /* 首次点击：采样前后像素，文字爆散成粒子并重塑 */
    var targets = collectMorphTargets();
    var badgeEls = Array.prototype.slice.call(document.querySelectorAll(BADGE_SELECTOR));
    var beforeBadges = badgeEls.map(function (el) {
      return { el: el, w: el.getBoundingClientRect().width, oldText: el.textContent };
    });

    if (!targets.length) {
      applyLang(nextLang);
      var quickBadges = beforeBadges.map(function (b) {
        return { el: b.el, oldW: b.w, newW: b.el.getBoundingClientRect().width, oldText: b.oldText, newText: b.el.textContent };
      });
      animateBadges(quickBadges);
      return;
    }

    var globalBudget = isMobile ? 760 : 2400;
    var perElCap = Math.max(65, Math.floor(globalBudget / Math.max(1, targets.length)));

    var heightEls = Array.prototype.slice.call(document.querySelectorAll(HEIGHT_SELECTOR));
    var beforeHeights = heightEls.map(function (el) {
      return { el: el, h: el.getBoundingClientRect().height };
    });

    var beforeData = [];
    for (var i = 0; i < targets.length; i++) {
      var el = targets[i];
      var fs = parseFloat(window.getComputedStyle(el).fontSize) || 15;
      var cap = Math.min(fs >= 32 ? perElCap * 2 : perElCap, isMobile ? 300 : 720);
      var sampled = sampleElementPixels(el, cap, true, isMobile);
      beforeData.push({
        el: el, textBefore: el.textContent,
        rectBefore: el.getBoundingClientRect(), pts: sampled.pts, snap: sampled.snap, cap: cap
      });
    }

    var savedScrollY = window.scrollY;
    applyLang(nextLang);
    if (window.scrollY !== savedScrollY) scrollToInstant(savedScrollY);

    var afterHeights = beforeHeights.map(function (item) {
      return { el: item.el, oldH: item.h, newH: item.el.getBoundingClientRect().height };
    });
    var afterBadges = beforeBadges.map(function (b) {
      return { el: b.el, oldW: b.w, newW: b.el.getBoundingClientRect().width, oldText: b.oldText, newText: b.el.textContent };
    });

    var groups = [];
    var morphEls = [];
    var morphSnaps = [];
    var revealDomEls = [];

    for (var j = 0; j < beforeData.length; j++) {
      var item = beforeData[j];
      var forceMorph = item.el.hasAttribute("data-i18n-morph");
      if (!forceMorph && item.el.textContent === item.textBefore) continue;
      var afterRect = item.el.getBoundingClientRect();
      var afterSampled = sampleElementPixels(item.el, item.cap, false, isMobile);
      var afterPts = afterSampled.pts;
      var fromPts = item.pts;
      if (!fromPts.length && !afterPts.length) continue;

      morphEls.push(item.el);
      if (item.snap) morphSnaps.push(item.snap);

      var pillMode = isPillBox(item.el);
      var bounds = buildElementParticleTargets(item.el, afterRect, afterPts, item.rectBefore);
      var startRightPx = Math.max(0, Math.ceil(afterRect.right - bounds.inkMinX));
      var endRightPx = Math.max(0, Math.floor(afterRect.right - bounds.inkMaxX));
      revealDomEls.push({ el: item.el, startRightPx: startRightPx, endRightPx: endRightPx, pill: pillMode });

      var br = item.rectBefore;
      var ecx = br.left + br.width * 0.5;
      var ecy = br.top + br.height * 0.5;

      fromPts.sort(function (a, b) { return (a.x - b.x) + (Math.random() - 0.5) * 18; });
      afterPts.sort(function (a, b) { return (a.x - b.x) + (Math.random() - 0.5) * 14; });

      var total = Math.max(fromPts.length, afterPts.length);
      var gParticles = [];

      for (var k = 0; k < total; k++) {
        var isExtra = fromPts.length > 0 && k >= fromPts.length;
        var sp = fromPts.length ? fromPts[k % fromPts.length] : afterPts[k % afterPts.length];
        var dp = afterPts.length ? afterPts[k % afterPts.length] : sp;

        var outAng = Math.atan2(sp.y - ecy, sp.x - ecx);
        var ang = outAng + (Math.random() - 0.5) * 1.35;
        var dist = (0.38 + Math.random() * 0.62) * bounds.maxDist;
        var mx = Math.max(bounds.minX, Math.min(bounds.maxX, sp.x + Math.cos(ang) * dist));
        var my = Math.max(bounds.minY, Math.min(bounds.maxY, sp.y + Math.sin(ang) * dist));
        var reformDelay = Math.max(0, Math.min(1, (dp.x - bounds.inkMinX) / bounds.inkW)) * WAVE_SPAN + Math.random() * 20;

        gParticles.push({
          sx: sp.x, sy: sp.y, mx: mx, my: my, rx: mx, ry: my, cx: sp.x, cy: sp.y,
          tx: dp.x, ty: dp.y, ox: dp.x - afterRect.left, oy: dp.y - afterRect.top,
          sz: dp.sz, seed: Math.random() * Math.PI * 2,
          isExtra: isExtra, disperseDelay: Math.random() * 40, reformDelay: reformDelay
        });
      }

      groups.push({ el: item.el, cap: item.cap, color: afterSampled.color, list: gParticles });
    }

    animateBadges(afterBadges);
    if (!groups.length || !morphEls.length) {
      animateHeights(afterHeights, 720);
      return;
    }

    var hasHeightAnim = animateHeights(afterHeights, 760);
    if (window.scrollY !== savedScrollY) scrollToInstant(savedScrollY);

    langMorphActiveEls = morphEls;
    for (var m = 0; m < morphEls.length; m++) hideMorphTarget(morphEls[m]);
    for (var rdi = 0; rdi < revealDomEls.length; rdi++) {
      var rd = revealDomEls[rdi];
      if (!rd.pill) {
        rd.el.style.clipPath = "inset(0 " + rd.startRightPx + "px 0 0)";
        rd.el.style.webkitClipPath = "inset(0 " + rd.startRightPx + "px 0 0)";
      }
    }

    var dim = ensureLangCanvas();
    var state = {
      phase: "dispersing",
      startTs: null,
      floatStartTs: null,
      reformAt: 0,
      totalEndAt: 0,
      reformStarted: false,
      hasHeightAnim: hasHeightAnim,
      revealTriggered: false,
      dim: dim,
      heightEls: heightEls,
      badgeEls: badgeEls,
      groups: groups,
      morphEls: morphEls,
      morphSnaps: morphSnaps,
      revealDomEls: revealDomEls
    };
    activeMorph = state;

    function snapshotReformOrigins(gList) {
      for (var gi = 0; gi < gList.length; gi++) {
        var list = gList[gi].list;
        for (var pi = 0; pi < list.length; pi++) {
          list[pi].rx = list[pi].cx;
          list[pi].ry = list[pi].cy;
        }
      }
    }

    function drawGroupList(c, gList, frameNow, st) {
      var elapsed = frameNow - st.startTs;
      var particleFadeIn = Math.min(1, elapsed / MELT_DUR);
      var floatElapsed = frameNow - st.floatStartTs;
      var liveRects = null;
      if (st.reformStarted && st.hasHeightAnim) {
        liveRects = [];
        for (var rIdx = 0; rIdx < gList.length; rIdx++) {
          liveRects.push(gList[rIdx].el.getBoundingClientRect());
        }
      }

      var lastAlpha = -1;
      for (var gIdx = 0; gIdx < gList.length; gIdx++) {
        var g = gList[gIdx];
        var list = g.list;
        var liveRect = liveRects ? liveRects[gIdx] : null;
        c.fillStyle = g.color;

        for (var pIdx = 0; pIdx < list.length; pIdx++) {
          var p = list[pIdx];
          var x, y, alpha, sz = p.sz;

          if (!st.reformStarted) {
            if (st.phase === "dispersing") {
              var td = Math.max(0, elapsed - p.disperseDelay);
              var u = Math.min(1, td / DISPERSE_DUR);
              var easeOut = 1 - Math.pow(1 - u, 2.35);
              x = p.sx + (p.mx - p.sx) * easeOut;
              y = p.sy + (p.my - p.sy) * easeOut;
              var extraFade = p.isExtra ? Math.min(1, td / 180) : particleFadeIn;
              alpha = extraFade * (0.94 - u * 0.14);
            } else {
              var fu = Math.min(1, floatElapsed / 280);
              var fEase = 1 - Math.pow(1 - fu, 2.6);
              var driftX = Math.sin(frameNow * 0.005 + p.seed) * 1.4;
              var driftY = Math.cos(frameNow * 0.0042 + p.seed * 1.3) * 1.4;
              x = p.sx + (p.mx - p.sx) * fEase + driftX;
              y = p.sy + (p.my - p.sy) * fEase + driftY;
              alpha = 0.84;
            }
          } else {
            var reformElapsed = frameNow - (st.reformAt + p.reformDelay);
            if (reformElapsed < 0) {
              var dX = Math.sin(frameNow * 0.005 + p.seed) * 1.1;
              var dY = Math.cos(frameNow * 0.0042 + p.seed * 1.3) * 1.1;
              x = p.rx + dX;
              y = p.ry + dY;
              alpha = 0.84;
            } else {
              var v = Math.min(1, reformElapsed / REFORM_DUR);
              var easeInOut = v < 0.5
                ? 8 * v * v * v * v
                : 1 - Math.pow(-2 * v + 2, 4) * 0.5;
              var liveTx = liveRect ? (liveRect.left + p.ox) : p.tx;
              var liveTy = liveRect ? (liveRect.top + p.oy) : p.ty;
              x = p.rx + (liveTx - p.rx) * easeInOut;
              y = p.ry + (liveTy - p.ry) * easeInOut;
              var settleFade = v > 0.65 ? Math.max(0, 1 - (v - 0.65) / 0.35) : 1;
              alpha = (0.84 + 0.16 * v) * settleFade;
            }
          }

          p.cx = x;
          p.cy = y;

          if (alpha > 0.03) {
            if (Math.abs(alpha - lastAlpha) > 0.04) {
              c.globalAlpha = alpha;
              lastAlpha = alpha;
            }
            c.fillRect(x - sz * 0.5, y - sz * 0.5, sz, sz);
          }
        }
      }
      c.globalAlpha = 1;
    }

    function frame(frameNow) {
      var st = activeMorph;
      if (!st) return;

      if (st.startTs === null) {
        st.startTs = frameNow;
        st.floatStartTs = frameNow;
        st.reformAt = frameNow + DISPERSE_DUR + HOLD_DUR;
        st.totalEndAt = st.reformAt + WAVE_SPAN + REFORM_DUR + 45;
      }

      langFxCtx.clearRect(0, 0, st.dim.w, st.dim.h);

      if (frameNow >= st.totalEndAt) {
        finishActiveMorph();
        return;
      }

      var elapsed = frameNow - st.startTs;
      if (st.phase === "dispersing" && elapsed < MELT_DUR && st.morphSnaps.length) {
        var meltAlpha = 1 - elapsed / MELT_DUR;
        langFxCtx.globalAlpha = meltAlpha * meltAlpha;
        for (var sn = 0; sn < st.morphSnaps.length; sn++) {
          var sObj = st.morphSnaps[sn];
          langFxCtx.drawImage(sObj.canvas, sObj.x, sObj.y, sObj.w, sObj.h);
        }
      }

      if (!st.reformStarted && frameNow >= st.reformAt) {
        st.reformStarted = true;
        st.phase = "reforming";
        snapshotReformOrigins(st.groups);
      }

      if (st.reformStarted) {
        var rElapsed = frameNow - st.reformAt;
        if (!st.revealTriggered && rElapsed >= REFORM_DUR * 0.56) {
          st.revealTriggered = true;
          var rDur = Math.round(WAVE_SPAN + REFORM_DUR * 0.34);
          var transStr = "clip-path " + rDur + "ms linear, -webkit-clip-path " + rDur + "ms linear";
          for (var ri = 0; ri < st.revealDomEls.length; ri++) {
            var rv = st.revealDomEls[ri];
            if (rv.pill) {
              var curT = rv.el.style.transition;
              var colorT = "color 240ms cubic-bezier(0.22, 1, 0.36, 1)";
              rv.el.style.transition = curT && curT !== "none" ? (curT + ", " + colorT) : colorT;
              rv.el.style.color = "";
            } else {
              rv.el.style.opacity = "1";
              void rv.el.offsetWidth;
              rv.el.style.transition = transStr;
              rv.el.style.clipPath = "inset(0 " + rv.endRightPx + "px 0 0)";
              rv.el.style.webkitClipPath = "inset(0 " + rv.endRightPx + "px 0 0)";
            }
          }
        }
      }

      if (st.groups.length) drawGroupList(langFxCtx, st.groups, frameNow, st);
      langMorphRaf = window.requestAnimationFrame(frame);
    }

    langMorphRaf = window.requestAnimationFrame(frame);
  }

  SITE.switchLangWithParticles = switchLangWithParticles;
})();
