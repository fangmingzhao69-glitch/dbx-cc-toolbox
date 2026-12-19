# JSON 数据解析模块 → jsongrid.com 对齐改造：分析报告与实施方案

> 版本：v1（2026-10-24）｜分析对象：`CCToolbox` @ `a99058f` 的 `WpfApp1/Views/JsonToolPage.*` 等（仓库未做任何改动）
> 参考：https://jsongrid.com/ 线上版（Angular 15 SSR + `<json-grid-editor>` Web Component）
> 证据：`_json-analysis/current-module.md`（现状 360 行）、`_json-analysis/jsongrid-reference.md`（参考 903 行）、`_raw/`（原始 HTML/JS/CSS/样例）

---

## 0. 结论先行

1. **参考产品的核心不是"格式化工具"，而是「JSON 文本 ⇄ 表格树」的双向同步（GridSync）**：左侧是可选中行的代码编辑器，右侧是三种形态的嵌套表格；点表格 → 左侧跳行并整行高亮；改单元格 → 回写 JSON 文本。
2. **现有模块已具备这项能力的雏形，但形态和交互差距很大**：现在是无行号的透明 TextBox + 自绘语法层、右侧自绘"卡片式"嵌套表格；没有 Tab/视图切换、没有列排序/筛选/列管理、没有分页、没有表格全屏与行全屏、没有主题体系，且 3233 行 code-behind 把所有逻辑焊死在一页里。
3. **对齐是"重写式改造"而非"加按钮"**：UI 骨架、网格渲染器、数据模型、筛选/排序引擎、编辑器、主题六块都要换，代码量约 6k–9k 行（新增 + 改写），建议分 3 个阶段交付，每阶段可编译可运行。
4. 参考实现中**明确不存在**的：行增删、列宽拖拽、冻结列、复制路径、面包屑、缩放/密度、文件上传——不要"对等补做"，除非我们确认要超出参考产品。
5. 需要你先拍板 7 个问题（见 §7），其中 **文案语言、是否做 JS 高级筛选、是否引入 NuGet 依赖** 直接影响工作量与架构。

---

## 1. 范围界定：什么叫"调整成一样"

| 维度 | 建议对齐 | 说明 |
|---|---|---|
| 布局与结构 | ✅ 完全对齐 | 双面板 33%/40px/65%、Split/Full、底部 30px JSON/GRID Tab、40px 深色工具条 |
| 交互与行为 | ✅ 完全对齐 | GridSync、点击编辑、排序三态、列筛选、列选择、分页、表格/行全屏 |
| 功能集合 | ✅ 对齐（除服务端能力） | 高级筛选、搜索浮层、CSV/JSON 导出、Sample 示例数据 |
| 文案 | ⚠️ 建议中文化 | 参考站是英文；直接抄英文会在中文应用里割裂。建议保留同样信息结构，文案中文（可加英文 tooltip 原文对照） |
| Save & Share | ❌ 不对齐 | 依赖 Supabase 云端存储与账号；桌面端无服务端，建议改为"导出可分享 JSON 文件"或直接去掉 |
| 移动端响应式 | ❌ 不对齐 | WPF 桌面端无 ≤768px 场景；但保留"宽 <492px 工具按钮转图标模式"的降级思路可用于窄窗口 |
| 许可/试用条 | ❌ 不对齐 | 参考产品的商业授权提示条与我们无关 |
| 桌面端增强 | ⚠️ 保留现有 | 现有"导入 JSON 文件 / 导出 JSON / 按表导出 CSV"是桌面刚需，参考站没有，建议保留并并入新工具条 |

---

## 2. 现状快照（详见 current-module.md）

- **结构**：`JsonToolPage.xaml`（264 行）= 页头（导入/导出）+ 双栏；左 = `TextBox`（前景透明）+ `JsonSyntaxLayer` 覆盖层；右 = `ScrollViewer` + `StackPanel`，表格全部由 code-behind 动态 `new Grid()/Border/TextBlock` 拼装。
- **规模**：`JsonToolPage.xaml.cs` 实际 **3233 行**（文档写 2793/3175，已漂移），UI 构建、搜索、编辑、导出全混在一起。
- **表格化**：`JsonGridParser`（336 行，纯静态）——对象数组→多列表（前 1000 行取键并集，最多 80 列）；简单数组→单列（≤24 项显示 chips）；嵌套→单元格内折叠框；路径做 `~0/~1` 转义。
- **编辑**：整篇重新序列化回写（2 空格缩进、光标归 0、GRID 全量重建）；字符串不能改类型，`null` 会隐式改型。
- **搜索**：文本搜索 + GRID 搜索两套，900ms 防抖、双向点击定位（这块是现有亮点）。
- **主题**：颜色大量硬编码；`ThemeManager` 无调用点，Dark 下只有页面底色变化。
- **测试**：`tests/` 里没有任何 JSON 相关测试。

