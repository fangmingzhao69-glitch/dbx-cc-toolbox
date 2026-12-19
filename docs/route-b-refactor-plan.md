# CC 工具箱插件 · 路线 B 架构重构方案

> 文档状态：**方案留档，尚未实施**（本文不改动任何代码）
> 适用仓库：`dbx-cc-toolbox`（DBX 工作台插件 `com.cctoolbox.jsongrid`）
> 目标形态：把当前「一个 `tools.js` 装下 10 个工具」的过渡态，重构为「共享核心 + 自治工具模块」的正式架构。
> 前置说明：文中所有文件路径、函数名、DOM id、行号均来自当前 `main` 分支（提交 `ba53801`）+ 工作区未提交的过渡态改动，已逐项核对。

---

## 0. 摘要

路线 B 的本质是**还技术债**，不是加功能。它把 `tools.js`（965 行，10 个工具的初始化与专用逻辑混在一起）拆成一组独立模块，抽出三块真正共享的核心，让外壳不再认识任何具体工具。

关键判断（已在前期讨论中确认）：

- **拆分难度主要在「搬 DOM」，不在「解逻辑」**：`tools.js` 看似耦合严重，真实共享逻辑只有三类（存储 / CSV / SQL），比对逻辑和 JSON 引擎本来就独立。
- **全程静态 import**：DBX 沙箱禁动态 `import()` / `new Function` / Worker，本方案不碰任何动态代码执行，所有模块在 `app.js` 顶部静态导入。
- **小步走、每拆一个跑一次 `test:ui`**：50 项 UI 断言是回归安全网，任何一个 DOM id 写错都会立刻变红。
- **收益在阶段 5 之后才兑现**：拆完前它只是"把代码换个地方"，拆完后新工具接入才真正变成零成本。

**工作量定位：一个独立工程任务，不是加功能的副作用。** 如果只是要上 XML / Escape，走路线 A（最小改动）更快；本方案是把它当成独立排期的技术债清理。

---

## 1. 背景、目标与非目标

### 1.1 为什么要做

现状是「散弹式扩展」：新增一个工具要同时改三处硬编码——

| 位置 | 硬编码内容 |
|---|---|
| `ui/index.html` 侧边栏 | 12 个 `<button data-tool="...">` + 12 个 `<section id="tool-...">` |
| `ui/js/app.js` | `titles` 映射（现已被注册表接管，见 §10 过渡态） |
| `ui/js/tools.js` | `initTools()` 里 11 个 `initXxx(...)` 调用 |

随着规划中的 XML 解析、Escape 编解码等模块加入，工具数量会继续增长，漏改一处的概率随之上升。路线 B 要让外壳与具体工具解耦。

### 1.2 目标

1. **模块自治**：每个工具一个目录，自带 DOM 模板、样式、逻辑，通过统一契约接入。
2. **单一真相来源**：工具清单只在一处声明，侧边栏、标题、面板容器都从它生成。
3. **真正的错误处理**：单个模块初始化失败只降级为该工具的占位面板，不影响 JSON 主功能。
4. **可独立测试**：模块可单独挂载测试，不依赖整个插件启动。
5. **DBX 约束内**：不引入任何沙箱不支持的能力。

### 1.3 非目标（明确不做）

- **不拆 JSON 核心**：`app.js` 里的编辑器 / 网格 / 页签 / 筛选 / 保存逻辑是插件核心，与宿主深度绑定，拆它风险最大、收益最小。JSON 在注册表里保留一个条目，但实现留在原地。
- **不做懒加载**：本地 `file://` 无网络收益，动态 import 在 DBX 里可能被 CSP 拦截（见 §8）。
- **不做 i18n / 主题令牌**：标题本地化、样式令牌化属于后续迭代，本方案只做结构拆分。
- **不改功能行为**：一次纯结构重构，用户可感知行为必须零变化。

---

## 2. 现状基线（事实盘点）

### 2.1 代码分布

| 文件 | 行数 | 职责 |
|---|---|---|
| `ui/index.html` | 370 | 页面骨架、侧边栏、12 个工具面板的 DOM、全局浮层（findbar / filter-panel / modal） |
| `ui/js/app.js` | 821 | JSON 核心（编辑器 / 网格 / 页签 / 筛选 / 保存）+ 外壳 `initToolShell()` + `start()` 装配 |
| `ui/js/tools.js` | 965 | 10 个工具的初始化入口 + 专用逻辑 + 共享函数（本文要拆的对象） |
| `ui/js/invoice.js` | — | 发票打印逻辑，已独立成文件，`initInvoice` 由 `tools.js` 导入 |
| `ui/js/json-grid.js` | — | 表格渲染 + `escapeHtml` / `toCsv` / `parseJsonDocument`，已独立 |
| `ui/js/json-document.js` | — | JSON 文档模型 + 筛选 / 映射，已独立 |
| `ui/js/host-adapter.js` | 136 | 宿主桥接：storage / json 传输 / saveFile / filter / 会话保存 |
| `ui/js/registry.js` | 71 | **过渡态**：工具清单 + 动态挂载（见 §10） |
| `ui/tools/xml/` | — | **过渡态示范模块**：`xml-parser.js` + `index.js` + `style.css` |

