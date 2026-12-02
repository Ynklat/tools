let activeTab = null;
let allLogs = [];
let currentFilter = 'all';
let isPaused = false;

const STATUS_LABEL = {
  success: '已读取到',
  denied: '被拒绝/失败',
  empty: '未读到/为空',
  pending: '请求中',
  partial: '部分受限'
};

const PERM_LABEL = {
  granted: '已允许',
  denied: '已拒绝',
  prompt: '每次询问',
  unsupported: '不支持'
};

function fmtTime(ts) {
  const d = new Date(ts);
  return d.toTimeString().slice(0, 8);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderLogs() {
  const cntSuccess = allLogs.filter((x) => x.status === 'success').length;
  const cntDenied = allLogs.filter((x) => x.status === 'denied').length;
  const cntEmpty = allLogs.filter((x) => x.status === 'empty').length;

  document.getElementById('cntSuccess').textContent = cntSuccess;
  document.getElementById('cntDenied').textContent = cntDenied;
  document.getElementById('cntEmpty').textContent = cntEmpty;

  const listEl = document.getElementById('logList');
  const filtered = allLogs.filter((item) => {
    if (currentFilter === 'all') return true;
    return item.status === currentFilter;
  });

  if (!filtered.length) {
    listEl.innerHTML = `<div class="empty-tip">暂无符合条件的读取记录。<br>刷新当前网页或点击页面交互后，这里会实时显示网页调用了哪些信息。</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .slice()
    .reverse()
    .map((item) => {
      const badgeCls = item.status || 'empty';
      const badgeTxt = STATUS_LABEL[badgeCls] || badgeCls;
      const frameTag = item.isTop ? '' : ' · iframe';
      return `
        <div class="log-item">
          <div class="log-top">
            <span class="log-cat">${escapeHtml(item.category)}${frameTag}</span>
            <span class="badge ${badgeCls}">${badgeTxt}</span>
          </div>
          <div class="log-summary">${escapeHtml(item.summary)}</div>
          <div class="log-meta">
            <span>${escapeHtml(item.api)}</span>
            <span>${fmtTime(item.ts)}</span>
          </div>
        </div>
      `;
    })
    .join('');
}

async function fetchLogs() {
  if (!activeTab || activeTab.id == null) return;
  const res = await chrome.runtime.sendMessage({
    type: 'GET_TAB_LOGS',
    tabId: activeTab.id
  });
  if (res) {
    allLogs = res.logs || [];
    isPaused = Boolean(res.paused);
    const btnPause = document.getElementById('btnPause');
    btnPause.textContent = isPaused ? '已暂停' : '监听中';
    btnPause.classList.toggle('paused', isPaused);
    renderLogs();
  }
}

async function fetchPermissions() {
  const permList = document.getElementById('permList');
  const capList = document.getElementById('capList');

  if (!activeTab || activeTab.id == null || !/^https?:/i.test(activeTab.url || '')) {
    permList.innerHTML = `<div class="empty-tip">当前页面不是普通网页（如 chrome:// 系统页），无法探测页面权限。</div>`;
    capList.innerHTML = '';
    return;
  }

  try {
    const res = await chrome.tabs.sendMessage(activeTab.id, { type: 'INSPECT_PERMISSIONS' });
    if (!res) throw new Error('no response');

    const PERM_ORDER = { granted: 0, prompt: 1, denied: 2, unsupported: 3 };
    const sortedPerms = (res.permissions || [])
      .slice()
      .sort((a, b) => (PERM_ORDER[a.state] ?? 9) - (PERM_ORDER[b.state] ?? 9));

    permList.innerHTML = sortedPerms
      .map((p) => {
        if (p.hasDetail) {
          return `
            <div class="perm-card">
              <button class="perm-btn" type="button" data-kind="perm" data-key="${escapeHtml(p.name)}" aria-expanded="false">
                <span class="perm-left">
                  <span class="perm-arrow" aria-hidden="true">▸</span>
                  <span class="perm-label">${escapeHtml(p.label)}</span>
                </span>
                <span class="state-tag state-${p.state}">${PERM_LABEL[p.state] || p.state}</span>
              </button>
              <div class="perm-detail-wrap" aria-hidden="true">
                <div class="perm-detail-inner">
                  <div class="perm-detail"></div>
                </div>
              </div>
            </div>
          `;
        }
        return `
          <div class="perm-row">
            <span class="perm-left">
              <span class="perm-dot" aria-hidden="true">•</span>
              <span class="perm-label">${escapeHtml(p.label)}</span>
            </span>
            <span class="state-tag state-${p.state}">${PERM_LABEL[p.state] || p.state}</span>
          </div>
        `;
      })
      .join('');

    const sortedCaps = (res.capabilities || [])
      .slice()
      .sort((a, b) => Number(Boolean(b.supported)) - Number(Boolean(a.supported)));

    capList.innerHTML = sortedCaps
      .map((c) => {
        if (c.hasDetail) {
          return `
            <div class="perm-card">
              <button class="perm-btn" type="button" data-kind="cap" data-key="${escapeHtml(c.key)}" aria-expanded="false">
                <span class="perm-left">
                  <span class="perm-arrow" aria-hidden="true">▸</span>
                  <span class="perm-label">${escapeHtml(c.label)}</span>
                </span>
                <span class="state-tag state-granted">支持</span>
              </button>
              <div class="perm-detail-wrap" aria-hidden="true">
                <div class="perm-detail-inner">
                  <div class="perm-detail"></div>
                </div>
              </div>
            </div>
          `;
        }
        return `
          <div class="perm-row">
            <span class="perm-left">
              <span class="perm-dot" aria-hidden="true">•</span>
              <span class="perm-label">${escapeHtml(c.label)}</span>
            </span>
            <span class="state-tag ${c.supported ? 'state-granted' : 'state-unsupported'}">${
          c.supported ? '支持' : '不支持'
        }</span>
          </div>
        `;
      })
      .join('');

    [permList, capList].forEach((container) => {
      container.querySelectorAll('.perm-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const card = btn.closest('.perm-card');
          const wrapEl = card.querySelector('.perm-detail-wrap');
          const detailEl = card.querySelector('.perm-detail');
          const isOpen = card.classList.contains('open');
          if (isOpen) {
            card.classList.remove('open');
            btn.setAttribute('aria-expanded', 'false');
            if (wrapEl) wrapEl.setAttribute('aria-hidden', 'true');
            return;
          }
          card.classList.add('open');
          btn.setAttribute('aria-expanded', 'true');
          if (wrapEl) wrapEl.setAttribute('aria-hidden', 'false');
          detailEl.textContent = '正在读取内容…';
          try {
            const msg =
              btn.dataset.kind === 'perm'
                ? { type: 'READ_PERMISSION_DETAIL', name: btn.dataset.key }
                : { type: 'READ_CAPABILITY_DETAIL', key: btn.dataset.key };
            const resp = await chrome.tabs.sendMessage(activeTab.id, msg);
            detailEl.textContent = (resp && resp.detail) || '未读取到内容';
          } catch (_) {
            detailEl.textContent = '读取失败，请刷新页面后重试';
          }
        });
      });
    });
  } catch (_) {
    permList.innerHTML = `<div class="empty-tip">未能连接到页面脚本，请刷新当前网页后再试。</div>`;
    capList.innerHTML = '';
  }
}

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    const target = btn.dataset.tab;
    document.getElementById(`panel-${target}`).classList.add('active');
    if (target === 'perms') fetchPermissions();
  });
});

