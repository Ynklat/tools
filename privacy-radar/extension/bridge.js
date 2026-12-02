(() => {
  const EVENT_NAME = '__PRIVACY_RADAR_EVENT__';
  let queue = [];
  let flushTimer = null;

  function flush() {
    flushTimer = null;
    if (!queue.length) return;
    const batch = queue.splice(0, queue.length);
    try {
      chrome.runtime.sendMessage({ type: 'RADAR_LOGS_BATCH', logs: batch }).catch(() => {});
    } catch (_) {}
  }

  window.addEventListener(EVENT_NAME, (e) => {
    if (!e || !e.detail) return;
    queue.push(e.detail);
    if (queue.length >= 15) {
      if (flushTimer) clearTimeout(flushTimer);
      flush();
    } else if (!flushTimer) {
      flushTimer = setTimeout(flush, 180);
    }
  });

  // 响应 Popup 的实时权限与环境探测请求
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return;

    if (msg.type === 'SET_PAUSED') {
      window.dispatchEvent(
        new CustomEvent('__PRIVACY_RADAR_CONTROL__', { detail: { paused: Boolean(msg.paused) } })
      );
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'INSPECT_PERMISSIONS') {
      inspectBrowserPermissionsAndCapabilities().then(sendResponse);
      return true; // async
    }
  });

  async function inspectBrowserPermissionsAndCapabilities() {
    const permissionNames = [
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

    const permissions = [];
    for (const item of permissionNames) {
      if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
        permissions.push({ ...item, state: 'unsupported' });
        continue;
      }
      try {
        const res = await navigator.permissions.query({ name: item.name });
        permissions.push({ ...item, state: res.state });
      } catch (_) {
        permissions.push({ ...item, state: 'unsupported' });
      }
    }

    const capabilities = [
      { label: '安全上下文 (HTTPS)', supported: Boolean(window.isSecureContext) },
      { label: 'Cookie 已启用', supported: Boolean(navigator.cookieEnabled) },
      { label: '地理位置 API', supported: 'geolocation' in navigator },
      { label: '摄像头/麦克风 API', supported: Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) },
      { label: '异步剪贴板 API', supported: Boolean(navigator.clipboard) },
      { label: 'Web Bluetooth (蓝牙)', supported: 'bluetooth' in navigator },
      { label: 'WebUSB', supported: 'usb' in navigator },
      { label: 'Web Serial (串口)', supported: 'serial' in navigator },
      { label: 'WebHID (外设)', supported: 'hid' in navigator },
      { label: 'WebGPU', supported: 'gpu' in navigator },
      { label: 'Battery API (电池)', supported: 'getBattery' in navigator },
      { label: 'Service Worker', supported: 'serviceWorker' in navigator }
    ];

    return {
      url: location.href,
      origin: location.origin,
      isSecureContext: Boolean(window.isSecureContext),
      permissions,
      capabilities
    };
  }
})();