### 2.2 启动装配链（`app.js:795-816`）

```
start()
  ├─ hostAdapter = await createHostAdapter(toast)      // 宿主桥接就绪
  ├─ ...（JSON 编辑器、网格、主题等初始化）
  ├─ await mountToolModules({ toast, storage, saveFile })   // [过渡态] 动态挂载模块
  ├─ initToolShell()                                   // renderSidebar + showTool
  ├─ initTools({ toast, storage: hostAdapter })        // 现有 10 个工具绑定事件
  └─ await initBridge()
```

`showTool(name)`（`app.js:769-791`）负责：切面板 `hidden`、切侧边栏 `active`、改标题、切 `actions` 显示、写 `cc-toolbox-tool`。标题与合法 id 现在读注册表（`toolTitle` / `knowsTool` / `showsActions`）。

### 2.3 工具清单与面板 / DOM 对应（迁移清单的事实依据）

下表的 DOM id 全部来自 `index.html`，是 `test-ui.mjs` 强依赖的选择器，搬迁时必须逐一保留。

| id | 标题 | 面板 id | 关键 DOM id（`test-ui.mjs` 依赖） |
|---|---|---|---|
| `json` | JSON 数据解析 | `tool-json` | `editor` `grid` `tabs` `tab-add` `splitter` `findbar` `filter-panel` `filter-code` `modal` …（由 `app.js` 管理，**不拆**） |
| `jsondiff` | JSON 内容比对 | `tool-jsondiff` | `diff-left` `diff-right` `diff-result` `diff-hint` `diff-mode` `diff-file-left/right` `diff-run/swap/format/sample` |
| `csvcompare` | CSV 内容比对 | `tool-csvcompare` | `cmp-file-a/b` `cmp-keys` `cmp-run/swap/export` `cmp-summary` `cmp-result` `cmp-hint` |
| `csvviewer` | CSV 文件预览 | `tool-csvviewer` | `csv-file` `csv-clear` `csv-table` `csv-info` |
| `drawboard` | 在线绘图工具 | `tool-drawboard` | `draw-canvas` `draw-color` `draw-size` `draw-clear` `draw-save` `draw-hint` |
| `settings` | 系统参数配置 | `tool-settings` | `set-theme` `set-font-up/down` `set-batch` `set-batch-save` `set-clear` `set-version` |
| `home` | 首页数据概览 | `tool-home` | `home-refresh` `home-cards` `home-hint` `.home-link[data-goto]` |
| `import` | 临时数据建表 | `tool-import` | `import-file/table/dialect` `import-source` `import-sql` `import-run/copy` `import-hint` |
| `quicksheet` | 快速建数据表 | `tool-quicksheet` | `sheet-table/dialect` `sheet-columns` `sheet-insert` `sheet-sql` `sheet-add-col/run/copy/parse-insert` |
| `validation` | 数据验证排查 | `tool-validation` | `val-connection/table/columns` `val-null/dup/len/enum` `val-generate/run/copy` `val-sql` `val-result` `val-source` `val-regex` `val-offline-run/export` `val-offline-result` |
| `invoice` | 发票打印操作 | `tool-invoice` | `inv-*` 约 40 个（见 `index.html:230-323`，逻辑在 `invoice.js`） |
| `xml` | XML 数据解析 | `tool-xml`（模块动态创建） | `xml-editor` `xml-tree` `xml-hint` `xml-sample`（见 `ui/tools/xml/index.js`） |

> 注意：`validation` 面板内有**两个**初始化函数——`initValidation`（在线校验，`tools.js:569`）和 `initOfflineValidation`（离线校验，`tools.js:644`），共用同一个面板。拆模块时要合并为一个 `validation` 模块。

### 2.4 `tools.js` 依赖矩阵（拆分的核心依据）

**A. 真正共享的函数（抽到 `ui/shared/`）**

| 函数（行号） | 被谁使用 | 依赖 |
|---|---|---|
| `readStorage` / `writeStorage`（5-12） | settings、buildImportSql（→ import） | 模块级 `runtimeStorage`（由 `initTools({storage})` 注入） |
| `parseCsv`（182-204） | csvviewer、csvcompare、dataRowsFromText（→ import / validation 离线） | 无 |
| `getBridge`（354-358） | loadConnections、queryData、copyText | `window.dbxPlugin` |
| `loadConnections`（360-377） | validation、home | `getBridge`、`escapeHtml` |
| `queryData`（379-383） | validation、home | `getBridge` |
| `copyText`（385-401） | import、quicksheet、validation | `getBridge` |
| `quoteIdent`（403-407） | import、quicksheet | `BACKTICK` |
| `sqlString`（409-414） | import、validation | 无 |
| `inferColumnType`（416-428） | import、quicksheet | 无 |
| `dataRowsFromText`（430-449） | import、validation 离线 | `parseCsv` |
| `rowsToCsvText`（451-456） | import（Excel 导入） | 无 |
| `buildImportSql`（458-474） | import | `dataRowsFromText` `quoteIdent` `inferColumnType` `sqlString` `readStorage` |
| `stripIdent`（784-786） | parseInsertSql | `IDENT_QUOTE_RE` / `BACKTICK` |
| `pickSelectType`（788-795） | quicksheet | 无 |
| `parseInsertSql`（797-852） | quicksheet、validation 离线 | `stripIdent` |

