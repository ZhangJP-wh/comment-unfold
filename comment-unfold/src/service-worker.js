const FILES = [
  "src/shared.js",
  "src/pager.js",
  "src/adapters.js",
  "src/focus.js",
  "src/content.js",
];

const queued = new Map();
const busy = new Set();

function missingTab(error) {
  const message = typeof error === "string" ? error : error?.message || "";
  return /No tab with id/i.test(message);
}

function dropTab(tabId) {
  queued.delete(tabId);
}

async function tabStillOpen(tabId) {
  try {
    await chrome.tabs.get(tabId);
    return true;
  } catch (error) {
    return !missingTab(error);
  }
}

async function setBadge(tabId, text, color) {
  if (!tabId) return;
  try {
    await chrome.action.setBadgeText({ tabId, text: text || "" });
    if (color) await chrome.action.setBadgeBackgroundColor({ tabId, color });
  } catch {
    // 标签页已经关掉时，改徽章会拒绝「No tab with id」。这里吞掉，避免记成扩展错误。
  }
}

async function deliver(tabId) {
  if (!tabId || busy.has(tabId)) return;
  busy.add(tabId);
  try {
    while ((queued.get(tabId) || 0) > 0) {
      queued.set(tabId, queued.get(tabId) - 1);
      try {
        await chrome.tabs.sendMessage(tabId, { type: "cu-cycle" });
      } catch (error) {
        if (missingTab(error) || !(await tabStillOpen(tabId))) {
          dropTab(tabId);
          return;
        }
        await chrome.scripting.executeScript({ target: { tabId }, files: FILES });
        await chrome.tabs.sendMessage(tabId, { type: "cu-cycle" });
      }
    }
  } catch (error) {
    if (missingTab(error)) {
      dropTab(tabId);
      return;
    }
    await setBadge(tabId, "无", "#8d3a32");
  } finally {
    busy.delete(tabId);
    if ((queued.get(tabId) || 0) > 0) void deliver(tabId).catch(() => {});
  }
}

function cycleTab(tabId) {
  if (!tabId) return;
  queued.set(tabId, (queued.get(tabId) || 0) + 1);
  void deliver(tabId).catch(() => {});
}

chrome.action.onClicked.addListener((tab) => {
  cycleTab(tab.id);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  dropTab(tabId);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== "cu-badge" || !sender.tab?.id) return;
  void setBadge(sender.tab.id, msg.text || "", "#1f6f5b");
  try {
    sendResponse({ ok: true });
  } catch {
    // 发送方的页面已经关掉。
  }
});
