# Search Result Blocker · 搜索结果屏蔽器

基于 Manifest V3 的 Chromium 浏览器扩展，在搜索结果页隐藏指定域名或链接。使用原生 JavaScript、HTML 和 CSS，无需安装依赖或执行打包构建。

作者：**aojiangQAQ（鳌江）**

## 功能

- 提供 Google、百度、Bing、DuckDuckGo 和 360 搜索的结果页适配。
- 在扩展弹窗中启用或禁用屏蔽，切换结果页编辑按钮。
- 在结果旁直接添加 URL 或域名规则；编辑模式中可取消已有屏蔽。
- 在管理页添加、删除规则，或将已保存的 URL 转为域名规则。
- 监听页面内容和导航变化，处理动态加载的搜索结果。
- 通过 `chrome.storage.sync` 保存开关与规则；是否跨设备同步由浏览器账号和同步设置决定。

搜索引擎的页面结构可能变化，适配效果以当前结果页为准。

## 安装

下载仓库 ZIP 并解压，或克隆：

```sh
git clone https://github.com/aojiangQAQ/Search-Result-Blocker.git
```

1. 在 Chrome 打开 `chrome://extensions`，或在 Edge 打开 `edge://extensions`。
2. 开启“开发者模式”。
3. 选择“加载已解压的扩展程序”，选中包含 `manifest.json` 的仓库根目录。
4. 固定扩展图标，打开弹窗按需设置。

修改源码后，在扩展管理页点击重新加载，并刷新搜索结果页面。

## 使用

1. 打开扩展弹窗，开启“启用屏蔽功能”。
2. 开启“显示编辑按钮”，在搜索结果旁勾选 URL 或域名。
3. 关闭编辑按钮后，命中规则的结果会隐藏。
4. 通过“管理黑名单”打开设置页，维护域名和链接列表。

## 匹配规则

- 普通 URL 按 `origin + pathname` 匹配，去除查询参数和末尾斜杠，同一路径下不同查询参数通常会命中同一规则。
- 域名规则使用代码中的简单根域名提取方法，不是完整的公共后缀解析器；建议优先从结果页添加实际显示的域名。
- 百度结果优先使用容器的 `mu` 属性提取直连 URL；无法取得直连时，结果页保留跳转链接参数进行匹配。
- 管理页手动添加 URL 时会去除查询参数；涉及搜索引擎跳转链接的规则，建议在结果页添加。

## 文件结构

| 文件 | 用途 |
| --- | --- |
| `manifest.json` | 扩展元信息、存储权限和搜索引擎匹配范围 |
| `contentScript.js` / `content.css` | 搜索结果识别、屏蔽与编辑控件 |
| `popup.html` / `popup.js` / `popup.css` | 功能及编辑模式开关 |
| `options.html` / `options.js` / `options.css` | 规则管理页 |
| `icons/` | 图标资源 |

## 数据与权限

扩展声明 `storage` 权限，并仅在配置中的搜索引擎域名注入内容脚本。屏蔽规则保存在浏览器的同步存储中，代码未配置单独的服务端、统计接口或凭据。

规则可能包含私人网站、链接路径或搜索引擎跳转参数。提交 Issue 或截图时，应删除与问题无关的私人规则和搜索内容。

## 作者与许可证

由 aojiangQAQ（鳌江）维护，采用 [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)。

反馈问题或适配建议：<https://github.com/aojiangQAQ/Search-Result-Blocker/issues>。
