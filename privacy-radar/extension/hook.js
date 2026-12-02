(() => {
  if (window.__PRIVACY_RADAR_HOOKED__) return;
  window.__PRIVACY_RADAR_HOOKED__ = true;

  const EVENT_NAME = '__PRIVACY_RADAR_EVENT__';
  const IS_TOP = window === window.top;
  const dedupMap = new Map();
  let paused = false;

  // 允许通过自定义事件暂停/恢复
  window.addEventListener('__PRIVACY_RADAR_CONTROL__', (e) => {
    if (e && e.detail && typeof e.detail.paused === 'boolean') {
      paused = e.detail.paused;
    }
  });

  function emit(entry) {
    if (paused) return;
    try {
      const now = Date.now();
      const dedupKey = `${entry.category}|${entry.api}|${entry.target || ''}|${entry.status}|${entry.summary}`;
      const prev = dedupMap.get(dedupKey);
      if (prev && now - prev < 800 && entry.dedup !== false) {
        return;
      }
      dedupMap.set(dedupKey, now);

      window.dispatchEvent(
        new CustomEvent(EVENT_NAME, {
          detail: {
            id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
            ts: now,
            isTop: IS_TOP,
            frameUrl: location.href,
            category: entry.category,
            api: entry.api,
            target: entry.target || '',
            status: entry.status, // 'success' | 'empty' | 'denied' | 'pending' | 'partial'
            summary: entry.summary,
            rawPreview: entry.rawPreview || ''
          }
        })
      );
    } catch (_) {}
  }

  function safeStr(val, max = 60) {
    try {
      if (val === null) return 'null';
      if (val === undefined) return 'undefined';
      const s = typeof val === 'string' ? val : JSON.stringify(val);
      if (!s) return '""';
      return s.length > max ? s.slice(0, max) + '…' : s;
    } catch (_) {
      return String(val).slice(0, max);
    }
  }

  // 1. Geolocation
  try {
    if (navigator.geolocation) {
      const geoProto = Object.getPrototypeOf(navigator.geolocation);
      ['getCurrentPosition', 'watchPosition'].forEach((method) => {
        const orig = geoProto[method];
        if (typeof orig !== 'function') return;
        geoProto[method] = function (successCb, errorCb, options) {
          emit({
            category: '位置信息',
            api: `geolocation.${method}`,
            status: 'pending',
            summary: '正在请求获取地理位置…'
          });
          const wrappedSuccess = function (pos) {
            const acc = pos && pos.coords ? Math.round(pos.coords.accuracy) : '?';
            emit({
              category: '位置信息',
              api: `geolocation.${method}`,
              status: 'success',
              summary: `已读取到经纬度 (精度约 ${acc}m)`
            });
            if (typeof successCb === 'function') return successCb.apply(this, arguments);
          };
          const wrappedError = function (err) {
            const codeMap = { 1: '用户或策略拒绝', 2: '位置不可用', 3: '获取超时' };
            const reason = (err && codeMap[err.code]) || (err && err.message) || '未知错误';
            emit({
              category: '位置信息',
              api: `geolocation.${method}`,
              status: 'denied',
              summary: `未读取到位置: ${reason}`
            });
            if (typeof errorCb === 'function') return errorCb.apply(this, arguments);
          };
          return orig.call(this, wrappedSuccess, wrappedError, options);
        };
      });
    }
  } catch (_) {}

  // 2. MediaDevices (摄像头 / 麦克风 / 枚举设备)
  try {
    if (navigator.mediaDevices) {
      const mdProto = Object.getPrototypeOf(navigator.mediaDevices);
      if (typeof mdProto.getUserMedia === 'function') {
        const origGUM = mdProto.getUserMedia;
        mdProto.getUserMedia = function (constraints) {
          const wants = [];
          if (constraints && constraints.video) wants.push('摄像头');
          if (constraints && constraints.audio) wants.push('麦克风');
          const label = wants.length ? wants.join(' + ') : '媒体流';
          emit({
            category: '音视频设备',
            api: 'mediaDevices.getUserMedia',
            target: label,
            status: 'pending',
            summary: `正在请求访问 ${label}…`
          });
          return origGUM.apply(this, arguments).then(
            (stream) => {
              const tracks = stream.getTracks().map((t) => `${t.kind}:${t.label || '已授权'}`);
              emit({
                category: '音视频设备',
                api: 'mediaDevices.getUserMedia',
                target: label,
                status: 'success',
                summary: `已读取到 ${tracks.join(', ') || label}`
              });
              return stream;
            },
            (err) => {
              emit({
                category: '音视频设备',
                api: 'mediaDevices.getUserMedia',
                target: label,
                status: 'denied',
                summary: `未读取到 ${label}: ${err && err.name ? err.name : '被拒绝'}`
              });
              throw err;
            }
          );
        };
      }

      if (typeof mdProto.enumerateDevices === 'function') {
        const origEnum = mdProto.enumerateDevices;
        mdProto.enumerateDevices = function () {
          return origEnum.apply(this, arguments).then((devices) => {
            const hasLabels = devices.some((d) => Boolean(d.label));
            emit({
              category: '音视频设备',
              api: 'mediaDevices.enumerateDevices',
              status: hasLabels ? 'success' : 'partial',
              summary: hasLabels
                ? `枚举到 ${devices.length} 个音视频设备 (含真实设备名)`
                : `枚举到 ${devices.length} 个设备占位符 (未获名称权限)`
            });
            return devices;
          });
        };
      }
    }
  } catch (_) {}

  // 3. Clipboard (剪贴板)
  try {
    if (navigator.clipboard) {
      const cbProto = Object.getPrototypeOf(navigator.clipboard);
      ['readText', 'read'].forEach((method) => {
        const orig = cbProto[method];
        if (typeof orig !== 'function') return;
        cbProto[method] = function () {
          return orig.apply(this, arguments).then(
            (res) => {
              if (method === 'readText') {
                const len = typeof res === 'string' ? res.length : 0;
                emit({
                  category: '剪贴板',
                  api: `clipboard.${method}`,
                  status: len > 0 ? 'success' : 'empty',
                  summary: len > 0 ? `已读取到剪贴板文本 (${len} 个字符)` : '读取成功但剪贴板为空'
                });
              } else {
                const count = Array.isArray(res) ? res.length : 0;
                emit({
                  category: '剪贴板',
                  api: `clipboard.${method}`,
                  status: count > 0 ? 'success' : 'empty',
                  summary: count > 0 ? `已读取到 ${count} 项剪贴板内容` : '读取成功但剪贴板为空'
                });
              }
              return res;
            },
            (err) => {
              emit({
                category: '剪贴板',
                api: `clipboard.${method}`,
                status: 'denied',
                summary: `未能读取剪贴板: ${err && err.name ? err.name : '被拒绝'}`
              });
              throw err;
            }
          );
        };
      });

      if (typeof cbProto.writeText === 'function') {
        const origWT = cbProto.writeText;
        cbProto.writeText = function (text) {
          return origWT.apply(this, arguments).then(
            (res) => {
              emit({
                category: '剪贴板',
                api: 'clipboard.writeText',
                status: 'success',
                summary: `向剪贴板写入了 ${String(text || '').length} 个字符`
              });
              return res;
            },
            (err) => {
              emit({
                category: '剪贴板',
                api: 'clipboard.writeText',
                status: 'denied',
                summary: `写入剪贴板失败: ${err && err.name ? err.name : '被拒绝'}`
              });
              throw err;
            }
          );
        };
      }
    }
  } catch (_) {}

  // 4. Canvas 指纹
  try {
    const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function () {
      const res = origToDataURL.apply(this, arguments);
      const ok = typeof res === 'string' && res.length > 22;
      emit({
        category: '设备指纹',
        api: 'Canvas.toDataURL',
        target: `${this.width}×${this.height}`,
        status: ok ? 'success' : 'empty',
        summary: ok
          ? `提取 Canvas 图像数据 (${this.width}×${this.height}, ${res.length} 字符)`
          : 'Canvas 数据为空'
      });
      return res;
    };

    const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (sx, sy, sw, sh) {
      const res = origGetImageData.apply(this, arguments);
      emit({
        category: '设备指纹',
        api: 'Canvas2D.getImageData',
        target: `${sw}×${sh}`,
        status: res && res.data && res.data.length ? 'success' : 'empty',
        summary: `读取 Canvas 像素 (${sw}×${sh})`
      });
      return res;
    };
  } catch (_) {}

  // 5. WebGL 显卡信息
  try {
    const hookWebGL = (Ctx, label) => {
      if (!Ctx || !Ctx.prototype || typeof Ctx.prototype.getParameter !== 'function') return;
      const origGetParam = Ctx.prototype.getParameter;
      Ctx.prototype.getParameter = function (pname) {
        const res = origGetParam.apply(this, arguments);
        // UNMASKED_VENDOR_WEBGL = 0x9245, UNMASKED_RENDERER_WEBGL = 0x9246, VENDOR = 0x1F00, RENDERER = 0x1F01
        if (pname === 0x9245 || pname === 0x9246 || pname === 0x1f00 || pname === 0x1f01) {
          const nameMap = {
            0x9245: '真实显卡厂商',
            0x9246: '真实显卡型号',
            0x1f00: 'WebGL Vendor',
            0x1f01: 'WebGL Renderer'
          };
          emit({
            category: '设备指纹',
            api: `${label}.getParameter`,
            target: nameMap[pname],
            status: res ? 'success' : 'empty',
            summary: res ? `读取到${nameMap[pname]}: ${safeStr(res, 42)}` : `读取${nameMap[pname]}返回空值`
          });
        }
        return res;
      };
    };
    hookWebGL(window.WebGLRenderingContext, 'WebGL');
    hookWebGL(window.WebGL2RenderingContext, 'WebGL2');
  } catch (_) {}

  // 6. AudioContext 声纹
  try {
    ['AudioContext', 'OfflineAudioContext'].forEach((name) => {
      const Orig = window[name];
      if (typeof Orig !== 'function') return;
      window[name] = new Proxy(Orig, {
        construct(target, args, newTarget) {
          const instance = Reflect.construct(target, args, newTarget);
          emit({
            category: '设备指纹',
            api: name,
            status: 'success',
            summary: `创建 ${name} (采样率 ${instance.sampleRate} Hz)`
          });
          return instance;
        }
      });
    });
  } catch (_) {}

  // 7. Cookie & Storage
  try {
    const cookieDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie') ||
      Object.getOwnPropertyDescriptor(HTMLDocument.prototype, 'cookie');
    if (cookieDesc && cookieDesc.get) {
      const origGet = cookieDesc.get;
      const origSet = cookieDesc.set;
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        enumerable: cookieDesc.enumerable,
        get() {
          const val = origGet.call(this);
          const count = val ? val.split(';').filter((x) => x.trim()).length : 0;
          emit({
            category: '本地存储',
            api: 'document.cookie',
            status: count > 0 ? 'success' : 'empty',
            summary: count > 0 ? `读取到 ${count} 项 Cookie (${val.length} 字符)` : '尝试读取 Cookie，当前为空'
          });
          return val;
        },
        set(v) {
          emit({
            category: '本地存储',
            api: 'document.cookie (写入)',
            status: 'success',
            summary: `写入 Cookie: ${safeStr(String(v).split('=')[0], 32)}`
          });
          if (origSet) return origSet.call(this, v);
        }
      });
    }
  } catch (_) {}

  try {
    const origGetItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      const val = origGetItem.apply(this, arguments);
      let storeName = 'Storage';
      try {
        storeName = this === window.localStorage ? 'localStorage' : this === window.sessionStorage ? 'sessionStorage' : 'Storage';
      } catch (_) {}
      emit({
        category: '本地存储',
        api: `${storeName}.getItem`,
        target: String(key),
        status: val !== null ? 'success' : 'empty',
        summary: val !== null
          ? `读到 "${safeStr(key, 24)}" (长度 ${val.length})`
          : `尝试读取 "${safeStr(key, 24)}"，未读到 (null)`
      });
      return val;
    };
  } catch (_) {}

  // 8. Navigator & Screen 环境属性
  try {
    const navProps = [
      ['userAgent', '浏览器 UA'],
      ['platform', '系统平台'],
      ['hardwareConcurrency', 'CPU 核心数'],
      ['deviceMemory', '设备内存'],
      ['languages', '语言列表'],
      ['webdriver', '自动化检测'],
      ['connection', '网络状态']
    ];
    navProps.forEach(([prop, label]) => {
      const desc = Object.getOwnPropertyDescriptor(Navigator.prototype, prop);
      if (!desc || typeof desc.get !== 'function') return;
      const origGet = desc.get;
      Object.defineProperty(Navigator.prototype, prop, {
        configurable: true,
        enumerable: desc.enumerable,
        get() {
          const val = origGet.call(this);
          const hasVal = val !== undefined && val !== null && val !== '';
          emit({
            category: '浏览器环境',
            api: `navigator.${prop}`,
            target: label,
            status: hasVal ? 'success' : 'empty',
            summary: hasVal ? `读取${label}: ${safeStr(val, 40)}` : `读取${label}为空`
          });
          return val;
        }
      });
    });

    if (typeof Navigator.prototype.getBattery === 'function') {
      const origBat = Navigator.prototype.getBattery;
      Navigator.prototype.getBattery = function () {
        return origBat.apply(this, arguments).then(
          (b) => {
            emit({
              category: '硬件与传感器',
              api: 'navigator.getBattery',
              status: 'success',
              summary: `读取到电池信息 (电量 ${Math.round(b.level * 100)}%, ${b.charging ? '充电中' : '未充电'})`
            });
            return b;
          },
          (err) => {
            emit({
              category: '硬件与传感器',
              api: 'navigator.getBattery',
              status: 'denied',
              summary: `未能读取电池信息: ${err && err.name ? err.name : '被拒绝'}`
            });
            throw err;
          }
        );
      };
    }
  } catch (_) {}

  // 9. Notification
  try {
    if (window.Notification && typeof Notification.requestPermission === 'function') {
      const origReq = Notification.requestPermission.bind(Notification);
      Notification.requestPermission = function (cb) {
        emit({
          category: '通知权限',
          api: 'Notification.requestPermission',
          status: 'pending',
          summary: '正在请求桌面通知权限…'
        });
        return origReq(cb).then((res) => {
          emit({
            category: '通知权限',
            api: 'Notification.requestPermission',
            status: res === 'granted' ? 'success' : 'denied',
            summary: `通知权限结果: ${res}`
          });
          return res;
        });
      };
    }
  } catch (_) {}

  // 10. 动作/方向传感器监听
  try {
    const origAddEvent = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if (this === window && (type === 'devicemotion' || type === 'deviceorientation')) {
        emit({
          category: '硬件与传感器',
          api: `window.${type}`,
          status: 'pending',
          summary: `注册了 ${type} 传感器监听`
        });
      }
      return origAddEvent.apply(this, arguments);
    };
  } catch (_) {}

  // 11. 外设接口 (Bluetooth / USB / Serial / HID)
  try {
    const hardwareHooks = [
      ['bluetooth', 'requestDevice', '蓝牙设备'],
      ['usb', 'requestDevice', 'USB 设备'],
      ['serial', 'requestPort', '串口设备'],
      ['hid', 'requestDevice', 'HID 外设']
    ];
    hardwareHooks.forEach(([ns, method, label]) => {
      const obj = navigator[ns];
      if (!obj || typeof obj[method] !== 'function') return;
      const orig = obj[method];
      obj[method] = function () {
        emit({
          category: '硬件与传感器',
          api: `${ns}.${method}`,
          status: 'pending',
          summary: `正在请求选择 ${label}…`
        });
        return orig.apply(this, arguments).then(
          (dev) => {
            emit({
              category: '硬件与传感器',
              api: `${ns}.${method}`,
              status: 'success',
              summary: `已连接 ${label}`
            });
            return dev;
          },
          (err) => {
            emit({
              category: '硬件与传感器',
              api: `${ns}.${method}`,
              status: 'denied',
              summary: `未获取到 ${label}: ${err && err.name ? err.name : '取消或拒绝'}`
            });
            throw err;
          }
        );
      };
    });
  } catch (_) {}
})();