## 3. 参考产品解构（详见 jsongrid-reference.md）

- **外壳**：站点头 48px + 编辑器占 `calc(100vh-48px)`。
- **编辑器容器**：Split = JSON 33% / 分隔器 40px / GRID 65%（宽 400ms 动画）；Full = 底部 30px Tab（`JSON `/`GRID `）；分隔器中间胶囊按钮 = **Grid It**（校验 → 格式化 → 重渲染）。
- **工具条**：40px 高、固定 `#24292e`、标题占 8% 宽。
  - JSON 侧：`Sample` `Search` `Format` `Minify` `Validate` `Clear`
  - GRID 侧：`Advanced Filter` `Theme` `View` `Search` `Expand All` `Collapse All`
- **三种渲染器**：对象→两列表；数组→索引+值表；对象数组→多列表（列头含排序/筛选/拖拽/三态菜单）；嵌套折叠文本 `[+]/[-] key {} / [n]`。
- **列能力**：列 = 当前页 key 并集（保持首现顺序）；排序三态（null→asc→desc→null，单列）；列筛选弹窗（Field/Type/Operation/Value，操作符按类型分组）；列选择弹窗（左侧树多选 + 右侧拖拽排序 + Flatten Nested Data）；拖拽重排。
- **行能力**：行号 1 基（`$$$originalIndex+1`）；行菜单 `Show row in full`；表菜单 `☰`：Show table in full / Flatten / Choose Columns / Download CSV / Revert。
- **内联编辑**：hover 出铅笔 → 单击输入框 → Enter/blur 提交；`null`/`undefined`/number/boolean 清洗；成功后 toast "Value updated in the JSON"。
- **GridSync**：点单元格/行号/列头 → 左侧 `addMarker` 整行或区间高亮 + `gotoLine`；点折叠节点 → 高亮首末行区间；JSON 改动后点网格 → 确认框 "Update Grid"。
- **筛选三层**：列快筛（AND 组合）+ 高级筛选（Monaco 里写 `function filter(rootData, _)`，lodash 可用，Ctrl+Enter）+ 搜索浮层（DOM 文本，防抖 1s，`N of M`，Limitations 说明）。
- **分页**：`PAGE_SIZE=100`，`Load More Rows Up/Down`，`Showing A-B of N rows`。
- **主题**：Light/Dark 全量 CSS 变量（§7.2/7.3 有精确 hex），工具条/Tab 等固定色不随主题。
- **导出**：CSV `export.csv`（\r\n、引号转义、对象/数组→""）；高级筛选结果导出 `export.json`。

---

## 4. 差距矩阵（现状 vs 参考 → 改造结论）

