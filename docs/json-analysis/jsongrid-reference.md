# JSONGrid（jsongrid.com）参考产品规格 —— WPF 复刻依据

> 版本：v1.0（2026-10-24）
> 分析对象：https://jsongrid.com/ 线上版本（Angular 15.2.10 SSR 外壳 + `<json-grid-editor>` Web Component 编辑器库）
> 证据来源（全部实测抓取，存于 `_json-analysis/_raw/`）：
> - 页面 HTML（SSR 后的 DOM）：`home.html`、`json-grid.html`、`json-formatter.html`、`json-viewer.html`、`json-parser.html`、`products-editor-library.html`、`products-web-inspector.html`
> - 编辑器库 bundle：`editor-main.js`（1.05MB，`/assets/json-grid-editor-element/main.js?v=1`）
> - 站点 bundle：`main.js`（1.11MB，`/main.f1bfd98cc7c366cf.js`）
> - 全局主题 CSS：`editor-styles.css`（`/assets/json-grid-editor-element/styles.css?v=1`）、`main-styles.css`
> - 默认示例数据：`sample-default.json`（`/assets/sample/default.json`）
>
> 本文所有界面文案保留英文原文；尺寸/颜色为从 CSS 与组件模板中提取的实测值。
> 标记约定：**【有】= 原产品已实现**；**【无】= 原产品未实现（WPF 若需要属于新增需求）**。

---

## 0. 一句话结论

jsongrid.com 的核心不是"格式化工具"，而是 **同一份 JSON 文本与一棵可交互表格树之间的双向同步（GridSync）**：
左侧是 ACE 代码编辑器（JSON 文本），右侧把 JSON 渲染成"对象=两列表 / 对象数组=多列表 / 数组=索引+值表"的嵌套表格，
点击表格任意元素 → 左侧自动跳到并高亮对应 JSON 行；在表格里双击值内联编辑 → 左侧 JSON 同步改写 + 格式化。
所有格式化/压缩/校验/清空按钮都在左侧面板头部，网格侧只有"展开/折叠/搜索/列管理/筛选/导出"。

---

## 1. 产品定位与页面地图

| 路由 | 页面标题 | 说明 |
|---|---|---|
| `/` | JsonGrid - All-In-One JSON Solution | 主编辑器（`samplebutton="true"`，多一个 Sample 按钮）+ Key Features 区 |
| `/json-grid` | JSON Grid | 同一编辑器 + "JSON Grid Key Features" FAQ（回答里带图标说明） |
| `/json-formatter` | Json Formatter Online | 同一编辑器 + Formatter FAQ |
| `/json-validator` | Json Validator Online | 同一编辑器 + Validator FAQ |
| `/json-viewer` | JSON Viewer | 同上 |
| `/json-parser` | JSON Parser | 同上 |
| `/products/json-grid-web-inspector` | Chrome DevTools 扩展介绍 | 独立营销页（无编辑器） |
| `/products/json-grid-editor-library` | 编辑器库介绍 | 独立营销页（无编辑器） |

**关键架构**：所有工具页是同一个壳（`app-root` → `app-header` + `div.json-grid-editor-container > json-grid-editor` + features + `app-footer`），
只有 features/FAQ 文案不同。编辑器本体是 Web Component，宿主页面通过属性/事件驱动。

首页 SSR 出来的 `<app-root>` 结构（精简）：

```html
<app-header>  logo(JSON GRID) | Add to Chrome | Save & Share | a2a 分享图标 | 主题按钮 | 全屏按钮 | Sign up
   └ top-message 横幅（可关闭）
<div class="json-grid-editor-container">
   <json-grid-editor id="jsonGridEditor" samplebutton="true"></json-grid-editor>   <!-- 空标签，内容由 JS 渲染 -->
</div>
<div class="features-section-container"> ... Key Features(6 项) ... </div>
<app-footer> 产品链接 | 联系/隐私/条款 | All Rights Reserved © 2025 </app-footer>
<p-dialog/> <p-toast/>
```

---

## 2. 页面整体布局与尺寸关系

### 2.1 站点外壳（`main-styles.css` / `main.js` 组件样式）

| 区域 | 规格 |
|---|---|
| `header.header-container` | 高 **48px**，背景 `#375a7f`，白字，`padding:0 20px`，flex 横排，阴影 `0 6px 15px rgba(0,0,0,.30)` |
| logo | `assets/images/logo.png` + 文本 `JSON`（第 1 段用 logo-text-color2 强调色）+ `GRID` |
| 菜单 `nav.menu` | 右对齐（`margin-left:auto`），含按钮组、a2a 社交分享、主题/全屏圆按钮、登录按钮 |
| 顶部横幅 `.top-message` | 幻灯片动画（slideInOut），页面加载 2s 后出现，仅主路由、且 localStorage 未标记已看过时显示 |
| 编辑器容器 `.json-grid-editor-container` | **`height: calc(100vh - 48px); width: 100%`** —— 编辑器独占一屏，Features 区被推到首屏之下 |
| Features 区 `.feature-section` | `max-width:1000px`，`padding:40px 15px`，标题 `1.8em #6d7f92`；`.feature-list` 为 **3 列 grid**、`gap:20px`；卡片白底、`radius 8`、`box-shadow 0 2px 5px` |
| footer | 背景 `#375a7f`，白字居中，`padding:15px`；`.special-links` 橙色 `#f60` 加粗 |
| body | `font-family: Arial`，`background: linear-gradient(135deg,#d4e6f1,#b0cde9)` |

### 2.2 编辑器主容器（`json-grid-editor` 根，`.editor-container`）

- `width/height:100%`，`font-size:14px`，等宽字体栈：`SFMono-Regular, Consolas, Liberation Mono, Menlo, monospace, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"`，`font-weight:500`
- 三段结构：`div.tab-content-container`（上下两栏工作区） + `div.tab-selection-container`（底部 Tab 栏，仅 Full 视图显示） + `app-toast-notification-host`
- **每个面板（editor-box）内部**：`.header`（工具条，**40px 高**）+ `.body`（撑满剩余）+ 可选 `.footer`（试用版黄色提示条）

工具条（`.editor-box .header`）实测：

| 属性 | 值 |
|---|---|
| 高度 | **40px**，`flex-shrink:0` |
| 背景 | **`#24292e`**（固定深色，不随主题变化），`border-bottom:1px solid black` |
| 布局 | `display:flex; justify-content:space-between; align-items:center` |
| 标题 `.title` | `margin-left:20px`，白色，`font-weight:600`，`font-size:16px`，**宽 8%** |
| 按钮容器 `.buttons-container-default` | **宽 92%**，右对齐，`gap:4px`，`padding-right:8px` |
| 工具条内 p-button | `font-size:13.5px; padding:2px 7px`，`margin-right:4px` |

### 2.3 三种视图状态

| 视图 | class | 布局 |
|---|---|---|
| **Split**（默认） | `.split-view` | JSON 面板 **`width:33%`** + 分隔器 **`width:40px`** + GRID 面板 **`width:65%`**；底部 Tab 栏 `display:none` |
| **Full** | `.full-view` | 高度 `calc(100% - 30px)`，分隔器 `display:none`，底部出现 Tab 栏；`.json-tab` 时 JSON `width:100%`、GRID 隐藏；`.grid-tab` 时反之 |
| 底部 Tab 栏 `.tab-selection-container` | — | 高 **30px**，背景 `#525252`，`border-top:2px solid #1e1e1e`；Tab 按钮 `.tab-handle` 宽 **100px**、白字居中；选中态背景 `#363636` + `border-top:3px solid #000`；两个 Tab 文案分别为 **`JSON `** 与 **`GRID `**（注意尾部有空格） |

### 2.4 分隔器（Split 专属，也是"Grid It"按钮）

| 元素 | 规格 / 行为 |
|---|---|
| `.separator` | 宽 **40px**、高 100%，背景 `var(--separator-bg)` |
| `.separator-handle`（中部胶囊按钮） | 高 **100px**，绝对定位 `top:50%;left:50%;translate(-50%,-50%)`；宽 30px，`border:1px solid #9d9d9d`，`border-radius:10px`，背景 `#c2c2c2`，黑字 `16px` 加粗，hover `box-shadow:3px 2px 22px 1px rgba(0,0,0,.24)`；**点击 = Grid It（先校验 JSON，通过后重渲染网格 + 格式化 JSON）** |
| `.bottom-buttons .shrink-button` | 高 30px，`margin-top:5px`，位于分隔器底部居中；两个按钮分别"展开 JSON / 展开 GRID" |
| 图标旋转 | `rotate90` / `rotate-90` 类用于箭头方向 |

**宽度动画**（`animateWidths`）：`transition: width 400ms ease`，切换目标宽度：

- `mid`：JSON 33% / GRID 65%（两个箭头方向：`pi-angle-left` / `pi-angle-right`）
- `grid`：JSON 0% / GRID 98%（`pi-angle-right` / `pi-angle-double-right`）
- `json`：JSON 98% / GRID 0%（`pi-angle-left` / `pi-angle-double-left`；此时会自动关闭高级筛选面板）

