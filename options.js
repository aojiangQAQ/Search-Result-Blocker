// 工具：提取根域名 (需与 contentScript 保持逻辑一致)
function getRootDomain(hostname) {
  if (!hostname) return '';
  const parts = hostname.split('.');
  if (parts.length <= 2) return hostname;
  if (parts[parts.length - 2].length <= 3 && parts.length > 2) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

// 工具：标准化 URL
function normalizeUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    // 如果输入没带协议，URL 构造函数会报错，这里假设用户输入标准 url
    return (u.origin + u.pathname).replace(/\/$/, "");
  } catch (e) {
    // 尝试自动补全协议再试
    if (!urlStr.startsWith('http')) {
      try {
        const u = new URL('http://' + urlStr);
        return (u.origin + u.pathname).replace(/\/$/, "");
      } catch(e2) {}
    }
    return null;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const listDomains = document.getElementById('listDomains');
  const listUrls = document.getElementById('listUrls');
  const inputDomain = document.getElementById('inputDomain');
  const btnAddDomain = document.getElementById('btnAddDomain');
  const inputUrl = document.getElementById('inputUrl');
  const btnAddUrl = document.getElementById('btnAddUrl');

  // 读取数据
  async function loadData() {
    const data = await chrome.storage.sync.get({ blockedDomains: [], blockedUrls: [] });
    renderList(listDomains, data.blockedDomains, 'domain');
    renderList(listUrls, data.blockedUrls, 'url');
  }

  // 渲染列表
  function renderList(container, items, type) {
    container.innerHTML = '';
    if (!items || items.length === 0) {
      container.innerHTML = '<div class="empty-tip">列表为空</div>';
      return;
    }

    items.forEach(item => {
      const li = document.createElement('li');
      
      const span = document.createElement('span');
      span.className = 'item-text';
      span.textContent = item;
      span.title = item; // hover show full

      const divActions = document.createElement('div');
      divActions.className = 'actions';

      // 仅 URL 列表显示“转为域名屏蔽”按钮
      if (type === 'url') {
        const btnConvert = document.createElement('button');
        btnConvert.className = 'secondary';
        btnConvert.textContent = '转域名屏蔽';
        btnConvert.onclick = () => convertToDomain(item);
        divActions.appendChild(btnConvert);
      }

      const btnDel = document.createElement('button');
      btnDel.className = 'danger';
      btnDel.textContent = '删除';
      btnDel.onclick = () => removeItem(type, item);
      divActions.appendChild(btnDel);

      li.appendChild(span);
      li.appendChild(divActions);
      container.appendChild(li);
    });
  }

  // 添加项目
  async function addItem(type, value) {
    if (!value) return;
    const data = await chrome.storage.sync.get({ blockedDomains: [], blockedUrls: [] });
    
    if (type === 'domain') {
      // 简单清理输入
      value = value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      if (!data.blockedDomains.includes(value)) {
        data.blockedDomains.push(value);
        await chrome.storage.sync.set({ blockedDomains: data.blockedDomains });
        inputDomain.value = '';
        loadData();
      }
    } else if (type === 'url') {
      const norm = normalizeUrl(value);
      if (norm && !data.blockedUrls.includes(norm)) {
        data.blockedUrls.push(norm);
        await chrome.storage.sync.set({ blockedUrls: data.blockedUrls });
        inputUrl.value = '';
        loadData();
      } else if (!norm) {
        alert('无效的 URL 格式');
      }
    }
  }

  // 删除项目
  async function removeItem(type, value) {
    const data = await chrome.storage.sync.get({ blockedDomains: [], blockedUrls: [] });
    if (type === 'domain') {
      const newArr = data.blockedDomains.filter(d => d !== value);
      await chrome.storage.sync.set({ blockedDomains: newArr });
    } else {
      const newArr = data.blockedUrls.filter(u => u !== value);
      await chrome.storage.sync.set({ blockedUrls: newArr });
    }
    loadData();
  }

  // 将 URL 转为域名屏蔽
  async function convertToDomain(urlStr) {
    try {
      // 为了解析，如果存储的是 origin+pathname，可以直接给 URL 构造
      // 因为 normalizeUrl 保证了它是一个合法的 url start
      const u = new URL(urlStr); 
      const root = getRootDomain(u.hostname);
      if (confirm(`确认提取域名 "${root}" 并加入屏蔽列表吗？`)) {
        await addItem('domain', root);
        // 可选：是否同时删除原 URL？需求说“可保留”，这里保留不删。
      }
    } catch (e) {
      alert('无法从该记录解析出域名');
    }
  }

  // 事件绑定
  btnAddDomain.addEventListener('click', () => addItem('domain', inputDomain.value));
  btnAddUrl.addEventListener('click', () => addItem('url', inputUrl.value));

  // 初始化
  loadData();
});
