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

  const permList = document.getElementById('permList');
  permList.innerHTML = permResults
    .map((p) => {
      const ui = STATE_UI[p.state] || STATE_UI.unsupported;
      return `
        <div class="kv-row">
          <span class="kv-key">${escapeHtml(p.label)}</span>
          <span class="pill ${ui.cls}">${ui.text}</span>
        </div>
      `;
    })
    .join('');

  const capabilities = [
    { label: '安全上下文 (HTTPS / localhost)', ok: Boolean(window.isSecureContext) },
    { label: 'Cookie 已启用', ok: Boolean(navigator.cookieEnabled) },
    { label: '全局隐私控制 (GPC)', ok: Boolean(navigator.globalPrivacyControl) },
    { label: '地理位置 API', ok: 'geolocation' in navigator },
    { label: '音视频设备 API', ok: Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) },
    { label: '异步剪贴板 API', ok: Boolean(navigator.clipboard) },
    { label: 'Web Bluetooth (蓝牙)', ok: 'bluetooth' in navigator },
    { label: 'WebUSB', ok: 'usb' in navigator },
    { label: 'Web Serial (串口)', ok: 'serial' in navigator },
    { label: 'WebHID (外设)', ok: 'hid' in navigator },
    { label: 'WebGPU', ok: 'gpu' in navigator },
    { label: 'Battery API (电池)', ok: 'getBattery' in navigator },
    { label: 'WebRTC', ok: 'RTCPeerConnection' in window },
    { label: 'Service Worker', ok: 'serviceWorker' in navigator }
  ].sort((a, b) => Number(b.ok) - Number(a.ok));

  const capList = document.getElementById('capList');
  capList.innerHTML = capabilities
    .map(
      (c) => `
      <div class="kv-row">
        <span class="kv-key">${escapeHtml(c.label)}</span>
        <span class="pill ${c.ok ? 'pill-ok' : 'pill-muted'}">${c.ok ? '支持 / 开启' : '不支持 / 关闭'}</span>
      </div>
    `
    )
    .join('');

  latestReport.permissions = permResults;
  latestReport.capabilities = capabilities;
  document.getElementById('scanBadge').textContent = `已检测 ${permResults.length} 项权限`;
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

function scanFingerprints() {
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch (_) {
      return null;
    }
  })();

  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const connText = conn ? `${conn.effectiveType || '未知'} (下行 ~${conn.downlink ?? '?'} Mbps)` : null;
  const webgl = getWebGLInfo();
  const canvasHash = getCanvasHash();
  const cookieCount = document.cookie ? document.cookie.split(';').filter((x) => x.trim()).length : 0;

  const items = [
    { label: 'User-Agent', value: navigator.userAgent },
    { label: '系统平台 (platform)', value: navigator.platform || null },
    { label: 'CPU 逻辑核心数', value: navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} 核` : null },
    { label: '设备内存估值', value: navigator.deviceMemory ? `约 ${navigator.deviceMemory} GB` : null },
    { label: '屏幕分辨率 / 像素比', value: `${screen.width} × ${screen.height} (${window.devicePixelRatio}×)` },
    { label: '系统时区', value: tz },
    { label: '首选语言列表', value: (navigator.languages || [navigator.language]).join(', ') },
    { label: 'WebGL 显卡信息', value: webgl },
    { label: 'Canvas 2D 指纹哈希', value: canvasHash ? `0x${canvasHash} (可提取)` : null },
    { label: '网络状态 (Network Info)', value: connText },
    { label: '自动化特征 (webdriver)', value: String(Boolean(navigator.webdriver)) },
    { label: '当前域 Cookie', value: cookieCount > 0 ? `可读到 ${cookieCount} 项` : '当前为空 (0 项)' }
  ];

  const exposedCount = items.filter((i) => i.value !== null && i.value !== undefined && i.value !== '').length;
  document.getElementById('statExposed').textContent = exposedCount;

  const listEl = document.getElementById('fingerprintList');
  listEl.innerHTML = items
    .map((item) => {
      const hasVal = item.value !== null && item.value !== undefined && item.value !== '';
      return `
        <div class="kv-row">
          <span class="kv-key">${escapeHtml(item.label)}</span>
          <span class="kv-val">${hasVal ? escapeHtml(item.value) : '未提供 / 被屏蔽'}</span>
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

  const el = document.createElement('div');
  el.className = 'log-card';
  const time = new Date().toTimeString().slice(0, 8);
  el.innerHTML = `
    <div class="log-main">
      <span class="log-title">${escapeHtml(title)} · ${time}</span>
      <span class="log-detail">${escapeHtml(detail)}</span>
    </div>
    <span class="pill ${ok === true ? 'pill-ok' : ok === false ? 'pill-err' : 'pill-muted'}">${
    ok === true ? '已读取到' : ok === false ? '被拒绝/失败' : '未读到/为空'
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
  }
}

document.getElementById('btnRefreshPerms').addEventListener('click', () => {
  scanPermissionsAndCapabilities();
  scanFingerprints();
});

document.getElementById('btnClearSandbox').addEventListener('click', () => {
  document.getElementById('sandboxLog').innerHTML =
    '<div class="empty-tip">点击上方任意按钮，立即测试网页能否成功读取对应信息。</div>';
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