### 2.5 高级筛选面板（吸附在 GRID 面板底部）

- 容器 `.advanced-filter-panel`：`width:100%`，**高 `240px`**（最小化时 **`40px`**，`ngStyle` 动态设置），`padding:3px`，`display:flex;flex-direction:column`
- `.af-header`：高 **40px**，背景 `#333`，白字；左 `.af-left` "Advanced Filter "（16px 粗体）+ 可选 `.filter-applied` "(Filter Applied)"（`#fbc02d`，15px 粗体）
- `.af-body` 撑满剩余，内部左右分栏 **67% / 33%**

### 2.6 弹窗（对话框）通用规格

- `.p-dialog`：**`border: 4px solid #909090`**
- `.p-dialog-header` / `.p-dialog-footer`：`padding:5px 10px`，背景 `var(--body-bg)`，文字 `var(--body-color)`
- `.p-dialog-content`：`padding:0; display:flex`
- 标题栏 `.dialog-header-panel`：`display:flex; justify-content:space-between`，标题 `.title` = `18px/500`，右侧 `.buttons-panel` 内按钮间距 10px
- 多数对话框 **`maximizable`**（右上角 `pi-window-maximize` / `pi-window-minimize`）+ 可拖拽
- 站点层弹窗（Save & Share 等）背景强制白色：`.p-dialog .p-dialog-header{background:#ffffff}`

### 2.7 Toast

- 两个 toast 宿主：`position="center"`（`key="common"`，编辑器内提示）+ `position="center"`（`key="confirm"`，`baseZIndex:5000`，确认框）
- PrimeNG toast 图标按 severity：`info`→`pi-info-circle`，`warn`→`pi-exclamation-triangle`，`error`→`pi-times-circle`，`success`→`pi-check`
- 编辑器内 `quickToast(text, duration)` 用于"Value updated in the JSON"等轻提示（2s）

### 2.8 响应式断点（站点层）

| 宽度 | 行为 |
|---|---|
| `<=768px` | 判定 `mobile`：**隐藏编辑器**，显示 `.mobile-splash` 轮播图（每 2s 切换 2 张 png）；header 改为纵向 |
| `<=1200px` | 判定 `tablet`，强制 `view=Full` |
| 其他 | `desktop` |
| JSON 面板工具条宽度 **< 492px** | 工具按钮自动切换为 `iconOnly` 圆形图标模式（`ResizeObserver` 监听）；且在非 grid 展开态生效 |

---

## 3. 控件清单（区域 → 控件 → 文案 → 行为）

> 图标名均为 PrimeIcons（`pi pi-*`）；`bgColor` 为实测按钮底色。工具条按钮统一组件 `app-icon-button`：
> `display:inline-flex; padding:3px 6px 4px; border-radius:2px; color:#fff`；`.icon-only` 时 `padding:7px;border-radius:50%;margin-left:2px`；
> 文本 `.btn-label` `margin-left:6px;font-size:13.5px`；hover `box-shadow: inset 0 0 10px rgba(0,0,0,.5)`；`disabled` → `opacity:.6; cursor:not-allowed`；tooltip 在下方、`showDelay:100ms`。

### 3.1 站点 Header（`app-header`）

| # | 控件 | 图标/样式 | 文案原文 | 行为 |
|---|---|---|---|---|
| 1 | 按钮 | 绿色 `p-button-success p-button-sm` | **Add to Chrome** | 跳转 Web Inspector 产品页（`navigateToJSONGridWebInspector()`） |
| 2 | 按钮 | 蓝色 `p-button-info p-button-sm` | **Save & Share** | 未登录 → 弹注册提示框；已登录 → 打开分享对话框（见 §6.4） |
| 3 | 社媒 | a2a 图标组 32px | （无文案） | addtoany 分享弹层 / Twitter / Email |
| 4 | 圆按钮 | `p-button-rounded p-button-info p-button-sm` 图标 `pi pi-moon` | （tooltip 即主题） | 切换 Dark/Light，写入 localStorage |
| 5 | 圆按钮 | 圆按钮 图标 `fa fa-expand` | （无） | 切换 View = Split ⇄ Full，写入 localStorage |
| 6 | 按钮 | `p-button-success p-button-sm` | **Sign up**（未登录）/ **Sign in** | 打开注册/登录对话框（Supabase 账号） |
| 7 | 圆形用户按钮 | `pi pi-user` + `p-button-rounded p-button-success` | （无） | 已登录时显示，弹出用户菜单 |
| 8 | 横幅按钮 | `p-button-sm p-button-outlined` | **Dismiss** | 关闭新款横幅并写 localStorage |
| 9 | 横幅按钮 | `p-button-info p-button-sm` | **Show me** | 跳转 Web Inspector 产品页 |
| 10 | 横幅正文 | — | **"🚀 New! JSONGrid Web Inspector Try our new Chrome DevTools extension to view JSON responses in JSONGrid. Make debugging a breeze!"** | 2s 后出现，滑入动画 |

产品页（`/json-grid` 等）只保留 logo + Sign up，不显示 1/2/4/5 号按钮（编辑器自身工具条承担主题与视图切换）。

### 3.2 JSON 面板 Header（左侧）

标题 `JSON`（8% 宽）。按钮顺序与配色（均 `iconOnly` 自适应）：

| # | 图标 | 文案 | bgColor | 行为 |
|---|---|---|---|---|
| 1 | `pi pi-file` | **Sample** | `#607D8B` | 仅首页/`samplebutton="true"` 时显示；GET `/assets/sample/default.json` → 填入编辑器并立即 Grid It |
| 2 | `pi pi-search` | **Search** | `#2196F3` | 打开 ACE 搜索框（等价 `Ctrl+F` 的 `execCommand("find")`） |
| 3 | `pi pi-align-left` | **Format** | `#9C27B0` | 校验 ACE 注解；有错 → 错误 toast + 跳到错误行；无错 → `JSON.stringify(obj,null,"\t")`（**Tab 缩进**）+ 回到第 1 行 |
| 4 | `pi pi-server` | **Minify** | `#0288D1` | 有错 → 错误 toast；无错 → `JSON.stringify(obj)` 压缩为一行 + 回到第 1 行 |
| 5 | `pi pi-check-circle` | **Validate** | `#689F38` | 空内容 → 错误 toast；有错 → 错误 toast + 跳行；通过 → 成功 toast（用户主动点击时才提示） |
| 6 | `pi pi-trash` | **Clear** | `#FBC02D`，文字色 `black` | 清空编辑器内容（先回到第 1 行） |

### 3.3 GRID 面板 Header（右侧）

标题 `GRID`（8% 宽）：

| # | 图标 | 文案 | bgColor | 显示条件 | 行为 |
|---|---|---|---|---|---|
| 1 | `pi pi-filter` | **Advanced Filter** | `#22C55E` | 受 Feature 开关（`Feature.AdvancedFilter`） | 打开底部高级筛选面板；若网格尚未与 JSON 同步 → 12s 轻提示 **"Please load JSON data in Grid to start with Advanced Filter"** |
| 2 | `pi pi-sun` | **Theme** | `#607D8B` | 仅 `standaloneMode` | 切换主题 |
| 3 | `pi pi-clone` | **View** | `#607D8B` | 仅 `standaloneMode` | 切换 Split/Full |
| 4 | `pi pi-search` | **Search** | `#2196F3` | 总是 | 打开网格搜索浮层（见 §3.8.5） |
| 5 | `pi pi-plus-circle` | **Expand All** | `#0288D1` | 总是 | 广播 `expandAll=true`，所有嵌套节点展开 |
| 6 | `pi pi-minus-circle` | **Collapse All** | `#0288D1` | 总是 | 广播 `expandAll=false`，全部折叠 |

### 3.4 分隔器控件（见 §2.4）

### 3.5 表格级控件

| 位置 | 控件 | 文案 / 提示 | 行为 |
|---|---|---|---|
| 表头第一格（左上角） | 按钮（文字 **`☰ `** U+2630 + 空格） | — | 打开 **表菜单 ContextMenu**：<br>• `pi pi-th-large` **Show table in full**（受 `Feature.ObjArrFocusGrid`）<br>• `pi pi-pause` **Flatten Nested Column(s) data**<br>• `pi pi-list` **Choose Columns**<br>• `pi pi-server` **Download data to CSV**<br>• `pi pi-history` **Revert to Original data** |
| 列头 | 拖拽手柄 `.drag-handle` | `title="Drag & Drop to move column"`，`cursor:move`，右侧 8px | 列拖拽重排（`appColumnReorder` 指令，受 `Feature.ObjArrColMove`） |
| 列头 | 列名 `.title` | 点击 → 排序（受 `Feature.ObjArrColSort`）；排序激活时加下划线 `.sort-enabled` | 三态循环：`null -> asc -> desc -> null` |
| 列头 | 排序图标 `.icon-style.sort-icon` | `pi-arrow-up`（asc）/ `pi-arrow-down`（desc），13px，`border-radius:100%`，`padding:3px 6px 2px;margin-left:5px` | 点击同样触发排序 |
| 列头 | 筛选图标 `.icon-style.filter-icon` | 未筛选 `pi pi-filter`；已筛选 `pi pi-filter-fill` + `.selected` 深底 | 打开该列 **Filter** 弹窗（受 `Feature.ObjArrColFilter`） |
| 列头 | 列三态菜单按钮 `.row-three-dot-menu`（`pi pi-ellipsis-v`） | — | 列 ContextMenu：`pi pi-arrows-h` **Expand/Collapse Column Data**（展开该列所有嵌套内容） |
| 行首 | 行三态菜单 `.row-three-dot-menu`（`pi pi-ellipsis-h`） | hover 时灰底圆形 + 图标变黑 | 行 ContextMenu：`pi pi-th-large` **Show row in full** |
| 行首 | 行号 `app-obj-array-index-host` | 显示 **1 基序号**（`originIndex+1`），点击可选中整行 | 点击 → 左侧 JSON 高亮该对象整个范围 |
| 表格 hover | `table{cursor:pointer}` | — | 暗示可点击（GridSync） |

