/**
 * Search Result Blocker
 * 
 * 核心功能：
 * 1. 识别搜索引擎并提取真实 URL（处理重定向/跳转链接）。
 * 2. 监听 DOM 变化（MutationObserver）和 URL 变化（History API）。
 * 3. 根据配置隐藏结果或注入控制面板。
 */

// ==========================================
// 1. 搜索引擎适配配置 (Engine Adapters)
// ==========================================
const ENGINES = {
  google: {
    match: (url) => url.hostname.includes('google.com'),
    resultSelector: '#search .g', 
    excludeSelector: '.g .g', // 排除嵌套子结果
    linkSelector: 'a',
    // 尝试从 Google 的跳转链接中提取 q 参数
    getUrl: (container, link) => {
      try {
        const u = new URL(link.href);
        if (u.pathname === '/url' && u.searchParams.has('q')) {
          return u.searchParams.get('q');
        }
      } catch (e) {}
      return link.href;
    },
    useMutationObserver: true
  },
  bing: {
    match: (url) => url.hostname.includes('bing.com'),
    resultSelector: '#b_results > li.b_algo',
    linkSelector: 'h2 a, .b_title a',
    getUrl: (_, link) => link.href,
    useMutationObserver: true
  },
  baidu: {
    match: (url) => url.hostname.includes('baidu.com'),
    resultSelector: '.c-container, .result, .result-op',
    linkSelector: 'h3.t a, h3 a',
    // 百度 DOM 变动极其频繁，使用 Observer 会导致性能问题，改用延时扫描
    useMutationObserver: false, 
    delayScans: [0, 300, 800, 1500, 2500], 
    /**
     * 关键逻辑：提取真实 URL
     * 百度结果通常加密为 baidu.com/link?url=...
     * 但容器上的 'mu' 属性通常包含未加密的直连 URL。
     */
    getUrl: (container, link) => {
      const mu = container.getAttribute('mu');
      if (mu && mu.startsWith('http') && !mu.includes('baidu.com/link')) {
        return mu;
      }
      return link.href; // 降级：使用跳转链接
    }
  },
  duckduckgo: {
    match: (url) => url.hostname.includes('duckduckgo.com'),
    resultSelector: 'article[data-testid="result"]',
    linkSelector: 'h2 a',
    getUrl: (_, link) => link.href,
    useMutationObserver: true
  },
  so360: {
    match: (url) => url.hostname.includes('so.com'),
    resultSelector: '.res-list li.res-list, .result li.res-list',
    linkSelector: 'h3 a',
    getUrl: (_, link) => link.getAttribute('data-url') || link.href,
    useMutationObserver: true
  }
};

// ==========================================
// 2. 全局状态 (State Management)
// ==========================================
let currentConfig = {
  enabled: true,
  editMode: false,
  blockedUrls: [],
  blockedDomains: []
};

let currentEngine = null;
let observer = null;
let isProcessing = false; // 互斥锁，防止重复处理

// 防抖工具函数
function debounce(func, wait) {
  let timeout;
  return function(...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func.apply(this, args), wait);
  };
}

/**
 * 标准化 URL
 * - 如果是普通链接，去掉 query 参数以实现模糊匹配。
 * - 如果是搜索引擎跳转链接，保留完整参数以实现精确匹配。
 */
function normalizeUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    const isSearchRedirect = 
      (u.hostname.includes('baidu.com') && u.pathname === '/link') ||
      (u.hostname.includes('google.com') && u.pathname === '/url') ||
      (u.hostname.includes('so.com') && u.pathname === '/link');

    if (isSearchRedirect) {
      return u.href; 
    }
    return (u.origin + u.pathname).replace(/\/$/, "");
  } catch (e) {
    return null;
  }
}

