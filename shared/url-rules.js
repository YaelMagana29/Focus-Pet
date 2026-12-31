(function (root) {
  'use strict';

  function parseUrlSafe(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    try {
      return new URL(rawUrl);
    } catch {
      return null;
    }
  }

  function isPdfUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const lower = rawUrl.toLowerCase();
    if (lower.includes('.pdf?') || lower.includes('.pdf#') || lower.endsWith('.pdf')) {
      return true;
    }
    // Chrome built-in PDF viewer wrapper
    if (lower.startsWith('chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/')) {
      return true;
    }
    return false;
  }

  function isRestrictedUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return true;
    const lower = rawUrl.toLowerCase();
    if (
      lower.startsWith('chrome://') ||
      lower.startsWith('chrome-extension://') ||
      lower.startsWith('edge://') ||
      lower.startsWith('about:') ||
      lower.startsWith('devtools://') ||
      lower.startsWith('view-source:') ||
      lower.startsWith('chrome-search://') ||
      lower.startsWith('https://chrome.google.com/webstore') ||
      lower.startsWith('https://chromewebstore.google.com')
    ) {
      return true;
    }
    return false;
  }

  function canInjectContentScript(rawUrl) {
    if (isRestrictedUrl(rawUrl)) return false;
    if (isPdfUrl(rawUrl)) return false;
    const parsed = parseUrlSafe(rawUrl);
    if (!parsed) return false;
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  }

  function normalizeHost(rawUrl) {
    const parsed = parseUrlSafe(rawUrl);
    if (!parsed) return '';
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  }

  function normalizeUrlKey(rawUrl) {
    const parsed = parseUrlSafe(rawUrl);
    if (!parsed) return (rawUrl || '').trim();
    const path = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, '') : parsed.pathname;
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${path}${parsed.search}`;
  }

  function isOwnExtensionUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id) {
        return rawUrl.startsWith(`chrome-extension://${chrome.runtime.id}/`);
      }
    } catch {
      // Ignore outside extension context
    }
    return false;
  }

  function isInternalBrowserNewTab(rawUrl) {
    if (!rawUrl) return false;
    return rawUrl === 'chrome://newtab/' || rawUrl === 'about:blank' || rawUrl === 'edge://newtab/';
  }

  function buildRulesFromTabs(tabs, allowSameDomain = true) {
    const tabIds = [];
    const urls = new Set();
    const hosts = new Set();
    const entries = [];

    for (const tab of tabs || []) {
      if (!tab || typeof tab.id !== 'number') continue;
      const rawUrl = tab.url || tab.pendingUrl || '';
      if (!rawUrl || isOwnExtensionUrl(rawUrl)) continue;
      tabIds.push(tab.id);
      const urlKey = normalizeUrlKey(rawUrl);
      urls.add(urlKey);
      const host = normalizeHost(rawUrl);
      if (host) hosts.add(host);
      entries.push({
        tabId: tab.id,
        title: (tab.title || host || rawUrl).slice(0, 80),
        url: rawUrl,
        host
      });
    }

    return {
      active: tabIds.length > 0,
      allowSameDomain: Boolean(allowSameDomain),
      allowedTabIds: tabIds,
      allowedUrls: Array.from(urls),
      allowedHosts: Array.from(hosts),
      allowedEntries: entries
    };
  }

  function isTabAllowed(tab, tabRules) {
    if (!tab) return true;
    const rawUrl = tab.url || tab.pendingUrl || '';

    // Never expel FocusPet's own pages or empty pending blank tabs while Chrome initializes
    if (isOwnExtensionUrl(rawUrl)) return true;

    // If no rules configured yet, don't expel anything
    if (!tabRules || !tabRules.active) return true;

    const hasAnyRule =
      (tabRules.allowedTabIds && tabRules.allowedTabIds.length > 0) ||
      (tabRules.allowedUrls && tabRules.allowedUrls.length > 0) ||
      (tabRules.allowedHosts && tabRules.allowedHosts.length > 0);
    if (!hasAnyRule) return true;

    // 1. Check exact tab URL match first
    if (rawUrl) {
      const urlKey = normalizeUrlKey(rawUrl);
      if (Array.isArray(tabRules.allowedUrls) && tabRules.allowedUrls.includes(urlKey)) {
        return true;
      }

      // 2. Check domain rule if enabled
      if (tabRules.allowSameDomain) {
        const host = normalizeHost(rawUrl);
        if (host && Array.isArray(tabRules.allowedHosts) && tabRules.allowedHosts.includes(host)) {
          return true;
        }
      }
    }

    // 3. Check explicit allowed tab ID (only if the tab didn't navigate away to a completely different host)
    if (Array.isArray(tabRules.allowedTabIds) && tabRules.allowedTabIds.includes(tab.id)) {
      if (!rawUrl || isInternalBrowserNewTab(rawUrl)) return true;
      if (tabRules.allowSameDomain) {
        const host = normalizeHost(rawUrl);
        const origEntry = (tabRules.allowedEntries || []).find((e) => e.tabId === tab.id);
        if (!origEntry || !origEntry.host || origEntry.host === host) {
          return true;
        }
      } else {
        const origEntry = (tabRules.allowedEntries || []).find((e) => e.tabId === tab.id);
        if (!origEntry || normalizeUrlKey(origEntry.url) === normalizeUrlKey(rawUrl)) {
          return true;
        }
      }
    }

    return false;
  }

  function formatDomainLabel(rawUrl) {
    if (!rawUrl) return 'pestaña';
    if (isInternalBrowserNewTab(rawUrl)) return 'Nueva pestaña';
    if (isPdfUrl(rawUrl)) return 'PDF';
    const host = normalizeHost(rawUrl);
    if (host) return host;
    const parsed = parseUrlSafe(rawUrl);
    if (parsed) return parsed.protocol.replace(':', '');
    return 'pestaña';
  }

  root.FocusPetUrlRules = {
    parseUrlSafe,
    isPdfUrl,
    isRestrictedUrl,
    canInjectContentScript,
    normalizeHost,
    normalizeUrlKey,
    isOwnExtensionUrl,
    isInternalBrowserNewTab,
    buildRulesFromTabs,
    isTabAllowed,
    formatDomainLabel
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
