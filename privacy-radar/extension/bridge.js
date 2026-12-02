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

  function formatBytes(bytes) {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '未知';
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

  async function readPermissionDetail(name) {
    try {
      if (name === 'geolocation') {
        return await new Promise((resolve) => {
          if (!navigator.geolocation) return resolve('不支持 Geolocation API');
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const c = pos.coords;
              resolve(`纬度：${c.latitude.toFixed(6)}\n经度：${c.longitude.toFixed(6)}\n精度：约 ${Math.round(c.accuracy)} 米`);
            },
            (err) => resolve(`读取失败：${err.message || '无法获取位置'}`),
            { timeout: 6000 }
          );
        });
      }
      if (name === 'clipboard-read') {
        if (!navigator.clipboard || !navigator.clipboard.readText) return '当前环境不支持读取剪贴板';
        const text = await navigator.clipboard.readText();
        if (!text) return '剪贴板当前为空';
        return `长度：${text.length} 个字符\n预览：${text.length > 140 ? text.slice(0, 140) + '…' : text}`;
      }
      if (name === 'camera' || name === 'microphone') {
        const kind = name === 'camera' ? 'videoinput' : 'audioinput';
        const label = name === 'camera' ? '摄像头' : '麦克风';
        const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === kind);
        if (!list.length) return `未检测到${label}设备`;
        return `检测到 ${list.length} 个${label}：\n` + list.map((d, i) => `${i + 1}. ${d.label || `未命名${label}`}`).join('\n');
      }
      if (name === 'persistent-storage') {
        const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null;
        const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
        const lines = [];
        if (persisted !== null) lines.push(`持久化：${persisted ? '已开启' : '普通配额'}`);
        if (est) {
          const pct = est.quota ? ((est.usage / est.quota) * 100).toFixed(2) : '0.00';
          lines.push(`已用：${formatBytes(est.usage)} / ${formatBytes(est.quota)} (${pct}%)`);
        }
        return lines.join('\n') || '无存储详情';
      }
      if (name === 'notifications') {
        const maxAct = window.Notification && typeof Notification.maxActions === 'number' ? Notification.maxActions : '未知';
        return `状态：${window.Notification ? Notification.permission : '不支持'}\n最大操作按钮数：${maxAct}`;
      }
      if (name === 'midi') {
        const access = await navigator.requestMIDIAccess();
        const ins = Array.from(access.inputs.values()).map((d) => d.name || '未命名输入');
        const outs = Array.from(access.outputs.values()).map((d) => d.name || '未命名输出');
        return `输入 (${ins.length})：${ins.join(', ') || '无'}\n输出 (${outs.length})：${outs.join(', ') || '无'}`;
      }
      if (name === 'storage-access') {
        const has = typeof document.hasStorageAccess === 'function' ? await document.hasStorageAccess() : null;
        return has === null ? '不支持 Storage Access API' : `第三方存储访问：${has ? '允许' : '受限'}`;
      }
      return '暂无可读取的详细内容';
    } catch (err) {
      return `读取失败：${err && err.message ? err.message : String(err)}`;
    }
  }

  async function readCapabilityDetail(key) {
    try {
      if (key === 'secure-context') {
        return `协议：${location.protocol}\n来源：${location.origin}\n跨源隔离：${window.crossOriginIsolated ? '是' : '否'}`;
      }
      if (key === 'cookie') {
        const raw = document.cookie || '';
        const items = raw.split(';').map((s) => s.trim()).filter(Boolean);
        if (!items.length) return '当前域暂无可读 Cookie（0 项）';
        return `共 ${items.length} 项（${raw.length} 字符）\n键名：${items.map((s) => s.split('=')[0]).join(', ')}`;
      }
      if (key === 'media-devices') {
        const list = await navigator.mediaDevices.enumerateDevices();
        const cams = list.filter((d) => d.kind === 'videoinput').length;
        const mics = list.filter((d) => d.kind === 'audioinput').length;
        const spks = list.filter((d) => d.kind === 'audiooutput').length;
        const named = list.filter((d) => d.label).map((d) => `[${d.kind}] ${d.label}`);
        const head = `共 ${list.length} 个设备（摄像头 ${cams} / 麦克风 ${mics} / 扬声器 ${spks}）`;
        return named.length ? `${head}\n${named.join('\n')}` : `${head}\n设备名称已隐藏`;
      }
      if (key === 'battery') {
        const b = await navigator.getBattery();
        return `电量：${Math.round(b.level * 100)}%\n状态：${b.charging ? '充电中' : '未充电'}`;
      }
      if (key === 'webgpu') {
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) return '未获取到可用 GPU 适配器';
        const info = adapter.info || (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : null);
        return info
          ? `厂商：${info.vendor || '未知'}\n架构：${info.architecture || '未知'}\n设备：${info.device || info.description || '未知'}`
          : '已获取到 GPU 适配器';
      }
      if (key === 'service-worker') {
        const regs = await navigator.serviceWorker.getRegistrations();
        if (!regs.length) return '当前站点未注册 Service Worker';
        return `已注册 ${regs.length} 个：\n` + regs.map((r, i) => `${i + 1}. ${r.scope}`).join('\n');
      }
      return '暂无可读取的详细内容';
    } catch (err) {
      return `读取失败：${err && err.message ? err.message : String(err)}`;
    }
  }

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
      return true;
    }

    if (msg.type === 'READ_PERMISSION_DETAIL') {
      readPermissionDetail(msg.name).then((detail) => sendResponse({ detail }));
      return true;
    }

    if (msg.type === 'READ_CAPABILITY_DETAIL') {
      readCapabilityDetail(msg.key).then((detail) => sendResponse({ detail }));
      return true;
    }
  });

  async function inspectBrowserPermissionsAndCapabilities() {
    const readablePerms = new Set([
      'geolocation',
      'clipboard-read',
      'camera',
      'microphone',
      'persistent-storage',
      'notifications',
      'midi',
      'storage-access'
    ]);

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
      let state = 'unsupported';
      if (navigator.permissions && typeof navigator.permissions.query === 'function') {
        try {
          const res = await navigator.permissions.query({ name: item.name });
          state = res.state;
        } catch (_) {
          state = 'unsupported';
        }
      }
      permissions.push({
        ...item,
        state,
        hasDetail: state === 'granted' && readablePerms.has(item.name)
      });
    }

    const capabilities = [
      { key: 'secure-context', label: '安全上下文 (HTTPS)', supported: Boolean(window.isSecureContext), hasDetail: Boolean(window.isSecureContext) },
      { key: 'cookie', label: 'Cookie 已启用', supported: Boolean(navigator.cookieEnabled), hasDetail: Boolean(navigator.cookieEnabled) },
      { key: 'geo-api', label: '地理位置 API', supported: 'geolocation' in navigator, hasDetail: false },
      { key: 'media-devices', label: '摄像头/麦克风 API', supported: Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia), hasDetail: Boolean(navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) },
      { key: 'clipboard-api', label: '异步剪贴板 API', supported: Boolean(navigator.clipboard), hasDetail: false },
      { key: 'bluetooth', label: 'Web Bluetooth (蓝牙)', supported: 'bluetooth' in navigator, hasDetail: false },
      { key: 'usb', label: 'WebUSB', supported: 'usb' in navigator, hasDetail: false },
      { key: 'serial', label: 'Web Serial (串口)', supported: 'serial' in navigator, hasDetail: false },
      { key: 'hid', label: 'WebHID (外设)', supported: 'hid' in navigator, hasDetail: false },
      { key: 'webgpu', label: 'WebGPU', supported: 'gpu' in navigator, hasDetail: 'gpu' in navigator },
      { key: 'battery', label: 'Battery API (电池)', supported: 'getBattery' in navigator, hasDetail: 'getBattery' in navigator },
      { key: 'service-worker', label: 'Service Worker', supported: 'serviceWorker' in navigator, hasDetail: 'serviceWorker' in navigator }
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
