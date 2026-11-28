(() => {
  const FFT_SIZE = 256;
  const WAVE_LEN = 256;
  const VOICE_CALIB_MS = 2600;

  // DOM 引用
  const statusBadge = document.getElementById('statusBadge');
  const btnStart = document.getElementById('btnStart');
  const btnCalibrate = document.getElementById('btnCalibrate');
  const btnVoiceCalib = document.getElementById('btnVoiceCalib');
  const btnDemo = document.getElementById('btnDemo');
  const btnRecord = document.getElementById('btnRecord');
  const btnPlay = document.getElementById('btnPlay');
  const btnExport = document.getElementById('btnExport');
  const gainRange = document.getElementById('gainRange');
  const gainVal = document.getElementById('gainVal');
  const hpRange = document.getElementById('hpRange');
  const hpVal = document.getElementById('hpVal');
  const demoPresets = document.getElementById('demoPresets');
  const sensorNotice = document.getElementById('sensorNotice');

  const voiceBanner = document.getElementById('voiceBanner');
  const voicePromptText = document.getElementById('voicePromptText');
  const voiceProgress = document.getElementById('voiceProgress');

  const soundState = document.getElementById('soundState');
  const soundDetail = document.getElementById('soundDetail');
  const sampleRateEl = document.getElementById('sampleRate');
  const nyquistInfo = document.getElementById('nyquistInfo');
  const peakFreqEl = document.getElementById('peakFreq');
  const energyDbEl = document.getElementById('energyDb');
  const axisRmsEl = document.getElementById('axisRms');
  const axisDetailEl = document.getElementById('axisDetail');
  const recMeta = document.getElementById('recMeta');

  const waveCanvas = document.getElementById('waveCanvas');
  const specCanvas = document.getElementById('specCanvas');
  const waveCtx = waveCanvas.getContext('2d');
  const specCtx = specCanvas.getContext('2d');

  // 运行状态
  let isRunning = false;
  let isDemo = false;
  let sensorMode = 'gyro'; // 'gyro' | 'fusion'
  let demoPreset = 'voice';
  let gain = 12;
  let hpAlpha = 0.92;
  let shiftFactor = 4;
  let denoiseMode = 'medium'; // 'off' | 'medium' | 'strong'

  // 高通滤波状态
  const prevRaw = { a: 0, b: 0, g: 0, ax: 0, ay: 0, az: 0 };
  const prevHp = { a: 0, b: 0, g: 0, ax: 0, ay: 0, az: 0 };

  // 静默底噪与语音校准参数
  let baselineNoise = 0.012;
  let isCalibrating = false;
  let calibSamples = [];

  // 三轴灵敏度权重（默认均等，语音校准后按各轴声学响应能量自动优化）
  let axisWeights = { a: 0.58, b: 0.58, g: 0.58 };
  let voiceCalibrated = false;
  let voiceProfile = {
    peakHz: 14,
    rms: 0.08,
    lowBin: 4,
    highBin: 80
  };
  let isVoiceCalibrating = false;
  let voiceCalibStart = 0;
  let voiceCalibBuf = [];

  // 采样与环形缓冲
  const ring = new Float32Array(WAVE_LEN);
  let ringIdx = 0;
  let sampleCountWindow = 0;
  let rateWindowStart = performance.now();
  let measuredSampleRate = 60;
  let lastSampleTime = 0;
  let latestAxes = { a: 0, b: 0, g: 0, rms: 0 };
  let latestSpectrum = new Float32Array(FFT_SIZE / 2);
  let spectrogramCols = [];

  // 节流与防抖动计时器（文字不再 60fps 疯狂刷新）
  let lastNumericUiTime = 0;
  let lastStateUiTime = 0;
  let smoothedRms = 0;

  // 录制状态
  let isRecording = false;
  let recordedSamples = [];
  let recordedSampleRate = 60;
  let recStartTime = 0;
  let audioCtx = null;

  // 模拟定时器
  let demoTimer = null;
  let demoTick = 0;
  let rafId = null;

  function formatSigned(n) {
    const clamped = Math.max(-9.99, Math.min(9.99, n));
    return (clamped >= 0 ? '+' : '-') + Math.abs(clamped).toFixed(2);
  }

  function resizeCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return { w, h, dpr };
  }

  function highPass(raw, key) {
    const y = hpAlpha * (prevHp[key] + raw - prevRaw[key]);
    prevRaw[key] = raw;
    prevHp[key] = y;
    return y;
  }

  function pushSample(ha, hb, hg, accTerm = 0) {
    // 使用语音校准优化后的三轴权重合成声压代理信号
    const signedSignal = (ha * axisWeights.a + hb * axisWeights.b + hg * axisWeights.g) + accTerm * 0.35;
    const mag = Math.sqrt(
      ha * ha * axisWeights.a * axisWeights.a +
      hb * hb * axisWeights.b * axisWeights.b +
      hg * hg * axisWeights.g * axisWeights.g
    ) + Math.abs(accTerm) * 0.25;

    latestAxes = { a: ha, b: hb, g: hg, rms: mag };
    smoothedRms = smoothedRms * 0.82 + mag * 0.18;

    // 静默底噪校准
    if (isCalibrating) {
      calibSamples.push(mag);
      if (calibSamples.length >= 60) {
        const avg = calibSamples.reduce((s, v) => s + v, 0) / calibSamples.length;
        baselineNoise = Math.max(0.002, avg * 1.35);
        isCalibrating = false;
        calibSamples = [];
        btnCalibrate.textContent = '校准静默底噪';
        btnCalibrate.disabled = false;
        sensorNotice.textContent = `底噪校准完成（基准 ${baselineNoise.toFixed(4)} °/s）。接着可点「语音校准」说出“现在开始录制”进一步优化。`;
      }
    }

    // 语音校准采样（“现在开始录制”）
    if (isVoiceCalibrating) {
      voiceCalibBuf.push({ a: ha, b: hb, g: hg, sig: signedSignal, mag });
      const elapsed = performance.now() - voiceCalibStart;
      const pct = Math.min(100, (elapsed / VOICE_CALIB_MS) * 100);
      voiceProgress.style.width = `${pct.toFixed(0)}%`;
      const left = Math.max(0, (VOICE_CALIB_MS - elapsed) / 1000).toFixed(1);
      voicePromptText.textContent = `请平稳说出：“现在开始录制”（剩余 ${left}s）`;
      if (elapsed >= VOICE_CALIB_MS) {
        finishVoiceCalibration();
      }
    }

    const scaled = Math.tanh(signedSignal * gain * 0.22);
    ring[ringIdx] = scaled;
    ringIdx = (ringIdx + 1) % WAVE_LEN;

    if (isRecording) {
      recordedSamples.push(scaled);
    }

    const now = performance.now();
    sampleCountWindow++;
    lastSampleTime = now;
    if (now - rateWindowStart >= 600) {
      measuredSampleRate = Math.max(10, Math.round((sampleCountWindow * 1000) / (now - rateWindowStart)));
      sampleCountWindow = 0;
      rateWindowStart = now;
    }
  }

  // 完成“现在开始录制”语音校准：优化三轴权重、自动增益与人声频段
  function finishVoiceCalibration() {
    isVoiceCalibrating = false;
    voiceBanner.hidden = true;
    btnVoiceCalib.disabled = false;

    if (voiceCalibBuf.length < 24) {
      btnVoiceCalib.textContent = '语音校准';
      sensorNotice.textContent = '语音校准样本过少，请确认陀螺仪已正常输出数据后重试。';
      return;
    }

    // 1. 计算三轴各自的能量方差，学习当前摆放姿态下对声波最敏感的轴向权重
    let ea = 0;
    let eb = 0;
    let eg = 0;
    let rmsSum = 0;
    for (const s of voiceCalibBuf) {
      ea += s.a * s.a;
      eb += s.b * s.b;
      eg += s.g * s.g;
      rmsSum += s.mag;
    }
    const len = voiceCalibBuf.length;
    const ra = Math.sqrt(ea / len) + 1e-5;
    const rb = Math.sqrt(eb / len) + 1e-5;
    const rg = Math.sqrt(eg / len) + 1e-5;
    const norm = Math.hypot(ra, rb, rg);
    axisWeights = {
      a: ra / norm,
      b: rb / norm,
      g: rg / norm
    };

    // 2. 用新权重重算校准句能量，自动推荐合适增益
    const weightedSig = new Float32Array(FFT_SIZE);
    let peakAmp = 0;
    const copyLen = Math.min(FFT_SIZE, len);
    const startOffset = Math.max(0, len - copyLen);
    for (let i = 0; i < copyLen; i++) {
      const s = voiceCalibBuf[startOffset + i];
      const v = s.a * axisWeights.a + s.b * axisWeights.b + s.g * axisWeights.g;
      weightedSig[i] = v;
      if (Math.abs(v) > peakAmp) peakAmp = Math.abs(v);
    }

    // 目标让“现在开始录制”的峰值落在波形 0.65 左右
    const suggestedGain = Math.max(4, Math.min(50, Math.round(0.65 / (Math.max(peakAmp, 0.015) * 0.22))));
    gain = suggestedGain;
    gainRange.value = String(gain);
    gainVal.textContent = `${gain}×`;

    // 3. 提取校准句的主频段特征
    const spec = computeSpectrum(weightedSig);
    let bestBin = 4;
    let bestVal = 0;
    for (let i = 3; i < spec.length; i++) {
      if (spec[i] > bestVal) {
        bestVal = spec[i];
        bestBin = i;
      }
    }
    const nyq = measuredSampleRate / 2;
    const peakHz = (bestBin / spec.length) * nyq;

    voiceProfile = {
      peakHz,
      rms: rmsSum / len,
      lowBin: Math.max(2, bestBin - 14),
      highBin: Math.min(spec.length - 1, bestBin + 18)
    };
    voiceCalibrated = true;
    voiceCalibBuf = [];

    btnVoiceCalib.textContent = '重新语音校准';
    btnVoiceCalib.classList.add('calibrated');
    sensorNotice.textContent = `“现在开始录制”校准完成：主轴权重 α${axisWeights.a.toFixed(2)} / β${axisWeights.b.toFixed(2)} / γ${axisWeights.g.toFixed(2)}，主频 ${peakHz.toFixed(1)} Hz，已自动将增益调至 ${gain}×。`;
  }

  function handleDeviceMotion(e) {
    if (!isRunning || isDemo) return;
    const r = e.rotationRate;
    if (!r || (r.alpha == null && r.beta == null && r.gamma == null)) return;

    const ha = highPass(r.alpha || 0, 'a');
    const hb = highPass(r.beta || 0, 'b');
    const hg = highPass(r.gamma || 0, 'g');

    let accTerm = 0;
    if (sensorMode === 'fusion' && e.acceleration) {
      const hax = highPass(e.acceleration.x || 0, 'ax');
      const hay = highPass(e.acceleration.y || 0, 'ay');
      const haz = highPass(e.acceleration.z || 0, 'az');
      accTerm = (hax + hay + haz) * 2.4;
    }
    pushSample(ha, hb, hg, accTerm);
  }

  function startDemoGenerator() {
    stopDemoGenerator();
    const simFs = 60;
    demoTimer = setInterval(() => {
      if (!isRunning || !isDemo) return;
      const t = demoTick / simFs;
      demoTick++;

      let s = 0;
      const noise = (Math.random() - 0.5) * 0.018;

      if (demoPreset === 'voice') {
        const syllable = 0.5 + 0.5 * Math.sin(2 * Math.PI * 2.8 * t) * Math.sin(2 * Math.PI * 0.7 * t);
        s = syllable * (
          0.14 * Math.sin(2 * Math.PI * 14 * t) +
          0.09 * Math.sin(2 * Math.PI * 23 * t + 0.6) +
          0.06 * Math.sin(2 * Math.PI * 9 * t)
        );
      } else if (demoPreset === 'bass') {
        const beatPhase = (t % 0.5);
        const env = Math.exp(-beatPhase * 11);
        s = env * 0.34 * Math.sin(2 * Math.PI * 18 * beatPhase);
      } else if (demoPreset === 'knock') {
        const cyc = t % 1.4;
        const k1 = cyc < 0.2 ? Math.exp(-cyc * 22) * Math.sin(2 * Math.PI * 24 * cyc) : 0;
        const k2 = (cyc > 0.28 && cyc < 0.5) ? Math.exp(-(cyc - 0.28) * 22) * Math.sin(2 * Math.PI * 22 * (cyc - 0.28)) : 0;
        s = (k1 + k2) * 0.45;
      }

      const slowDrift = 0.25 * Math.sin(2 * Math.PI * 0.15 * t);
      const ha = highPass(slowDrift + s + noise, 'a');
      const hb = highPass(-slowDrift * 0.6 + s * 0.75 + (Math.random() - 0.5) * 0.016, 'b');
      const hg = highPass(s * 0.35 + (Math.random() - 0.5) * 0.016, 'g');
      pushSample(ha, hb, hg, sensorMode === 'fusion' ? s * 0.6 : 0);
    }, 1000 / simFs);
  }

  function stopDemoGenerator() {
    if (demoTimer) {
      clearInterval(demoTimer);
      demoTimer = null;
    }
  }

  function computeSpectrum(samples) {
    const n = FFT_SIZE;
    const re = new Float32Array(n);
    const im = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
      re[i] = samples[i] * w;
    }

    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }

    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wlenRe = Math.cos(ang);
      const wlenIm = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let wRe = 1;
        let wIm = 0;
        for (let j = 0; j < len / 2; j++) {
          const uRe = re[i + j];
          const uIm = im[i + j];
          const vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
          const vIm = re[i + j + len / 2] * wRe + im[i + j + len / 2] * wIm;
          re[i + j] = uRe + vRe;
          im[i + j] = uIm + vIm;
          re[i + j + len / 2] = uRe - vRe;
          im[i + j + len / 2] = uIm - vIm;
          const nextWRe = wRe * wlenRe - wIm * wlenIm;
          wIm = wRe * wlenIm + wIm * wlenRe;
          wRe = nextWRe;
        }
      }
    }

    const half = n / 2;
    const mag = new Float32Array(half);
    for (let i = 0; i < half; i++) {
      mag[i] = Math.hypot(re[i], im[i]) / (n / 2);
    }
    return mag;
  }

  function classifySound(rms, peakHz, spec) {
    const ratio = rms / Math.max(baselineNoise, 0.002);
    if (!isRunning) {
      return { title: '等待启动', desc: '未采集到信号' };
    }
    if (isVoiceCalibrating) {
      return { title: '语音校准中', desc: '请说出“现在开始录制”' };
    }
    if (ratio < 1.35) {
      return { title: '环境静默', desc: '仅检测到传感器热噪' };
    }

    let lowE = 0;
    let highE = 0;
    let voiceBandE = 0;
    for (let i = 2; i < spec.length; i++) {
      if (i < spec.length * 0.35) lowE += spec[i];
      else highE += spec[i];
      if (i >= voiceProfile.lowBin && i <= voiceProfile.highBin) voiceBandE += spec[i];
    }
    const totalE = Math.max(lowE + highE, 1e-6);
    const highRatio = highE / totalE;
    const voiceRatio = voiceBandE / totalE;

    if (ratio > 12 && highRatio > 0.55) {
      return { title: '强冲击 / 敲击', desc: '瞬态宽频震动' };
    }
    if (voiceCalibrated && ratio > 1.8 && voiceRatio > 0.42) {
      return { title: '匹配语音特征', desc: `贴近校准频段 ${peakHz.toFixed(1)} Hz` };
    }
    if (ratio > 5 && highRatio < 0.48) {
      return { title: '低频重音', desc: `主频 ${peakHz.toFixed(1)} Hz 共振` };
    }
    if (ratio > 2.2) {
      return { title: '声波扰动', desc: `外部声场 ${peakHz.toFixed(1)} Hz` };
    }
    return { title: '细微抖动', desc: '轻微环境声震' };
  }

  function renderLoop() {
    const ordered = new Float32Array(WAVE_LEN);
    for (let i = 0; i < WAVE_LEN; i++) {
      ordered[i] = ring[(ringIdx + i) % WAVE_LEN];
    }

    latestSpectrum = computeSpectrum(ordered);

    let peakBin = 2;
    let peakAmp = 0;
    for (let i = 2; i < latestSpectrum.length; i++) {
      if (latestSpectrum[i] > peakAmp) {
        peakAmp = latestSpectrum[i];
        peakBin = i;
      }
    }
    const nyquist = measuredSampleRate / 2;
    const peakHz = (peakBin / latestSpectrum.length) * nyquist;

    let sumSq = 0;
    for (let i = 0; i < ordered.length; i++) sumSq += ordered[i] * ordered[i];
    const waveRms = Math.sqrt(sumSq / ordered.length);
    const db = waveRms > 1e-5 ? (20 * Math.log10(waveRms)).toFixed(1) : '-∞';

    const now = performance.now();

    // 节流更新数字读数（每 180ms 一次），彻底避免移动端文字高频抖动
    if (isRunning && now - lastNumericUiTime >= 180) {
      lastNumericUiTime = now;
      sampleRateEl.textContent = `${measuredSampleRate} Hz`;
      nyquistInfo.textContent = `上限 ${nyquist.toFixed(1)} Hz`;
      peakFreqEl.textContent = peakAmp > 0.008 ? `${peakHz.toFixed(1)} Hz` : '-- Hz';
      energyDbEl.textContent = `能量 ${db} dB`;
      axisRmsEl.textContent = smoothedRms.toFixed(3);
      axisDetailEl.textContent = `α ${formatSigned(latestAxes.a)} β ${formatSigned(latestAxes.b)} γ ${formatSigned(latestAxes.g)}`;

      if (isRecording) {
        const sec = ((now - recStartTime) / 1000).toFixed(1);
        recMeta.textContent = `录制中 ${sec}s · ${recordedSamples.length} 样本`;
      }
    }

    // 节流更新状态分类（每 380ms 一次），文字稳定不跳变
    if (isRunning && now - lastStateUiTime >= 380) {
      lastStateUiTime = now;
      const noSignal = !isDemo && now - lastSampleTime > 1800;
      if (noSignal) {
        soundState.textContent = '无陀螺仪数据';
        soundDetail.textContent = '可切换桌面模拟测试';
      } else {
        const cls = classifySound(smoothedRms, peakHz, latestSpectrum);
        soundState.textContent = cls.title;
        soundDetail.textContent = cls.desc;
      }
    }

    drawWave(ordered);
    drawSpectrumAndWaterfall(latestSpectrum);

    if (isRunning) {
      rafId = requestAnimationFrame(renderLoop);
    }
  }

  function drawWave(samples) {
    const { w, h, dpr } = resizeCanvas(waveCanvas);
    waveCtx.clearRect(0, 0, w, h);

    waveCtx.strokeStyle = 'rgba(184, 156, 255, 0.10)';
    waveCtx.lineWidth = 1 * dpr;
    waveCtx.beginPath();
    waveCtx.moveTo(0, h / 2);
    waveCtx.lineTo(w, h / 2);
    waveCtx.stroke();

    const grad = waveCtx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#818cf8');
    grad.addColorStop(0.5, '#b89cff');
    grad.addColorStop(1, '#e0aaff');

    waveCtx.save();
    waveCtx.strokeStyle = grad;
    waveCtx.lineWidth = 2.1 * dpr;
    waveCtx.shadowColor = 'rgba(184, 156, 255, 0.55)';
    waveCtx.shadowBlur = 10 * dpr;
    waveCtx.beginPath();

    const step = w / (samples.length - 1);
    for (let i = 0; i < samples.length; i++) {
      const x = i * step;
      const y = h / 2 - samples[i] * (h * 0.42);
      if (i === 0) waveCtx.moveTo(x, y);
      else waveCtx.lineTo(x, y);
    }
    waveCtx.stroke();
    waveCtx.restore();
  }

  function drawSpectrumAndWaterfall(spec) {
    const { w, h, dpr } = resizeCanvas(specCanvas);
    specCtx.clearRect(0, 0, w, h);

    const splitY = Math.round(h * 0.48);

    const bins = 48;
    const barW = w / bins;
    for (let i = 0; i < bins; i++) {
      const idx = Math.min(spec.length - 1, Math.floor((i / bins) * (spec.length - 2)) + 2);
      const norm = Math.min(1, spec[idx] * 3.2);
      const bh = norm * (splitY - 10 * dpr);
      const x = i * barW;
      specCtx.fillStyle = `rgba(${Math.round(140 + norm * 90)}, ${Math.round(115 + norm * 75)}, 255, ${0.22 + norm * 0.78})`;
      specCtx.fillRect(x + 1 * dpr, splitY - bh, Math.max(1, barW - 2 * dpr), bh);
    }

    specCtx.strokeStyle = 'rgba(184, 156, 255, 0.14)';
    specCtx.lineWidth = 1 * dpr;
    specCtx.beginPath();
    specCtx.moveTo(0, splitY);
    specCtx.lineTo(w, splitY);
    specCtx.stroke();

    if (isRunning) {
      const col = new Uint8Array(bins);
      for (let i = 0; i < bins; i++) {
        const idx = Math.min(spec.length - 1, Math.floor((i / bins) * (spec.length - 2)) + 2);
        col[i] = Math.min(255, Math.round(spec[idx] * 680));
      }
      spectrogramCols.push(col);
      const maxCols = Math.max(60, Math.floor(w / (3 * dpr)));
      if (spectrogramCols.length > maxCols) spectrogramCols.shift();
    }

    const wfH = h - splitY;
    const colW = 3 * dpr;
    const startX = w - spectrogramCols.length * colW;
    const rowH = wfH / bins;

    for (let c = 0; c < spectrogramCols.length; c++) {
      const col = spectrogramCols[c];
      const x = startX + c * colW;
      for (let r = 0; r < bins; r++) {
        const v = col[r] / 255;
        if (v < 0.04) continue;
        const y = h - (r + 1) * rowH;
        specCtx.fillStyle = `rgba(${Math.round(120 + v * 120)}, ${Math.round(80 + v * 110)}, 255, ${v * 0.9})`;
        specCtx.fillRect(x, y, colW + 0.5, rowH + 0.5);
      }
    }
  }

  async function toggleRealSensor() {
    if (isRunning && !isDemo) {
      stopAll();
      return;
    }

    stopAll();

    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      try {
        const res = await DeviceMotionEvent.requestPermission();
        if (res !== 'granted') {
          sensorNotice.textContent = '未获得「动作与方向」权限。请在 Safari 设置中允许权限，或使用「桌面模拟测试」。';
          return;
        }
      } catch (err) {
        sensorNotice.textContent = `权限请求失败：${err.message || err}。请确认当前页面通过 HTTPS 打开。`;
        return;
      }
    } else if (typeof DeviceMotionEvent === 'undefined') {
      sensorNotice.textContent = '当前浏览器不支持 DeviceMotionEvent，可改用「桌面模拟测试」体验。';
      return;
    }

    isDemo = false;
    isRunning = true;
    lastSampleTime = performance.now();
    rateWindowStart = performance.now();
    sampleCountWindow = 0;
    lastNumericUiTime = 0;
    lastStateUiTime = 0;

    window.addEventListener('devicemotion', handleDeviceMotion);

    btnStart.textContent = '停止监听';
    btnStart.classList.add('active');
    btnDemo.textContent = '桌面模拟测试';
    btnCalibrate.disabled = false;
    btnVoiceCalib.disabled = false;
    btnRecord.disabled = false;
    demoPresets.hidden = true;
    statusBadge.textContent = '实时监听中';
    statusBadge.classList.add('live');
    sensorNotice.textContent = '已开启监听。建议先点「校准静默底噪」，再点「语音校准」说出“现在开始录制”来适配你的设备。';

    rafId = requestAnimationFrame(renderLoop);
  }

  function toggleDemoMode() {
    if (isRunning && isDemo) {
      stopAll();
      return;
    }

    stopAll();
    isDemo = true;
    isRunning = true;
    demoTick = 0;
    lastSampleTime = performance.now();
    rateWindowStart = performance.now();
    sampleCountWindow = 0;
    lastNumericUiTime = 0;
    lastStateUiTime = 0;

    startDemoGenerator();

    btnDemo.textContent = '停止模拟';
    btnStart.textContent = '启动陀螺仪监听';
    btnStart.classList.remove('active');
    btnCalibrate.disabled = false;
    btnVoiceCalib.disabled = false;
    btnRecord.disabled = false;
    demoPresets.hidden = false;
    statusBadge.textContent = '模拟测试中';
    statusBadge.classList.add('live');
    sensorNotice.textContent = '桌面模拟模式已启动。可体验「语音校准」、录制片段，并对比不同环境降噪强度下的还原效果。';

    rafId = requestAnimationFrame(renderLoop);
  }

  function stopAll() {
    isRunning = false;
    isDemo = false;
    isCalibrating = false;
    isVoiceCalibrating = false;
    voiceBanner.hidden = true;
    if (isRecording) stopRecording();
    window.removeEventListener('devicemotion', handleDeviceMotion);
    stopDemoGenerator();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    btnStart.textContent = '启动陀螺仪监听';
    btnStart.classList.remove('active');
    btnDemo.textContent = '桌面模拟测试';
    btnCalibrate.textContent = '校准静默底噪';
    btnCalibrate.disabled = true;
    btnVoiceCalib.disabled = true;
    btnRecord.disabled = true;
    demoPresets.hidden = true;
    statusBadge.textContent = '待机中';
    statusBadge.classList.remove('live');
    soundState.textContent = '已暂停';
    soundDetail.textContent = '点击上方按钮重新开始';
  }

  function startRecording() {
    recordedSamples = [];
    recordedSampleRate = Math.max(20, measuredSampleRate);
    recStartTime = performance.now();
    isRecording = true;
    btnRecord.textContent = '停止录制';
    btnRecord.classList.add('recording');
    btnPlay.disabled = true;
    btnExport.disabled = true;
  }

  function stopRecording() {
    isRecording = false;
    btnRecord.textContent = '开始录制片段';
    btnRecord.classList.remove('recording');
    const dur = (recordedSamples.length / recordedSampleRate).toFixed(2);
    if (recordedSamples.length > 10) {
      recMeta.textContent = `已录制 ${dur}s · ${recordedSamples.length} 样本`;
      btnPlay.disabled = false;
      btnExport.disabled = false;
    } else {
      recMeta.textContent = '录制过短，请重试';
    }
  }

  // 环境降噪处理（在原始采样域做自适应平滑噪声门 + 去毛刺）
  function applySensorDenoise(samples, mode) {
    const out = new Float32Array(samples.length);
    if (mode === 'off') {
      for (let i = 0; i < samples.length; i++) out[i] = samples[i];
      return out;
    }

    // 1. 估计本段录音的环境底噪门限（取绝对值排序后的第 30% 分位）
    const absSorted = Array.from(samples, v => Math.abs(v)).sort((a, b) => a - b);
    const q30 = absSorted[Math.floor(absSorted.length * 0.30)] || 0.01;
    const calibFloor = Math.tanh(baselineNoise * gain * 0.22);
    const noiseFloor = Math.max(q30, calibFloor * 0.85);

    const threshold = mode === 'strong' ? noiseFloor * 2.4 : noiseFloor * 1.6;
    const attenuation = mode === 'strong' ? 0.06 : 0.22;

    // 2. 带 Attack / Release 包络平滑的软噪声门，避免开关咔哒声
    let env = 0;
    let gateGain = 1;
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      env = a > env ? env * 0.65 + a * 0.35 : env * 0.90 + a * 0.10;
      const targetGain = env >= threshold
        ? 1.0
        : attenuation + (1 - attenuation) * Math.pow(env / Math.max(threshold, 1e-5), 2);
      gateGain = gateGain * 0.82 + targetGain * 0.18;
      out[i] = samples[i] * gateGain;
    }

    // 3. 强效模式下附加轻度三点中值平滑，抑制高频尖峰毛刺
    if (mode === 'strong' && out.length > 2) {
      const smooth = new Float32Array(out.length);
      smooth[0] = out[0];
      smooth[out.length - 1] = out[out.length - 1];
      for (let i = 1; i < out.length - 1; i++) {
        smooth[i] = out[i - 1] * 0.2 + out[i] * 0.6 + out[i + 1] * 0.2;
      }
      return smooth;
    }
    return out;
  }

  // 一阶高通 + 二阶低通带通滤波器（用于去除 44.1kHz 重采样后的低频隆隆声与高频沙沙噪）
  function applyAudioBandpass(pcm, sampleRate, shift, mode) {
    if (mode === 'off') return pcm;

    const hpCut = shift >= 4 ? 110 : 28;
    const lpCut = mode === 'strong'
      ? (shift >= 8 ? 1600 : shift >= 4 ? 950 : 260)
      : (shift >= 8 ? 2400 : shift >= 4 ? 1500 : 420);

    // 一阶高通
    const hpRc = 1 / (2 * Math.PI * hpCut);
    const dt = 1 / sampleRate;
    const hpA = hpRc / (hpRc + dt);
    const hpOut = new Float32Array(pcm.length);
    let prevX = 0;
    let prevY = 0;
    for (let i = 0; i < pcm.length; i++) {
      const y = hpA * (prevY + pcm[i] - prevX);
      prevX = pcm[i];
      prevY = y;
      hpOut[i] = y;
    }

    // 双遍一阶低通（形成 12dB/oct 柔和滚降，消除插值锯齿噪声）
    const lpRc = 1 / (2 * Math.PI * lpCut);
    const lpA = dt / (lpRc + dt);
    let lp1 = 0;
    let lp2 = 0;
    for (let i = 0; i < hpOut.length; i++) {
      lp1 += lpA * (hpOut[i] - lp1);
      lp2 += lpA * (lp1 - lp2);
      hpOut[i] = lp2;
    }
    return hpOut;
  }

  function reconstructAudioPCM(samples, srcRate, shift, denoise) {
    const outRate = 44100;
    const cleaned = applySensorDenoise(samples, denoise);
    const effectiveSrcRate = srcRate * shift;
    const durationSec = cleaned.length / effectiveSrcRate;
    const outLen = Math.max(1, Math.floor(durationSec * outRate));
    const rawOut = new Float32Array(outLen);

    // 线性插值升采样
    for (let i = 0; i < outLen; i++) {
      const srcPos = (i / outRate) * effectiveSrcRate;
      const idx = Math.floor(srcPos);
      const frac = srcPos - idx;
      const s0 = cleaned[Math.min(idx, cleaned.length - 1)];
      const s1 = cleaned[Math.min(idx + 1, cleaned.length - 1)];
      rawOut[i] = s0 + (s1 - s0) * frac;
    }

    // 音频域带通降噪
    const filtered = applyAudioBandpass(rawOut, outRate, shift, denoise);

    // 归一化与头尾防爆音淡入淡出
    let maxAbs = 0.001;
    for (let i = 0; i < filtered.length; i++) {
      const a = Math.abs(filtered[i]);
      if (a > maxAbs) maxAbs = a;
    }
    const normScale = 0.85 / maxAbs;
    for (let i = 0; i < filtered.length; i++) {
      const fade = Math.min(1, i / 400, (filtered.length - 1 - i) / 400);
      filtered[i] = filtered[i] * normScale * fade;
    }
    return { pcm: filtered, sampleRate: outRate };
  }

  function playReconstructed() {
    if (recordedSamples.length < 10) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const { pcm, sampleRate } = reconstructAudioPCM(recordedSamples, recordedSampleRate, shiftFactor, denoiseMode);
    const buffer = audioCtx.createBuffer(1, pcm.length, sampleRate);
    buffer.copyToChannel(pcm, 0);

    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(audioCtx.destination);
    src.start();
  }

  function exportWav() {
    if (recordedSamples.length < 10) return;
    const { pcm, sampleRate } = reconstructAudioPCM(recordedSamples, recordedSampleRate, shiftFactor, denoiseMode);
    const numSamples = pcm.length;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, numSamples * 2, true);

    let offset = 44;
    for (let i = 0; i < numSamples; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, pcm[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }

    const blob = new Blob([buffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gyro-mic-${shiftFactor}x-${denoiseMode}-${Date.now()}.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // 事件绑定
  btnStart.addEventListener('click', toggleRealSensor);
  btnDemo.addEventListener('click', toggleDemoMode);

  btnCalibrate.addEventListener('click', () => {
    if (!isRunning || isCalibrating || isVoiceCalibrating) return;
    isCalibrating = true;
    calibSamples = [];
    btnCalibrate.textContent = '校准中…';
    btnCalibrate.disabled = true;
    sensorNotice.textContent = '请保持周围静默且不要触碰设备约 1 秒，正在采样静默底噪…';
  });

  btnVoiceCalib.addEventListener('click', () => {
    if (!isRunning || isVoiceCalibrating || isCalibrating) return;
    isVoiceCalibrating = true;
    voiceCalibStart = performance.now();
    voiceCalibBuf = [];
    voiceBanner.hidden = false;
    voiceProgress.style.width = '0%';
    voicePromptText.textContent = '请平稳说出：“现在开始录制”';
    btnVoiceCalib.disabled = true;
    sensorNotice.textContent = '正在采集校准语“现在开始录制”，系统将自动学习三轴灵敏度权重与人声主频段…';
  });

  btnRecord.addEventListener('click', () => {
    if (!isRunning) return;
    if (isRecording) stopRecording();
    else startRecording();
  });

  btnPlay.addEventListener('click', playReconstructed);
  btnExport.addEventListener('click', exportWav);

  gainRange.addEventListener('input', () => {
    gain = Number(gainRange.value);
    gainVal.textContent = `${gain}×`;
  });

  hpRange.addEventListener('input', () => {
    hpAlpha = Number(hpRange.value);
    hpVal.textContent = hpAlpha.toFixed(2);
  });

  document.querySelectorAll('[data-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      sensorMode = btn.dataset.mode;
      document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('[data-shift]').forEach(btn => {
    btn.addEventListener('click', () => {
      shiftFactor = Number(btn.dataset.shift);
      document.querySelectorAll('[data-shift]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('[data-denoise]').forEach(btn => {
    btn.addEventListener('click', () => {
      denoiseMode = btn.dataset.denoise;
      document.querySelectorAll('[data-denoise]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      demoPreset = btn.dataset.preset;
      document.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  drawWave(ring);
  drawSpectrumAndWaterfall(latestSpectrum);
})();