### 3.6 单元格与内联编辑

| 元素 | 规格 |
|---|---|
| 值容器 `.value-text-container` | hover 时显示铅笔图标 `.edit-icon`（`visibility:hidden -> visible`），`title="Click to edit value"`，图标 `pi pi-pencil` |
| 编辑态输入框 `input.edit-input[type=text]` | `padding:5px 2px; margin:8px 0; border:2px solid #ccc; border-radius:4px; font-size:16px; font-family:Arial`；focus → `border-color:#007bff; box-shadow:0 0 8px rgba(0,123,255,.2)`；背景 `var(--filter-input-bg)`；宽度 = 单元格宽度 + 50px；出现后立即 `focus()` + `select()` |
| 提交时机 | `change` / `blur` / `keyup.enter` 三者任一 |
| 值清洗 `cleanValue` | `"null"`→`null`；`"undefined"`→`undefined`；原类型为 Number 且可转 → `Number()`；原类型为 Boolean → `"true"/"false"`（大小写不敏感）；否则原字符串 |
| 未定义值 | 不显示文本，显示 `pi pi-times-circle`（20px），`title="Undefined Or Missing Property"` |
| null 值 | 显示文本 `null`，类 `.null` |

### 3.7 分页控件

- 无页码，采用"加载更多"式：**`PAGE_SIZE = 100`**
- 表格上方一行（`colspan = 列数+1`）：按钮 **`Load More Rows Up`**（`p-button-sm`）+ 文本 `.paging-text`
- 表格下方一行（`colspan = 列数`）：按钮 **`Load More Rows Down`** + 同一文本
- 分页文本模板：**`Showing A-B of N rows`**（A=起始+1，B=起始+PAGE_SIZE，N=筛选后总行数）
- 首页时 `showLoadMoreUp=false`；末页时 `showLoadMoreDown=false`；数据量 ≤100 时两者均隐藏
- 翻页时清除网格与 JSON 两侧的全部高亮


### 3.8 弹窗清单

#### 3.8.1 Choose Columns（列选择）

- header：**`Choose Columns`**
- 左面板 `.column-chooser-panel`（`min-width:250px`）：
  - 顶部 `.select-all-container` 高 54px，含复选框 **`Select All Columns`**
  - 树 `.p-tree`：`selectionMode="checkbox"`，`title="Select All"`，`filter=true`，`filterPlaceholder="Filter"`
- 右面板 `.columns-list-panel`（`min-width:385px;margin-left:10px`）：
  - header **`Selected Columns`**
  - `p-orderList`，`dragdrop=true`，每项右侧 `pi pi-sort-alt`（13.5px）拖拽把手
- 容器：`display:flex; max-width:1200px; min-width:700px; height:100%`
- footer：复选框 **`Flatten Nested Data`**（`class="flattenColumns-checkbox"`，`margin-right:10px`）+ 按钮 **`Close`**（info）/ **`Apply`**（help）
- Apply → 取右侧顺序作为列顺序与可见列，`selectedColumns` 更新后重算列头

#### 3.8.2 Filter（单列快筛，`app-quick-filter`）

- header：**`Filter`**，`modal=true`，`draggable=false`
- 表单宽 **300px**，`margin:20px`，四行（label 28% 左对齐 / 控件 65% 右对齐）：
  1. **` Field: `** + 字段名（72% 宽，`title` 提示完整名，`text-overflow:ellipsis`）
  2. **` Type: `** + `select`（选项 `String` / `Number` / `Boolean` / `Unknown`，默认按首行数据 `typeof` 推断）
  3. **` Operation: `** + `select`（见下表）
  4. **` Value: `** + `input`（`type` 在 Number 类型时为 `number`，否则 `text`；非法时 `.input-invalid` → `border:2px solid red`）
- 第 5 行：仅 String 类型显示 `.case-sensitive-warning` → **`*Value is case sensitive`**（`font-size:small; color:#e34a4a; font-style:italic`）
- 按钮：**`Clear`**（`p-button-sm p-button-secondary`，仅编辑已有筛选时显示，删除该列筛选）/ **`Filter`**（`p-button-sm p-button-help`）
- 打开时自动聚焦 Value 输入框
- 条件对象：`{field, type, operator, value, conditionText}`，`conditionText = "字段 [操作符] 值"`，String 值用单引号包裹；Number 用 `parseFloat`
- 操作符按类型（**原文含尾随空格的 `Equals ` / `Not Equal ` 需注意**）：

| Type | 可选 Operation |
|---|---|
| String | `Contains`、`Does Not Contain`、`Equals `、`Not Equal `、`Starts With`、`Ends With`、`Is Empty`、`Not Empty` ＋ 通用空值组 |
| Number | `Equals`、`Not Equal`、`Greater Than`、`Greater Than Or Equal To`、`Less Than`、`Less Than Or Equal To` ＋ 通用空值组 |
| Boolean | `Is True`、`Is False` ＋ 通用空值组 |
| Unknown | 仅通用空值组 |
| 通用空值组（所有类型） | `Is Null`、`Not Null`、`Is Missing Or Undefined`、`Not Missing Or Undefined` |

- 选中空值/布尔类操作符时 **Value 输入框被禁用并置空**（`display:none`）

对应的过滤语义（实测实现）：
`Is Null`→`===null`；`Not Null`→`!==null`；`Is Missing Or Undefined`→`===undefined`；`Not Missing Or Undefined`→`!==undefined`；
String `Equals`→`===`；`Not Equal`→`!==`；`Contains`→`includes`；`Does Not Contain`→`!includes`；`Starts With`/`Ends With`→`startsWith`/`endsWith`；`Is Empty`→`===""`；`Not Empty`→`!==""`；
Number 比较用原型运算符；`Is True`→`===true`；`Is False`→`===false`。

#### 3.8.3 Show table in full（表格全屏，`app-focused-grid`）

- 标题栏动态：**`{key}[{原始数组长度}]`**，例如 `users[25]`
- 右侧按钮：**`Reset`**（`p-button-secondary`）/ **`Columns`**（`p-button-info`，打开 Choose Columns）/ **`Download To CSV`**（`p-button-help`）
- 内容：`Filter(s):` 标签 + `p-chips`（每片显示 `conditionText`，`showClear` 可整体清空）+ `Rows: N` 文本；下方为完整对象数组表格（隐藏"表全屏"图标）
- 可最大化；`.focused-grid`：`min-width:100vw; min-height:400px`

#### 3.8.4 Show row in full（单行全屏）

- 标题栏：**`#{行号+1}`**，右侧按钮 **`Expand`**（`p-button-help`，切换"单行内嵌展开"状态）
- 内容：该行对象的 `app-grid-editor`（两列表：字段→值，可嵌套）

#### 3.8.5 Search（网格搜索浮层，`app-search-panel`）

| 项 | 规格 |
|---|---|
| 定位 | `position:absolute`，相对 JSON 工具条容器：`left = parent.right - 300px`、`top = parent.bottom + 5px` |
| 外观 | `border:3px solid #999999; border-radius:10px; padding:5px; background:#303030; font-family:Calibri` |
| 输入框 `.query-input` | 撑满宽度，`padding-left:10px`，`border-radius:4px`，focus 无 outline |
| 按钮 | `pi pi-angle-left`（`title="Previous"`）/ `pi pi-angle-right`（`title="Next"`）/ `pi pi-times`（`p-button-warning`，`title="Clear"`） |
| 搜索逻辑 | `keyup` → `status="Searching..."`；**防抖 1s**；对网格容器做 DOM 文本匹配（大小写不敏感） |
| 高亮 | 全部命中加 `.search-soft-highlight`（`background: var(--search-soft-highlight-bg-color)`，`padding:1px 5px;border-radius:2px`）；当前项加 `.search-highlight`（另加 `border:1px solid red`）并滚动到可视区 |
| 状态文本 | **`N of M`**（当前项序号+1 / 命中总数） |
| 限制提示 | 状态行右侧 `*` + 链接 **`Limitations`**（`color:#ffa2a2`）→ 打开 `header="Search Limitations"` 弹窗（宽 **50vw**），正文：<br>**" Please note that the search applies only to the data currently displayed in the Grid. Hidden tables and data (due to paging) won't be included in the search results or count. For a complete search and accurate count, please use the Json Editor's search function. "** |
| 关闭 | X 按钮 → 清除所有高亮 |

