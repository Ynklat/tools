function isEnLang() {
  return window.ToolsSite && typeof window.ToolsSite.getLang === "function" && window.ToolsSite.getLang() === "en";
}

const PERM_LABEL_EN = {
  geolocation: "Geolocation",
  notifications: "Notifications",
  camera: "Camera",
  microphone: "Microphone",
  "clipboard-read": "Clipboard Read",
  "clipboard-write": "Clipboard Write",
  "persistent-storage": "Persistent Storage",
  accelerometer: "Accelerometer",
  gyroscope: "Gyroscope",
  magnetometer: "Magnetometer",
  midi: "MIDI Devices",
  "screen-wake-lock": "Screen Wake Lock",
  "background-sync": "Background Sync",
  "storage-access": "Storage Access"
};

const STATE_TEXT_EN = {
  granted: "Granted",
  prompt: "Prompt",
  denied: "Denied",
  unsupported: "Unsupported"
};

const CAP_LABEL_EN = {
  "secure-context": "Secure Context (HTTPS / localhost)",
  cookie: "Cookies Enabled",
  gpc: "Global Privacy Control (GPC)",
  "geo-api": "Geolocation API",
  "media-devices": "Media Devices API",
  "clipboard-api": "Async Clipboard API",
  bluetooth: "Web Bluetooth",
  usb: "WebUSB",
  serial: "Web Serial",
  hid: "WebHID",
  webgpu: "WebGPU",
  battery: "Battery API",
  webrtc: "WebRTC",
  "service-worker": "Service Worker"
};

const FP_LABEL_EN = {
  "User-Agent": "User-Agent",
  "系统平台 (platform)": "Platform",
  "CPU 逻辑核心数": "CPU Cores",
  "设备内存估值": "Device Memory",
  "JS 内存堆 (performance.memory)": "JS Heap Memory",
  "屏幕分辨率 / 色深": "Screen Resolution / Depth",
  "外观与硬件偏好 (matchMedia)": "Display & Input Preferences",
  "系统时区": "Time Zone",
  "首选语言列表": "Preferred Languages",
  "来源页面 (document.referrer)": "Referrer",
  "WebGL 显卡信息": "WebGL GPU Renderer",
  "Canvas 2D 指纹哈希": "Canvas 2D Hash",
  "视频解码支持 (canPlayType)": "Video Codecs",
  "系统语音包 (speechSynthesis)": "Speech Synthesis Voices",
  "网络状态 (Network Info)": "Network Info",
  "自动化特征 (webdriver)": "Automation (webdriver)",
  "当前域 Cookie": "Document Cookies"
};

const PERMISSION_ITEMS = [
  { name: 'geolocation', label: '地理位置 (Geolocation)' },
  { name: 'notifications', label: '桌面通知 (Notifications)' },
  { name: 'camera', label: '摄像头 (Camera)' },
  { name: 'microphone', label: '麦克风 (Microphone)' },
  { name: 'clipboard-read', label: '读取剪贴板 (Clipboard Read)' },
  { name: 'clipboard-write', label: '写入剪贴板 (Clipboard Write)' },
  { name: 'persistent-storage', label: '持久化存储 (Persistent Storage)' },
  { name: 'accelerometer', label: '加速度计 (Accelerometer)' },
  { name: 'gyroscope', label: '陀螺仪 (Gyroscope)' },
  { name: 'magnetometer', label: '磁力计 (Magnetometer)' },
  { name: 'midi', label: 'MIDI 设备' },
  { name: 'screen-wake-lock', label: '屏幕常亮 (Wake Lock)' },
  { name: 'background-sync', label: '后台同步 (Background Sync)' },
  { name: 'storage-access', label: '第三方存储访问 (Storage Access)' }
];

const STATE_UI = {
  granted: { text: '已允许', cls: 'pill-ok' },
  prompt: { text: '每次询问', cls: 'pill-warn' },
  denied: { text: '已拒绝', cls: 'pill-err' },
  unsupported: { text: '不支持', cls: 'pill-muted' }
};

