/* ==========================================================================
   Tools — 顶栏滚动状态、更多胶囊菜单、返回总汇、中英粒子切换与深浅色过渡
   ========================================================================== */
(function () {
  "use strict";

  var SITE = window.ToolsSite = window.ToolsSite || {};
  var topEl = document.getElementById("site-top");
  var themeBtn = document.getElementById("theme-toggle");
  var langBtn = document.getElementById("lang-toggle");
  var LANG_KEY = "site-lang";
  var langListeners = [];

  var I18N = {
    zh: {
      "skip": "跳到工具列表",
      "home.title": '顺手的<span class="hl">小工具</span>。',
      "home.lead": "一个完全独立的小工具集合页，随时往里放自己的网页小工具与趣味实验。",
      "card.gyro.tag": "传感器实验",
      "card.gyro.title": "陀螺仪麦克风",
      "card.gyro.desc": "读取设备陀螺仪的三轴细微角速度抖动，实时分析频谱并反推外部声音轮廓与可播放音频。",
      "card.radar.tag": "隐私与权限",
      "card.radar.title": "网页隐私雷达",
      "card.radar.desc": "检测浏览器权限与能力、网页默认读取的设备指纹，并附带可监控任意网页读取行为的浏览器扩展。",
      "card.open": "打开工具 →",

      "gyro.badge": "待机中",
      "gyro.title": "陀螺仪麦克风",
      "gyro.lead": "读取设备陀螺仪的三轴角速度微震，滤除姿态漂移后进行频谱分析与声波反推还原。",
      "gyro.btnStart": "启动陀螺仪监听",
      "gyro.btnCalib": "校准静默底噪",
      "gyro.btnVoice": "语音校准",
      "gyro.btnDemo": "桌面模拟测试",
      "gyro.modeGyro": "纯陀螺仪",
      "gyro.modeFusion": "陀螺仪+加速度",
      "gyro.voiceTag": "语音校准中",
      "gyro.voicePrompt": "请平稳说出：“现在开始录制”",
      "gyro.gainLabel": "信号放大倍数",
      "gyro.hpLabel": "高通去漂移强度",
      "gyro.presetLabel": "模拟声源：",
      "gyro.presetVoice": "近场低频人声",
      "gyro.presetBass": "重低音鼓点",
      "gyro.presetKnock": "桌面敲击",
      "gyro.presetQuiet": "环境静默",
      "gyro.notice": "提示：手机端需通过 HTTPS 访问并授权「动作与方向」；先做「静默底噪」再点「语音校准」说一句“现在开始录制”，可自动优化三轴灵敏度与增益。",
      "gyro.stat1Label": "声震状态反推",
      "gyro.stat1Val": "等待启动",
      "gyro.stat1Sub": "未采集到信号",
      "gyro.stat2Label": "实时采样率 / 带宽",
      "gyro.stat2Sub": "上限 0.0 Hz",
      "gyro.stat3Label": "主震动频率",
      "gyro.stat3Sub": "能量 -∞ dB",
      "gyro.stat4Label": "三轴微震 (°/s)",
      "gyro.viz1Title": "微震声波示波器",
      "gyro.viz1Meta": "高通滤波后合成声压轮廓",
      "gyro.viz2Title": "实时频谱与声纹瀑布图",
      "gyro.viz2Meta": "FFT 频率分布 + 时间声谱",
      "gyro.recTitle": "声音反推录制与听觉还原",
      "gyro.recMeta": "未录制",
      "gyro.btnRecord": "开始录制片段",
      "gyro.btnPlay": "播放反推声音",
      "gyro.btnExport": "导出 WAV",
      "gyro.shiftLabel": "听觉倍频",
      "gyro.shift1": "1× 原速",
      "gyro.shift4": "4× 倍频",
      "gyro.shift8": "8× 高频",
      "gyro.denoiseLabel": "环境降噪",
      "gyro.denoiseOff": "关闭",
      "gyro.denoiseMed": "标准降噪",
      "gyro.denoiseStrong": "强效降噪",
      "gyro.recHint": "播放与导出均会经过谱减噪声门与带通滤波处理：标准降噪可抹平底噪沙沙声，强效降噪会进一步压制静默段杂音并突出人声或敲击轮廓。",
      "gyro.infoTitle": "工作原理与物理限制",
      "gyro.info1Title": "1. 声波如何驱动陀螺仪",
      "gyro.info1Body": "手机内的 MEMS 陀螺仪通过微米级震动质量块感应角速度，外部声波（尤其是低频人声、音箱低音与桌面传导震动）会引起芯片封装及悬臂梁的极微小共振。",
      "gyro.info2Title": "2. 语音校准与降噪还原",
      "gyro.info2Body": "说出“现在开始录制”进行语音校准后，系统会学习当前摆放姿态下响应最灵敏的轴向权重与语音频段，并在回放时结合噪声门与带通滤波抑制环境底噪。",
      "gyro.info3Title": "3. 浏览器采样率天花板",
      "gyro.info3Body": "出于隐私保护，现代手机浏览器会将网页端传感器采样率限制在 60 Hz 左右，无法像真麦克风一样清晰还原完整对话，但能真实捕捉节拍、重低音、敲击与近场强声波的震动特征。",

      "radar.badge": "检测中…",
      "radar.title": "网页隐私雷达",
      "radar.lead": "检测当前浏览器拥有哪些权限与硬件能力、网页默认能直接读到什么信息，并提供配套扩展用于监控任意打开的网页。",
      "radar.stat1Label": "已允许权限",
      "radar.stat1Sub": "无需弹窗即可读取",
      "radar.stat2Label": "询问中权限",
      "radar.stat2Sub": "调用时会弹窗确认",
      "radar.stat3Label": "已拒绝权限",
      "radar.stat3Sub": "网页读取会被拦截",
      "radar.stat4Label": "默认暴露指纹",
      "radar.stat4Sub": "免授权直接可读项",
      "radar.p1Title": "浏览器权限与能力全景",
      "radar.p1Sub": "实时查询当前浏览器对各类敏感权限的授权状态与硬件 API 支持情况",
      "radar.btnRefresh": "重新检测",
      "radar.col1Title": "敏感权限状态 (Permissions API)",
      "radar.col2Title": "浏览器能力与安全上下文",
      "radar.p2Title": "网页免授权即可直接读取的信息",
      "radar.p2Sub": "只要打开网页，JS 无需弹窗即可直接尝试读取以下信息（下方展示本页实际读到的结果）",
      "radar.btnExport": "导出体检 JSON",
      "radar.p3Title": "权限读取测试沙盒",
      "radar.p3Sub": "模拟网页主动读取敏感数据，验证当前浏览器会不会放行，以及是否能真实读到内容（装好扩展后可同步在扩展弹窗中观察拦截记录）",
      "radar.btnClear": "清空记录",
      "radar.testGeo": "试读地理位置",
      "radar.testClip": "试读剪贴板",
      "radar.testMic": "试读麦克风",
      "radar.testBattery": "试读电池状态",
      "radar.testStorage": "试读 localStorage",
      "radar.testCookie": "试读 Cookie",
      "radar.emptyTip": "点击上方任意按钮，立即测试网页能否成功读取对应信息。",
      "radar.p4Title": "如何监控任意打开的第三方网页？",
      "radar.p4Sub": "由于浏览器同源策略限制，普通网页无法窥探其他标签页的行为；仓库内已为你附带完整的 Chrome / Edge 扩展源码。",
      "radar.step1Title": "打开浏览器扩展管理页",
      "radar.step1Body": "在 Chrome 或 Edge 地址栏输入 <code>chrome://extensions</code>（Edge 为 <code>edge://extensions</code>），打开右上角的「开发者模式」。",
      "radar.step2Title": "加载已解压的扩展程序",
      "radar.step2Body": "点击「加载已解压的扩展程序」，选择本项目下的 <code>privacy-radar/extension</code> 文件夹即可完成安装。",
      "radar.step3Title": "打开任意网页查看实时记录",
      "radar.step3Body": "扩展会在网页加载前注入监听脚本，点击浏览器右上角扩展图标即可看到：该网页读取了什么 API、<strong>是否真实读到了信息</strong>（已读取到 / 被拒绝 / 为空），以及该站点的全部权限状态。"
    },
    en: {
      "skip": "Skip to tools",
      "home.title": 'Handy <span class="hl">Web Tools</span>.',
      "home.lead": "A standalone collection of handy web utilities and playful sensor experiments.",
      "card.gyro.tag": "Sensor Lab",
      "card.gyro.title": "Gyroscope Microphone",
      "card.gyro.desc": "Reads subtle 3-axis gyroscope vibrations, runs live FFT spectrum analysis, and reconstructs playable audio.",
      "card.radar.tag": "Privacy & Perms",
      "card.radar.title": "Web Privacy Radar",
      "card.radar.desc": "Inspects browser permissions, capabilities, and default device fingerprints, with a companion monitoring extension.",
      "card.open": "Open tool →",

      "gyro.badge": "Standby",
      "gyro.title": "Gyroscope Microphone",
      "gyro.lead": "Reads 3-axis gyroscope micro-vibrations, filters posture drift, and reconstructs acoustic waveforms.",
      "gyro.btnStart": "Start Gyroscope",
      "gyro.btnCalib": "Calibrate Noise Floor",
      "gyro.btnVoice": "Voice Calibrate",
      "gyro.btnDemo": "Desktop Demo",
      "gyro.modeGyro": "Gyro Only",
      "gyro.modeFusion": "Gyro + Accel",
      "gyro.voiceTag": "Calibrating",
      "gyro.voicePrompt": 'Speak steadily: "Start recording now"',
      "gyro.gainLabel": "Signal Gain",
      "gyro.hpLabel": "High-Pass Drift Filter",
      "gyro.presetLabel": "Demo source:",
      "gyro.presetVoice": "Near-field Voice",
      "gyro.presetBass": "Sub-bass Beat",
      "gyro.presetKnock": "Desk Knock",
      "gyro.presetQuiet": "Ambient Quiet",
      "gyro.notice": "Tip: Mobile browsers require HTTPS and Motion & Orientation permission. Calibrate the noise floor first, then run Voice Calibrate to optimize axis weights.",
      "gyro.stat1Label": "Acoustic State",
      "gyro.stat1Val": "Idle",
      "gyro.stat1Sub": "No signal yet",
      "gyro.stat2Label": "Sample Rate / Band",
      "gyro.stat2Sub": "Nyquist 0.0 Hz",
      "gyro.stat3Label": "Dominant Freq",
      "gyro.stat3Sub": "Energy -∞ dB",
      "gyro.stat4Label": "3-Axis RMS (°/s)",
      "gyro.viz1Title": "Vibration Oscilloscope",
      "gyro.viz1Meta": "High-pass filtered acoustic contour",
      "gyro.viz2Title": "Live Spectrum & Waterfall",
      "gyro.viz2Meta": "FFT distribution + spectrogram",
      "gyro.recTitle": "Capture & Audio Reconstruction",
      "gyro.recMeta": "Not recorded",
      "gyro.btnRecord": "Start Recording",
      "gyro.btnPlay": "Play Reconstructed",
      "gyro.btnExport": "Export WAV",
      "gyro.shiftLabel": "Pitch Shift",
      "gyro.shift1": "1× Raw",
      "gyro.shift4": "4× Shift",
      "gyro.shift8": "8× High",
      "gyro.denoiseLabel": "Denoise",
      "gyro.denoiseOff": "Off",
      "gyro.denoiseMed": "Standard",
      "gyro.denoiseStrong": "Strong",
      "gyro.recHint": "Playback and export pass through spectral noise-gating and band-pass filtering to suppress hiss and highlight voice or knock contours.",
      "gyro.infoTitle": "How It Works & Physical Limits",
      "gyro.info1Title": "1. How Sound Drives a Gyroscope",
      "gyro.info1Body": "MEMS gyroscopes sense angular velocity with microscopic vibrating masses. Acoustic waves—especially low-frequency speech, bass, and desk vibrations—induce tiny resonances.",
      "gyro.info2Title": "2. Voice Calibration & Denoising",
      "gyro.info2Body": "Voice calibration learns which axis responds best in your current placement and applies noise-gating plus band-pass filtering during playback.",
      "gyro.info3Title": "3. Browser Sample-Rate Ceiling",
      "gyro.info3Body": "For privacy, mobile browsers cap web sensor rates around 60 Hz—too low for clear speech, but enough to capture beats, bass, knocks, and strong near-field sound.",

      "radar.badge": "Scanning…",
      "radar.title": "Web Privacy Radar",
      "radar.lead": "Checks browser permissions, hardware APIs, and default readable fingerprints, with a companion extension for monitoring any page.",
      "radar.stat1Label": "Granted",
      "radar.stat1Sub": "Readable without prompt",
      "radar.stat2Label": "Prompt",
      "radar.stat2Sub": "Asks before access",
      "radar.stat3Label": "Denied",
      "radar.stat3Sub": "Blocked by browser",
      "radar.stat4Label": "Exposed Fingerprints",
      "radar.stat4Sub": "Readable without permission",
      "radar.p1Title": "Permissions & Hardware Capabilities",
      "radar.p1Sub": "Live check of sensitive permission states and browser hardware APIs",
      "radar.btnRefresh": "Rescan",
      "radar.col1Title": "Sensitive Permissions (Permissions API)",
      "radar.col2Title": "Browser Capabilities & Context",
      "radar.p2Title": "Readable Without Permission",
      "radar.p2Sub": "Data JavaScript can read immediately upon opening a page (live results from this page below)",
      "radar.btnExport": "Export JSON",
      "radar.p3Title": "Permission Probe Sandbox",
      "radar.p3Sub": "Test whether your browser allows active reads of sensitive APIs (works alongside the companion extension)",
      "radar.btnClear": "Clear Log",
      "radar.testGeo": "Probe Location",
      "radar.testClip": "Probe Clipboard",
      "radar.testMic": "Probe Microphone",
      "radar.testBattery": "Probe Battery",
      "radar.testStorage": "Probe localStorage",
      "radar.testCookie": "Probe Cookie",
      "radar.emptyTip": "Click any button above to test whether this page can read the corresponding data.",
      "radar.p4Title": "Monitor Any Third-Party Webpage",
      "radar.p4Sub": "Because of same-origin isolation, a normal page cannot inspect other tabs; a full Chrome / Edge extension is included in this repo.",
      "radar.step1Title": "Open Extensions Page",
      "radar.step1Body": "Visit <code>chrome://extensions</code> (or <code>edge://extensions</code>) and enable Developer Mode in the top right.",
      "radar.step2Title": "Load Unpacked Extension",
      "radar.step2Body": "Click Load Unpacked and select the <code>privacy-radar/extension</code> folder in this project.",
      "radar.step3Title": "Inspect Any Webpage Live",
      "radar.step3Body": "The extension injects a monitor before page scripts run. Click its toolbar icon to see which APIs were called, <strong>whether data was actually read</strong>, and full permission states."
    }
  };

  var currentLang = "zh";
  try {
    var savedLang = localStorage.getItem(LANG_KEY);
    if (savedLang === "en" || savedLang === "zh") currentLang = savedLang;
  } catch (e) {}

  SITE.getLang = function () { return currentLang; };
  SITE.onLangChange = function (fn) {
    if (typeof fn === "function") langListeners.push(fn);
  };

  function scrollToInstant(y) {
    var root = document.documentElement;
    var prev = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    window.scrollTo(0, y);
    root.style.scrollBehavior = prev;
  }
  SITE.scrollToInstant = scrollToInstant;

  if (topEl) {
    var syncScroll = function () {
      topEl.classList.toggle("is-scrolled", window.scrollY > 10);
    };
    window.addEventListener("scroll", syncScroll, { passive: true });
    syncScroll();
  }

  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function syncThemeAria() {
    if (!themeBtn) return;
    var isDark = currentTheme() === "dark";
    themeBtn.setAttribute("aria-label", isDark
      ? (currentLang === "en" ? "Switch to light mode" : "切换到浅色模式")
      : (currentLang === "en" ? "Switch to dark mode" : "切换到深色模式"));
  }

  function applyTheme(next) {
    var sys = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    var veil = document.createElement("div");
    veil.className = "theme-veil";
    veil.style.background = currentTheme() === "dark" ? "#14111f" : "#fbf9fe";
    veil.style.opacity = "1";
    document.body.appendChild(veil);

    if (next === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }

    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = next === "dark" ? "#14111f" : "#fbf9fe";
    }

    try {
      if (next === sys) {
        localStorage.removeItem("site-theme");
        localStorage.removeItem("site-theme-sys");
      } else {
        localStorage.setItem("site-theme", next);
        localStorage.setItem("site-theme-sys", sys);
      }
    } catch (e) {}

    syncThemeAria();

    requestAnimationFrame(function () {
      veil.style.transition = "opacity 380ms cubic-bezier(.22, 1, .36, 1)";
      veil.style.opacity = "0";
      setTimeout(function () {
        if (veil.parentNode) veil.parentNode.removeChild(veil);
      }, 420);
    });
  }

  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      applyTheme(currentTheme() === "dark" ? "light" : "dark");
    });
  }

  function applyLang(lang) {
    currentLang = lang === "en" ? "en" : "zh";
    var isEn = currentLang === "en";
    var dict = I18N[currentLang];
    document.documentElement.lang = isEn ? "en" : "zh-CN";

    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var key = el.getAttribute("data-i18n");
      if (dict[key] !== undefined) el.textContent = dict[key];
    });
    document.querySelectorAll("[data-i18n-html]").forEach(function (el) {
      var key = el.getAttribute("data-i18n-html");
      if (dict[key] !== undefined) el.innerHTML = dict[key];
    });

    if (langBtn) {
      var orbLang = langBtn.querySelector(".nav-orb-lang");
      var nextTxt = isEn ? "中" : "EN";
      if (orbLang && orbLang.textContent !== nextTxt) {
        orbLang.textContent = nextTxt;
        orbLang.classList.remove("is-flipping");
        void orbLang.offsetWidth;
        orbLang.classList.add("is-flipping");
      }
      langBtn.setAttribute("aria-label", isEn ? "切换到中文" : "Switch to English");
    }

    syncThemeAria();
    for (var i = 0; i < langListeners.length; i++) {
      try { langListeners[i](currentLang); } catch (e) {}
    }
    try { localStorage.setItem(LANG_KEY, currentLang); } catch (e) {}
  }

  SITE.applyLang = applyLang;

  /* 按需懒加载粒子切换引擎（自动适配根目录与子工具页路径） */
  var morphLoading = false;
  var pendingLang = null;
  var navScript = document.currentScript || document.querySelector('script[src*="assets/js/nav.js"]');
  var morphSrc = navScript
    ? navScript.getAttribute("src").replace(/nav\.js(?:\?.*)?$/, "lang-morph.js")
    : "assets/js/lang-morph.js";

  function loadAndSwitchLang(nextLang) {
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      applyLang(nextLang);
      return;
    }
    if (typeof SITE.switchLangWithParticles === "function") {
      SITE.switchLangWithParticles(nextLang);
      return;
    }
    pendingLang = nextLang;
    if (morphLoading) return;
    morphLoading = true;

    var script = document.createElement("script");
    script.src = morphSrc;
    script.onload = function () {
      morphLoading = false;
      var target = pendingLang;
      pendingLang = null;
      if (typeof SITE.switchLangWithParticles === "function") {
        SITE.switchLangWithParticles(target);
      } else if (target) {
        applyLang(target);
      }
    };
    script.onerror = function () {
      morphLoading = false;
      var target = pendingLang;
      pendingLang = null;
      if (target) applyLang(target);
    };
    document.head.appendChild(script);
  }

  if (langBtn) {
    langBtn.addEventListener("click", function () {
      loadAndSwitchLang(currentLang === "zh" ? "en" : "zh");
    });
  }

  var hubHomeLink = document.getElementById("hub-home");
  if (hubHomeLink) {
    var h = location.hostname;
    var isLocal = h === "localhost"
      || h === "127.0.0.1"
      || /^192\.168\./.test(h)
      || /^10\./.test(h)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
    hubHomeLink.href = isLocal ? "/ynklat.github.io/index.html" : "/";
  }

  var moreDropdown = document.querySelector(".nav-dropdown");
  if (moreDropdown) {
    var moreBtn = moreDropdown.querySelector(".nav-trigger");
    var closeMore = function () {
      if (moreDropdown.classList.contains("open")) {
        moreDropdown.classList.remove("open");
        if (moreBtn) moreBtn.setAttribute("aria-expanded", "false");
      }
    };
    if (moreBtn) {
      moreBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        var willOpen = !moreDropdown.classList.contains("open");
        moreDropdown.classList.toggle("open", willOpen);
        moreBtn.setAttribute("aria-expanded", String(willOpen));
      });
    }
    document.addEventListener("click", function (e) {
      if (!moreDropdown.contains(e.target)) closeMore();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeMore();
    });
    window.addEventListener("scroll", closeMore, { passive: true });
  }

  applyLang(currentLang);
})();