#### 3.8.6 Advanced Filter（高级筛选面板，非弹窗）

- 面板头：标题 **`Advanced Filter `** + 可选 **`(Filter Applied)`**（金色 `#fbc02d`）
- 头部按钮（从左到右）：
  1. `pi pi-trash` **`Download`**（`bgColor:#00626a`，白字；tooltip **"Download Filtered JSON Data"**）→ 下载当前筛选结果为 `export.json`（`application/json`）
  2. `pi pi-trash` **`Revert`**（`#FBC02D`，黑字；tooltip **"Revert to Original JSON Data"**）→ 用原始 JSON 重新渲染网格
  3. `pi pi-chevron-up` / `pi pi-chevron-down` **`Minimize` / `Maximize`**（`#607D8B`；tooltip **"Minimize Advanced Filter"** / **"Maximize Advanced Filter"**）
  4. `pi pi-times`（`#838383`，纯图标）→ 关闭并还原网格
- 左栏 67%：**Monaco 编辑器**，`language:"javascript"`，`minimap.enabled=false`
  - 默认代码：`function filter(rootData) { return rootData; }`（多行）
  - 第二个入参为 **lodash**：`function filter(rootData, _) { ... }`
  - 开启 intellisense：把 JSON 中所有 key/路径注册为补全项，`documentation = "Path: <路径>"`
- 右栏 33%：
  - `.help-note`（Arial 13.5px）：**" Use JavaScript function(s) to filter or select data. Lodash functions are also supported like _.filter, _.map, _.pick, _sortBy etc. Learn more about Lodash functions here "**（here 链接 https://lodash.com/docs）
  - `.code-stats`：
    - `.truncate-text`（红色 `color:red`、14px/500、`max-width:300px` 单行省略）显示运行错误：**`Error: {error.name}, {error.message}`**，非 Error 对象则 **"Error occurred"**
    - 复选框 **`Continuous Execution`**（tooltip **"Code will be executed continuously while you are typing filter function"**）→ 输入防抖 **500ms** 自动执行
    - 按钮 **`Apply`**（`bgColor:#2196F3`，tooltip **"Apply Filter Or Press Ctrl + Enter to Apply"**）
- 执行：`eval("(" + code + ")")(data, lodash)`；结果为空时网格显示 **"No records found with filter criteria"**
- 快捷键：**`Ctrl/Cmd + Enter`** 立即执行

### 3.9 其他提示型控件

| 场景 | 文案 |
|---|---|
| JSON 已修改、网格未同步时点击网格 | 确认框 title **`Update Grid`**，正文 **"The JSON Data is updated, do you want to update the Grid?"**，按钮 **`Update`** / **`Cancel`**（Update → 重新 Grid It；Cancel → 关闭） |
| 网格内联编辑成功 | 2s 轻提示 **"Value updated in the JSON"** |
| 扁平化列 | 2s 轻提示 **"Flattening columns..."**（随后 1.5s 自动应用） |
| 无筛选结果 | 网格内文本 **" No records found with applied filter(s), click Reset to view original data "** + 按钮 **`Reset`** |
| 试用版底部条 | `#e7e2ac` 黄底，粗体：**"Trial Version of JSONGrid Editor. Get the full version at https://www.jsongrid.com"** |
| 许可过期底部条 | **"License expired. Renew at https://www.jsongrid.com."** |

---

## 4. 网格（Grid）能力规格

### 4.1 渲染规则（`showJsonAsGrid(value)` 递归）

JSON 值按类型分派到 3 种渲染器：

| JSON 类型 | 组件 | 渲染形态 |
|---|---|---|
| **Object** | `app-object` | 原生 `<table>`（两列，无表头）：左 `.op` 键（`font-weight:500`，色 `var(--property-name)`），右 `.ov` 值；值为嵌套对象/数组时内嵌子渲染器 |
| **Array** | `app-array` | `<table>`：第 1 列 `.ai` 索引（`text-align:center`，色 `var(--array-index-color)`，背景 `var(--array-index-bg-color)`，1 基数字），第 2 列值；元素为对象数组时直接换成对象数组渲染器 |
| **ObjectArray**（数组且元素为对象） | `app-object-array` | 完整多列表格 + 列头 + 表菜单 + 行菜单 + 分页 + 筛选/排序（见下文） |
| **标量** | `app-string` | 文本节点，按类型挂 class：`.string` / `.number` / `.boolean` / `.null` |

表格通用样式（全局 CSS，实测）：

```css
table{border-collapse:separate!important; border-spacing:0; border:1px solid var(--table-border);
      border-radius:3px; box-shadow:0 1px 1px #ccc; font-size:13.5px; cursor:pointer}
table th{background-color:var(--array-index-bg-color)}
table th, table td{padding:4px 5px; border:1px solid var(--cell-border); white-space:nowrap}
.string{color:var(--string)} .number{color:var(--number)} .boolean{color:var(--boolean)} .null{color:var(--null)}
.op{font-weight:500; vertical-align:top; color:var(--property-name)}
.oah{font-weight:500; font-size:15px; color:var(--property-name)}
.ai{text-align:center; color:var(--array-index-color); background-color:var(--array-index-bg-color)}
.oav{text-align:left}
```

### 4.2 嵌套对象/数组如何展开 —— 【有】

- 折叠态文本：**`[+] {key} {}`**（对象）/ **`[+] {key} [{length}]`**（数组）
- 展开态文本：**`[-] {key} {}`** / **`[-] {key} [{length}]`**
- 折叠态旁就地渲染内容：对象→两列内嵌表；数组→索引+值内嵌表
- 数组元素若为对象数组，则嵌套为带列头的完整表格
- 根节点：`rootLevel` 时对象直接渲染为两列表（无 `[+]` 前缀）
- "1+" 徽标：当对象/数组为**空对象/空数组**时，单元格显示 ` 1+ ` 提示
- `Expand All` / `Collapse All` 通过全局事件总线广播，所有层级同步
- 单列展开：列菜单 **Expand/Collapse Column Data** 对整列所有单元格切换展开
- 自动展开：`autoOpenAddress` / Save&Share 带 `path` 时自动展开到目标路径并定位页码

### 4.3 列头构造规则

- 列集合 = **当前页所有行 key 的并集**（`Set` 去重，排除内部字段 `$$$originalIndex`），**保持首次出现顺序**
- 列顺序可被 Choose Columns 的顺序列表覆盖；列拖动重排后回写 `selectedColumns`
- 表头首格固定为表菜单按钮 `☰`
- 列头没有"列宽拖拽"与"列冻结"【无】

### 4.4 行号

- 行首单元格显示 **1 基的原始索引**（`$$$originalIndex + 1`），排序/筛选后仍显示原始位置
- 内部字段名常量：**`$$$originalIndex`**（渲染时临时注入，导出/列选择时排除）
- 行号格左侧有行三态菜单按钮

### 4.5 类型标识

- 仅通过**前景色**区分类型（无类型图标/后缀）：string / number / boolean / null 各一色
- 未定义属性：`pi pi-times-circle` 图标 + tooltip `Undefined Or Missing Property`
- 对象/数组在折叠行内以 `{}` / `[n]` 文本标记

### 4.6 单元格编辑 —— 【有】

- 仅**标量单元格**可编辑（`Feature.InlineEdit`）：对象/数组需展开后编辑其标量
- 触发：hover 出现铅笔 → 单击进入输入框；无双击语义
- 提交：Enter / blur / change；提交后回写 JSON 文本并自动格式化，同时展开到该路径
- 编辑不改变键结构（不支持改键名）

### 4.7 行增删 / 列增删 —— 【无】

原产品**没有**"新增行/删除行/复制行/插入列/删除列"任何入口。行的存在完全由 JSON 数组决定。
（WPF 版若需要，属于新增能力，必须同步改 JSON 数组并重渲染。）

### 4.8 列宽 / 冻结列 / 密度 / 缩放 —— 【无】

实测结论：

- 列宽：不可拖拽调整，`white-space:nowrap` + `width:auto` 自适应内容
- 冻结列：无（表菜单按钮那一列随表格横向滚动）
- 行高/密度切换：无
- 缩放（zoom）：无（仅浏览器缩放）
- 行号列不是真正的"冻结首列"，只是行的第一个单元格

### 4.9 筛选 —— 三层【有】

1. **列快筛**：列头漏斗图标 → Filter 弹窗（§3.8.2）；已筛列图标变实心并加深底色；可再次打开编辑或 Clear
2. **高级筛选**：JavaScript 函数式（§3.8.6），可替代/叠加列筛选（高级筛选结果直接替换网格数据）
3. **全局搜索**：DOM 级文本搜索（§3.8.5），不影响数据集
- 多个列筛选为 **AND** 关系；筛选后行数变化通过 `rowCountChanged` 通知（`Rows: N`）
- `Revert to Original data` / `Reset` 清空筛选、排序、列选择与扁平化

