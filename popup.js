document.addEventListener('DOMContentLoaded', async () => {
  const chkEnabled = document.getElementById('chkEnabled');
  const chkEditMode = document.getElementById('chkEditMode');
  const btnOptions = document.getElementById('btnOptions');

  // 1. 读取初始状态
  const data = await chrome.storage.sync.get({
    enabled: true,
    editMode: false
  });

  chkEnabled.checked = data.enabled;
  chkEditMode.checked = data.editMode;

  // 2. 绑定事件
  chkEnabled.addEventListener('change', () => {
    chrome.storage.sync.set({ enabled: chkEnabled.checked });
  });

  chkEditMode.addEventListener('change', () => {
    chrome.storage.sync.set({ editMode: chkEditMode.checked });
  });

  btnOptions.addEventListener('click', (e) => {
    e.preventDefault();
    if (chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open(chrome.runtime.getURL('options.html'));
    }
  });
});