| # | 维度 | 现状 | 参考实现 | 差距 | 主要改动位置 |
|---|---|---|---|---|---|
| 1 | 页面骨架 | 页头 + 双栏卡片；无 Tab、无视图切换 | 48px 外壳 + Split/Full + 底部 Tab + 分隔器胶囊 | **大** | `JsonToolPage.xaml` 整体重写 |
| 2 | 工具条 | 左 4 按钮 / 右 5 按钮，彩色硬编码；导入导出在页头 | 两块 40px 深色工具条，按钮顺序/配色/tooltip 固定 | **大** | 新 `Toolbars` + 样式 |
| 3 | 编辑器 | 透明 TextBox + 语法层；无行号、无跳行、无错误标记；Ctrl+F 自定义搜索 | ACE：行号、JSON 高亮、搜索框、错误行跳转、整行 marker | **大** | 新 `JsonCodeEditor`（AvalonEdit 或扩展 SyntaxLayer） |
| 4 | 网格渲染 | 自绘 Grid/Border；卡片式嵌套框；无表菜单 | 三种渲染器 + `[±]` 文本 + 表格菜单 + 13.5px 紧凑表格 | **大** | 新 `JsonGridControl` 替换 `RebuildGrid` 系列 |
| 5 | 列能力 | 无 | 排序/筛选/拖拽/列选择/扁平化 | **大** | 新 ColumnModel + 列头模板 |
| 6 | 行能力 | 无行菜单；行号有但不是原始索引语义 | 行号 1 基原始索引 + 行菜单 + 行全屏 | 中 | 网格行模板 |
| 7 | 内联编辑 | 整页"编辑模式"开关；整篇回写；类型受限 | hover 铅笔单击编辑；cleanValue 清洗；toast；自动展开 | 中 | 编辑服务 + 单元格模板 |
| 8 | GridSync | 有"点击定位到文本"（token 选区），无整行高亮/区间、无反向高亮 | 整行/区间高亮 + 滚动 + 双向 + 失步确认框 | 中 | 新 `GridSyncService` + 编辑器 marker |
| 9 | 搜索 | 双搜索（文本+GRID），900ms 防抖，功能其实**强于**参考 | GRID 搜索浮层 + `N of M` + Limitations | 小-中 | 复用现有逻辑，换 UI |
| 10 | 列/高级筛选 | 无 | 列快筛弹窗 + JS 高级筛选（lodash） | **大** | 新 `FilterEngine` + 高级筛选面板 |
| 11 | 分页/大数据 | 1000 行/80 列预览截断（静默） | 100 行/页 + Load More | 中 | 网格数据源改造 |
| 12 | 导入导出 | 导入 JSON、导出 JSON、整篇 CSV、按表 CSV（两套规则不一致） | CSV（筛选后数据）、Filtered JSON、Sample | 中 | 统一导出服务 |
| 13 | 主题 | 硬编码色；ThemeManager 未接线 | Light/Dark 全量变量 + 持久化 + 编辑器联动 | 中-大 | 新主题字典 + 全量替换 |
| 14 | 空态/提示 | MessageBox + 状态栏 | 居中 toast + 确认框 + 空态文案 | 中 | 统一 Toast/确认组件 |
| 15 | 架构/可维护 | 3233 行巨型 code-behind，无测试 | 组件化（Web Component 内部多子组件） | **大** | 拆分 Models/Services/Controls |
| 16 | 数据模型 | `JsonGridNode` 兼数据+状态+预览元数据 | Address/FilterCondition/ColumnHeader/SortConfig | 中 | 新模型层 |

---

## 5. 技术方案选型

### 5.1 编辑器（JSON 侧）

| 方案 | 说明 | 取舍 |
|---|---|---|
| **A. AvalonEdit**（推荐） | NuGet `ICSharpCode.AvalonEdit`；自带行号、Ctrl+F 搜索面板、语法高亮、`TextMarkerService` 可做整行/区间高亮与错误波浪线、`ScrollToLine` | 最接近 ACE 行为，省 2–3 周自研；需新增依赖 |
| B. 扩展现有 SyntaxLayer | 给透明 TextBox 加行号栏、整行背景绘制、错误标记 | 零依赖但要自己处理滚动同步/选区/性能，风险高 |
| C. 内嵌 Monaco（WebView2） | 项目已引用 WebView2 | 与 WPF 网格联动复杂、启动重，不建议 |

**结论**：优先 A；若 NuGet 不可用（已验证经 `127.0.0.1:7897` 代理可访问 nuget.org），退回 B 并把行号/高亮列为独立任务。

### 5.2 网格（GRID 侧）

| 方案 | 说明 | 结论 |
|---|---|---|
| **A. DataGrid + 运行时模板列**（推荐） | 列头自定义模板（排序/筛选/拖拽手柄/三态菜单）、单元格模板内递归渲染嵌套表、行头做行号/行菜单 | 列宽、排序、编辑、虚拟化现成；但"表格内嵌表格"要小心行高与虚拟化 |
| B. 自绘 ListView/ItemsControl | 完全掌控视觉，照抄 HTML table | 工作量大，排序/筛选/编辑都要自己实现 |
| C. 第三方 TreeListView | 现成但视觉与参考差异大 | 不推荐 |

**结论**：对象数组用 A；对象/数组（两列表、索引表）用轻量 `ItemsControl`；嵌套单元格内递归 `ContentControl` + `DataTemplateSelector`；**配合参考产品的 100 行/页分页**，规避变高行虚拟化问题。

### 5.3 高级筛选（P1）