### 4.10 排序 —— 【有】

- 点击列名或上/下箭头：`null -> asc -> desc -> null` 三态
- 排序为 lodash `orderBy`，按列值原生比较；**仅单列排序**
- 排序后再筛选，顺序保持（先 filter 再 order）
- 排序状态通过列头 `.sort-enabled`（下划线）+ 箭头图标表达

### 4.11 搜索 —— 【有】见 §3.8.5

### 4.12 复制路径 / 面包屑导航 —— 【无】

- 无"Copy JSON path"按钮、无右键复制路径、无面包屑导航条
- 对应能力由 **GridSync 双向定位** 与 **弹窗标题（`users[25]`、`#3`）** 替代
- 路径以点/中括号文本形式存在于内部模型（如 `users[3].address.city`），并在 Save&Share 时用 `&path=` 携带

### 4.13 GridSync（核心交互）—— 【有】

**网格 → JSON**：

- 点击标量单元格 → 高亮该值所在行（1 行）
- 点击对象/数组单元格（折叠态）→ 高亮该节点首行到末行区间
- 点击列头 → 高亮整列，地址模板含 `[i]`，按 `baseIndex + length` 展开为逐行地址
- 点击行号 → 同上，把该行对象地址展开为一组地址
- 高亮实现：ACE `addMarker(Range, "highlighted-line", "fullLine")`，样式 `.highlighted-line{position:absolute; background:var(--highlightFormat); z-index:20}`；随后 `gotoLine(首行, 0, true)` 动画滚动并把横向滚动归零
- 空对象/空数组使用 `connectJson` 生成的映射表定位到 `{}` / `[]` 那几行
- 网格侧对应元素同时加 `.highlighted-cell{background:var(--highlightFormat)!important}`
- 若 JSON 在渲染后被编辑过（`isJsonAndGridInSync=false`）→ 弹确认框（§3.9）

**JSON → 网格**：

- 分隔器胶囊 / 切到 GRID Tab / Sample / `?data=` 加载 → `gridIt()`：先 `validate(false)`，再 `format()`，再整体重渲染，并重建 `connectJson`
- 校验失败：错误 toast + 阻断

### 4.14 分页与自动定位 —— 【有】

- 见 §3.7；`determinePageForAutoOpenPath()` 会根据目标路径中的数组下标自动跳到对应页（`page = ceil(index / 100)`）
- 加载更多后清除高亮状态

### 4.15 空态与异常态文案汇总

| 场景 | 文案 |
|---|---|
| 筛选无结果 | `No records found with applied filter(s), click Reset to view original data` + `Reset` |
| 高级筛选无结果 | `No records found with filter criteria` |
| CSV 无数据 | toast `No Data` / `There is no data for the file export` |
| CSV 生成异常 | toast `Error` / `Error occurred creating CSV` |
| CSV 成功 | toast `Success` / `File downloaded successfully, please check your downloads` |
| 网格加载中 | `.progress` 容器 + `pi pi-spin pi-spinner`（`font-size:2rem`） |
| 网格完全无对象数组 | 只显示对象两列表；无专门空状态插画 |

---

## 5. 格式化 / 校验 / 解析

### 5.1 实现与行为

| 功能 | 行为细节 |
|---|---|
| **编辑器内核** | **ACE 1.31.1**（`ace.min.js` + `mode-json` + `theme-idle_fingers` + `theme-dawn` + `ext-searchbox`） |
| ACE 配置 | `fontSize=14`，`lineHeight=1.2`（`container.style.lineHeight`），`mode=ace/mode/json` |
| **Format** | 先读 ACE 注解（语法/JSON 校验结果）。有注解 → 报错并跳行；无 → `JSON.stringify(JSON.parse(text), null, "\t")`（**Tab 缩进**），`gotoLine(0)` |
| **Minify** | 无注解 → `JSON.stringify(JSON.parse(text))`（单行），回第 1 行 |
| **Validate** | `getErrors()` = ACE session annotations；取第 1 条 `{row, text}` |
| **Grid It（解析）** | `validate(false)` → `format()` → `gridEditor.showJsonAsGrid(obj)` → 构建 `connectJson`（地址↔行号映射） |
| **双向同步** | 网格改值 → 轻提示 + JSON 自动格式化 + 自动展开路径 + 重渲染网格 |

### 5.2 错误提示样式与文案（原文）

| 触发 | toast 标题 | toast 正文 |
|---|---|---|
| Format 失败 | **`Formatting failed`** | **`Error at line#: {row} {text}`**（`row` 为 ACE 0 基行号，`text` 为 ACE 注解文本，如 `Unexpected token }`） |
| Minify 失败 | **`Minify failed`** | 同上模板 |
| Validate 失败 | **`Validation failed`** | 同上模板 |
| Validate 空内容 | **`Json Data`** | **`Please enter Json data to view the Grid`** |
| Validate 通过（主动点击） | **`Success`** | **`Json data is validated successfully`** |
| 切换/渲染被阻断 | 同上 Validate 失败 | — |

- 错误提示为**居中 toast**（`position:"center"`），带 `pi-times-circle` 图标，约 3s 自动消失
- 同时 **自动跳转到错误行**（`goToLine(row)`，带动画、横向滚动归零）
- 行内错误标记由 ACE JSON worker 提供（编辑器 gutter/波浪线），颜色随 ACE 主题

### 5.3 快捷键总表（实测）

| 快捷键 | 作用域 | 行为 | 证据 |
|---|---|---|---|
| **`Ctrl/Cmd + F`** | JSON 编辑器 | 打开 ACE 查找框（`execCommand("find")`，ext-searchbox） | `openSearchBox()` |
| **`Ctrl/Cmd + Enter`** | 高级筛选 | 立即执行筛选代码 | `monaco.KeyMod.CtrlCmd \| monaco.KeyCode.Enter`，tooltip 亦声明 |
| **`Enter`** | 单元格内联编辑 | 提交编辑 | `keyup.enter` |
| **blur / change** | 单元格内联编辑 | 提交编辑 | 同 |
| （无）`Ctrl+S` / `Ctrl+O` 等 | — | 原产品未实现文件保存/打开快捷键【无】 | 全量 grep 无匹配 |
| 说明 | — | 其余交互全部依赖鼠标（按钮 tooltip 提示），无自定义全局快捷键系统 | — |

---

## 6. 导入导出 / 分享

### 6.1 上传 —— 【无】

原产品**没有**文件上传按钮，也没有拖放导入。数据入口只有：

1. 直接在 ACE 编辑器中粘贴/键入 JSON
2. **Sample** 按钮加载 `/assets/sample/default.json`
3. `?data=<file>` URL 参数从服务端 `GET /get-data?file=` 载入（Save & Share 产物）

### 6.2 导出 CSV —— 【有】

入口：表菜单 `Download data to CSV` / 全屏表格对话框 `Download To CSV`。规则（实测 `jsonToCSVDownload`）：

- 文件名：**`export.csv`**
- 列：`Object.keys(第一行)` 去掉 `$$$originalIndex`，每个列名用双引号包裹
- 行分隔 `\r\n`；值全部双引号包裹，内部 `"` 转义为 `""`
- `undefined` 与对象/数组值输出 **`""`**
- MIME：`text/csv;charset=utf-8;`
- 导出的是**当前筛选+排序后的数据**（`sortedAndFilteredData`）
- 完成后按结果 toast（Success / No Data / Error）

### 6.3 导出高级筛选结果 JSON —— 【有】

面板头 `Download`（tooltip `Download Filtered JSON Data`）→ 下载 **`export.json`**（`application/json`），内容为筛选后的 JSON 数组（`JSON.stringify` 无缩进）。文案复用 CSV 的三条 toast（含 "Error occurred creating CSV" 这一复用文案，属原产品文案瑕疵）。

### 6.4 Save & Share（分享链接）—— 【有】

前置：必须登录（Supabase）。未登录点击 → 弹出提示框正文：

> **"Please create a free account to use this feature. It takes moment! Sign Up here! If you already have an account, please Login."**

入口校验：无数据 → 错误 toast **`Json Data`** / **`Please enter JSON data to share!`**

三步对话框（标题随步骤变化）：

| 步骤 | 标题 | 内容 |
|---|---|---|
| 1 | （默认） | 先显示 **`Creating link..`**，完成后显示 **`Anyone with this link can view this json data`** + 只读 URL 输入框 `.share-json-url-input` + 按钮 **`Copy`** |
| 2 | **`Include Selected JSON path`** | 仅当网格中选中了路径时出现；按钮 **`No`**（`p-button-secondary`）/ **`Yes`**（继续） |
| 3 | **`Shareable Link`** | 最终链接展示（同步骤 1 的输入框 + `Copy`） |

- 复制成功 toast：**`Share JSON`** / **`Copied successfully!`**（2s）；失败 → **`Share JSON`** / **`Error while copying!`**
- 请求：`POST {api}/save-data?token=<t>&path=<可选地址>&uid=<可选用户 id>`，body 为 JSON 文本
- 返回后拼链接：`window.location.origin + "?data=" + file`
- 打开分享链接：`?data=` → `GET {api}/get-data?file=`；期间 info toast **`Loading JSON data..`**；失败 → **`Error`** / **`Error in loading the data!`**；若带 `path` → `setAutoOpenAddress(path)` 自动展开定位
- 对话框内其余按钮：**`Cancel`**、**`Continue`**（步骤 1 → 2）


