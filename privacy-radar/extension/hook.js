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

  // 12. 隐藏追踪与网络泄露 (WebRTC / 高熵 UA / sendBeacon / Referrer)
  try {
    if (typeof window.RTCPeerConnection === 'function') {
      const OrigRTC = window.RTCPeerConnection;
      window.RTCPeerConnection = new Proxy(OrigRTC, {
        construct(target, args, newTarget) {
          const pc = Reflect.construct(target, args, newTarget);
          emit({
            category: '网络与追踪',
            api: 'RTCPeerConnection',
            status: 'pending',
            summary: '创建 WebRTC 连接（可能用于探测真实 IP 或建立媒体通道）'
          });
          pc.addEventListener('icecandidate', (e) => {
            if (e && e.candidate && e.candidate.candidate) {
              const cand = e.candidate.candidate;
              const ipMatch = cand.match(/(\d{1,3}(?:\.\d{1,3}){3}|[a-f0-9:]{6,})/i);
              const isHost = cand.includes('typ host');
              const isSrflx = cand.includes('typ srflx');
              if (isHost || isSrflx) {
                emit({
                  category: '网络与追踪',
                  api: 'RTCPeerConnection.icecandidate',
                  status: 'success',
                  summary: `采集到${isSrflx ? '公网反射' : '本地'} ICE 地址: ${ipMatch ? ipMatch[1] : safeStr(cand, 32)}`
                });
              }
            }
          });
          return pc;
        }
      });
    }
  } catch (_) {}

  try {
    if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === 'function') {
      const uaProto = Object.getPrototypeOf(navigator.userAgentData);
      const origHE = uaProto.getHighEntropyValues;
      uaProto.getHighEntropyValues = function () {
        return origHE.apply(this, arguments).then((res) => {
          const keys = Object.keys(res || {}).filter((k) => res[k] !== undefined && res[k] !== '');
          emit({
            category: '浏览器环境',
            api: 'userAgentData.getHighEntropyValues',
            status: keys.length ? 'success' : 'empty',
            summary: keys.length
              ? `读取高熵系统信息 (${keys.join(', ')})`
              : '请求高熵系统信息返回为空'
          });
          return res;
        });
      };
    }
  } catch (_) {}

  try {
    if (typeof Navigator.prototype.sendBeacon === 'function') {
      const origBeacon = Navigator.prototype.sendBeacon;
      Navigator.prototype.sendBeacon = function (url, data) {
        const ok = origBeacon.apply(this, arguments);
        const size = data ? (typeof data === 'string' ? data.length : data.size || data.byteLength || '?') : 0;
        emit({
          category: '网络与追踪',
          api: 'navigator.sendBeacon',
          status: ok ? 'success' : 'denied',
          summary: ok
            ? `后台悄悄上报数据 (${size} 字节) -> ${safeStr(url, 42)}`
            : `尝试后台上报失败 -> ${safeStr(url, 42)}`
        });
        return ok;
      };
    }
  } catch (_) {}

  try {
    const refDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'referrer');
    if (refDesc && typeof refDesc.get === 'function') {
      const origRef = refDesc.get;
      Object.defineProperty(document, 'referrer', {
        configurable: true,
        enumerable: refDesc.enumerable,
        get() {
          const val = origRef.call(this);
          emit({
            category: '网络与追踪',
            api: 'document.referrer',
            status: val ? 'success' : 'empty',
            summary: val ? `读取到来源页面: ${safeStr(val, 48)}` : '尝试读取来源页面 (referrer 为空)'
          });
          return val;
        }
      });
    }
  } catch (_) {}

  // 13. 进阶设备指纹 (本地字体 / 语音包 / 多显示器 / 视频硬解 / WebGPU)
  try {
    let measureHits = 0;
    let measureTimer = null;
    const origMeasure = CanvasRenderingContext2D.prototype.measureText;
    CanvasRenderingContext2D.prototype.measureText = function () {
      measureHits++;
      if (!measureTimer) {
        measureTimer = setTimeout(() => {
          const count = measureHits;
          measureHits = 0;
          measureTimer = null;
          if (count >= 8) {
            emit({
              category: '设备指纹',
              api: 'Canvas2D.measureText',
              status: 'success',
              summary: `高频测量文字宽度 (${count} 次，疑似本地字体指纹探测)`
            });
          }
        }, 400);
      }
      return origMeasure.apply(this, arguments);
    };
  } catch (_) {}

  try {
    if (document.fonts && typeof document.fonts.check === 'function') {
      let fontCheckHits = 0;
      let fontCheckTimer = null;
      const origCheck = document.fonts.check.bind(document.fonts);
      document.fonts.check = function (font) {
        fontCheckHits++;
        if (!fontCheckTimer) {
          fontCheckTimer = setTimeout(() => {
            const count = fontCheckHits;
            fontCheckHits = 0;
            fontCheckTimer = null;
            emit({
              category: '设备指纹',
              api: 'document.fonts.check',
              status: 'success',
              summary: count > 1 ? `批量检测本地字体 (${count} 次)` : `检测字体: ${safeStr(font, 32)}`
            });
          }, 400);
        }
        return origCheck.apply(this, arguments);
      };
    }
  } catch (_) {}

  try {
    if (window.speechSynthesis && typeof window.speechSynthesis.getVoices === 'function') {
      const origVoices = window.speechSynthesis.getVoices.bind(window.speechSynthesis);
      window.speechSynthesis.getVoices = function () {
        const list = origVoices();
        emit({
          category: '设备指纹',
          api: 'speechSynthesis.getVoices',
          status: list && list.length ? 'success' : 'empty',
          summary: list && list.length ? `读取到 ${list.length} 个系统语音包` : '读取系统语音包列表为空'
        });
        return list;
      };
    }
  } catch (_) {}

  try {
    if (typeof window.getScreenDetails === 'function') {
      const origScreenDetails = window.getScreenDetails;
      window.getScreenDetails = function () {
        emit({
          category: '设备指纹',
          api: 'window.getScreenDetails',
          status: 'pending',
          summary: '正在请求多显示器详细信息…'
        });
        return origScreenDetails.apply(this, arguments).then(
          (details) => {
            const count = details && details.screens ? details.screens.length : '?';
            emit({
              category: '设备指纹',
              api: 'window.getScreenDetails',
              status: 'success',
              summary: `已读取到 ${count} 块显示器的详细参数`
            });
            return details;
          },
          (err) => {
            emit({
              category: '设备指纹',
              api: 'window.getScreenDetails',
              status: 'denied',
              summary: `未能读取多显示器信息: ${err && err.name ? err.name : '被拒绝'}`
            });
            throw err;
          }
        );
      };
    }
  } catch (_) {}

  try {
    if (navigator.mediaCapabilities && typeof navigator.mediaCapabilities.decodingInfo === 'function') {
      const mcProto = Object.getPrototypeOf(navigator.mediaCapabilities);
      const origDec = mcProto.decodingInfo;
      mcProto.decodingInfo = function (cfg) {
        return origDec.apply(this, arguments).then((res) => {
          const codec = cfg && cfg.video ? cfg.video.contentType : cfg && cfg.audio ? cfg.audio.contentType : '媒体';
          emit({
            category: '设备指纹',
            api: 'mediaCapabilities.decodingInfo',
            status: res && res.supported ? 'success' : 'empty',
            summary: `探测解码能力 (${safeStr(codec, 32)}): ${res && res.powerEfficient ? '支持硬解' : res && res.supported ? '支持软解' : '不支持'}`
          });
          return res;
        });
      };
    }

    const origCanPlay = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function (type) {
      const res = origCanPlay.apply(this, arguments);
      emit({
        category: '设备指纹',
        api: 'Media.canPlayType',
        status: res ? 'success' : 'empty',
        summary: `探测编码支持 (${safeStr(type, 34)}): ${res || '不支持'}`
      });
      return res;
    };
  } catch (_) {}

  try {
    if (navigator.gpu && typeof navigator.gpu.requestAdapter === 'function') {
      const gpuProto = Object.getPrototypeOf(navigator.gpu);
      const origAdapter = gpuProto.requestAdapter;
      gpuProto.requestAdapter = function () {
        return origAdapter.apply(this, arguments).then((adapter) => {
          const info = adapter && adapter.info ? `${adapter.info.vendor || ''} ${adapter.info.architecture || ''}`.trim() : '';
          emit({
            category: '设备指纹',
            api: 'gpu.requestAdapter',
            status: adapter ? 'success' : 'empty',
            summary: adapter ? `读取 WebGPU 适配器${info ? ': ' + info : ''}` : '未获取到 WebGPU 适配器'
          });
          return adapter;
        });
      };
    }
  } catch (_) {}

  // 14. 用户行为、切屏监控与屏幕共享
  try {
    if (navigator.mediaDevices) {
      const mdProto = Object.getPrototypeOf(navigator.mediaDevices);
      if (typeof mdProto.getDisplayMedia === 'function') {
        const origGDM = mdProto.getDisplayMedia;
        mdProto.getDisplayMedia = function () {
          emit({
            category: '音视频设备',
            api: 'mediaDevices.getDisplayMedia',
            status: 'pending',
            summary: '正在请求屏幕共享 / 录屏…'
          });
          return origGDM.apply(this, arguments).then(
            (stream) => {
              emit({
                category: '音视频设备',
                api: 'mediaDevices.getDisplayMedia',
                status: 'success',
                summary: '已开始捕获屏幕画面'
              });
              return stream;
            },
            (err) => {
              emit({
                category: '音视频设备',
                api: 'mediaDevices.getDisplayMedia',
                status: 'denied',
                summary: `屏幕共享未授权: ${err && err.name ? err.name : '取消或拒绝'}`
              });
              throw err;
            }
          );
        };
      }
    }
  } catch (_) {}

  try {
    const hiddenDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
    if (hiddenDesc && typeof hiddenDesc.get === 'function') {
      const origHidden = hiddenDesc.get;
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        enumerable: hiddenDesc.enumerable,
        get() {
          const val = origHidden.call(this);
          emit({
            category: '行为监控',
            api: 'document.hidden',
            status: 'success',
            summary: `读取标签页是否隐藏 (当前: ${val ? '后台隐藏' : '前台中'})`
          });
          return val;
        }
      });
    }

    const origAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type) {
      if ((this === window || this === document) && typeof type === 'string') {
        if (type === 'visibilitychange' || type === 'blur' || type === 'focus') {
          emit({
            category: '行为监控',
            api: `${this === window ? 'window' : 'document'}.${type}`,
            status: 'success',
            summary: `注册了切屏 / 窗口失焦监听 (${type})`
          });
        } else if (type === 'copy' || type === 'paste' || type === 'cut') {
          emit({
            category: '行为监控',
            api: `${this === window ? 'window' : 'document'}.${type}`,
            status: 'success',
            summary: `注册了全局剪贴板劫持监听 (${type})`
          });
        } else if (type === 'keydown' || type === 'mousemove') {
          emit({
            category: '行为监控',
            api: `${this === window ? 'window' : 'document'}.${type}`,
            status: 'success',
            summary: `注册了全局${type === 'keydown' ? '键盘按键' : '鼠标轨迹'}监听`
          });
        }
      }
      return origAdd.apply(this, arguments);
    };
  } catch (_) {}

  // 15. 本地存储进阶 (IndexedDB / Cache)、本地文件与账号凭据
  try {
    if (window.indexedDB && typeof window.indexedDB.open === 'function') {
      const idbProto = Object.getPrototypeOf(window.indexedDB);
      const origOpen = idbProto.open;
      idbProto.open = function (name) {
        emit({
          category: '本地存储',
          api: 'indexedDB.open',
          status: 'success',
          summary: `打开本地 IndexedDB 数据库 "${safeStr(name, 28)}"`
        });
        return origOpen.apply(this, arguments);
      };
    }
  } catch (_) {}

  try {
    if (window.caches && typeof window.caches.open === 'function') {
      const cProto = Object.getPrototypeOf(window.caches);
      const origCacheOpen = cProto.open;
      cProto.open = function (name) {
        emit({
          category: '本地存储',
          api: 'caches.open',
          status: 'success',
          summary: `访问 Cache Storage "${safeStr(name, 28)}"`
        });
        return origCacheOpen.apply(this, arguments);
      };
    }
  } catch (_) {}

  try {
    [
      ['showOpenFilePicker', '选择本地文件读取'],
      ['showSaveFilePicker', '请求保存文件到本地'],
      ['showDirectoryPicker', '请求读取本地文件夹']
    ].forEach(([fn, label]) => {
      if (typeof window[fn] !== 'function') return;
      const orig = window[fn];
      window[fn] = function () {
        emit({
          category: '本地文件',
          api: `window.${fn}`,
          status: 'pending',
          summary: `正在${label}…`
        });
        return orig.apply(this, arguments).then(
          (res) => {
            const count = Array.isArray(res) ? res.length : 1;
            emit({
              category: '本地文件',
              api: `window.${fn}`,
              status: 'success',
              summary: `已授权${label} (${count} 项)`
            });
            return res;
          },
          (err) => {
            emit({
              category: '本地文件',
              api: `window.${fn}`,
              status: 'denied',
              summary: `未授权${label}: ${err && err.name ? err.name : '取消或拒绝'}`
            });
            throw err;
          }
        );
      };
    });
  } catch (_) {}

  try {
    if (navigator.credentials && typeof navigator.credentials.get === 'function') {
      const credProto = Object.getPrototypeOf(navigator.credentials);
      const origCredGet = credProto.get;
      credProto.get = function () {
        emit({
          category: '账号凭据',
          api: 'credentials.get',
          status: 'pending',
          summary: '正在尝试读取已保存的登录凭据 / 通行密钥…'
        });
        return origCredGet.apply(this, arguments).then(
          (cred) => {
            emit({
              category: '账号凭据',
              api: 'credentials.get',
              status: cred ? 'success' : 'empty',
              summary: cred ? `已读取到登录凭据 (${cred.type || 'credential'})` : '未读取到可用登录凭据'
            });
            return cred;
          },
          (err) => {
            emit({
              category: '账号凭据',
              api: 'credentials.get',
              status: 'denied',
              summary: `未能读取登录凭据: ${err && err.name ? err.name : '取消或拒绝'}`
            });
            throw err;
          }
        );
      };
    }
  } catch (_) {}
})();
