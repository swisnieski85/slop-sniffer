// background.js

// Shows how many posts and comments SlopSniffer removed from the page, on the toolbar icon.
// Content scripts cannot set the badge themselves, so they send the count here.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type !== "slopCount" || !sender.tab) {
    return;
  }
  const tabId = sender.tab.id;
  chrome.action.setBadgeText({ tabId, text: message.count > 0 ? String(message.count) : "" });
  chrome.action.setBadgeBackgroundColor({ tabId, color: "#B8860B" });
});