---

## 7. 主题系统

### 7.1 切换与持久化

- 切换入口：站点 header 的月亮圆按钮（`toggleTheme`）、GRID 工具条的 `Theme` 按钮（仅 standalone）
- 实现：根节点加 `dark-theme` / `light-theme` class，全部颜色走 CSS 变量
- 持久化：localStorage（Key 为 `Theme` / `View`），下次访问恢复
- 编辑器主题联动：ACE `idle_fingers`（暗）/ `dawn`（亮）；Monaco `vs-dark` / `vs-light`

### 7.2 Light 主题变量（`--var` 精确值）

| 变量 | 值 | 用途 |
|---|---|---|
| `--body-bg` | `#ffffff` | 面板背景 |
| `--body-color` | `#1e1919` | 正文 |
| `--separator-bg` | `#e6e6e6` | 分隔器 |
| `--body-bg-1` / `--body-bg-2` | `#ffffff` / `#ffffff` | 层次背景 |
| `--table-border` | `#c5c5c5` | 表格外框 |
| `--cell-border` | `#ededed` | 单元格线 |
| `--array-index-color` | `#656565` | 索引文字 |
| `--array-index-bg-color` | `#f1f1f1` | 索引/表头背景 |
| `--string` | `#0B6125` | 字符串 |
| `--number` | `#811F24` | 数字 |
| `--boolean` | `#811F24` | 布尔 |
| `--null` | `#ff6a6a` | null |
| `--property-name` | `#234a97` | 键名 |
| `--ace-search-box-bg-color` / `-color` | `#d4d4d4` / `#343434` | ACE 查找框 |
| `--search-highlight-bg-color` | `#ecf63f` | 当前搜索命中 |
| `--search-soft-highlight-bg-color` | `#f9ffca` | 其它命中 |
| `--highlightFormat` | `rgb(243, 237, 154)` | GridSync 行高亮 |
| `--filter-icon-bg` / `-selected` | `#dedede` / `gray` | 列筛选图标 |
| `--filter-sort-icon-bg-hover` | `#bdbdbd` | 悬停 |
| `--sort-icon-bg` | `gray` | 排序图标 |
| `--filter-input-bg` | `white` | 筛选/编辑输入框 |

### 7.3 Dark 主题变量

| 变量 | 值 |
|---|---|
| `--body-bg` | `#303030` |
| `--body-color` | `#c0c0c0` |
| `--separator-bg` | `#3b3b3b` |
| `--body-bg-1` / `--body-bg-2` | `#363636` / `#404040` |
| `--table-border` | `#c5c5c5` |
| `--cell-border` | `#474747` |
| `--array-index-color` | `#949494` |
| `--array-index-bg-color` | `#444444` |
| `--string` | `#a5c261` |
| `--number` | `#6c99bb` |
| `--boolean` | `#6c99bb` |
| `--null` | `#ff6a6a` |
| `--property-name` | `#b8b8b8` |
| `--ace-search-box-bg-color` / `-color` | `#3d3d3d` / `#d6d6d6` |
| `--search-highlight-bg-color` | `#6f7251` |
| `--search-soft-highlight-bg-color` | `#565a36` |
| `--highlightFormat` | `#3b3b3b` |
| `--filter-icon-bg` / `-selected` | `#555555` / `#141414` |
| `--filter-sort-icon-bg-hover` | `#4b4b4b` |
| `--sort-icon-bg` | `#141414` |
| `--filter-input-bg` | `lightgray` |
| 深色补偿 | `.dark-theme .p-tree{background:rgb(30,30,30); color:#ffffffde}`，选中节点 `background:rgba(159,168,218,.16); color:#9fa8da`；`.p-orderlist` 同色系 |

### 7.4 不随主题变化的固定色

| 元素 | 颜色 |
|---|---|
| 两个面板工具条 | `#24292e`（底）/ 白字 / 底边 `black` |
| 底部 Tab 栏 / 选中 Tab | `#525252` / `#363636` |
| 高级筛选面板头 | `#333` |
| 分隔器胶囊按钮 | `#c2c2c2` + `#9d9d9d` 边框 |
| 搜索浮层 | `#303030` + `#999999` 边框 + 灰字 `silver` |
| 试用提示条 | `#e7e2ac` |
| 弹窗边框 | `#909090` |
| 工具条按钮底色 | Search `#2196F3`、Format `#9C27B0`、Minify `#0288D1`、Validate `#689F38`、Clear `#FBC02D`、Sample `#607D8B`、Advanced Filter `#22C55E`、Theme/View `#607D8B`、Expand/Collapse All `#0288D1`、Filter 面板 Download `#00626a`、Revert `#FBC02D`、关闭 `#838383` |
| 页面外壳 | header/footer `#375a7f`、body 渐变 `#d4e6f1 -> #b0cde9`、special links `#f60` |

---

## 8. 示例数据 / Sample

- 首页 `<json-grid-editor ... samplebutton="true">` → JSON 工具条出现 **`Sample`** 按钮（`pi pi-file`）
- 点击 → `GET /assets/sample/default.json` → 填入编辑器（`JSON.stringify(data, null, 2)`，**注意此处为 2 空格**，而 Format 按钮为 Tab）→ 立即 Grid It
- 站点壳另有 `preloadSampleData`（默认 `sample-02`，当前线上该文件 404，属遗留配置）
- `default.json` 实测结构：**25 条**用户对象数组，包含：
  - 标量多类型：`_id`、`guid`、`isActive:boolean`、`balance`（带 `$` 的字符串）、`age:number`、`eye Color`（**键名含空格**，用于测试非常规键）、`latitude/longitude`（负数浮点）
  - 嵌套对象：`tags: { item, value: { company } }`（3 层，含叶子对象）
  - 嵌套对象数组：`friends: [{ id, name }, ...]`
  - 路径/URL 字符串：`picture`、`email`、`phone`
- 该样例同时是 WPF 端做"嵌套展开 + 列并集 + 内联编辑 + 类型着色"回归测试的理想基准数据

---

## 9. 与 Chrome 扩展 / 编辑器库的关系

### 9.1 JSONGrid Web Inspector（Chrome DevTools 扩展）

产品定位：把 Chrome DevTools 的网络面板响应 JSON 直接灌进 JSONGrid 的表格视图。页面原文能力：

| 能力 | 原文 |
|---|---|
| 响应 JSON 表格化 | "View JSON response in grid view. Drill down to view nested JSON objects and see very property in detail." |
| 实时监控 | "Monitor web requests in real time in Chrome Developer Tools and clear them when needed." |
| 智能筛选 | "Filter web requests with various parameters like URL, status code, request type etc." |
| URL 拆解 | "View each and every component of URL in detail. View individual query parameters in clean list." |
| 固定请求 | "Remember by pinning individual requests to compare subsequent requests after clearing old requests." |

页面主 CTA：**`INSTALL ON YOUR BROWSER`** + **`Also available on Browser Web Store`**；首页横幅与 `Add to Chrome` 按钮均跳转至该产品页。
（即：Web 站点与扩展共用同一编辑器组件，扩展只是 JSON 数据的另一个入口。）

### 9.2 JSONGrid Editor Library（可嵌入编辑器库）

- 形态：**Angular Custom Element**，标签 **`<json-grid-editor>`**
- 宿主用法（首页即示例）：

```html
<json-grid-editor id="jsonGridEditor" samplebutton="true"></json-grid-editor>
<script src="assets/json-grid-editor-element/main.js?v=1"></script>
<link rel="stylesheet" href="assets/json-grid-editor-element/styles.css?v=1">
```

- **输入属性 / setter**：`theme`（Dark/Light）、`view`（Split/Full）、`data`（JSON 文本，set 时自动 Grid It）、`setData()` / `getData()`、`autoOpenAddress` / `setAutoOpenAddress(path)`、`license` / `setLicense(key)`、`samplebutton`（字符串 `"true"`）
- **输出事件**（`CustomEvent.detail`）：`gridItemSelectedPath`（选中路径）、`gridItEvent`（每次渲染网格）、`focusGridOpened`（打开表格全屏）
- **公开方法**：`setTheme`、`setView`、`setData`、`getData`、`setAutoOpenAddress`、`setLicense`
- 站点通过 `addEventListener("gridItemSelectedPath" | "gridItEvent" | "focusGridOpened")` 挂接分享路径与埋点

**许可与功能门控**（实测逻辑，可作为"免费/专业功能分层"的现成设计）：

```
license key = AES(JSON {expiresOn, userLevel})      // 内置密钥：json-grid-master-key-123
host 为 jsongrid.com            -> Web（全功能）
无 key 的本地/第三方部署         -> LibNoLicense
```