- 参考实现是真 JS：`eval` 用户写的 `function filter(rootData, _)`，第二参是 lodash。
- WPF 侧方案：**Jint**（纯 C# JS 解释器，NuGet）+ 内嵌 `lodash.min.js`；或退化为 JSONPath/JMESPath 表达式（能力弱于参考）。
- 安全/性能：用户代码本机执行，需超时（如 `TimeoutInterval=2s`）+ 异常捕获 + 结果非数组/对象时提示。
- 若不做，则"列筛选"仍可覆盖 80% 场景，但**不算"一样"**。

### 5.4 主题

- 新建 `Themes/JsonLight.xaml` / `JsonDark.xaml`，键与参考 §7.2/7.3 一一对应（`JsonBodyBg`、`JsonStringBrush`、`JsonGridBorderBrush`…）。
- 工具条/Tab/分隔器/搜索浮层等**固定色**按参考 §7.4 不进主题字典。
- 主题选择持久化到本地设置文件；编辑器高亮配色跟随（AvalonEdit 两套 `.xshd` 颜色）。
- 应用级 Dark 是否全量接入见 §7 问题 4。

### 5.5 目标架构（建议）

```
WpfApp1/
├─ Models/JsonGrid/            Address, ColumnModel, SortState, FilterCondition, GridTable, GridRow
├─ Services/JsonGrid/
│   ├─ JsonTableBuilder.cs     解析 + 三种渲染器数据源 + 列并集 + 分页 + flatten
│   ├─ FilterEngine.cs         列快筛（操作符按类型）+ 组合（AND）
│   ├─ SortEngine.cs           三态排序
│   ├─ GridSyncService.cs      path ⇄ 文本行区间（复用现有 TrySelectEditorPath 演进）
│   ├─ JsonEditService.cs      单元格值清洗 + JsonNode 局部改写 + 文本回写策略
│   ├─ JsonToolService.cs      保留：美化/压缩/校验/CSV
│   └─ ExportService.cs        CSV（统一规则）/ Filtered JSON
├─ Controls/JsonGrid/          JsonGridControl, JsonObjectTable, JsonArrayTable, 列头/单元格模板
├─ Controls/JsonCodeEditor     AvalonEdit 封装（行号/搜索/高亮/错误标记）
├─ Views/Dialogs/              QuickFilterDialog, ChooseColumnsDialog, FocusedGridWindow,
│                              FocusedRowWindow, SearchOverlay, UpdateGridConfirm
├─ Views/JsonToolPage        只做布局装配（目标 ≤400 行）
└─ Themes/JsonLight|JsonDark
```

---

## 6. 分阶段实施计划

> 每阶段结束必须：`dotnet build` 通过 + 手工冒烟 + 截图与参考逐区对比。仓库保持可提交状态。

### P0-a 骨架与主题（≈3–4 人日）
- 重写 `JsonToolPage.xaml`：外壳、Split/Full、底部 Tab、两块 40px 工具条、分隔器胶囊（先只做 Grid It 行为）
- `JsonLight/JsonDark` 主题字典；工具条按钮样式（配色/尺寸/tooltip）
- 视图/主题持久化（本地设置）
- 验收：布局尺寸/配色与参考截图一致；切换视图有 400ms 动画

### P0-b 编辑器（≈2–3 人日）
- 接入 AvalonEdit（或扩展现有层）：行号、JSON 高亮、Ctrl+F、Tab/空格缩进
- Format/Minify/Validate/Clear/Sample 行为与错误提示（错误行高亮 + 跳行）
- 验收：错误提示文案与跳行行为对齐；`Formatted=Tab`/`Minify=单行`

### P0-c 网格渲染器（≈5–7 人日）
- `JsonTableBuilder`：对象/数组/对象数组三渲染器、`[±] key {}`、类型着色、行号原始索引、100 行分页
- `JsonGridControl`：表头、单元格、嵌套递归、表格菜单 `☰`（5 项）、行/列三态菜单占位
- 验收：`sample-default.json`（25 条、嵌套对象/对象数组/含空格键）渲染与参考截图一致

### P0-d 列与筛选/排序（≈4–5 人日）
- 排序三态、列快筛弹窗（按类型出操作符）、Choose Columns 弹窗（多选+排序+Flatten）、列拖拽
- 导出改走"筛选+排序后的当前页数据"
- 验收：三种能力组合后行数/顺序/列顺序正确