常量：`BACKTICK`（352）、`CSV_KEY_SEP`（781）、`IDENT_QUOTE_RE`（782）。

**B. 工具专用函数（随工具一起搬，不进 shared）**

| 函数（行号） | 归属工具 |
|---|---|
| `diffLines`（31-58）、`normalizeJsonText`（60-65）、`treeDiff`（67-94）、`formatTreeValue`（96-100） | jsondiff |
| `initJsonDiff`（102-179） | jsondiff |
| `initCsvViewer`（206-235） | csvviewer |
| `initDrawBoard`（238-298） | drawboard |
| `initSettings`（301-349） | settings |
| `initImport`（476-515） | import |
| `initQuickSheet`（517-567） | quicksheet |
| `initValidation`（569-642） | validation |
| `initOfflineValidation`（644-730） | validation |
| `initHome`（732-779） | home |
| `initCsvCompare`（854-965） | csvcompare |

**C. 已独立的模块（无需拆，只包一层入口）**：`invoice.js`（发票）、`json-grid.js`（表格 / `escapeHtml`）、`json-document.js`（JSON 模型）。

> **关键洞察**：`parseCsv` 与 SQL 那组函数是唯一需要跨模块共享的逻辑；比对、绘图、设置、首页的"专用函数"其实只服务自己，跟着工具一起搬迁即可。这是拆分难度低于预期的原因。

---

## 3. 目标架构

### 3.1 目录结构

```
ui/
├── index.html                  # 仅保留：顶部栏、侧边栏容器 <aside>、主区容器、全局浮层
├── styles.css                  # 全局 + 布局 + 各工具共享的基础类（.tool-head / .tool-actions / .jgrid…）
├── js/
│   ├── app.js                  # 瘦身：JSON 核心 + 外壳（静态 import 全部模块 + 错误隔离）
│   ├── registry.js             # 工具清单唯一来源（id / title / group / module）
│   ├── host-adapter.js         # 不变
│   ├── json-grid.js            # 不变（表格 + escapeHtml）
│   ├── json-document.js        # 不变
│   └── json-view.js            # 不变
├── shared/                     # 【新】真正的共享逻辑（纯函数 / 无 DOM）
│   ├── storage.js              # 存储读写适配（统一走 ctx.storage）
│   ├── csv.js                  # parseCsv / rowsToCsvText
│   ├── sql.js                  # quoteIdent / sqlString / inferColumnType / dataRowsFromText / buildImportSql / parseInsertSql / stripIdent / pickSelectType + 常量
│   └── bridge.js               # getBridge / loadConnections / queryData / copyText
└── tools/
    ├── xml/                    # 已存在（示范模块）
    ├── jsondiff/   { index.js, template.html, style.css }
    ├── csvcompare/ { ... }
    ├── csvviewer/  { ... }
    ├── drawboard/  { ... }
    ├── settings/   { ... }
    ├── home/       { ... }
    ├── import/     { ... }
    ├── quicksheet/ { ... }
    ├── validation/ { ... }
    └── invoice/    { index.js }         # 复用现有 invoice.js，只加入口
```

`tools.js` 在阶段 5 完成后删除。

### 3.2 统一模块契约

每个模块一个目录，对外只导出一个默认对象：

```js
// ui/tools/<name>/index.js
export default {
  id: 'jsondiff',                 // 与 registry 中的 id 一致
  title: 'JSON 内容比对',          // 可自描述（阶段 6 后 title/group 从 registry 下沉到这里）
  group: 'compare',
  mount(ctx, container) { /* 把 template.html 填进 container，绑定事件 */ },
  destroy() { /* 可选：解绑事件 / 释放资源（canvas、侧车、定时器）*/ },
};
```

- `mount(ctx, container)` **只负责填充外壳预建的容器**，不再自建面板 DOM。这消除了「先挂载再收集面板」的隐式时序耦合。
- `destroy()` 是可选钩子，由 `showTool` 在切走工具时调用，用于释放重资源工具（drawboard 的 canvas / ResizeObserver、invoice 的侧车连接）。

### 3.3 ctx 契约（外壳注入给模块的共享底座）

| 字段 | 来源 | 用途 |
|---|---|---|
| `toast(msg, kind)` | `app.js` 的 `toast` | 统一提示 |
| `storage` | `hostAdapter`（get / set / clear） | 参数持久化，替代模块级 `runtimeStorage` |
| `saveFile(name, type, text)` | `hostAdapter.saveFile` 绑定 | 统一文件导出 |
| `getTool(id)` | 外壳提供 | 工具间跳转 API，替代 `home` 里直接 `document.querySelector('[data-tool]')` 的脏做法 |
| `bridge` | `hostAdapter.bridge` | 宿主能力检测（可选，共享层 `bridge.js` 也可直接用） |