| 许可级别 | 开放功能（Feature 枚举） |
|---|---|
| `Web` | GridIt, InlineEdit, ObjArrColMove, ObjArrColFilter, ObjArrColSort, ObjArrFocusGrid, AdvancedFilter（全部） |
| `LibNoLicense` | 仅 GridIt |
| `LibBasic` | GridIt, InlineEdit |
| `LibPro` | 全部（同 Web） |
| `DesktopFree` | 全部 |
| `DesktopBasic` | GridIt, InlineEdit |
| `DesktopPro` | 全部 |

- Feature 枚举：`GridIt`、`InlineEdit`、`ObjArrColMove`、`ObjArrColFilter`、`ObjArrColSort`、`ObjArrFocusGrid`、`AdvancedFilter`
- 未授权时对应按钮被隐藏（`appFeatureToggle` 指令），并在底部显示黄色试用条文案

---

## 10. 数据模型（供 WPF 直接照搬）

```
地址（Address）
  address: string         // "users[3].friends[0].name"
  baseIndex?: number      // 对象数组在原始数组中的起始下标（分页/筛选后补偿）
  length?: number         // 展开的行数（若该地址代表区间）

过滤条件 FilterCondition
  field: string
  type: FilterDataType     // String | Number | Boolean | Unknown
  operator: FilterOperator
  value: any
  conditionText: string    // "age [Greater Than] 22" / "name [Contains] 'fe'"

列头 ColumnHeader
  title: string
  hasFilter: boolean
  expandColumn: boolean
  sortDirection: "asc" | "desc" | null

排序 SortConfig { field: string; direction: "asc" | "desc" | null }
过滤动作 FilterAction { action: "addOrEdit" | "remove"; condition: FilterCondition | null }
```

枚举常量：

- 内容类型 `CType`：`Object | Array | ObjectArray | String | Number | Boolean`
- 过滤数据类型 `FilterDataType`：`String | Number | Boolean | Unknown`
- 主题 `Theme`：`Dark | Light`；视图 `View`：`Split | Full`
- 导出结果 `Ts`：`Success | Empty | Error`
- 快捷键 `Shortcut`：`Ctrl_Enter`
- 内部列名：**`$$$originalIndex`**

---

## 11. WPF 控件映射清单

> 目标：把每个 Web 元素映射到可直接落地的 WPF 控件与实现要点。所有尺寸/颜色见 §2/§7。

### 11.1 外壳与布局

| Web 元素 | WPF 建议 | 要点 |
|---|---|---|
| `header.header-container` 48px | `Border` + `DockPanel`，高度 48 | 背景 `#375A7F`，阴影用 `DropShadowEffect` |
| `.json-grid-editor-container` (calc(100vh-48px)) | 主 `Grid` / `DockPanel` 第二行 | 用 `*` 行占满剩余 |
| Split 33/40/65 | `Grid` 三列：`33*` / `40px` / `65*`；`GridSplitter` | 原作品**不可拖拽**，仅按钮切换；若做可拖拽，需给最小宽度约束 |
| 宽度动画 400ms | `DoubleAnimation` + `GridLengthAnimation`（自定义）或 `ColumnDefinition.Width` 的 Storyboard | 缓动 `ease`，`Duration=0:0:0.4` |
| 底部 Tab 栏 30px | `TabControl` + 自定义 `TabItem` 模板 或 `RadioButton` 组 + `ContentControl` | 选中态背景 `#363636` + 顶部 3px 黑边；文案 `JSON ` / `GRID ` |
| 面板工具条 40px `#24292e` | `Grid`（8% 标题列 + 92% 按钮列）或 `DockPanel` | 标题 16px SemiBold；按钮 `Style`：13.5px、`Padding=2,7`、`CornerRadius=2`、hover 内阴影 |
| 高级筛选面板 240px | `Grid` 底行，`Height=240`（最小化 40，动画） | 与 GRID 面板同一列布局，`RowDefinition.Height` 动画 |
| 弹窗 4px `#909090` 边框 | `Window` + `WindowChrome`（或 MahApps `MetroWindow`） | `BorderThickness=4`、`ResizeMode=CanResize`、可选最大化按钮 |
| Toast（居中） | `Popup` / `Adorner` 层 + `ItemsControl`（垂直堆叠）+ 自动关闭 `DispatcherTimer` | 4 种 severity 图标 + 标题/正文；插入/淡出动画 |

### 11.2 JSON 编辑器面板

| Web 元素 | WPF 建议 | 要点 |
|---|---|---|
| ACE 编辑器 + 行号 + JSON 语法高亮 | **AvalonEdit**（`ICSharpCode.AvalonEdit`，NuGet） | 启用 `ShowLineNumbers`；`SyntaxHighlighting="Json"`；`FontFamily=Consolas`、`FontSize=14` |
| ACE 查找框（Ctrl+F） | AvalonEdit 内置 `SearchPanel`（`SearchPanel.Install(editor)`） | 样式尽量贴合 `#d4d4d4`/`#343434`（亮）、`#3d3d3d`/`#d6d6d6`（暗） |
| 错误行标记/跳行 | AvalonEdit `TextMarkerService` 自定义（波浪下划线段）+ `ScrollToLine()` | Format/Minify/Validate 失败时：显示 Toast、加波浪线、滚动到行 |
| GridSync 行高亮 | AvalonEdit `BackgroundRenderer`（整行背景 `#F3ED9A` / `#3B3B3B`） | 与网格选中双向绑定；区间高亮用首末行 |
| `JSON` 标题 + 6 个工具按钮 | `Grid` + `Button`（含图标 `Path` 或 Segoe 字体图标）+ `ToolTip` | 文案与顺序见 §3.2；`Clear` 按钮文字色黑 |
| 试用版黄条 `#e7e2ac` | `Border` + `TextBlock` + `Hyperlink` | 可选（WPF 自研可省略或改成"关于/许可"） |

### 11.3 网格面板

| Web 元素 | WPF 建议 | 要点 |
|---|---|---|
| 对象两列表（key/value） | `ItemsControl` + `DataTemplate`（两列 `Grid`），键 `#234A97`/`#B8B8B8` | 嵌套时递归 `ContentControl` + `DataTemplateSelector` |
| 对象数组多列表 | **方案 A（推荐）**`DataGrid`（`AutoGenerateColumns=false`，运行时生成 `DataGridTemplateColumn`）；**方案 B** 自绘 `ListView`+`GridView`（列动态更灵活） | 列 = 当前页 key 并集；需支持列顺序、列拖拽、列头自定义（排序/筛选图标/三态菜单） |
| 嵌套值（对象/数组）单元格 | 单元格模板内嵌一个可折叠 `Expander`（自定义 header `[+]/[-] key {}`）+ 递归渲染 | 或者用 TreeListView（第三方）但要保持"表格内嵌表格"的视觉 |
| 数组（非对象数组） | 与对象两列表类似的 `ItemsControl`（索引列 + 值列） | 索引列背景 `#F1F1F1`/`#444` |
| 行号 + 行菜单 | `DataGrid.RowHeaderTemplate` 或首列自定义 | 行号 1 基且用原始索引；行菜单 `ContextMenu` = "Show row in full" |
| 表菜单 `☰` | 表格左上角覆盖按钮（`Grid` 叠放）或 `DataGrid` 外层 `Button` | 打开 `ContextMenu`（5 项，见 §3.5） |
| 列头拖拽重排 | `DataGrid` 自带 `CanUserReorderColumns` 或 gong-wpf-dragdrop 库 | 原作品用自定义指令 + 指示器 |
| 排序三态 | 点击列头循环：`null -> Ascending -> Descending -> null` | 排序由 ViewModel 重算集合（不能用 `DataGrid` 默认排序，需支持回到"未排序"） |
| 列筛选漏斗 | 列头模板内 `ToggleButton`（图标 `pi-filter` → 换 `pi-filter-fill` + 深底） | 点击弹自有 `FilterWindow`（300px 宽表单） |
| 单元格内联编辑 | `DataGridTemplateColumn`：`TextBlock` 与 `TextBox` 切换（`IsEditing` 状态） | Enter/LostFocus 提交，Esc 取消（原作品无 Esc，建议补）；宽度 = 单元格 + 50 |
| 分页"加载更多" | 表格上方/下方各一行 `Button` + `TextBlock` | 文案 `Load More Rows Up/Down`、`Showing A-B of N rows`；`PageSize=100` |
| 空态文本 | `TextBlock` + `Button`（`Reset`）覆盖在表格区 | 文案见 §4.15 |
| 表格全屏 | 新 `Window`（或模态层）内复用同一网格控件（参数：地址、隐藏全屏按钮、显示 Filter chips） | 标题 `{key}[{count}]`，按钮 `Reset`/`Columns`/`Download To CSV` |
| 单行全屏 | 同上，内容为对象两列表 | 标题 `#{index+1}`，按钮 `Expand` |
| CSV 导出 | `SaveFileDialog` + 手写 CSV 序列化（`\r\n`、双引号转义、对象→`""`） | 默认文件名 `export.csv`；结束时按结果弹 Toast |
| 搜索浮层 | `Popup`（`Placement=Relative` 到 GRID 工具条）+ 自定义 `UserControl` | 300px 宽向右偏移；防抖 1s；命中加高亮（软/硬两种）；状态 `N of M` + `Limitations` 链接 |
| 上下文菜单 | `ContextMenu` + `MenuItem`（`Icon` 用 `Path`/字体图标） | 表/列/行三套菜单 |
| 列选择对话框 | `Window`：左 `TreeView`（`CheckBox` 模板 + 过滤 `TextBox`）+ 右 `ListBox`（`DragDrop` 排序） | 底部 `Flatten Nested Data` CheckBox + `Close`/`Apply` |

