const MAX_LOGS_PER_TAB = 300;
const tabLogs = new Map();
const tabPaused = new Map();

async function persistLogs(tabId, logs) {
  try {
    await chrome.storage.session.set({ [`logs_${tabId}`]: logs });
  } catch (_) {}
}

async function loadLogs(tabId) {
  if (tabLogs.has(tabId)) return tabLogs.get(tabId);
  try {
    const data = await chrome.storage.session.get(`logs_${tabId}`);
    const list = data[`logs_${tabId}`] || [];
    tabLogs.set(tabId, list);
    return list;
  } catch (_) {
    return [];
  }
}

function updateBadge(tabId, logs) {
  const successCount = logs.filter((x) => x.status === 'success').length;
  const text = successCount > 0 ? (successCount > 99 ? '99+' : String(successCount)) : '';
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#7c3aed' }).catch(() => {});
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;

  if (msg.type === 'RADAR_LOGS_BATCH' && sender.tab && sender.tab.id != null) {
    const tabId = sender.tab.id;
    if (tabPaused.get(tabId)) return;
    loadLogs(tabId).then((logs) => {
      const next = [...logs, ...(msg.logs || [])];
      if (next.length > MAX_LOGS_PER_TAB) {
        next.splice(0, next.length - MAX_LOGS_PER_TAB);
      }
      tabLogs.set(tabId, next);
      persistLogs(tabId, next);
      updateBadge(tabId, next);
    });
    return;
  }

  if (msg.type === 'GET_TAB_LOGS') {
    const tabId = msg.tabId;
    loadLogs(tabId).then((logs) => {
      sendResponse({
        logs,
        paused: Boolean(tabPaused.get(tabId))
      });
    });
    return true;
  }

  if (msg.type === 'CLEAR_TAB_LOGS') {
    const tabId = msg.tabId;
    tabLogs.set(tabId, []);
    persistLogs(tabId, []);
    updateBadge(tabId, []);
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === 'TOGGLE_TAB_PAUSE') {
    const tabId = msg.tabId;
    const nextPaused = !Boolean(tabPaused.get(tabId));
    tabPaused.set(tabId, nextPaused);
    chrome.tabs.sendMessage(tabId, { type: 'SET_PAUSED', paused: nextPaused }).catch(() => {});
    sendResponse({ paused: nextPaused });
    return;
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && changeInfo.url) {
    tabLogs.set(tabId, []);
    persistLogs(tabId, []);
    updateBadge(tabId, []);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabLogs.delete(tabId);
  tabPaused.delete(tabId);
  chrome.storage.session.remove(`logs_${tabId}`).catch(() => {});
});