### 3.4 分层与依赖规则（强制）

```
        app.js（外壳 + JSON 核心）
            │ 静态 import
   ┌────────┼────────┐
   ▼        ▼        ▼
registry  tools/*  shared/*
   │                   │
   └───────┬───────────┘
           ▼
   host-adapter / json-grid / json-document
```

- **只能向下依赖**：`tools/*` 可 import `shared/*` 和基础模块；`shared/*` 不得 import `tools/*`；`app.js` 只通过 registry + ctx 与模块交互，不认识具体工具函数。
- **模块之间不互相 import**：需要跳转用 `ctx.getTool(id)`，需要共享逻辑放进 `shared/`。
- **不用动态 import**：所有模块在 `app.js` 顶部静态导入。

### 3.5 容器与切换（消除时序耦合）

1. 外壳启动时按注册表一次性建好所有空容器 `<section class="tool-pane" id="tool-<id>">`（JSON 的容器保留现有 DOM）。
2. 静态 import 全部模块，按 id 存入映射表，逐个 `mount(ctx, container)`，每个单独 `try/catch`。
3. 某模块 mount 失败 → 把它的容器替换成「模块加载失败 + 重试」占位，toast 报错，其余工具照常可用。
4. `showTool(name)` 只切 `hidden` / `active` / 标题 / `actions`；切走旧工具时调用其 `destroy()`。

---

## 4. 共享层设计（`ui/shared/`）

> 原则：共享层是**无 DOM 的纯逻辑**，不引入沙箱不支持的 API。搬运时保持函数签名不变，降低回归风险。

### 4.1 `shared/storage.js`

- 输入：外壳启动时注入的 `ctx.storage`（即 `hostAdapter`）。
- 导出：`createStore(adapter)` → `{ get(key, fallback), set(key, value), clear() }`。
- **要解决的真实问题**：现状 `readStorage` / `writeStorage` 依赖模块级 `runtimeStorage`（`tools.js:3`），而 `buildImportSql` 在纯函数内部直接调 `readStorage('cc-toolbox-batch')`（`tools.js:466`）。纯函数没有 ctx，迁移时有两条路：
  - **推荐**：给 `buildImportSql(source, tableName, dialect, batchSize)` 增加 `batchSize` 参数，由 `import` 模块从 `ctx.storage.get('cc-toolbox-batch')` 取好后传入——保持 `sql.js` 纯净。
  - 备选：`storage.js` 维护一个由外壳注入的模块级 adapter（类似现状），但会重新引入全局状态，不推荐。

### 4.2 `shared/csv.js`

- 搬运 `parseCsv`（182-204）、`rowsToCsvText`（451-456）。
- 纯函数，零依赖，直接搬运即可。使用者：csvviewer、csvcompare、sql.js（dataRowsFromText）、import。

### 4.3 `shared/sql.js`

- 搬运常量 `BACKTICK`（352）、`CSV_KEY_SEP`（781）、`IDENT_QUOTE_RE`（782）。
- 搬运函数 `quoteIdent`、`sqlString`、`inferColumnType`、`dataRowsFromText`、`buildImportSql`、`stripIdent`、`pickSelectType`、`parseInsertSql`。
- 依赖：`csv.js`（dataRowsFromText 用 parseCsv）；`batchSize` 由调用方注入（见 §4.1）。
- 使用者：import、quicksheet、validation（在线用 sqlString、离线用 parseInsertSql + dataRowsFromText）。

### 4.4 `shared/bridge.js`

- 搬运 `getBridge`、`loadConnections`、`queryData`、`copyText`（354-401）。
- 这些函数已经用参数接收 `notify`（`loadConnections`、`copyText`）或由调用方 catch（`queryData`），基本可以直接搬运，无需改造。
- 依赖：`escapeHtml`（从 `json-grid.js` 导入）、`window.dbxPlugin`。

> **验收**：阶段 1 完成后，`test-grid.mjs` / `test-json-core.mjs` / `test-ui.mjs` 全绿，且 `tools.js` 仍可运行（共享函数是"复制+改 import"，不是删除）。

---

## 5. 逐工具迁移清单

> 每个工具按 `index.js`（契约入口）+ `template.html`（从 `index.html` 搬来的 DOM）+ `style.css`（仅本工具前缀）三件套组织。下表的 DOM id 清单即 `template.html` 必须完整保留的内容。

### 批次一：独立工具（依赖最少，先拆）

#### 5.1 invoice（发票打印）— 成本最低
- **来源**：`invoice.js` 已是独立文件，`tools.js:25` 只调 `initInvoice(notify)`。
- **迁移动作**：新建 `tools/invoice/index.js`，`import { initInvoice } from '../../js/invoice.js'` 并在 `mount` 中调用；`template.html` 搬 `index.html:230-323` 的 `inv-*` DOM（约 40 个 id，一个不能漏）。
- **专用依赖**：无共享依赖（侧车通信封装在 `invoice.js` 内）。
- **`destroy()`**：需要——断开侧车连接 / 释放预览资源。
- **风险点**：DOM 最大，id 最多；`test-ui.mjs:279-287` 检查 `inv-hint` / `inv-preview-area` / `inv-printer`。