// 提取根域名 (e.g., www.zhihu.com -> zhihu.com)
function getRootDomain(hostname) {
  if (!hostname) return '';
  const parts = hostname.split('.');
  if (parts.length <= 2) return hostname;
  // 简单判断三级域名 (co.uk, com.cn)
  if (parts[parts.length - 2].length <= 3 && parts.length > 2) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

// ==========================================
// 3. 核心处理逻辑 (Core Logic)
// ==========================================

// 检查 URL 是否在黑名单中
function checkBlocked(realUrl) {
  const normUrl = normalizeUrl(realUrl); 
  if (!normUrl) return false;

  try {
    const urlObj = new URL(realUrl);
    const rootDomain = getRootDomain(urlObj.hostname);
    const isSelf = window.location.hostname.includes(rootDomain);

    // 1. 域名屏蔽 (跳过搜索引擎自身域名)
    if (!isSelf && currentConfig.blockedDomains.includes(rootDomain)) {
      return { type: 'domain', value: rootDomain };
    }
    
    // 2. 精确 URL 屏蔽
    if (currentConfig.blockedUrls.includes(normUrl)) {
      return { type: 'url', value: normUrl };
    }
  } catch (e) {
    console.error('[SRB] Check Error:', e);
  }
  return false;
}

// 注入 UI 控件
function injectControls(container, realUrl) {
  // 避免重复注入
  const existing = container.querySelector('.srb-controls');
  if (existing) {
    updateCheckboxState(existing, realUrl);
    return;
  }

  const normUrl = normalizeUrl(realUrl);
  if (!normUrl) return;
  
  let rootDomain = '';
  let isRedirectLink = false;

  try { 
    const u = new URL(realUrl);
    rootDomain = getRootDomain(u.hostname); 
    isRedirectLink = (u.hostname.includes('baidu.com') && u.pathname === '/link') ||
                     (u.hostname.includes('so.com') && u.pathname === '/link');
  } catch(e){}

  // 创建容器 (样式定义在 content.css)
  const controlsDiv = document.createElement('div');
  controlsDiv.className = 'srb-controls';
  controlsDiv.setAttribute('data-sr-blocker-controls', '1');

  // 选项 A: 屏蔽 URL
  const lblUrl = document.createElement('label');
  const cbUrl = document.createElement('input');
  cbUrl.type = 'checkbox';
  cbUrl.className = 'srb-cb-url';
  const urlText = isRedirectLink ? '屏蔽此链接 (精确)' : '屏蔽 URL';
  lblUrl.append(cbUrl, urlText);
  controlsDiv.appendChild(lblUrl);

  // 选项 B: 屏蔽域名 (仅当能解析出真实域名时显示)
  const isSelf = window.location.hostname.includes(rootDomain);
  let cbDomain = null;

  if (!isSelf && !isRedirectLink && rootDomain) {
    const lblDomain = document.createElement('label');
    cbDomain = document.createElement('input');
    cbDomain.type = 'checkbox';
    cbDomain.className = 'srb-cb-domain';
    lblDomain.append(cbDomain, `屏蔽 ${rootDomain}`);
    controlsDiv.appendChild(lblDomain);
  }

  // 事件监听
  cbUrl.addEventListener('change', async (e) => {
    await handleBlockAction('url', normUrl, e.target.checked);
  });

  if (cbDomain) {
    cbDomain.addEventListener('change', async (e) => {
      await handleBlockAction('domain', rootDomain, e.target.checked, normUrl);
      // 勾选域名时，自动勾选 URL 以保持一致性
      if (e.target.checked) cbUrl.checked = true;
    });
  }
  
  container.appendChild(controlsDiv);
  updateCheckboxState(controlsDiv, realUrl);
}

// 更新 Checkbox UI 状态
function updateCheckboxState(controlsDiv, realUrl) {
  const normUrl = normalizeUrl(realUrl);
  let rootDomain = '';
  try { rootDomain = getRootDomain(new URL(realUrl).hostname); } catch(e){}

  const cbUrl = controlsDiv.querySelector('.srb-cb-url');
  const cbDomain = controlsDiv.querySelector('.srb-cb-domain');

  if (cbUrl) cbUrl.checked = currentConfig.blockedUrls.includes(normUrl);
  if (cbDomain) cbDomain.checked = currentConfig.blockedDomains.includes(rootDomain);
}

// 处理屏蔽/取消屏蔽动作
async function handleBlockAction(type, value, isAdd, extraUrl = null) {
  const data = await chrome.storage.sync.get(['blockedUrls', 'blockedDomains']);
  let urls = data.blockedUrls || [];
  let domains = data.blockedDomains || [];

  if (type === 'url') {
    if (isAdd) {
      if (!urls.includes(value)) urls.push(value);
    } else {
      urls = urls.filter(u => u !== value);
    }
  } else if (type === 'domain') {
    if (isAdd) {
      if (!domains.includes(value)) domains.push(value);
      // 关联添加 URL
      if (extraUrl && !urls.includes(extraUrl)) urls.push(extraUrl);
    } else {
      domains = domains.filter(d => d !== value);
    }
  }
  await chrome.storage.sync.set({ blockedUrls: urls, blockedDomains: domains });
}

// 扫描并处理页面结果
function scanAndProcessResults() {
  if (isProcessing) return;
  isProcessing = true;

  try {
    if (!currentEngine) return;
    const results = document.querySelectorAll(currentEngine.resultSelector);
    
    results.forEach(container => {
      if (currentEngine.excludeSelector && container.matches(currentEngine.excludeSelector)) return;

      const linkEl = container.querySelector(currentEngine.linkSelector);
      if (!linkEl) return;

      // 获取真实链接
      const realUrl = currentEngine.getUrl ? currentEngine.getUrl(container, linkEl) : linkEl.href;
      if (!realUrl) return;

      // 1. 如果功能关闭，清理并返回
      if (!currentConfig.enabled) {
        container.style.display = '';
        container.removeAttribute('data-sr-blocker-hidden');
        const controls = container.querySelector('.srb-controls');
        if (controls) controls.remove();
        return;
      }

      // 2. 检查是否屏蔽
      const blockedInfo = checkBlocked(realUrl);
      
      if (blockedInfo) {
        // 在 DOM 上做标记，CSS 会根据 data 属性处理（或者 JS 强制隐藏）
        if (!currentConfig.editMode) {
             container.style.display = 'none';
        }
        container.setAttribute('data-sr-blocker-hidden', '1');
      } else {
        if (!currentConfig.editMode) {
             container.style.display = '';
        }
        container.removeAttribute('data-sr-blocker-hidden');
      }

      // 3. 编辑模式逻辑
      if (currentConfig.editMode) {
        // 强制显示被屏蔽的元素，以便用户操作取消
        if (blockedInfo) container.style.display = '';
        injectControls(container, realUrl);
      } else {
        const controls = container.querySelector('.srb-controls');
        if (controls) controls.remove();
      }
    });

  } catch (err) {
    console.error('[SRB] Scan Error:', err);
  } finally {
    isProcessing = false;
  }
}

// ==========================================
// 4. 初始化与事件 (Init & Listeners)
// ==========================================

async function reloadConfig() {
  const data = await chrome.storage.sync.get({
    enabled: true,
    editMode: false,
    blockedUrls: [],
    blockedDomains: []
  });
  currentConfig = data;
  scanAndProcessResults();
}

function identifyEngine() {
  const url = new URL(window.location.href);
  for (const key in ENGINES) {
    if (ENGINES[key].match(url)) {
      currentEngine = ENGINES[key];
      console.log('[SRB] Engine detected:', key);
      return true;
    }
  }
  return false;
}

function handleUrlChange() {
  if (!identifyEngine()) return;
  reloadConfig();
  // 针对百度等非 Observer 引擎的重试机制
  if (currentEngine && !currentEngine.useMutationObserver && currentEngine.delayScans) {
    currentEngine.delayScans.forEach(delay => {
      setTimeout(scanAndProcessResults, delay);
    });
  }
}

function startObserver() {
  if (!currentEngine || !currentEngine.useMutationObserver) return;
  if (observer) observer.disconnect();
  const debouncedScan = debounce(scanAndProcessResults, 200);
  
  observer = new MutationObserver((mutations) => {
    let shouldScan = false;
    for(const m of mutations) {
      if (m.type === 'childList' && m.addedNodes.length > 0) {
        shouldScan = true; 
        break;
      }
    }
    if (shouldScan) debouncedScan();
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

async function init() {
  if (!identifyEngine()) return;
  await reloadConfig();
  
  // 初始扫描
  scanAndProcessResults();
  if (!currentEngine.useMutationObserver && currentEngine.delayScans) {
    currentEngine.delayScans.forEach(delay => setTimeout(scanAndProcessResults, delay));
  }
  
  startObserver();

  // 监听配置同步
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync') {
      if (changes.enabled) currentConfig.enabled = changes.enabled.newValue;
      if (changes.editMode) currentConfig.editMode = changes.editMode.newValue;
      if (changes.blockedUrls) currentConfig.blockedUrls = changes.blockedUrls.newValue;
      if (changes.blockedDomains) currentConfig.blockedDomains = changes.blockedDomains.newValue;
      scanAndProcessResults();
    }
  });
}

// --- History API 劫持 (处理 SPA 页面跳转) ---
(function(history){
    const pushState = history.pushState;
    history.pushState = function(state) {
        const ret = pushState.apply(history, arguments);
        window.dispatchEvent(new Event('locationchange'));
        return ret;
    };
    const replaceState = history.replaceState;
    history.replaceState = function(state) {
        const ret = replaceState.apply(history, arguments);
        window.dispatchEvent(new Event('locationchange'));
        return ret;
    };
    window.addEventListener('popstate', () => { window.dispatchEvent(new Event('locationchange')); });
    window.addEventListener('hashchange', () => { window.dispatchEvent(new Event('locationchange')); });
})(window.history);

window.addEventListener('locationchange', debounce(() => { handleUrlChange(); }, 300));

// 兜底轮询
let lastHref = location.href;
setInterval(() => {
  if (location.href !== lastHref) {
    lastHref = location.href;
    handleUrlChange();
  }
}, 2000);

init();