document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    currentFilter = chip.dataset.filter;
    renderLogs();
  });
});

document.getElementById('btnClear').addEventListener('click', async () => {
  if (!activeTab || activeTab.id == null) return;
  await chrome.runtime.sendMessage({ type: 'CLEAR_TAB_LOGS', tabId: activeTab.id });
  allLogs = [];
  renderLogs();
});

document.getElementById('btnPause').addEventListener('click', async () => {
  if (!activeTab || activeTab.id == null) return;
  const res = await chrome.runtime.sendMessage({ type: 'TOGGLE_TAB_PAUSE', tabId: activeTab.id });
  if (res) {
    isPaused = Boolean(res.paused);
    const btnPause = document.getElementById('btnPause');
    btnPause.textContent = isPaused ? '已暂停' : '监听中';
    btnPause.classList.toggle('paused', isPaused);
  }
});

document.getElementById('btnRefreshPerms').addEventListener('click', fetchPermissions);

document.getElementById('btnExportJson').addEventListener('click', () => {
  const payload = {
    exportedAt: new Date().toISOString(),
    url: activeTab ? activeTab.url : '',
    logs: allLogs
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `privacy-radar-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab || null;
  document.getElementById('siteUrl').textContent = activeTab && activeTab.url ? activeTab.url : '未知页面';
  await fetchLogs();
})();