#### 5.2 drawboard（在线绘图）
- **来源**：`tools.js:238-298` `initDrawBoard`。
- **DOM**：`draw-canvas` `draw-color` `draw-size` `draw-clear` `draw-save` `draw-hint`。
- **共享依赖**：无。
- **`destroy()`**：**必须**——`ResizeObserver`（296 行）、pointer 事件监听需要解绑，否则切走后仍在后台响应。
- **风险点**：canvas 尺寸依赖 `getBoundingClientRect()`，容器从静态 DOM 搬到模板后要保证首次 `mount` 时容器已可见（或仍在 `hidden` 容器里，需在首次显示时 `resize`）。`test-ui.mjs:232-234` 检查面板可见 + canvas 存在。

#### 5.3 settings（系统参数）
- **来源**：`tools.js:301-349` `initSettings`。
- **DOM**：`set-theme` `set-font-up/down` `set-batch` `set-batch-save` `set-clear` `set-version`。
- **共享依赖**：`storage.js`（`cc-toolbox-batch` / `cc-toolbox-zoom` / `cc-toolbox-theme`）；`set-clear` 调 `ctx.storage.clear()` + 页面重载。
- **`destroy()`**：不需要（无持续资源）。
- **风险点**：`test-ui.mjs:361-366` 检查 `set-batch` 保存后 `localStorage.cc-toolbox-batch === '50'`——迁移后仍须写入同一 key。

#### 5.4 jsondiff（JSON 比对）
- **来源**：`tools.js:31-179`（`diffLines` / `normalizeJsonText` / `treeDiff` / `formatTreeValue` + `initJsonDiff`）。
- **DOM**：`diff-left/right` `diff-result` `diff-hint` `diff-mode` `diff-file-left/right` `diff-run/swap/format/sample`。
- **共享依赖**：仅 `escapeHtml`（来自 `json-grid.js`）。
- **`destroy()`**：不需要。
- **风险点**：`test-ui.mjs:224-228` 与 `322-333` 两套断言（文本差异 + 结构差异），`diff-hint` 文案格式须原样保留。

#### 5.5 csvviewer（CSV 预览）
- **来源**：`tools.js:206-235` `initCsvViewer`。
- **DOM**：`csv-file` `csv-clear` `csv-table` `csv-info`。
- **共享依赖**：`csv.js`（parseCsv）、`escapeHtml`。
- **风险点**：`test-ui.mjs:229-231` 检查面板 + `csv-file` 存在；预览表格用 `.jgrid` 类，样式要保留。

#### 5.6 csvcompare（CSV 比对）
- **来源**：`tools.js:854-965` `initCsvCompare`。
- **DOM**：`cmp-file-a/b` `cmp-keys` `cmp-run/swap/export` `cmp-summary` `cmp-result` `cmp-hint`。
- **共享依赖**：`csv.js`（parseCsv）、`escapeHtml`；常量 `CSV_KEY_SEP` 随模块走或进 shared。
- **风险点**：`test-ui.mjs:289-302` 上传两个 CSV + 主键比对，断言 `cmp-summary` 文案「新增 1 行 / 删除 1 行 / 修改 1 行」——文案格式不能改。

### 批次二：数据工具（依赖 `shared/sql.js`，须在阶段 1 之后）

#### 5.7 import（临时数据建表）
- **来源**：`tools.js:458-515`（`buildImportSql` + `initImport`）。
- **DOM**：`import-file/table/dialect` `import-source` `import-sql` `import-run/copy` `import-hint`。
- **共享依赖**：`sql.js`（buildImportSql / rowsToCsvText）、`bridge.js`（copyText）、`storage.js`（batchSize）、全局 `XLSX`。
- **风险点**：`test-ui.mjs:238-249`（JSON→SQL）与 `346-352`（Excel→SQL）两套断言；`XLSX` 是 `index.html` 里的全局脚本，模块里照旧引用即可。

#### 5.8 quicksheet（快速建表）
- **来源**：`tools.js:517-567` `initQuickSheet`。
- **DOM**：`sheet-table/dialect` `sheet-columns` `sheet-insert` `sheet-sql` `sheet-add-col/run/copy/parse-insert`。
- **共享依赖**：`sql.js`（quoteIdent / inferColumnType / parseInsertSql / pickSelectType）、`bridge.js`（copyText）、`escapeHtml`。
- **风险点**：`initQuickSheet` 会动态注入默认三行（id / name / created_at，`tools.js:534-536`），模板里不要再重复写死；`test-ui.mjs:251-257` 与 `335-344` 两套断言。