### 11.4 高级筛选（JS 执行）

| Web 元素 | WPF 建议 | 要点 |
|---|---|---|
| Monaco JS 编辑器 | AvalonEdit（`SyntaxHighlighting="JavaScript"`） | 内容默认 `function filter(rootData) { return rootData; }` |
| 执行用户 JS | **方案 A：Jint**（纯 C# JS 解释器，NuGet，可嵌入 lodash.min.js 作为全局 `_`）；**方案 B：Roslyn `CSharpScript`**（若允许改用 C# 语法，能力和性能更好） | 原作品签名：`filter(rootData, _)`；返回值替换网格数据 |
| Continuous Execution | `CheckBox` + 输入防抖 500ms 的 `DispatcherTimer` | |
| `Apply` + `Ctrl/Cmd+Enter` | `Button` + `InputBinding`（`KeyBinding Key=Enter Modifiers=Control`） | tooltip 原文照抄 |
| 错误红字 | `TextBlock`（`Foreground=Red`，`TextTrimming=CharacterEllipsis`，`MaxWidth=300`） | 文本 `Error: {name}, {message}` |
| "No records found with filter criteria" | 网格空态替换 | |

### 11.5 主题

- 建两个 `ResourceDictionary`：`Light.xaml` / `Dark.xaml`，键名与 §7.2/7.3 变量一一对应
- `Application.Resources.MergedDictionaries` 运行时替换；AvalonEdit 单独提供两套高亮配色（近似 `idle_fingers` / `dawn`）
- 主题与视图（Split/Full）持久化到用户配置 JSON（对应 Web 的 localStorage）
- 注意固定色（§7.4）不要放进主题字典

### 11.6 图标映射（PrimeIcons → Segoe Fluent / MDL2 建议）

| PrimeIcons | 含义 | Segoe Fluent 近似（码位，需按本机字体版本确认） |
|---|---|---|
| `pi-file` | Sample | U+E8A5 (Document) |
| `pi-search` | 搜索 | U+E721 (Search) |
| `pi-align-left` | 格式化 | U+E8E9 / U+E7C3 |
| `pi-server` | 压缩 / 导出 | U+E8B7 / U+E896 |
| `pi-check-circle` | 校验 | U+E73E (CheckMark) |
| `pi-trash` | 清空 / 删除 | U+E74D (Delete) |
| `pi-filter` / `pi-filter-fill` | 列筛选 | U+E71C (Filter) |
| `pi-plus-circle` / `pi-minus-circle` | 全部展开/折叠 | U+E710 / U+E738 |
| `pi-ellipsis-h` / `pi-ellipsis-v` | 三态菜单 | U+E712 (More) |
| `pi-arrow-up` / `pi-arrow-down` | 排序 | U+E70E / U+E70D |
| `pi-th-large` | 表格全屏 | U+E8A9 (ViewAll) |
| `pi-arrows-h` | 列展开 | U+E8A0 / U+E744 |
| `pi-list` | 列选择 | U+E8FD (List) |
| `pi-history` | 还原 | U+E81C (History) |
| `pi-pause` | 扁平化 | U+E769 (Pause) |
| `pi-angle-left/right`、`pi-angle-double-*` | 面板伸缩 | U+E76B/U+E76C、U+E8AB/U+E8AC |
| `pi-chevron-up/down` | 最小化/最大化面板 | U+E70E / U+E70D |
| `pi-times` | 关闭 | U+E711 (Cancel) |
| `pi-pencil` | 内联编辑 | U+E70F (Edit) |
| `pi-times-circle` | Undefined 值 | U+E711（带圆）或 U+EA39 |
| `pi-sun` | 主题 | U+E706 (Brightness) |
| `pi-clone` | 视图切换 | U+E8A7 |
| `pi-sort-alt` | 拖拽把手 | U+E700 或直接用文本 `≡` |

> 若不想依赖字体，直接导出 SVG `Path` 更可控。

---

## 12. 复刻验收清单（Checklist）

**必须还原（P0）**

- [ ] 站点外壳 48px + 编辑器 100vh-48px 占满 + Features/Footer 在下
- [ ] 双面板 33%/40px/65% + Split/Full 切换 + 底部 30px JSON/GRID Tab
- [ ] 两个 40px 深色工具条、按钮顺序/文案/配色、tooltip（宽 <492px 变纯图标）
- [ ] AvalonEdit：行号、JSON 高亮、Ctrl+F、Tab 缩进 Format、单行 Minify
- [ ] Format/Minify/Validate/Clear 的失败提示文案 `Error at line#: {row} {text}` + 自动跳行
- [ ] Grid It（分隔器胶囊 / Tab 切换 / Sample / 数据载入）先校验后渲染并格式化 JSON
- [ ] 三种渲染器：对象两列表、数组索引表、对象数组多列表；`[+]/[-] key {}` 与 `[+] key [n]` 展开文本
- [ ] 类型着色（6 色）+ 未定义属性图标与 tooltip + table 13.5px / 4px 5px / 1px 边框 / 3px 圆角
- [ ] 列头：排序三态（含"取消排序"）、筛选漏斗（实心态）、拖拽重排提示 `Drag & Drop to move column`、三态菜单
- [ ] 行号（原始索引 +1）+ 行/表/列三套上下文菜单（5/1/1 项，原文）
- [ ] 单元格 hover 铅笔 + `Click to edit value` + Enter/blur 提交 + null/undefined/number/boolean 清洗 + `Value updated in the JSON`
- [ ] GridSync 双向：点击网格 → 左侧整行高亮（`#F3ED9A`/`#3B3B3B`）并滚动；JSON 变更后点击网格弹 `Update Grid` 确认
- [ ] 分页：PageSize 100、上下 `Load More Rows Up/Down`、`Showing A-B of N rows`
- [ ] 列筛选弹窗（300px、Field/Type/Operation/Value、`*Value is case sensitive`、Clear/Filter、按类型分组的操作符集合）
- [ ] 网格搜索浮层（3px #999 圆角 10、防抖 1s、软/硬高亮、`N of M`、Limitations 文案）
- [ ] Choose Columns（Select All Columns / Selected Columns / Filter / Flatten Nested Data / Close / Apply）
- [ ] 表格全屏 `{key}[n]` + Filter chips + `Rows: N` + Reset/Columns/Download To CSV；单行全屏 `#n` + Expand
- [ ] CSV 导出（`export.csv`、`\r\n`、双引号转义、对象→`""`）+ 三条 toast 文案
- [ ] 高级筛选面板 240px/40px、AvalonEdit 承载 JS、默认模板、lodash 第二参数、Ctrl+Enter、Continuous Execution(500ms)、错误红字、Apply/Download/Revert/最小化/关闭
- [ ] Light/Dark 全量变量（§7.2/7.3）+ 持久化 + 编辑器主题联动
- [ ] 空态/错误/成功/确认 toast 文案逐字一致（§4.15/§5.2/§3.9）

**建议补充（P1，Web 没有但桌面端体验需要）**

- [ ] 列宽拖拽、列冻结/固定表菜单列
- [ ] 行新增/删除/复制（同步 JSON 数组）
- [ ] Copy JSON path / 面包屑（配合选中路径）
- [ ] 文件名打开/保存（.json）、拖放导入（Web 无此入口）
- [ ] Esc 取消单元格编辑、Ctrl+F 后 F3/Shift+F3 上下查找
- [ ] 大数据量虚拟化（Web 端靠 100/页 规避；WPF `DataGrid` 可开 `EnableRowVirtualization`，但嵌套内联表格会削弱虚拟化收益）

---

## 附录 A：证据文件索引（`E:\cxgj\AIgonzhuoqu\XMWJ\_json-analysis\_raw\`）

| 文件 | 内容 |
|---|---|
| `home.html` / `json-grid.html` / `json-formatter.html` / `json-viewer.html` / `json-parser.html` | SSR 后的页面 DOM（含全部可见文案与 class） |
| `products-editor-library.html` / `products-web-inspector.html` | 编辑器库 / Chrome 扩展产品页文案 |
| `editor-main.js` | 编辑器组件库 bundle：组件模板、CSS、枚举、通知文案、许可逻辑 |
| `main.js` | 站点壳 bundle：header/footer、Save & Share 流程、URL 参数载入、埋点 |
| `editor-styles.css` | 全局主题变量（Light/Dark）、表格/编辑器/弹窗 CSS |
| `main-styles.css` | 站点外壳 CSS（header 48px、features 3 列、footer） |
| `sample-default.json` | Sample 按钮载入的 25 条示例数据 |

> 说明：以上原始文件仅作证据留档，未修改仓库任何文件。