### P0-e 编辑 + GridSync（≈3–4 人日）
- 单元格 hover 铅笔 → 单击编辑 → cleanValue → 局部回写 + toast + 自动展开定位
- 整行/区间高亮、失步确认框、点行号/列头/折叠节点的高亮语义
- 验收：点任意网格元素，左侧精确高亮对应行区间

### P0-f 弹窗与收尾（≈3–4 人日）
- 表格全屏 / 行全屏 / 搜索浮层 / 确认框 / toast 体系
- 空态文案、Limitations 说明、CSV 导出规则统一
- 验收：P0 清单（参考 §12）逐项打勾

**P0 合计 ≈20–26 人日**（约 5–6 周单人；AI 协作可压缩到 3–4 轮交付）

### P1 高级能力（≈6–8 人日）
- 高级筛选面板（Jint + lodash，Ctrl+Enter、Continuous Execution、错误红字、Download/Revert/最小化）
- Flatten Nested Data 真正生效；表格/行全屏内的 Filter chips 与 Rows 计数
- 搜索浮层 `N of M` + Limitations

### P2 桌面增强（可选，≈4–6 人日）
- 行增删/复制（同步 JSON）、复制 JSON 路径、面包屑/路径栏、列宽拖拽与冻结、拖放导入、文件打开/保存、F5 刷新
- 大数据虚拟化与性能压测（目标：1 万行对象数组 1s 内首屏）

### 测试（贯穿）
- 新增 `tests/JsonGrid.Tests`（xUnit）：表格化（对象数组列并集/截断/混合数组）、路径转义、筛选操作符矩阵、排序三态、编辑值清洗、GridSync 行号映射、CSV 转义
- 现有 `JsonGridParser`/`JsonToolService` 是纯静态，迁移成本低，先补测试再改逻辑

---

## 7. 需要你拍板的问题

1. **文案语言**：界面文字用中文（保留参考的信息结构），还是照抄英文原文？建议中文 + tooltip 可带英文。
2. **是否做"高级筛选"（JS + lodash）**：做则需引入 Jint + 内嵌 lodash（≈+6 人日，且涉及执行用户代码）；不做则只能算"功能子集"。
3. **Save & Share 怎么处理**：去掉 / 改为导出可分享的 JSON 文件 / 保留按钮但提示"桌面版不支持"？
4. **主题范围**：只 JSON 页接 Light/Dark，还是全应用统一接入（会动 SettingsPage 与其他页面）？
5. **是否允许新增 NuGet 依赖**：AvalonEdit、（P1 的）Jint。当前 NuGet 配置仅 nuget.org，直连 302/需代理，已验证可走 `127.0.0.1:7897`。
6. **范围边界**：本次只改 `JsonToolPage`（JSON 数据解析）？`JsonDiffPage`（JSON 内容比对）保持现状仅做主题适配？
7. **现有中文增强功能是否保留**：导入 JSON 文件、导出 JSON、按表导出 CSV、文本搜索（参考站没有，但桌面端有用）——建议保留，融合进新工具条。

---

## 8. 风险清单

| 风险 | 影响 | 缓解 |
|---|---|---|
| 变高行 + 嵌套表格 vs 虚拟化 | 大数据卡顿 | 分页 100 行 + 关闭行虚拟化/改用回收；P2 再做压测 |
| AvalonEdit 与现有 `JsonSyntaxLayer` 功能重叠 | 迁移成本、选区/滚动行为变化 | 先用小原型验证 Ctrl+F/高亮/输入法，再切换 |
| 3233 行 code-behind 一次性重写 | 回归风险高 | 按 P0-a…f 分步替换，旧逻辑保留到新路径验证通过 |
| 硬编码颜色面广 | 主题化遗漏 | 先建主题字典，再用全局搜索逐项替换，最后截图核对 |
| "完全一样"预期管理 | 验收争议 | 以参考 §12 P0 清单为验收基线，明确【无】项不做 |
| NuGet 网络 | 无法还原依赖 | 已验证代理可达；必要时把 nupkg 缓存到本地 |

---

## 附：证据与产物索引

- 现状分析：`_json-analysis/current-module.md`
- 参考规格：`_json-analysis/jsongrid-reference.md`
- 原始证据：`_json-analysis/_raw/`（5 个工具页 HTML、editor-main.js、main.js、两份 CSS、sample-default.json）
- UI 截图（参考产品库文档）：`_json-analysis/_assets/lib/*.png`（splash / tree-navigation / inline-editing / json-connect / column-filter / column-selection-reorder）