#### 5.9 validation（数据验证排查，含离线校验）
- **来源**：`tools.js:569-642`（`initValidation`）+ `tools.js:644-730`（`initOfflineValidation`）——**两个 init 合并成一个模块**。
- **DOM**：在线 `val-connection/table/columns` `val-null/dup/len/enum` `val-enum-values` `val-dup-columns` `val-max-len` `val-generate/run/copy` `val-sql` `val-result`；离线 `val-source` `val-regex` `val-offline-run/export` `val-offline-result`。
- **共享依赖**：`bridge.js`（loadConnections / queryData / copyText）、`sql.js`（sqlString / parseInsertSql / dataRowsFromText）、`escapeHtml`。
- **风险点**：`val-*` 控件多且在线/离线共用（如 `val-null` / `val-max-len`），搬 DOM 时整块搬迁，不要拆散；`test-ui.mjs:259-269`（在线生成 SQL）与 `304-320`（离线校验）两套断言。

### 批次三：依赖 ctx.getTool 的工具

#### 5.10 home（首页概览）
- **来源**：`tools.js:732-779` `initHome`。
- **DOM**：`home-refresh` `home-cards` `home-hint`、5 个 `.home-link[data-goto]`。
- **共享依赖**：`bridge.js`（loadConnections / queryData）、`escapeHtml`。
- **关键改造**：现状快捷入口直接 `document.querySelector('[data-tool="' + goto + '"]').click()`（`tools.js:773-778`）——**这是要消除的脏做法**，改成 `ctx.getTool(goto)()`。因此 home **必须最后拆**，等 ctx.getTool 就位。
- **风险点**：`test-ui.mjs:271-277`（刷新连接）与 `354-359`（快捷入口跳 JSON）断言。

### 批次四：新工具（天然模块，无需拆）

#### 5.11 xml（已示范）
- 已按契约实现于 `ui/tools/xml/`，只需在 registry 登记、由外壳静态 import + 建容器。
- **迁移调整**：当前 `index.js` 自建面板 DOM（`mount(ctx)` 内 append），要改成 `mount(ctx, container)` 填充预建容器；样式链接注入逻辑可保留。
- **验证基线**：`test-xml.mjs`（9 组解析单测）已接入 `npm test`。

#### 5.12 escape（待规划，不在本次）
- 用户明确 Escape 只是举例、具体能力待定。若做 Base64 / AES，需先验证 DBX 沙箱内 `crypto.subtle` 是否可用（`btoa/atob` 通常可用）——**不能想当然**（见 §8）。

---

## 6. 分阶段实施计划

> 每个阶段都是独立可回退的提交；**任何阶段 `test:ui` 不过就停，当场修，不攒着**。

### 阶段 0：过渡态归位（把已写的示范代码拉回 DBX 约束内）
- **动作**：`registry.js` 的 `mountToolModules` 从动态 `import(tool.module)` 改为「由 app.js 静态 import 全部模块后注册」；外壳先建容器再 mount；`mount` 签名加 `container`；加逐模块 `try/catch` 降级。
- **涉及文件**：`ui/js/registry.js`、`ui/js/app.js`、`ui/tools/xml/index.js`。
- **验收**：`npm test` + `npm run test:ui` 全绿；模拟严格 CSP 下（见 §8）XML 模块仍可用。
- **回退**：git 还原这三个文件的本次改动。

### 阶段 1：抽共享核心（纯搬运，零 UI 改动）
- **动作**：新建 `ui/shared/{storage,csv,sql,bridge}.js`，按 §4 搬运函数；`tools.js` 改为从 shared 导入，行为不变。
- **验收**：`npm test` + `npm run test:ui` 全绿。
- **回退**：删除 `shared/`，`tools.js` 恢复 import。

### 阶段 2：拆独立工具（6 个）
- **顺序**：invoice → drawboard → settings → jsondiff → csvviewer → csvcompare。
- **动作**：每个工具建三件套 → 从 `index.html` 删掉该工具的 DOM、从 `tools.js` 删掉对应 `initXxx` → registry 登记 → **跑一次 `test:ui`**。
- **验收**：每拆一个，`test:ui` 50 项全过。
- **回退**：单个工具回退 = 恢复它的 DOM + init + registry 条目。

### 阶段 3：拆数据工具（3 个）
- **顺序**：import → quicksheet → validation（含离线）。
- **前置**：阶段 1 的 `sql.js` 已就绪。
- **动作**：同阶段 2；`buildImportSql` 的 batchSize 参数化在 import 迁移时一并完成。
- **验收**：每拆一个 `test:ui` 全过，重点看 SQL 生成与 Excel 导入断言。

### 阶段 4：拆 home（最后）
- **前置**：`ctx.getTool` 已实现。
- **动作**：home 模块用 `ctx.getTool(id)` 替代 DOM 查询。
- **验收**：`test-ui.mjs:354-359` 快捷入口跳 JSON 通过。

### 阶段 5：瘦外壳 + 删 tools.js
- **动作**：`index.html` 只剩骨架 / 侧边栏容器 / 主区容器 / 全局浮层；`app.js` 静态 import 全部模块 + 容器预建 + 错误隔离 + `destroy()` 调度；确认无引用后删除 `tools.js`。
- **验收**：`npm test` + `npm run test:ui` 全绿；手动检查所有工具切换。
- **回退**：此阶段改动面最大，建议在独立提交中完成，便于整体回退。