let latestReport = {
  scannedAt: null,
  permissions: [],
  capabilities: [],
  fingerprints: []
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatBytes(bytes, en) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return en ? 'Unknown' : '未知';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = bytes / 1024;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(2)} ${units[idx]}`;
}

function pickDetailText(detail) {
  if (!detail) return isEnLang() ? 'No data readable' : '未读取到内容';
  if (typeof detail === 'string') return detail;
  return isEnLang() ? (detail.en || detail.zh || '') : (detail.zh || detail.en || '');
}

function readSensorOnce(SensorCtor, label) {
  return new Promise((resolve) => {
    if (typeof SensorCtor !== 'function') {
      resolve({
        zh: `当前浏览器未提供 ${label} Sensor API`,
        en: `${label} Sensor API is not exposed in this browser`
      });
      return;
    }
    try {
      const sensor = new SensorCtor({ frequency: 10 });
      const timer = setTimeout(() => {
        try { sensor.stop(); } catch (_) {}
        resolve({
          zh: '未检测到传感器数值（当前设备可能无此硬件或处于静止/受限状态）',
          en: 'No sensor reading received (hardware may be absent, idle, or restricted)'
        });
      }, 1500);
      sensor.addEventListener('reading', () => {
        clearTimeout(timer);
        const vals = ['x', 'y', 'z']
          .filter((k) => typeof sensor[k] === 'number')
          .map((k) => `${k.toUpperCase()}: ${sensor[k].toFixed(3)}`)
          .join('  ');
        try { sensor.stop(); } catch (_) {}
        resolve(vals
          ? { zh: `实时读数：${vals}`, en: `Live reading: ${vals}` }
          : { zh: '已连接传感器，但读数为空', en: 'Sensor connected, but reading is empty' });
      });
      sensor.addEventListener('error', (e) => {
        clearTimeout(timer);
        try { sensor.stop(); } catch (_) {}
        const msg = e && e.error ? e.error.message : '';
        resolve({
          zh: `读取失败：${msg || '设备不可用'}`,
          en: `Read failed: ${msg || 'Device unavailable'}`
        });
      });
      sensor.start();
    } catch (err) {
      const msg = err.message || err.name;
      resolve({
        zh: `无法启动传感器：${msg}`,
        en: `Cannot start sensor: ${msg}`
      });
    }
  });
}

const PERM_READERS = {
  geolocation: () =>
    new Promise((resolve) => {
      if (!navigator.geolocation) {
        return resolve({ zh: '浏览器不支持 Geolocation API', en: 'Geolocation API is not supported' });
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const c = pos.coords;
          const zh = [
            `纬度：${c.latitude.toFixed(6)}`,
            `经度：${c.longitude.toFixed(6)}`,
            `精度：约 ${Math.round(c.accuracy)} 米`
          ];
          const en = [
            `Latitude: ${c.latitude.toFixed(6)}`,
            `Longitude: ${c.longitude.toFixed(6)}`,
            `Accuracy: ~${Math.round(c.accuracy)} m`
          ];
          if (typeof c.altitude === 'number') {
            zh.push(`海拔：${c.altitude.toFixed(1)} 米`);
            en.push(`Altitude: ${c.altitude.toFixed(1)} m`);
          }
          resolve({ zh: zh.join('\n'), en: en.join('\n') });
        },
        (err) => resolve({
          zh: `读取失败：${err.message || '无法获取位置'}`,
          en: `Read failed: ${err.message || 'Unable to get location'}`
        }),
        { timeout: 6000 }
      );
    }),
  'clipboard-read': async () => {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      return { zh: '当前环境不支持读取剪贴板', en: 'Clipboard reading is not supported here' };
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return { zh: '剪贴板当前为空', en: 'Clipboard is currently empty' };
      const preview = text.length > 160 ? `${text.slice(0, 160)}…` : text;
      return {
        zh: `长度：${text.length} 个字符\n内容预览：${preview}`,
        en: `Length: ${text.length} chars\nPreview: ${preview}`
      };
    } catch (err) {
      const msg = err.message || err.name;
      return { zh: `未能读取：${msg}`, en: `Read denied: ${msg}` };
    }
  },
  camera: async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return { zh: '不支持枚举媒体设备', en: 'Media device enumeration is not supported' };
    }
    const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    if (!list.length) return { zh: '未检测到摄像头设备', en: 'No camera devices detected' };
    return {
      zh: `检测到 ${list.length} 个摄像头：\n` + list.map((d, i) => `${i + 1}. ${d.label || '未命名摄像头'}`).join('\n'),
      en: `Detected ${list.length} camera(s):\n` + list.map((d, i) => `${i + 1}. ${d.label || 'Unnamed Camera'}`).join('\n')
    };
  },
  microphone: async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return { zh: '不支持枚举媒体设备', en: 'Media device enumeration is not supported' };
    }
    const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    if (!list.length) return { zh: '未检测到麦克风设备', en: 'No microphone devices detected' };
    return {
      zh: `检测到 ${list.length} 个麦克风：\n` + list.map((d, i) => `${i + 1}. ${d.label || '未命名麦克风'}`).join('\n'),
      en: `Detected ${list.length} microphone(s):\n` + list.map((d, i) => `${i + 1}. ${d.label || 'Unnamed Microphone'}`).join('\n')
    };
  },
  'persistent-storage': async () => {
    if (!navigator.storage) {
      return { zh: '不支持 StorageManager API', en: 'StorageManager API is not supported' };
    }
    const persisted = typeof navigator.storage.persisted === 'function' ? await navigator.storage.persisted() : null;
    const est = typeof navigator.storage.estimate === 'function' ? await navigator.storage.estimate() : null;
    const zh = [];
    const en = [];
    if (persisted !== null) {
      zh.push(`持久化状态：${persisted ? '已持久化' : '普通临时配额'}`);
      en.push(`Persistence: ${persisted ? 'Persisted' : 'Best-effort temporary'}`);
    }
    if (est) {
      const pct = est.quota ? ((est.usage / est.quota) * 100).toFixed(2) : '0.00';
      zh.push(`已用空间：${formatBytes(est.usage, false)}`);
      zh.push(`可用配额：${formatBytes(est.quota, false)}（已用 ${pct}%）`);
      en.push(`Used: ${formatBytes(est.usage, true)}`);
      en.push(`Quota: ${formatBytes(est.quota, true)} (${pct}% used)`);
    }
    return {
      zh: zh.join('\n') || '无可用存储详情',
      en: en.join('\n') || 'No storage details available'
    };
  },
  notifications: async () => {
    if (!('Notification' in window)) {
      return { zh: '不支持 Notification API', en: 'Notification API is not supported' };
    }
    const maxAct = typeof Notification.maxActions === 'number' ? Notification.maxActions : null;
    return {
      zh: `当前状态：${Notification.permission}\n支持最大操作按钮数：${maxAct ?? '未知'}`,
      en: `Permission: ${Notification.permission}\nMax action buttons: ${maxAct ?? 'Unknown'}`
    };
  },
  accelerometer: () => readSensorOnce(window.Accelerometer, 'Accelerometer'),
  gyroscope: () => readSensorOnce(window.Gyroscope, 'Gyroscope'),
  magnetometer: () => readSensorOnce(window.Magnetometer, 'Magnetometer'),
  midi: async () => {
    if (typeof navigator.requestMIDIAccess !== 'function') {
      return { zh: '不支持 Web MIDI API', en: 'Web MIDI API is not supported' };
    }
    try {
      const access = await navigator.requestMIDIAccess();
      const ins = Array.from(access.inputs.values());
      const outs = Array.from(access.outputs.values());
      return {
        zh: `MIDI 输入 (${ins.length})：${ins.map((d) => d.name || '未命名输入').join(', ') || '无'}\nMIDI 输出 (${outs.length})：${outs.map((d) => d.name || '未命名输出').join(', ') || '无'}`,
        en: `MIDI Inputs (${ins.length}): ${ins.map((d) => d.name || 'Unnamed Input').join(', ') || 'None'}\nMIDI Outputs (${outs.length}): ${outs.map((d) => d.name || 'Unnamed Output').join(', ') || 'None'}`
      };
    } catch (err) {
      const msg = err.message || err.name;
      return { zh: `读取失败：${msg}`, en: `Read failed: ${msg}` };
    }
  },
  'storage-access': async () => {
    if (typeof document.hasStorageAccess !== 'function') {
      return { zh: '不支持 Storage Access API', en: 'Storage Access API is not supported' };
    }
    const has = await document.hasStorageAccess();
    return {
      zh: `第三方存储访问：${has ? '当前上下文可访问' : '受限'}`,
      en: `Third-party storage access: ${has ? 'Accessible in this context' : 'Restricted'}`
    };
  }
};

const CAP_READERS = {
  'secure-context': async () => ({
    zh: `协议：${location.protocol}\n来源：${location.origin}\n跨源隔离 (crossOriginIsolated)：${window.crossOriginIsolated ? '是' : '否'}`,
    en: `Protocol: ${location.protocol}\nOrigin: ${location.origin}\nCross-Origin Isolated: ${window.crossOriginIsolated ? 'Yes' : 'No'}`
  }),
  cookie: async () => {
    const raw = document.cookie || '';
    const items = raw.split(';').map((s) => s.trim()).filter(Boolean);
    if (!items.length) {
      return {
        zh: '当前域暂无可读 Cookie（0 项）',
        en: 'No readable cookies for this domain (0 items)'
      };
    }
    const keys = items.map((s) => s.split('=')[0]);
    return {
      zh: `共读到 ${items.length} 项 Cookie（总长 ${raw.length} 字符）\n键名：${keys.join(', ')}`,
      en: `Read ${items.length} cookie(s) (${raw.length} chars)\nKeys: ${keys.join(', ')}`
    };
  },
  'media-devices': async () => {
    const list = await navigator.mediaDevices.enumerateDevices();
    const cams = list.filter((d) => d.kind === 'videoinput');
    const mics = list.filter((d) => d.kind === 'audioinput');
    const spks = list.filter((d) => d.kind === 'audiooutput');
    const named = list.filter((d) => d.label).map((d) => `[${d.kind}] ${d.label}`);
    const headZh = `共枚举到 ${list.length} 个设备（摄像头 ${cams.length} / 麦克风 ${mics.length} / 扬声器 ${spks.length}）`;
    const headEn = `Enumerated ${list.length} device(s) (Cam ${cams.length} / Mic ${mics.length} / Speaker ${spks.length})`;
    return {
      zh: named.length ? `${headZh}\n可见名称：\n${named.join('\n')}` : `${headZh}\n设备名称已隐藏（需授权后可见）`,
      en: named.length ? `${headEn}\nVisible labels:\n${named.join('\n')}` : `${headEn}\nDevice labels hidden until permission is granted`
    };
  },
  battery: async () => {
    const b = await navigator.getBattery();
    const pct = Math.round(b.level * 100);
    const zh = [`当前电量：${pct}%`, `充电状态：${b.charging ? '充电中' : '未充电'}`];
    const en = [`Battery level: ${pct}%`, `Status: ${b.charging ? 'Charging' : 'Discharging'}`];
    if (b.charging && Number.isFinite(b.chargingTime)) {
      const m = Math.round(b.chargingTime / 60);
      zh.push(`预计充满：约 ${m} 分钟`);
      en.push(`Time to full: ~${m} min`);
    } else if (!b.charging && Number.isFinite(b.dischargingTime)) {
      const m = Math.round(b.dischargingTime / 60);
      zh.push(`预计可用：约 ${m} 分钟`);
      en.push(`Time remaining: ~${m} min`);
    }
    return { zh: zh.join('\n'), en: en.join('\n') };
  },
  webgpu: async () => {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      return {
        zh: 'WebGPU 已启用，但未获取到可用 GPU 适配器',
        en: 'WebGPU is enabled, but no GPU adapter was returned'
      };
    }
    const info = adapter.info || (typeof adapter.requestAdapterInfo === 'function' ? await adapter.requestAdapterInfo() : null);
    if (!info) {
      return {
        zh: `已获取 GPU 适配器（fallback: ${Boolean(adapter.isFallbackAdapter)}）`,
        en: `GPU adapter acquired (fallback: ${Boolean(adapter.isFallbackAdapter)})`
      };
    }
    return {
      zh: `厂商：${info.vendor || '未知'}\n架构：${info.architecture || '未知'}\n设备：${info.device || info.description || '未知'}`,
      en: `Vendor: ${info.vendor || 'Unknown'}\nArchitecture: ${info.architecture || 'Unknown'}\nDevice: ${info.device || info.description || 'Unknown'}`
    };
  },
  webrtc: async () => {
    const audioCodecs = window.RTCRtpReceiver && RTCRtpReceiver.getCapabilities
      ? (RTCRtpReceiver.getCapabilities('audio')?.codecs || []).length
      : null;
    const videoCodecs = window.RTCRtpReceiver && RTCRtpReceiver.getCapabilities
      ? (RTCRtpReceiver.getCapabilities('video')?.codecs || []).length
      : null;
    if (audioCodecs !== null || videoCodecs !== null) {
      return {
        zh: `支持音频编解码器：${audioCodecs ?? '?'} 种\n支持视频编解码器：${videoCodecs ?? '?'} 种`,
        en: `Audio codecs supported: ${audioCodecs ?? '?'}\nVideo codecs supported: ${videoCodecs ?? '?'}`
      };
    }
    return {
      zh: 'RTCPeerConnection 接口可用',
      en: 'RTCPeerConnection interface is available'
    };
  },
  'service-worker': async () => {
    const regs = await navigator.serviceWorker.getRegistrations();
    if (!regs.length) {
      return {
        zh: '当前站点暂未注册 Service Worker（0 个）',
        en: 'No Service Workers registered on this origin (0)'
      };
    }
    const list = regs.map((r, i) => `${i + 1}. ${r.scope}`).join('\n');
    return {
      zh: `已注册 ${regs.length} 个 Service Worker：\n${list}`,
      en: `${regs.length} registered Service Worker(s):\n${list}`
    };
  }
};

function bindExpandableRows(container, readerMap) {
  container.querySelectorAll('.kv-item.expandable .kv-head').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const item = btn.closest('.kv-item');
      const wrapEl = item.querySelector('.kv-detail-wrap');
      const detailEl = item.querySelector('.kv-detail');
      const isOpen = item.classList.contains('open');
      if (isOpen) {
        item.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
        if (wrapEl) wrapEl.setAttribute('aria-hidden', 'true');
        return;
      }
      item.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
      if (wrapEl) wrapEl.setAttribute('aria-hidden', 'false');
      detailEl._i18nDetail = { zh: '正在读取内容…', en: 'Reading details…' };
      detailEl.textContent = pickDetailText(detailEl._i18nDetail);

      const reader = readerMap[btn.dataset.key];
      if (!reader) {
        detailEl._i18nDetail = { zh: '暂无可读取的详细内容', en: 'No readable details available' };
        detailEl.textContent = pickDetailText(detailEl._i18nDetail);
        return;
      }
      try {
        const res = await reader();
        detailEl._i18nDetail = typeof res === 'string' ? { zh: res, en: res } : res;
        detailEl.textContent = pickDetailText(detailEl._i18nDetail);
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        detailEl._i18nDetail = { zh: `读取出错：${msg}`, en: `Read error: ${msg}` };
        detailEl.textContent = pickDetailText(detailEl._i18nDetail);
      }
    });
  });
}

function renderScanBadge() {
  const badge = document.getElementById('scanBadge');
  if (!badge) return;
  const count = latestReport.permissions.length;
  if (!count) {
    badge.textContent = isEnLang() ? 'Scanning…' : '检测中…';
    return;
  }
  badge.textContent = isEnLang() ? `${count} permissions scanned` : `已检测 ${count} 项权限`;
}

function renderPermissionsAndCapabilities() {
  const permResults = latestReport.permissions;
  const capabilities = latestReport.capabilities;
  if (!permResults.length && !capabilities.length) {
    renderScanBadge();
    return;
  }

  const en = isEnLang();
  const permList = document.getElementById('permList');
  permList.innerHTML = permResults
    .map((p) => {
      const ui = STATE_UI[p.state] || STATE_UI.unsupported;
      const stateTxt = en ? (STATE_TEXT_EN[p.state] || "Unsupported") : ui.text;
      const pLabel = en ? (PERM_LABEL_EN[p.name] || p.label) : p.label;
      const canExpand = p.state === 'granted' && Boolean(PERM_READERS[p.name]);
      if (canExpand) {
        return `
          <div class="kv-item expandable" data-perm-key="${escapeHtml(p.name)}" data-perm-state="${escapeHtml(p.state)}">
            <button class="kv-head" type="button" data-key="${escapeHtml(p.name)}" aria-expanded="false" title="${en ? 'Click to inspect readable details' : '点击查看读取到的详细内容'}">
              <span class="kv-left">
                <span class="kv-arrow" aria-hidden="true">▸</span>
                <span class="kv-key" data-i18n-morph>${escapeHtml(pLabel)}</span>
              </span>
              <span class="pill ${ui.cls}" data-i18n-morph>${stateTxt}</span>
            </button>
            <div class="kv-detail-wrap" aria-hidden="true">
              <div class="kv-detail-inner">
                <div class="kv-detail" data-i18n-morph></div>
              </div>
            </div>
          </div>
        `;
      }
      return `
        <div class="kv-row" data-perm-key="${escapeHtml(p.name)}" data-perm-state="${escapeHtml(p.state)}">
          <span class="kv-left">
            <span class="kv-dot" aria-hidden="true">•</span>
            <span class="kv-key" data-i18n-morph>${escapeHtml(pLabel)}</span>
          </span>
          <span class="pill ${ui.cls}" data-i18n-morph>${stateTxt}</span>
        </div>
      `;
    })
    .join('');
  bindExpandableRows(permList, PERM_READERS);

  const capList = document.getElementById('capList');
  capList.innerHTML = capabilities
    .map((c) => {
      const cLabel = en ? (CAP_LABEL_EN[c.key] || c.label) : c.label;
      const okTxt = en ? "Supported / On" : "支持 / 开启";
      const offTxt = en ? "Unsupported / Off" : "不支持 / 关闭";
      const canExpand = c.ok && Boolean(CAP_READERS[c.key]);
      if (canExpand) {
        return `
          <div class="kv-item expandable" data-cap-key="${escapeHtml(c.key)}" data-cap-ok="1">
            <button class="kv-head" type="button" data-key="${escapeHtml(c.key)}" aria-expanded="false" title="${en ? 'Click to inspect readable details' : '点击查看读取到的详细内容'}">
              <span class="kv-left">
                <span class="kv-arrow" aria-hidden="true">▸</span>
                <span class="kv-key" data-i18n-morph>${escapeHtml(cLabel)}</span>
              </span>
              <span class="pill pill-ok" data-i18n-morph>${okTxt}</span>
            </button>
            <div class="kv-detail-wrap" aria-hidden="true">
              <div class="kv-detail-inner">
                <div class="kv-detail" data-i18n-morph></div>
              </div>
            </div>
          </div>
        `;
      }
      return `
        <div class="kv-row" data-cap-key="${escapeHtml(c.key)}" data-cap-ok="${c.ok ? '1' : '0'}">
          <span class="kv-left">
            <span class="kv-dot" aria-hidden="true">•</span>
            <span class="kv-key" data-i18n-morph>${escapeHtml(cLabel)}</span>
          </span>
          <span class="pill ${c.ok ? 'pill-ok' : 'pill-muted'}" data-i18n-morph>${c.ok ? okTxt : offTxt}</span>
        </div>
      `;
    })
    .join('');
  bindExpandableRows(capList, CAP_READERS);
  renderScanBadge();
}

/* 原地更新语言文本：不销毁 DOM、不收起已展开的二级详情、完整触发粒子重编 */
function updateDynamicTextsInPlace() {
  const en = isEnLang();
  renderScanBadge();

  const permMap = new Map(latestReport.permissions.map((p) => [p.name, p]));
  document.querySelectorAll('#permList [data-perm-key]').forEach((row) => {
    const key = row.dataset.permKey;
    const state = row.dataset.permState;
    const p = permMap.get(key);
    const keyEl = row.querySelector('.kv-key');
    const pillEl = row.querySelector('.pill');
    const btnEl = row.querySelector('.kv-head');
    if (keyEl && p) keyEl.textContent = en ? (PERM_LABEL_EN[key] || p.label) : p.label;
    if (pillEl) {
      const ui = STATE_UI[state] || STATE_UI.unsupported;
      pillEl.textContent = en ? (STATE_TEXT_EN[state] || 'Unsupported') : ui.text;
    }
    if (btnEl) {
      btnEl.title = en ? 'Click to inspect readable details' : '点击查看读取到的详细内容';
    }
    const detailEl = row.querySelector('.kv-detail');
    if (detailEl && detailEl._i18nDetail) {
      detailEl.textContent = pickDetailText(detailEl._i18nDetail);
    }
  });

  const capMap = new Map(latestReport.capabilities.map((c) => [c.key, c]));
  document.querySelectorAll('#capList [data-cap-key]').forEach((row) => {
    const key = row.dataset.capKey;
    const ok = row.dataset.capOk === '1';
    const c = capMap.get(key);
    const keyEl = row.querySelector('.kv-key');
    const pillEl = row.querySelector('.pill');
    const btnEl = row.querySelector('.kv-head');
    if (keyEl && c) keyEl.textContent = en ? (CAP_LABEL_EN[key] || c.label) : c.label;
    if (pillEl) {
      pillEl.textContent = ok
        ? (en ? 'Supported / On' : '支持 / 开启')
        : (en ? 'Unsupported / Off' : '不支持 / 关闭');
    }
    if (btnEl) {
      btnEl.title = en ? 'Click to inspect readable details' : '点击查看读取到的详细内容';
    }
    const detailEl = row.querySelector('.kv-detail');
    if (detailEl && detailEl._i18nDetail) {
      detailEl.textContent = pickDetailText(detailEl._i18nDetail);
    }
  });

  const fpItems = buildFingerprintItems();
  const fpRows = document.querySelectorAll('#fingerprintList [data-fp-idx]');
  if (fpRows.length === fpItems.length) {
    fpRows.forEach((row, idx) => {
      const item = fpItems[idx];
      const keyEl = row.querySelector('.kv-key');
      const valEl = row.querySelector('.kv-val');
      if (keyEl) keyEl.textContent = en ? (FP_LABEL_EN[item.label] || item.label) : item.label;
      if (valEl) {
        const valText = en ? item.valueEn : item.valueZh;
        valEl.textContent = valText || (en ? 'Not provided / Blocked' : '未提供 / 被屏蔽');
      }
    });
    latestReport.fingerprints = fpItems;
  }
}

async function scanPermissionsAndCapabilities() {
  const permResults = [];
  let granted = 0;
  let prompt = 0;
  let denied = 0;

  for (const item of PERMISSION_ITEMS) {
    let state = 'unsupported';
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      try {
        const res = await navigator.permissions.query({ name: item.name });
        state = res.state;
      } catch (_) {
        state = 'unsupported';
      }
    }
    if (state === 'granted') granted++;
    else if (state === 'prompt') prompt++;
    else if (state === 'denied') denied++;
    permResults.push({ ...item, state });
  }

  const PERM_ORDER = { granted: 0, prompt: 1, denied: 2, unsupported: 3 };
  permResults.sort((a, b) => (PERM_ORDER[a.state] ?? 9) - (PERM_ORDER[b.state] ?? 9));

  document.getElementById('statGranted').textContent = granted;
  document.getElementById('statPrompt').textContent = prompt;
  document.getElementById('statDenied').textContent = denied;

  const capabilities = [
    { key: 'secure-context', label: '安全上下文 (HTTPS / localhost)', ok: Boolean(window.isSecureContext) },
    { key: 'cookie', label: 'Cookie 已启用', ok: Boolean(navigator.cookieEnabled) },
    { key: 'gpc', label: '全局隐私控制 (GPC)', ok: Boolean(navigator.globalPrivacyControl) },
    { key: 'geo-api', label: '地理位置 API', ok: 'geolocation' in navigator },
    { key: 'media-devices', label: '音视频设备 API', ok: Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) },
    { key: 'clipboard-api', label: '异步剪贴板 API', ok: Boolean(navigator.clipboard) },
    { key: 'bluetooth', label: 'Web Bluetooth (蓝牙)', ok: 'bluetooth' in navigator },
    { key: 'usb', label: 'WebUSB', ok: 'usb' in navigator },
    { key: 'serial', label: 'Web Serial (串口)', ok: 'serial' in navigator },
    { key: 'hid', label: 'WebHID (外设)', ok: 'hid' in navigator },
    { key: 'webgpu', label: 'WebGPU', ok: 'gpu' in navigator },
    { key: 'battery', label: 'Battery API (电池)', ok: 'getBattery' in navigator },
    { key: 'webrtc', label: 'WebRTC', ok: 'RTCPeerConnection' in window },
    { key: 'service-worker', label: 'Service Worker', ok: 'serviceWorker' in navigator }
  ].sort((a, b) => Number(b.ok) - Number(a.ok));

  latestReport.permissions = permResults;
  latestReport.capabilities = capabilities;
  renderPermissionsAndCapabilities();
}

function getWebGLInfo() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return null;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      return `${gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)} · ${gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)}`;
    }
    return `${gl.getParameter(gl.VENDOR)} · ${gl.getParameter(gl.RENDERER)}`;
  } catch (_) {
    return null;
  }
}

function getCanvasHash() {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 40;
    const ctx = canvas.getContext('2d');
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial';
    ctx.fillStyle = '#b89cff';
    ctx.fillRect(10, 8, 80, 20);
    ctx.fillStyle = '#f3effc';
    ctx.fillText('PrivacyRadar-FP', 14, 10);
    const data = canvas.toDataURL();
    let hash = 2166136261;
    for (let i = 0; i < data.length; i++) {
      hash ^= data.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  } catch (_) {
    return null;
  }
}

function buildFingerprintItems() {
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch (_) {
      return null;
    }
  })();

  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const connZh = conn
    ? `${conn.effectiveType || '未知'} · 下行 ~${conn.downlink ?? '?'} Mbps · RTT ${conn.rtt ?? '?'}ms${conn.saveData ? ' · 省流模式' : ''}`
    : null;
  const connEn = conn
    ? `${conn.effectiveType || 'Unknown'} · Downlink ~${conn.downlink ?? '?'} Mbps · RTT ${conn.rtt ?? '?'}ms${conn.saveData ? ' · Save-Data' : ''}`
    : null;

  const webgl = getWebGLInfo();
  const canvasHash = getCanvasHash();
  const cookieCount = document.cookie ? document.cookie.split(';').filter((x) => x.trim()).length : 0;

  const isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isP3 = window.matchMedia && window.matchMedia('(color-gamut: p3)').matches;
  const isHdr = window.matchMedia && window.matchMedia('(dynamic-range: high)').matches;
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;

  const appearanceZh = [
    isDark ? '深色模式' : '浅色模式',
    isP3 ? 'P3 广色域' : 'sRGB',
    isHdr ? 'HDR' : 'SDR',
    reducedMotion ? '减弱动画' : '正常动画',
    finePointer ? '精确指针(鼠标)' : '触控指针'
  ].join(' · ');
  const appearanceEn = [
    isDark ? 'Dark mode' : 'Light mode',
    isP3 ? 'P3 gamut' : 'sRGB',
    isHdr ? 'HDR' : 'SDR',
    reducedMotion ? 'Reduced motion' : 'Normal motion',
    finePointer ? 'Fine pointer (mouse)' : 'Touch pointer'
  ].join(' · ');

  const memZh = performance && performance.memory
    ? `已用 ${formatBytes(performance.memory.usedJSHeapSize, false)} / 上限 ${formatBytes(performance.memory.jsHeapSizeLimit, false)}`
    : null;
  const memEn = performance && performance.memory
    ? `Used ${formatBytes(performance.memory.usedJSHeapSize, true)} / Limit ${formatBytes(performance.memory.jsHeapSizeLimit, true)}`
    : null;

  const voices = window.speechSynthesis && typeof window.speechSynthesis.getVoices === 'function'
    ? window.speechSynthesis.getVoices()
    : [];

  const testVid = document.createElement('video');
  const codecs = [
    ['AV1', 'video/mp4; codecs="av01.0.04M.08"'],
    ['HEVC', 'video/mp4; codecs="hvc1.1.6.L93.B0"'],
    ['H.264', 'video/mp4; codecs="avc1.42E01E"']
  ]
    .filter(([, mime]) => testVid.canPlayType(mime))
    .map(([name]) => name);

  return [
    { label: 'User-Agent', valueZh: navigator.userAgent, valueEn: navigator.userAgent },
    { label: '系统平台 (platform)', valueZh: navigator.platform || null, valueEn: navigator.platform || null },
    {
      label: 'CPU 逻辑核心数',
      valueZh: navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} 核` : null,
      valueEn: navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} cores` : null
    },
    {
      label: '设备内存估值',
      valueZh: navigator.deviceMemory ? `约 ${navigator.deviceMemory} GB` : null,
      valueEn: navigator.deviceMemory ? `~${navigator.deviceMemory} GB` : null
    },
    { label: 'JS 内存堆 (performance.memory)', valueZh: memZh, valueEn: memEn },
    {
      label: '屏幕分辨率 / 色深',
      valueZh: `${screen.width} × ${screen.height} (${window.devicePixelRatio}×, ${screen.colorDepth}bit)`,
      valueEn: `${screen.width} × ${screen.height} (${window.devicePixelRatio}×, ${screen.colorDepth}bit)`
    },
    { label: '外观与硬件偏好 (matchMedia)', valueZh: appearanceZh, valueEn: appearanceEn },
    { label: '系统时区', valueZh: tz, valueEn: tz },
    {
      label: '首选语言列表',
      valueZh: (navigator.languages || [navigator.language]).join(', '),
      valueEn: (navigator.languages || [navigator.language]).join(', ')
    },
    {
      label: '来源页面 (document.referrer)',
      valueZh: document.referrer || '直接打开 (空)',
      valueEn: document.referrer || 'Direct visit (empty)'
    },
    { label: 'WebGL 显卡信息', valueZh: webgl, valueEn: webgl },
    {
      label: 'Canvas 2D 指纹哈希',
      valueZh: canvasHash ? `0x${canvasHash} (可提取)` : null,
      valueEn: canvasHash ? `0x${canvasHash} (readable)` : null
    },
    {
      label: '视频解码支持 (canPlayType)',
      valueZh: codecs.length ? codecs.join(', ') : null,
      valueEn: codecs.length ? codecs.join(', ') : null
    },
    {
      label: '系统语音包 (speechSynthesis)',
      valueZh: voices.length ? `可读到 ${voices.length} 个语音包` : '暂未加载或为空',
      valueEn: voices.length ? `${voices.length} system voices readable` : 'Not loaded or empty'
    },
    { label: '网络状态 (Network Info)', valueZh: connZh, valueEn: connEn },
    { label: '自动化特征 (webdriver)', valueZh: String(Boolean(navigator.webdriver)), valueEn: String(Boolean(navigator.webdriver)) },
    {
      label: '当前域 Cookie',
      valueZh: cookieCount > 0 ? `可读到 ${cookieCount} 项` : '当前为空 (0 项)',
      valueEn: cookieCount > 0 ? `${cookieCount} cookie(s) readable` : 'Empty (0 items)'
    }
  ];
}

function scanFingerprints() {
  const items = buildFingerprintItems();
  const en = isEnLang();
  const exposedCount = items.filter((i) => i.valueZh !== null && i.valueZh !== undefined && i.valueZh !== '').length;
  document.getElementById('statExposed').textContent = exposedCount;

  const listEl = document.getElementById('fingerprintList');
  listEl.innerHTML = items
    .map((item, idx) => {
      const fLabel = en ? (FP_LABEL_EN[item.label] || item.label) : item.label;
      const valText = en ? item.valueEn : item.valueZh;
      const emptyTxt = en ? 'Not provided / Blocked' : '未提供 / 被屏蔽';
      return `
        <div class="kv-row" data-fp-idx="${idx}">
          <span class="kv-key" data-i18n-morph>${escapeHtml(fLabel)}</span>
          <span class="kv-val" data-i18n-morph>${escapeHtml(valText || emptyTxt)}</span>
        </div>
      `;
    })
    .join('');

  latestReport.fingerprints = items;
  latestReport.scannedAt = new Date().toISOString();
}

function appendSandboxLog(title, ok, detail) {
  const box = document.getElementById('sandboxLog');
  const empty = box.querySelector('.empty-tip');
  if (empty) empty.remove();

  const en = isEnLang();
  const el = document.createElement('div');
  el.className = 'log-card';
  const time = new Date().toTimeString().slice(0, 8);
  el.innerHTML = `
    <div class="log-main">
      <span class="log-title">${escapeHtml(title)} · ${time}</span>
      <span class="log-detail">${escapeHtml(detail)}</span>
    </div>
    <span class="pill ${ok === true ? 'pill-ok' : ok === false ? 'pill-err' : 'pill-muted'}">${
    ok === true ? (en ? 'Readable' : '已读取到') : ok === false ? (en ? 'Denied / Failed' : '被拒绝/失败') : (en ? 'Empty' : '未读到/为空')
  }</span>
  `;
  box.prepend(el);
}

async function runSandboxTest(type) {
  if (type === 'geo') {
    if (!navigator.geolocation) {
      appendSandboxLog('地理位置 (Geolocation)', false, '当前浏览器不支持 Geolocation API');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        appendSandboxLog(
          '地理位置 (Geolocation)',
          true,
          `成功读到坐标：纬度 ${pos.coords.latitude.toFixed(4)}，经度 ${pos.coords.longitude.toFixed(4)}（精度 ${Math.round(pos.coords.accuracy)}m）`
        );
      },
      (err) => {
        appendSandboxLog('地理位置 (Geolocation)', false, `未读到位置：${err.message || '用户或策略拒绝'}`);
      },
      { timeout: 8000 }
    );
  } else if (type === 'clipboard') {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      appendSandboxLog('剪贴板 (Clipboard)', false, '当前环境不支持 clipboard.readText（需 HTTPS 安全上下文）');
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.length > 0) {
        appendSandboxLog('剪贴板 (Clipboard)', true, `成功读到剪贴板文本，共 ${text.length} 个字符`);
      } else {
        appendSandboxLog('剪贴板 (Clipboard)', null, '权限已通过，但当前剪贴板为空');
      }
    } catch (err) {
      appendSandboxLog('剪贴板 (Clipboard)', false, `读取被拒绝：${err.name || err.message}`);
    }
  } else if (type === 'mic') {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      appendSandboxLog('麦克风 (Microphone)', false, '当前环境不支持 getUserMedia');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const labels = stream.getAudioTracks().map((t) => t.label || '默认麦克风');
      stream.getTracks().forEach((t) => t.stop());
      appendSandboxLog('麦克风 (Microphone)', true, `成功获取麦克风权限并已立即释放：${labels.join(', ')}`);
    } catch (err) {
      appendSandboxLog('麦克风 (Microphone)', false, `未能读取麦克风：${err.name || err.message}`);
    }
  } else if (type === 'battery') {
    if (typeof navigator.getBattery !== 'function') {
      appendSandboxLog('电池状态 (Battery)', false, '当前浏览器未开放 navigator.getBattery() 接口');
      return;
    }
    try {
      const b = await navigator.getBattery();
      appendSandboxLog(
        '电池状态 (Battery)',
        true,
        `成功读到电量 ${Math.round(b.level * 100)}%（${b.charging ? '充电中' : '未充电'}）`
      );
    } catch (err) {
      appendSandboxLog('电池状态 (Battery)', false, `读取失败：${err.message}`);
    }
  } else if (type === 'storage') {
    const val = localStorage.getItem('privacy_radar_demo');
    if (val !== null) {
      appendSandboxLog('localStorage.getItem', true, `读到键 "privacy_radar_demo"，值长度 ${val.length}`);
    } else {
      appendSandboxLog('localStorage.getItem', null, '尝试读取键 "privacy_radar_demo"，返回 null（未读到）');
    }
  } else if (type === 'cookie') {
    const c = document.cookie;
    if (c && c.trim()) {
      appendSandboxLog('document.cookie', true, `读到 Cookie，共 ${c.length} 个字符`);
    } else {
      appendSandboxLog('document.cookie', null, '尝试读取 document.cookie，当前为空');
    }
  } else if (type === 'webrtc') {
    if (typeof window.RTCPeerConnection !== 'function') {
      appendSandboxLog('WebRTC IP 探测', false, '当前浏览器已禁用或不支持 RTCPeerConnection');
      return;
    }
    try {
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      const found = new Set();
      pc.createDataChannel('probe');
      pc.onicecandidate = (e) => {
        if (e && e.candidate && e.candidate.candidate) {
          const m = e.candidate.candidate.match(/(\d{1,3}(?:\.\d{1,3}){3})/);
          if (m) found.add(m[1]);
        }
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      setTimeout(() => {
        pc.close();
        if (found.size) {
          appendSandboxLog('WebRTC IP 探测', true, `通过 ICE 候选采集到 IP：${Array.from(found).join(', ')}`);
        } else {
          appendSandboxLog('WebRTC IP 探测', null, '未暴露明文 IP（浏览器可能已启用 mDNS 匿名化保护）');
        }
      }, 1200);
    } catch (err) {
      appendSandboxLog('WebRTC IP 探测', false, `探测失败：${err.message}`);
    }
  } else if (type === 'uadata') {
    if (!navigator.userAgentData || !navigator.userAgentData.getHighEntropyValues) {
      appendSandboxLog('高熵客户端信息', false, '当前浏览器不支持 navigator.userAgentData');
      return;
    }
    try {
      const info = await navigator.userAgentData.getHighEntropyValues(['platform', 'platformVersion', 'architecture', 'model', 'bitness']);
      appendSandboxLog(
        '高熵客户端信息',
        true,
        `${info.platform || ''} ${info.platformVersion || ''} · ${info.architecture || ''} (${info.bitness || '?'}bit) ${info.model || ''}`.trim()
      );
    } catch (err) {
      appendSandboxLog('高熵客户端信息', false, `读取失败：${err.message}`);
    }
  } else if (type === 'voices') {
    const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
    const c = document.createElement('canvas').getContext('2d');
    const widths = ['PingFang SC', 'Microsoft YaHei', 'Arial', 'Courier New'].map((f) => {
      c.font = `16px "${f}", monospace`;
      return Math.round(c.measureText('PrivacyRadar-字体探测').width);
    });
    appendSandboxLog(
      '语音包与字体指纹',
      true,
      `语音包 ${voices.length} 个；4 种字体宽度特征：[${widths.join(', ')}]`
    );
  } else if (type === 'idb') {
    if (!window.indexedDB) {
      appendSandboxLog('IndexedDB 探测', false, '当前环境不支持 IndexedDB');
      return;
    }
    const req = indexedDB.open('privacy_radar_probe', 1);
    req.onsuccess = () => {
      req.result.close();
      appendSandboxLog('IndexedDB 探测', true, '成功打开本地数据库 "privacy_radar_probe"');
    };
    req.onerror = () => appendSandboxLog('IndexedDB 探测', false, '打开 IndexedDB 失败或被策略拦截');
  } else if (type === 'beacon') {
    if (typeof navigator.sendBeacon !== 'function') {
      appendSandboxLog('后台 Beacon 上报', false, '当前浏览器不支持 sendBeacon');
      return;
    }
    const ok = navigator.sendBeacon(location.href, JSON.stringify({ probe: 'privacy-radar' }));
    appendSandboxLog('后台 Beacon 上报', ok, ok ? '已触发 sendBeacon 上报（可在扩展中查看拦截记录）' : 'sendBeacon 上报被阻止');
  } else if (type === 'behavior') {
    const noop = () => {};
    document.addEventListener('visibilitychange', noop, { once: true });
    document.addEventListener('copy', noop, { once: true });
    const hidden = document.hidden;
    appendSandboxLog(
      '切屏与复制监听测试',
      true,
      `已注册 visibilitychange / copy 监听，并读取 document.hidden = ${hidden}`
    );
  } else if (type === 'screen') {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      appendSandboxLog('屏幕共享 (getDisplayMedia)', false, '当前环境不支持屏幕共享 API');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      stream.getTracks().forEach((t) => t.stop());
      appendSandboxLog('屏幕共享 (getDisplayMedia)', true, '成功获取屏幕共享流并已立即停止');
    } catch (err) {
      appendSandboxLog('屏幕共享 (getDisplayMedia)', false, `未获取屏幕画面：${err.name || err.message}`);
    }
  } else if (type === 'file') {
    if (typeof window.showOpenFilePicker !== 'function') {
      appendSandboxLog('本地文件选择器', false, '当前浏览器不支持 File System Access API');
      return;
    }
    try {
      const handles = await window.showOpenFilePicker({ multiple: false });
      appendSandboxLog('本地文件选择器', true, `已选择文件：${handles[0] ? handles[0].name : '1 个文件'}`);
    } catch (err) {
      appendSandboxLog('本地文件选择器', false, `未选择文件：${err.name || err.message}`);
    }
  }
}

document.getElementById('btnRefreshPerms').addEventListener('click', () => {
  scanPermissionsAndCapabilities();
  scanFingerprints();
});

document.getElementById('btnClearSandbox').addEventListener('click', () => {
  document.getElementById('sandboxLog').innerHTML =
    `<div class="empty-tip" data-i18n="radar.emptyTip">${
      isEnLang()
        ? 'Click any button above to test whether this page can read the corresponding data.'
        : '点击上方任意按钮，立即测试网页能否成功读取对应信息。'
    }</div>`;
});

document.getElementById('btnExportReport').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(latestReport, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `browser-privacy-report-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.querySelectorAll('[data-test]').forEach((btn) => {
  btn.addEventListener('click', () => runSandboxTest(btn.dataset.test));
});

scanPermissionsAndCapabilities();
scanFingerprints();
if (window.ToolsSite && typeof window.ToolsSite.onLangChange === "function") {
  window.ToolsSite.onLangChange(() => {
    updateDynamicTextsInPlace();
  });
}