### 阶段 6：收尾（可选）
- title / group 下沉到模块自描述（registry 只留 id + 路径）；统一模块测试规范（`test-<name>.mjs` 纳入 `npm test`）；XML / Escape 等新工具直接建目录即可。

---

## 7. 测试与回归基线

### 7.1 现有测试资产

| 命令 | 覆盖 |
|---|---|
| `npm test` | `test-grid.mjs` + `test-json-core.mjs` + `test-xml.mjs`（9 组 XML 解析） |
| `npm run test:ui` | `test-ui.mjs`，Puppeteer + Edge，约 50 项断言 |
| `npm run test:json:sidecar` | .NET 侧车 JSON 处理 |
| `npm run test:json:host` | 宿主契约 |

运行 UI 测试前需先启动本地静态服务：`node _serve.cjs ./ui 5199`（后台）。

### 7.2 DOM id 守恒清单（搬迁红线）

`test-ui.mjs` 用大量 id 选择器，搬迁时以下 id **必须原样保留**（完整清单见 §2.3 表）：

- 面板切换：`#tool-<id>` 的 `hidden` 属性 + `[data-tool="<id>"]` 按钮的 `.active`。
- 功能断言：`#diff-result` `#diff-hint` `#csv-file` `#draw-canvas` `#import-sql` `#sheet-sql` `#val-sql` `#val-offline-result` `#home-cards` `#inv-printer` `#inv-preview-area` `#cmp-summary` 等。
- 文案断言（不能改）：`diff-hint` 的「新增 N / 删除 N / 修改 N」、`cmp-summary` 的「新增 1 行…」、`val-offline-result` 的「发现问题」、`home-cards` 的「没有读取到 / 连接」。

### 7.3 每阶段验收动作

1. `npm test`（含 XML 解析单测）。
2. 启动静态服务 → `npm run test:ui`，**要求 0 FAIL**。
3. 浏览器手动抽查：JSON 页签切换、全局浮层（findbar / filter / modal）、主题切换——这些属于核心，不应被工具拆分影响。

### 7.4 需要新增的测试（随阶段补）

- 阶段 0：严格 CSP 模拟下的模块加载测试（见 §8）。
- 每模块：`test-<name>.mjs` 单测（至少覆盖纯逻辑函数），纳入 `npm test`。
- 错误隔离测试：故意让一个模块 mount 抛错，验证其他工具仍可用。

---

## 8. DBX 沙箱约束与规避（方案可行性的前提）

依据项目文档 `docs/json-module-fix-results.md` 等记录：

- DBX 沙箱用 `sandbox="allow-scripts"` + 宿主默认 CSP，**禁 `unsafe-eval`、Worker、`new Function`、动态 `import()`**。
- 前车之鉴：项目组曾把 JSON 筛选从"浏览器内 `new Function`"改成走 C# 侧车的 Jint 解释器（`host-adapter.js:103-134` 的 `filter`：DBX 下走 `invokeJson('json/filter')`，只有本地预览才用 Worker）——说明团队已经踩过动态代码执行的坑。
- `host-adapter.js:109-110` 的注释明确写着"DBX always uses the interpreter sidecar, never unsafe-eval in its iframe"。

**本方案的规避策略**：

| 约束 | 规避 |
|---|---|
| 禁动态 `import()` | 所有模块在 `app.js` 顶部静态 import；registry 只存模块引用，不存路径字符串去动态加载 |
| 禁 `new Function` | 不引入表达式求值；Escape 加解密若需 AES，先验证 `crypto.subtle` 在沙箱是否可用 |
| 禁 Worker | 解析 / 比对逻辑用纯 JS 同步处理（XML 解析器已是纯递归下降，符合） |
| CSP 可能拦 blob: / data: | 模块样式用 `<link>` 指向真实文件（XML 模块现状），不内联 blob |

> **重要**：此前 XML 模块的"浏览器实测"是在 Edge + 本地静态服务下跑的，**不等同于 DBX 沙箱内验证**。阶段 0 应补一个用 `sandbox="allow-scripts"` + 严格 CSP 的模拟验证脚本，把"我以为能用"变成"在模拟约束下验证过能用"。

---

## 9. 风险登记册

| 风险 | 等级 | 触发点 | 对策 |
|---|---|---|---|
| DOM id 搬迁遗漏 / 写错 | **高** | 阶段 2-4 拆工具 | 三件套整块搬；每拆一个跑 `test:ui`；§7.2 守恒清单逐项核对 |
| 动态 import 在 DBX 被 CSP 拦 | **高** | 阶段 0 若不改 | 改静态 import（§3.4 / §8）；补 CSP 模拟验证 |
| 外部全局（`XLSX` / `window.dbxPlugin`）加载时序 | 中 | import / bridge 模块 | 保持 `index.html` 全局脚本顺序；bridge 函数运行时再取 `window.dbxPlugin`（现状已如此） |
| canvas / 侧车 / ResizeObserver 资源泄漏 | 中 | drawboard / invoice 切走 | 实现 `destroy()` 并在 `showTool` 切走时调用 |
| `buildImportSql` 依赖模块级 storage | 中 | 阶段 1 / import 迁移 | batchSize 参数化（§4.1），保持 sql.js 纯函数 |
| 工具配置散落（batch / zoom / theme 共用 key） | 中 | settings 与 import 分家后 | 统一走 `ctx.storage`，key 名不变（`cc-toolbox-*`） |
| 一次性改动过大难以定位回归 | 中 | 阶段 5 | 独立提交 + 每阶段全量测试 + 随时可回退 |
| 文案 / 提示格式变化导致断言失败 | 低 | 各工具 | 搬运时原样保留字符串模板 |

---

## 10. 当前过渡态代码如何归位

工作区现有未提交改动（本次方案**不改动它们**，仅说明归位计划）：

| 文件 | 过渡态现状 | 路线 B 中的归位 |
|---|---|---|
| `ui/js/registry.js`（新增） | 用动态 `import(tool.module)` 挂载模块；含 title / group 清单 | 阶段 0 改为静态注册 + 清单保留；阶段 6 可让 title/group 下沉模块 |
| `ui/js/app.js`（已改） | 已 import registry；`mountToolModules` 在 `initToolShell` 之前 | 阶段 0 调整为先建容器再 mount；阶段 5 静态 import 全部模块 |
| `ui/tools/xml/`（新增） | `mount(ctx)` 自建面板；样式链接注入 | 阶段 0 改 `mount(ctx, container)` 填充预建容器 |
| `test-xml.mjs` + `package.json`（已改） | XML 单测已接入 `npm test` | 保留，作为模块测试规范样板 |

> 一句话：过渡态的「注册表 + 自治模块」方向是对的，但要去掉动态 import、补上容器预建与错误隔离，才符合 DBX 约束并消除隐式时序耦合。

---

## 11. 成本与收益

### 11.1 成本
- **工作量**：11 个工具 / 模块（含 xml）+ 4 个共享模块 + 外壳改造；每个模块至少跑一次 50 项 UI 回归。
- **改动面**：`index.html`（删 DOM）、`app.js`（重构装配）、`tools.js`（最终删除）、新增约 30+ 个文件。
- **风险成本**：DOM 搬迁是主要风险点，需要严格按阶段验收。

### 11.2 收益（阶段 5 之后兑现）
- **新工具零成本接入**：建目录 + registry 加一行，核心文件不动。
- **可独立测试 / 替换**：模块可单独挂载测试、单独替换实现。
- **故障隔离**：一个模块坏不拖垮 JSON 主功能。
- **消除重复**：CSV / SQL / 桥接逻辑只有一份。

### 11.3 判断
- 若近期只是要 XML / Escape：**先走路线 A**（`index.html` 加按钮 + 空 section，`app.js` 加 title + mount），把路线 B 当独立排期。
- 若确实要长期维护、工具会继续增长：**启动路线 B**，但按阶段推进、每阶段可停。

---

## 12. 验收标准（Definition of Done）

1. `ui/tools/` 下每个工具有独立目录与三件套（invoice 可复用 invoice.js）；`tools.js` 已删除。
2. `ui/shared/` 含 storage / csv / sql / bridge 四个纯逻辑模块，`tools/*` 只向下依赖。
3. `index.html` 中不再有工具私有 DOM，只有骨架与容器；侧边栏由 registry 生成。
4. `app.js` 静态 import 全部模块；`mount(ctx, container)` + `destroy()` 契约生效；单模块失败有降级占位。
5. `npm test` 全绿（含各模块新增单测）；`npm run test:ui` 50 项全过，0 FAIL。
6. 严格 CSP + `sandbox="allow-scripts"` 模拟环境下，XML 等模块可用（阶段 0 补验证）。
7. 手动回归：12 个工具切换、JSON 页签 / 筛选 / 导出、主题切换、发票侧车连接——行为零变化。
8. 按 `AGENTS.md` 约定完成线上发布流程（bump 版本 / 验证 / 推源码与 tag / 构建签名包上传 Release / 更新 gh-pages / 核验 SHA-256）——**注意：本方案文档本身不触发发布**。

---

## 13. 待决策事项

1. **是否启动路线 B，还是先用路线 A 上 XML / Escape？**（建议：先 A 交付功能，B 独立排期）
2. **`destroy()` 是否纳入首期契约？** 建议纳入——drawboard / invoice 确实需要，成本不高。
3. **title / group 是否阶段 6 下沉模块？** 下沉可减少"加工具改两处"，但会让 registry 变薄，需权衡。
4. **Escape 模块具体能力范围**（转义 / Base64 / AES）与沙箱内 `crypto.subtle` 可用性验证——待用户需求明确后再定。
5. **阶段 0 的 CSP 模拟验证脚本**是否需要落到仓库（作为长期测试资产）还是一次性验证。

---

*文档结束。本方案仅作留档，未改动任何代码；当前工作区的过渡态改动（registry.js / app.js / xml 模块 / test-xml.mjs / package.json）保持原样。*
