# CCToolbox JSON 模块现状分析

> 分析对象：`E:\cxgj\AIgonzhuoqu\XMWJ\CCToolbox`（HEAD `a99058f`，`git status` 为空，工作区 clean）。
> 方法：逐页通读 XAML / code-behind / 服务 / 控件源码，行号以当前工作区文件为准。
> 注：任务描述称 `JsonToolPage.xaml.cs` 为 2793 行，实际 **3233 行**；`docs/程序说明.md:521` 又记为 3175 行，属文档漂移。

---

## 0. 结论摘要

- **形态**：JSON 数据解析页 = 左「透明 TextBox + 自绘语法层」文本编辑器 + 右「自绘嵌套 GRID」双栏，无 TabControl、无 WPF DataGrid；表格完全由 code-behind 用 `Grid/Border/TextBlock` 动态拼装（`WpfApp1/Views/JsonToolPage.xaml.cs:1813-2891`）。
- **表格化**：规则集中在 `JsonGridParser`（336 行、纯静态、易单测）。对象数组→多列表格；简单数组→单列表格（少量值改 chips）；嵌套对象/数组→单元格内折叠。
- **编辑回写**：改单元格 → 用 JsonPath 定位 `JsonNode` 改值 → **整篇 JSON 重新序列化**回左侧编辑器（`JsonToolPage.xaml.cs:2705`），随后整棵 GRID 重建；编辑器被统一成 2 空格缩进且光标回到文首（`JsonToolPage.xaml.cs:392`）。
- **能力**：双搜索（文本搜索 + GRID 搜索）+ 双向「点击定位」联动、编辑模式、GRID 全屏、全部展开/折叠、导入 JSON、导出 JSON/CSV、按表格导出 CSV。**没有排序、没有列过滤、没有复制按钮**。
- **JsonDiff**：独立实现。`Utf8JsonReader` 递归比较 + 基于 token 字节偏移的行号映射，4 类差异（新增/删除/修改/类型变化），统计卡筛选、差异导航、明细表、双侧行标记、文本报告复制/导出。数组**按下标**比较，无 LCS/移动识别。
- **主要债务**：3233 行巨型 code-behind；大量死代码/不可达分支（含整段表格汇总行、Win32 剪贴板）；颜色硬编码、主题切换未接入；大文件多处静默降级；无任何 JSON 相关自动化测试。

---

## 1. 文件职责地图

| 文件 | 行数 | 职责 | 关键证据 |
|---|---:|---|---|
| `WpfApp1/Views/JsonToolPage.xaml` | 264 | JSON 解析页布局：标题栏、双栏、左右工具栏、两个搜索栏、编辑区、GRID 容器；局部样式 | `JsonToolPage.xaml:83-263` |
| `WpfApp1/Views/JsonToolPage.xaml.cs` | 3233 | 页面全部逻辑：自动美化、解析调度、GRID 渲染/展开、编辑回写、双搜索、联动定位、导入导出、CSV 转换、错误提示 | `JsonToolPage.xaml.cs:1649-3232` |
| `WpfApp1/Views/JsonDiffPage.xaml` | 285 | 对比页布局：双编辑器、统计卡、差异导航、明细 DataGrid、报告按钮；局部样式 | `JsonDiffPage.xaml:8-102`, `103-282` |
| `WpfApp1/Views/JsonDiffPage.xaml.cs` | 602 | 对比算法、行号映射、筛选/导航/选中联动、报告生成与导出 | `JsonDiffPage.xaml.cs:110-560` |
| `WpfApp1/Services/JsonGridParser.cs` | 336 | JSON → `JsonGridNode` 树 + 数组表格化（对象数组/简单数组/嵌套/预览上限）；路径转义 | `JsonGridParser.cs:114-335` |
| `WpfApp1/Services/JsonToolService.cs` | 500 | 美化/压缩/校验、JSON→DataTable→CSV、DataTable→JSON、树形解析、路径取值（后三项 UI 未用） | `JsonToolService.cs:18-499` |
| `WpfApp1/Controls/JsonSyntaxLayer.cs` | 425 | 覆盖在 TextBox 上的 JSON 语法着色层（键/串/数字/布尔/null/标点），输入法组字与 800k 上限处理 | `JsonSyntaxLayer.cs:13-424` |
| `WpfApp1/Controls/JsonDiffEditor.cs` | 199 | 对比页编辑器：透明 TextBox + 自绘语法层 + 行号 + 差异行底色/符号 + 当前行描边；`GoToLine` | `JsonDiffEditor.cs:10-198` |
| `WpfApp1/Controls/GridToggleHeader.cs` | 117 | JSON 表格折叠标题（▸ 箭头 + 键名 + 数量徽标，140ms 旋转动画） | `GridToggleHeader.cs:13-116` |
| `WpfApp1/Themes/ThemeManager.cs` | 45 | 运行时替换 Light/Dark 主题字典（**无调用点**） | `ThemeManager.cs:18-44` |
| `WpfApp1/MainWindow.xaml(.cs)` | 116/113 | 左侧导航与 `Frame`；JSON 两页路由 | `MainWindow.xaml:63-68`, `MainWindow.xaml.cs:50-51` |
| `WpfApp1/Views/HomePage.xaml(.cs)` | 423/71 | 首页快捷卡片入口（JSON 数据解析 / JSON 内容比对） | `HomePage.xaml:235-287`, `HomePage.xaml.cs:41-51` |
| `WpfApp1/页面功能映射.md`、`docs/程序说明.md` | — | 既有模块说明（部分内容已过期，见 §7.5） | `页面功能映射.md:113-114`, `程序说明.md:205-222` |

依赖包：`CsvHelper 33.1.0`（CSV 写出）、`net10.0-windows`（`WpfApp1/WpfApp1.csproj:5,29`）。JSON 本身仅用 `System.Text.Json`，未引入第三方 JSON 库。

---

## 2. 导航与入口

- 侧栏「开发工具」分组：`NavJsonTool`（JSON数据解析）、`NavJsonDiff`（JSON内容比对），`MainWindow.xaml:61-68`。
- `NavButton_Checked` 路由到 `new JsonToolPage()` / `new JsonDiffPage()`（每次新建，不缓存状态）：`MainWindow.xaml.cs:39-54`，其中 50-51 行。
- 首页快捷卡片：`GoToJsonTool_Click` / `GoToJsonDiff_Click`，`HomePage.xaml:235,262`；跳转并同步勾选侧栏，`HomePage.xaml.cs:41-51`。
- 已知导航小问题：`MainWindow.NavigateToCsvCompare` 会勾选 `NavSettings`（`MainWindow.xaml.cs:28-32`），与本模块无关但与「导航状态正确性」同类。

---

## 3. UI 区域与控件清单（从 XAML 提取）

### 3.1 JsonToolPage（`WpfApp1/Views/JsonToolPage.xaml`）

页面级：
- `Page.InputBindings`：Ctrl+F → `ApplicationCommands.Find`；Esc → `ApplicationCommands.Stop`（10-13 行）；对应 `CommandBindings` 在 15-18 行，处理 `FindCommand_Executed` / `EscCommand_Executed`。
- 局部资源：`GridTreeItemStyle`（22-29，**页面无 TreeView，未使用**）、`CompactSearchTextBox`（31-80，圆角输入框，被两个搜索栏引用）。
- 根布局 `RootLayout`：2 行 = 页头 + 内容（83-88）。

| 区域 | 控件/名称 | 事件 | 位置 |
|---|---|---|---|
| 页头 `PageHeader` | 标题「JSON 数据解析」+ 副标题 | — | 90-99 |
| 页头右侧 | 「导入 JSON」`ButtonPrimary`、"导出 JSON"、"导出 CSV"（`ButtonGhost`） | `BtnImportJson_Click` / `BtnExportJson_Click` / `BtnExportCsv_Click` | 100-107 |
| 双栏骨架 `ContentLayout` | 左列 2\*（Min 250）、分隔列 8、右列 3\*（Min 350） | — | 111-116 |
| 左面板 `JsonEditorPanel` | 白底圆角卡片 + 阴影 | — | 119-189 |
| 左工具栏 | 标签「JSON」；按钮 `🔍`（查找 Ctrl+F）、`美化`、`压缩`、`校验`（`ButtonSmall`，彩色硬编码背景） | `BtnToggleSearch_Click` / `BtnBeautify_Click` / `BtnMinify_Click` / `BtnValidate_Click` | 125-141 |
| 左搜索栏 `SearchPanel`（默认 Collapsed） | `TxtSearchKeyword`、`ChkSearchCaseSensitive`、`TxtSearchCount`、▲▼✕ | `TxtSearchKeyword_TextChanged/KeyDown`、`SearchOptionChanged`、`BtnSearchPrev/Next/Close` | 144-172 |
| 编辑器 | `TxtJsonEditor`：AcceptsReturn/Tab、Wrap、深色 `#1E293B`、透明前景、橙色光标、Consolas 13；上覆 `controls:JsonSyntaxLayer` | `TxtJsonEditor_TextChanged` | 175-187 |
| 分隔条 | `JsonToolSplitter`（Width 8、SizeWE） | — | 192-193 |
| 右面板 `GridPanel` | 白底圆角卡片 + 阴影 | — | 196-261 |
| 右工具栏 | 标签「GRID」、状态 `TxtStatus`；按钮 `✏️ 开启编辑`、`⛶ 全屏`、`🔍`、`📂 全部展开`、`📁 全部折叠` | `BtnToggleGridEdit_Click` / `BtnToggleGridFullscreen_Click` / `BtnToggleGridSearch_Click` / `BtnExpandAll_Click` / `BtnCollapseAll_Click` | 202-222 |
| GRID 搜索栏 `GridSearchPanel`（默认 Collapsed） | `TxtGridSearchKeyword`、`ChkGridSearchCaseSensitive`、`TxtGridSearchCount`、▲▼✕ | `TxtGridSearchKeyword_TextChanged/KeyDown`、`GridSearchOptionChanged`、`BtnGridSearchPrev/Next/Close` | 225-253 |
| GRID 容器 | `ScrollViewer GridScrollViewer` + `StackPanel GridContainer`（内容全部运行期生成） | — | 256-259 |

**模式**：没有 Tab；只有两个可切换状态——**GRID 编辑模式**（`_isGridEditMode`，`JsonToolPage.xaml.cs:67`）与 **GRID 全屏**（`_isGridFullscreen`，66 行）。没有任何「树/表/文本」视图切换。

**GRID 列定义**（XAML 无列，均为运行期生成）：
- 行号列固定 36px（常量 `IndexColumnWidth`，`JsonToolPage.xaml.cs:41`；用于 `tableGrid`，2183 行）。
- 数据列 `GridLength.Auto` 且 `MinWidth=100`（2184-2185）。
- 对象数组列名 = JSON 键并集（`JsonGridParser.cs:242-273`）；简单数组单列，列名 = 数组所在键（`JsonGridParser.cs:192-196`）。
- 表头首列是「···」菜单（导出该表 CSV），顶层表头显示大写但 `Tag` 保存原键名（`JsonToolPage.xaml.cs:2192-2208, 2945-2969`）。

### 3.2 JsonDiffPage（`WpfApp1/Views/JsonDiffPage.xaml`）

页面级：`SizeChanged="Page_SizeChanged"`（6 行）；外层 `ScrollViewer`（104 行）包裹固定最小尺寸的 `ContentLayout`（105 行，Min 580×580）；行高 = 标题 Auto / 编辑器 3\*（Min 260）/ 分隔 10 / 明细 2\*（Min 160）/ 页脚 Auto（106-112）。

| 区域 | 控件/名称 | 事件 | 位置 |
|---|---|---|---|
| 页头 | 标题「JSON内容比对」+ 副标题；右侧「交换左右」「清空」「开始对比」 | `BtnSwap_Click` / `BtnClearAll_Click` / `BtnCompare_Click` | 113-124 |
| 编辑区 | 左 `EditorA`、右 `EditorB`（`controls:JsonDiffEditor`），中间 `GridSplitter` | — | 129-168 |
| 每个编辑器头 | 图标 + 「JSON A（原始数据）」/「JSON B（修改后）」+ 徽标「原始」/「已修改」+「导入」「{} 格式化」按钮 | `EditorHeader_SizeChanged` / `BtnImportA/B_Click` / `BtnBeautifyA/B_Click` | 133-145 / 152-164 |
| 统计卡 | `UniformGrid Columns=4`；`ChkShowAdded`、`ChkShowRemoved`、`ChkShowModified`、`ChkShowTypeChanged`，各含计数 `CountAdded/Removed/Modified/TypeChanged` | `Filter_Changed` | 169-184 |
| 差异导航 | 标题 + `NavCount`；`ListBox DiffNavigation`（自定义 `NavItem`，模板含符号块、路径、`TypeLabel`、`LineLabel`）；`NavEmpty` 空态 | `DiffNavigation_SelectionChanged` | 186-218 |
| 显示选项 | `ChkOnlyDiff` 自定义开关「仅显示差异」，默认 true | `Filter_Changed` | 219-236 |
| 垂直分隔 | `GridSplitter` | — | 239 |
| 差异详情 | `DataGrid DiffDetails`（只读、单行选中、行列虚拟化、`CanUserSortColumns=False`）；`EmptyMessage` 空态 | `DiffDetails_SelectionChanged` | 247-269 |
| 页脚 | `BtnCopyReport`「复制报告」、`BtnExportReport`「导出报告」（初始禁用）、`TxtDiffSummary` | `BtnCopyReport_Click` / `BtnExportReport_Click` | 273-280 |

**差异详情 DataGrid 列**（`JsonDiffPage.xaml:261-267`）：

| 列 | 绑定 | 宽度/样式 |
|---|---|---|
| `#` | `Index` | 40 |
| 字段路径 | `Path` | 2\*，Min 130 |
| 变化类型 | `TypeDisplay`（`Accent` 着色） | 1.2\*，Min 100 |
| 原始值 | `OldDisplay`（`#B84F5C`） | 2\* |
| 修改后值 | `NewDisplay`（`#15A777`） | 2\* |

局部样式：`Card`、`Action`/`PrimaryAction`/`EditorAction`、`Stat`、`NavItem`、`ValueText`（8-102 行）；以及给 `JsonDiffEditor` 覆盖滚动条/系统色的资源字典（9-16 行）。

---

## 4. 核心行为

### 4.1 解析 → 表格化规则（`JsonGridParser.cs`）

入口 `JsonGridParser.Parse`：`JsonDocument.Parse` → 单根 `JsonGridNode`，根路径 `"root"`（119-124 行）。

`ParseElement`（126-177）按 `JsonValueKind` 建节点：

| JSON 形态 | 处理 | 证据 |
|---|---|---|
| Object | `Value="{N 项}"`，每个属性成为 `Children` | 138-142 |
| Array，且**所有元素都是 object** | `IsObjectArray=true` → `BuildObjectArrayTable` 多列表格 | 144-150, 179-187, 242-328 |
| Array，其余（标量/混合/空/数组套数组） | `IsSimpleArray=true` → `BuildSimpleArrayTable` 单列表格；元素为对象/数组时挂 `NestedChildren` | 151-155, 192-237 |
| String / Number / True / False / Null | `Value` = 原值/原始文本；数字用 `GetRawText()` 保精度 | 159-173 |

对象数组表格（242-328）：
- 列名扫描：只扫前 **1,000** 行收集键并集；累计超过 **80** 列即置 `IsTableColumnPreviewTruncated=true` 并停止加列（`MaxTablePreviewRows/Columns`，116-117；249-269）。
- 行：最多 1,000 行；缺列填 `NodeType="Null"、Value=""`（276-327，317-321）。
- 单元格为对象/数组时：`Value=""` + `NestedSummary`（如 `[+] col[3]`、`[+] {2 项}`）+ `NestedChildren`（296-303）。
- 每个 cell 的 `JsonPath` = `root/数组键/下标/列名`，片段做 `~0`/`~1` 转义（289, 330-334）。

简单数组（192-237）：单列（列名 = 数组键），行号从 1 开始（205 行），标量写 `Value`，对象/数组写 `NestedSummary` + `NestedChildren`（213-220）。空数组/空对象没有表格 → 退化为可折叠容器。

### 4.2 渲染（`JsonToolPage.xaml.cs`）

- `RebuildGrid`（1649-1685）：清空 → 超 500,000 字符直接暂停同步（1653-1657）→ 若未抑制自动美化，则先美化并写回编辑器（1665-1672）→ `JsonGridParser.Parse` → 只渲染首个根节点（1674-1677）→ 状态栏「✅ 已同步 / 已自动美化并同步」。
- 根节点特判（1813-1830）：`Key=="root" && IsContainer` 时先平铺渲染子节点，若根本身有表格再追加一节「数据表格」（1891-1892）。
- 折叠对象/表格：懒渲染——首次展开才构建子内容并登记到 `_gridSections` / `_nestedGridSections`（1832-1889；字典 87-88）。
- 叶子节点：两列 `Grid`（键 140px + 值星号），键/值均可点击定位，行宽绑定 `GridScrollViewer.ViewportWidth`（1991-2063）。
- 表格（2151-2385）：外层圆角边框（嵌套表格改为左侧 2px 引导线，2172-2177）；首行 = 「···」+ 表头；行号列；斑马纹 + 悬停整行高亮（2219, 2404-2430）；缺列补 filler 防断纹（2299-2313）；单元格：嵌套→紧凑折叠头（2255-2282），编辑模式→TextBox（2283-2285），否则→只读 TextBlock（2498-2523）。
- 短简单数组以 chips 展示：`CanRenderAsChips` 要求简单数组、非编辑模式、行数 ≤ `MaxChipItems=24`、无嵌套（43, 2091-2100；渲染 2102-2149）。
- 预览限制：列 ≤80，行 ≤1000（编辑模式 ≤300），总单元格 ≤12,000（`GetTablePreviewSize`，2432-2440）；触发时追加提示条「当前表格进入预览模式…」（2450-2476）。
- 表格右上「···」不是菜单，点击直接导出该表 CSV（2192-2198）。
- 全部展开（1928-1970）：循环展开所有折叠节，每 8 个节点让出 UI 线程（`ExpandBatchSize`，117 行），状态栏滚动计数；全部折叠（1972-1987）。
- **表格汇总行不可达**：`summableColumns` 恒为空数组、`hasSummaryRow` 恒 false（2166-2167），导致 2189-2190、2318-2378 的 Σ 汇总 UI 永不执行；配套 `UpdateTableSummary`（2616-2643）、`ColumnHasNumericValues`（2645-2671）无调用点。

### 4.3 编辑（单元格 → 左侧 JSON）

- 进入/退出编辑模式：`BtnToggleGridEdit_Click`（258-264）；大于 500,000 字符弹窗拒绝并提示先改文本（266-276）；进入后顶部显示黄色提示条（2478-2496）。
- 单元格编辑器 `CreateEditableCellTextBox`（2525-2614）：Enter 或失焦提交（2597-2604），Esc 撤销当前单元格并**退出编辑模式**（2605-2610）。
- 提交链路 `TryApplyCellEditToEditor`（2673-2709）：`JsonNode.Parse` 左侧全文 → `CreateJsonNodeForCellInput` 做类型校验/推断 → `TrySetJsonValueByPath` 按路径写值 → `SetEditorText(rootNode.ToJsonString(EditorJsonOptions))` 全文回写 → `BeginInvoke(RefreshGridPreservingState)` 重建 GRID 并恢复展开状态。
- 类型规则（2711-2764）：
  - 原 `Number`：必须能解析为 JSON number，否则提示「要求数值格式」（2719-2726）。
  - 原 `True/False`：必须 `bool.TryParse`（2728-2736）。
  - 原 `Null`：空/null→null；可隐式变成 bool、number 或 string（2738-2759）。
  - 其他（String 等）：一律作为字符串写回（2760-2762），**无法通过编辑改变类型**。
- 副作用：回写使用 `EditorJsonOptions`（2 空格缩进、`UnsafeRelaxedJsonEscaping`，79-83），用户原有排版被统一；`SetEditorText` 把 `CaretIndex` 置 0（392）、清空搜索并滚回顶部；`_isAutoBeautifySuppressed` 重置为 false（385），下一次停顿又会自动美化。
- JSON 路径工具：`ParseJsonPath`/`UnescapeJsonPathSegment`（2849-2869）、`TryGetChildNode`/`TryGetArrayIndex`（2821-2847）、`TrySetJsonValueByPath`（2788-2819）。

### 4.4 搜索与联动

**左侧文本搜索**（`TxtSearchKeyword`）：
- Ctrl+F 智能分流：焦点在 GRID 时开 GRID 搜索，否则开文本搜索（`FindCommand_Executed`，486-492）。Esc 依次关闭 GRID 搜索 / 文本搜索 / 退出编辑模式（494-502）。
- 最少 2 字符才自动搜（`MinAutoSearchKeywordLength`，105；599-605），900ms 防抖（145-150），后台 `Task.Run` 线性 `IndexOf` 扫描（642-644, 718-747），最多 200 个匹配（`MaxJsonHighlights`，107；648-651）。
- 区分大小写开关（706-707, 162-170）；Enter / Shift+Enter / ▲▼ 循环定位（565-584, 788-796）；定位通过 TextBox `Select` 实现并滚动到行（835-858），仅当前匹配有选区，无全文高亮。
- 同时把匹配词高亮到**已渲染**的 GRID 文本块（862-882，不强制展开），关闭搜索时恢复（`ClearGridHighlights`，1018-1025）。

**GRID 搜索**（`TxtGridSearchKeyword`）：
- 900ms 防抖（153-154）；数据级扫描 `CollectGridDataSearchResults`（1200-1276）在后台遍历当前节点/表格行/嵌套子节点，按 `JsonPath` 去重，最多 500 条（`MaxGridSearchMatches`，106），并记录数据是否被预览截断。
- 随后 `RevealGridSearchPathsAsync` 按路径**批量展开**命中祖先节，最多 50 个（`MaxGridAutoExpand`，108；1278-1337），每批 8 个让出 UI。
- 再在已渲染可见 TextBlock 中收集匹配（1349-1371）→ 高亮浅紫，当前项深紫白字并 `BringIntoView`（1407-1424）；计数会提示「另有 N 个未渲染匹配」（1436-1456）。
- 有匹配且文档 ≤800,000 字符时，同时把关键词高亮/定位到左侧 JSON（1192-1195, 1484-1490）。
- 局限：超出自动展开上限、或命中位于未展开/未渲染节点时，只有「未渲染匹配」计数，无法逐条跳转。

**GRID → 左侧定位**：点击键/值/chip（2007-2011、2038-2042、2139-2143、2515-2519）→ `OnGridValueClicked`（1494-1506）→ `TrySelectEditorPath`（1508-1532）用 `Utf8JsonReader` 按路径找到 token 的字节区间，再换算成字符下标选中（1514-1525）；点键时选中属性名（`selectPropertyName`，1568-1573）。异常/找不到时状态栏提示「⚠️ 未找到」。

### 4.5 排序

**无排序能力**。JSON 工具页没有任何 `Sort`/`OrderBy` 调用；表头点击固定为导出 CSV（`JsonToolPage.xaml.cs:2194`），不是排序。JsonDiff 明细 DataGrid 也显式 `CanUserSortColumns="False"`（`JsonDiffPage.xaml:248`）。

### 4.6 复制 / 导入 / 导出

- **复制**：JSON 工具页无复制按钮/命令；文件里的 Win32 剪贴板实现 `NativeCopy`（2977-3008）**无任何调用点**（全仓 grep 仅定义 1 处）。JsonDiff 用 `Clipboard.SetText` 复制报告（`JsonDiffPage.xaml.cs:475`）。
- **导入 JSON**：页头按钮（`JsonToolPage.xaml:101-102`）→ `OpenFileDialog` → `File.ReadAllText` → 去 UTF-8 BOM（3084-3085）→ 自动美化（3062）→ 全量重建 GRID；失败弹窗含行/字节位置（3067-3080）。
- **导出 JSON**：直接把左侧编辑器文本以 UTF-8 写盘，**不带 BOM**（3200-3211）。
- **导出 CSV（整篇）**：`JsonToolService.JsonToCsv`（3213-3229）→ `ParseToDataTable`（`JsonToolService.cs:91-174`）→ CsvHelper 写出；数组→每元素一行，单对象→「键/值/类型」三列；UTF-8 **带 BOM**（3223）。
- **按表格导出 CSV**：表头「···」（2192-2198）→ `ExportNodeToCsv`（2895-2933）：只导出当前已加载预览的行列（大 JSON 会先二次确认，2900-2909），手写转义（2935-2941），UTF-8 BOM（3229）。注意它导出的单元格值与整篇 CSV 的 DataTable 规则不是同一套。

### 4.7 主题

- 页面背景使用动态资源 `PageBackgroundAltBrush`（`JsonToolPage.xaml:5`、`JsonDiffPage.xaml:5`），Light/Dark 字典里定义于 `Themes/LightTheme.xaml:25`、`DarkTheme.xaml:25`。
- 其余颜色几乎全部硬编码：JSON 工具页的静态画刷 `BorderColor/HeaderBg/.../EditorBorderBrush`（`JsonToolPage.xaml.cs:26-56`），编辑器 `#1E293B`、面板 `White`、工具栏 `#F8FAFC`（`JsonToolPage.xaml:119,125,183,196,202`）；JsonDiff 页面整体浅色硬编码（`JsonDiffPage.xaml:11-16,118,253`，代码中 `Br()` 硬编码色 `JsonDiffPage.xaml.cs:562-591`）。
- `ThemeManager.SwitchTheme` 存在（`ThemeManager.cs:18-44`），但**无任何调用点**，`SettingsPage` 也无主题入口；`页面功能映射.md:153` 已承认「系统设置当前未提供主题切换入口」。结论：JSON 两页只有页面底色会跟随主题，其余不会。

### 4.8 语法高亮（两套独立实现）

- **JsonToolPage**：`JsonSyntaxLayer` 覆盖在 `Foreground="Transparent"` 的 TextBox 上，光标/选区/输入法/滚动仍由原生 TextBox 负责（`JsonToolPage.xaml:174-186`；设计说明 `JsonSyntaxLayer.cs:9-12`）。
  - 刷新策略：`TextChanged` → 全文重扫生成 token（89, 153-274）；只绘制可见行并缓存 256 行（297-340, 404-410）；长度 >800,000 退化为原生纯色（25, 159, 294）。
  - 输入法：组字期间恢复原生前景色，提交/失焦复位（93-151, 286-292）。
  - token 颜色：键 `#7DD3FC`、字符串 `#86EFAC`、数字 `#FDBA74`、bool `#C4B5FD`、null `#94A3B8`、标点 `#64748B`（27-34）。
- **JsonDiffPage**：`JsonDiffEditor` = `Grid { 透明 TextBox + SyntaxLayer }`（`JsonDiffEditor.cs:19-60`）；正则分词（87-89）；自绘行号、差异行底色（0.14 透明度）+ 行首符号、当前行蓝色描边（122-192）；`GoToLine` 按**逻辑行**定位（软换行不误判，69-80, 122-130）；`SetMarkers` 传入「行号→颜色/符号」（62-67）。

### 4.9 错误处理与阈值

- JSON 工具页：解析失败 → 状态栏 + MessageBox 显示「第 N 行，第 M 个字符」，并用 `_lastJsonErrorSignature` 去重避免每次自动同步都弹窗（`ShowJsonFormatError` 3184-3198；调用点 464-468、1680-1684、3020-3040、3067-3071）。
- 大文档降级：>500k 暂停自动同步（109, 423-428, 1653-1657）、>500k 拒绝 GRID 编辑（266-276）、>800k 跳过左侧联动高亮（1192-1195）与语法着色（`JsonSyntaxLayer.cs:25`）。
- 全局兜底：`App` 注册 UI 线程 / 非 UI 线程 / 未观察 Task 异常并弹窗（`App.xaml.cs:12-46`）。
- 阈值集中在 `JsonToolPage.xaml.cs:104-117`：自动同步 500k、联动高亮 800k、编辑器匹配 200、GRID 匹配 500、自动展开 50、渲染行 1000、可编辑行 300、列 80、单元格 12000、chips 24、搜索最短 2 字符、展开批 8、两个防抖 600/900ms。

---

## 5. JsonDiff 功能现状

**流程**：输入两段 JSON（粘贴或导入）→「开始对比」→ 校验并**自动美化两侧文本**（124-127）→ 递归比较 → 映射行号 → 渲染统计/导航/明细 + 双侧行标记。

**算法**（`JsonDiffPage.xaml.cs:214-376`）：
- 一侧为 null（该侧整体为空）时，另一侧全部按新增/删除展开（216-226, 334-361）。
- 类型不同（`ValueKind` 不同，True/False 视为同类）→ `TypeChanged`（232-245, 276）。
- Object：键集合 `Except` 判删除/新增，`Intersect` 递归；`HashSet` 导致新增/删除顺序不稳定（278-305）。
- Array：按**下标**逐一比较，长度差部分整体新增/删除（307-331）；无 LCS、无按主键对齐，插入一项会导致后续全部标红。
- 基本类型：字符串比较格式化后的显示值（含引号），不同→`Modified`，相同→`Unchanged`（257-272）。
- `Unchanged` 只记录标量叶子与空容器（271, 283, 313），非空对象/数组本身不记录。

**行号映射**：`FindPathLines` 用 `Utf8JsonReader.TokenStartIndex`（字节）对 "已美化文本" 的字节行首二分，得到每个 JSONPath 的行号（169-206），避免重复键/转义导致的文本搜索错位（设计说明 `docs/程序说明.md:221`）。

**UI 行为**：
- `RenderDiffResults`（380-428）：按 4 个统计卡过滤；「仅显示差异」关闭时把 `_unchanged` 追加进明细；导航只显示差异项；计数卡显示**全量**计数（402-405）而 `NavCount` 显示过滤后数量（406）；空态文案区分「未对比/完全相同/筛选无结果」（407-411）。
- 标记：把过滤后条目的行号 → 颜色/符号写入两个编辑器（430-439），同一行多个差异只保留第一个（`TryAdd`，436）。
- 选中联动：导航 ↔ 明细 ↔ 两侧 `GoToLine`，带 `_syncingSelection` 防循环（441-463）。
- 报告：纯文本，含时间、总数、四类计数、逐条路径/旧值/新值（504-559）；复制（`Clipboard.SetText`，470-482）、导出 `.txt`（484-502）；报告遍历的是全量 `_allDiffs`，不受筛选影响（523）。
- 输入框任何改动即清空结果并提示「内容已修改，请重新对比」（52-61）；交换左右后若已对比会自动重比（103-108）。

**未实现/边界**：
- 无数组对齐/移动检测、无忽略路径/字段、无数值容差、无大小写/空白开关、无三方对比、无合并/应用差异。
- 无差异结果搜索/分页；无大文档上限或虚拟化策略（`_allDiffs` 全量驻留内存）。
- 明细 DataGrid 行列虚拟化开启（`JsonDiffPage.xaml:251`），但左侧导航 ListBox 与差异对象不虚拟化。
- 布局用外层 ScrollViewer + `Page_SizeChanged` 强制设置 `ContentLayout` 的宽高（`JsonDiffPage.xaml.cs:32-40`），属于适配大屏的补丁式布局。
- 编辑器头在窄宽度时通过 `EditorHeader_SizeChanged` 动态换行（42-50）。

---

## 6. 扩展点（在哪里加新功能最容易）

| 想做的事 | 推荐改动位置 | 难度/风险 |
|---|---|---|
| 新增一个 JSON 处理命令（转义/反转义、键排序、JSON↔YAML、JSONPath 提取 UI 化） | `JsonToolService` 加纯静态方法（现成模式 `Beautify/Minify/Validate`，`JsonToolService.cs:37-83`）；按钮加到左工具栏 `JsonToolPage.xaml:130-139`；handler 仿 `BtnBeautify_Click`（3012-3049） | 低（服务可单测） |
| 新增「复制」能力（整篇/表格/单元格） | 页头加按钮（`JsonToolPage.xaml:100-107`）；复用已存在的 `NativeCopy`（2992）或 `Clipboard.SetText`；表格按钮加在 `RenderTable` 表头（2200-2209） | 低 |
| 增加列排序、列宽拖拽、行过滤 | 表头生成 `CreateHeaderCell`（2945-2970）/ 表体 `RenderTable`（2151-2385）；排序数据源在 `JsonGridNode.TableRows`，不需要动解析器 | 中（自绘 UI，无 DataGrid 现成能力） |
| 改表格化语义（列上限、数组对齐、类型推断、混合数组策略） | `JsonGridParser`：`ParseElement`(126-177)、`BuildObjectArrayTable`(242-328)、`BuildSimpleArrayTable`(192-237) | 低-中（纯静态、可直接加单测） |
| 改编辑回写（局部补丁而不是全文重写、编辑后保持光标/滚动、支持改类型） | `CreateEditableCellTextBox`(2525-2614)、`TryApplyCellEditToEditor`(2673-2709)、`CreateJsonNodeForCellInput`(2711-2764)、`SetEditorText`(383-403) | 高（牵动格式化、光标、搜索、自动美化） |
| 增强搜索（正则、全量高亮、结果列表、搜索历史） | 文本侧 `FindEditorMatchOffsets`(718-747)/`PerformSearchAsync`(620-676)；GRID 侧 `CollectGridDataSearchResults`(1200-1276)/`CollectGridSearchMatches`(1349-1371)；UI 在 `JsonToolPage.xaml:144-172,225-253` | 中（注意大文件限流） |
| 文件格式扩展（Excel/TSV/剪贴板导入、自定义导出编码） | 页头按钮区（100-107）+ 导入导出 handler（3053-3229）；CSV 可复用 `ExportService`（`Services/ExportService.cs:7+`） | 低-中 |
| Diff 增加「按 key 对齐数组 / 忽略路径 / 只看某路径」 | `CompareArrays`(307-331)、`CompareElements`(214-274)；选项 UI 放统计卡/页脚（`JsonDiffPage.xaml:169-184,273-281`）；`DiffEntry`(565-600) 加字段 | 中-高（算法+UI 都要动） |
| 新增一个 JSON 子页面/工具入口 | 侧栏 `MainWindow.xaml:63-71` + 路由 `MainWindow.xaml.cs:39-54`；首页卡片 `HomePage.xaml:235-287` + `HomePage.xaml.cs:41-51` | 低 |
| 主题化（Dark 真正生效） | 用 `DynamicResource` 替换 `JsonToolPage.xaml.cs:26-56` 静态画刷与 XAML 色值；接 `ThemeManager.SwitchTheme`(ThemeManager.cs:18) 到 `SettingsPage` | 中（改动面广） |
| 抽取可测试核心、给 3233 行 code-behind 减负 | 先把 `JsonGridParser`/`JsonToolService` 补单测；再把 GRID 构建（1813-2891）抽成 `JsonGridRenderer`，搜索（620-1506）抽成控制器 | 中-高（建议优先，见 `docs/程序说明.md:531`） |

---

## 7. 已知问题 / 技术债

### 7.1 死代码与不可达分支（可直接清理）

| 项 | 证据 |
|---|---|
| Win32 剪贴板 `NativeCopy` 及 7 个 P/Invoke 声明，无调用 | `JsonToolPage.xaml.cs:2977-3008` |
| `PerformSearch()`（同步版搜索）无调用，实际用 `PerformSearchAsync` | `JsonToolPage.xaml.cs:678-704` |
| `AddLabel` 无调用 | `JsonToolPage.xaml.cs:2065-2075` |
| 汇总行整段不可达（`summableColumns` 空、`hasSummaryRow=false`） | `JsonToolPage.xaml.cs:2166-2167, 2189-2190, 2318-2378` |
| `UpdateTableSummary`、`ColumnHasNumericValues` 无调用 | `JsonToolPage.xaml.cs:2616-2671` |
| `ExpandMatchingGridSections`、`NodeContainsKeyword` 无调用 | `JsonToolPage.xaml.cs:925-952, 884-916` |
| `HighlightGridCells`/`HighlightInElement`/`ClearCellHighlights`/`ClearBorderHighlight` 无外部调用（仅彼此递归） | `JsonToolPage.xaml.cs:986-1047` |
| `_lastHighlightedMatchIndex` 只写不读 | `JsonToolPage.xaml.cs:61, 633, 785, 805, 812` |
| `_allGridValueTextBlocks` 只添加、从不读取（占位集合，未参与任何逻辑） | `JsonToolPage.xaml.cs:102, 1798, 2012, 2043, 2125, 2208, 2521` |
| XAML `GridTreeItemStyle` 定义后无任何 TreeView 使用 | `JsonToolPage.xaml:22-29` |
| `JsonToolService` 的 `ParseToTree`/`DataTableToJson`/`ExtractByPath` UI 未用 | `JsonToolService.cs:220-262, 179-213, 269-308`（`docs/程序说明.md:388,519` 仅承认 `ParseToTree`/`ExtractByPath` 无调用，`DataTableToJson` 未提及） |

### 7.2 行为缺陷与风险

| 问题 | 说明与证据 |
|---|---|
| 转义字符下 token 选区长度偏差 | 属性名/字符串长度用 `ValueSpan.Length + 2` 估算（`JsonToolPage.xaml.cs:1556-1557, 1632`），键名含 `\uXXXX`/`\"` 等转义时原始文本更长，点击定位的选区可能偏短 |
| GRID 编辑会重排全文并丢失光标/滚动 | 全文 `ToJsonString` 2 空格回写（2705）、`SetEditorText` 把光标置 0（392），用户的缩进风格与浏览位置被重置 |
| 自动美化过于主动 | 每次停顿 600ms 后，只要有新输入就把整篇重新格式化写回（143, 1665-1672）；大文档即便暂停同步，文本仍可能被改写 |
| 网格编辑类型受限/隐式改型 | 字符串无法变数字/布尔（2760-2762）；Null 可被静默改成 bool/number（2738-2759）；数字保持原文，但编辑后整篇序列化可能改变科学计数法等写法 |
| 预览截断是静默的 | 1000 行 / 80 列 / 300 行编辑上限只在表尾提示（2450-2476）；「导出 JSON」不受影响，但整篇 CSV 与表格 CSV 均可能只覆盖预览数据（2895-2909） |
| GRID 搜索无法逐条定位全部命中 | 自动展开上限 50、命中上限 500，未渲染命中只给数量（1307, 1436-1456） |
| 无排序/无过滤/无复制 | 见 §4.5、§4.6；相比 CSV 对比页的筛选与导出能力，JSON 工具页明显偏弱 |
| 两套 CSV 规则不一致 | 整篇 CSV 走 `ParseToDataTable`（根对象 → 键/值/类型三列，`JsonToolService.cs:155-171`）；表格 CSV 走 `ExportNodeToCsv`（`JsonToolPage.xaml.cs:2895-2933`） |
| 编码策略不一致 | 导出 JSON 无 BOM（3207），导出 CSV 有 BOM（3223, 3229） |
| 大文件降级不易察觉 | 超 500k 只改状态文字（423-428），用户可能以为已同步 |
| 根节点只渲染第一个 | `RenderNode(_currentNodes[0])`（1677）；当前 `Parse` 恒返回单根，但该约定缺少防护 |
| 错误弹窗路径 | 自动同步失败会弹 MessageBox（1680-1684），对持续编辑中的用户是打断式提示（虽有签名去重） |
| Diff 数组下标比较 | 插入/删除会让后续项全部变成修改（`JsonDiffPage.xaml.cs:307-331`），噪声大 |
| Diff 新增/删除顺序不稳定 | `HashSet.Except` 枚举顺序（280-297），影响 `Index` 与报告顺序 |
| Diff 比较会改写输入 | 开始对比自动美化两侧文本（124-127），用户输入被替换 |
| Diff 统计卡与导航计数口径不同 | 卡片是全量（402-405），导航是过滤后（406） |
| Diff 同一行只显示一个标记 | `markers.TryAdd`（436）；一行多个差异时仅首个符号 |
| Diff 无结果搜索/分页/大文件保护 | `_allDiffs` 全量 List（18），无上限；导航 ListBox 非虚拟化 |

### 7.3 性能与可维护性

- `JsonToolPage.xaml.cs` 3233 行，UI 构建、事件、业务、导出混在一起（Grid 构建 1813-2891、搜索 620-1506、编辑 2515-2881），`docs/程序说明.md:521` 也将其列为「UI 层过重」。
- `RebuildGrid` 每次全文解析 + 完全清空重建（1651, 1790-1801）；切换编辑模式/全屏都会触发重建（280, 291, 296-301）。
- `JsonSyntaxLayer` 每次 `TextChanged` 全文重新分词（89, 153-274），仅依靠 800k 上限兜底，没有防抖/增量。
- 「全部展开」在深层/宽表 JSON 上可能构建数万控件（1928-1970），只做了批处理让出 UI，没有总量上限。
- Diff 无 diff 数量上限，超大 JSON 可能长时间占用 UI 线程（比较在 UI 线程同步执行，`BtnCompare_Click` 110-144）。
- 扩展性：`JsonGridNode` 同时承担数据模型 + 展开/高亮状态 + 表格预览元数据（`JsonGridParser.cs:8-77`），UI 状态与数据耦合。

### 7.4 主题与视觉一致性

- 页面内大量硬编码色值（`JsonToolPage.xaml.cs:26-56`；`JsonToolPage.xaml:96-98,119-139,183`；`JsonDiffPage.xaml:11-16,116-118,253`；`JsonDiffPage.xaml.cs:562-591`），与 `Themes/LightTheme.xaml`、`DarkTheme.xaml` 的动态资源体系并存但不统一。
- `ThemeManager` 未接线、设置页无入口（`ThemeManager.cs:18`；`页面功能映射.md:153`），因此 JSON 页在 Dark 主题下只有页面背景变深，面板/表格/编辑器仍是浅色或固定深色。

### 7.5 文档漂移

- `页面功能映射.md:212` 声称 JsonToolPage 使用 `ColHeader`、`CellBorder`、`RowNumBorder` 样式，实际 XAML 只有 `GridTreeItemStyle`（未用）与 `CompactSearchTextBox`（`JsonToolPage.xaml:20-81`）。
- `docs/程序说明.md:210` 称左侧编辑器有「行号」，实际只有语法着色，无行号栏（`JsonToolPage.xaml:175-187`）。
- 行数口径不一致：任务 2793 / 实际 3233 / `程序说明.md:521` 3175。
- `程序说明.md:519` 的死代码清单未覆盖本页的 `NativeCopy`、汇总行、搜索旧实现等（见 §7.1）。

### 7.6 测试缺口

- `tests/` 下仅有 `DataImportPerformance`（带 UI 的回归脚本，见 `docs/程序说明.md:497`），**没有任何 JSON 解析/表格化/编辑回写/Diff 的测试**。
- `JsonGridParser`、`JsonToolService` 均为静态纯函数式入口，补单测成本低；Diff 算法也可脱离 UI 测试。建议优先覆盖：对象数组列并集与截断、简单数组/混合数组、JSON 路径转义、类型回写、数组下标 Diff、行号映射。

---

## 8. 关键常量与阈值速查

| 位置 | 值 | 含义 |
|---|---|---|
| `JsonToolPage.xaml.cs:105` | 2 字符 | 文本搜索最短自动触发长度 |
| `JsonToolPage.xaml.cs:106` | 500 | GRID 搜索命中上限 |
| `JsonToolPage.xaml.cs:107` | 200 | 左侧文本匹配/高亮上限 |
| `JsonToolPage.xaml.cs:108` | 50 | GRID 搜索自动展开节点上限 |
| `JsonToolPage.xaml.cs:109` | 500,000 | 暂停自动同步/禁止 GRID 编辑的字符数 |
| `JsonToolPage.xaml.cs:110` | 800,000 | 左侧联动高亮最大文档 |
| `JsonToolPage.xaml.cs:112-115` | 1000 / 300 / 80 / 12,000 | 渲染行 / 可编辑行 / 列 / 单元格上限 |
| `JsonToolPage.xaml.cs:117` | 8 | 批量展开/搜索让出 UI 的步长 |
| `JsonToolPage.xaml.cs:143,145,153` | 600 / 900 / 900 ms | 自动同步 / 文本搜索 / GRID 搜索防抖 |
| `JsonToolPage.xaml.cs:43` | 24 | 简单数组 chips 上限 |
| `JsonGridParser.cs:116-117` | 1,000 行 / 80 列 | 表格预览上限 |
| `JsonSyntaxLayer.cs:25` | 800,000 | 语法着色上限 |
| `JsonDiffPage.xaml.cs:18` | 无上限 | Diff 结果全量驻留内存 |

---

## 附：本次分析读取的文件清单

- `WpfApp1/Views/JsonToolPage.xaml`、`JsonToolPage.xaml.cs`（全文分段通读）
- `WpfApp1/Views/JsonDiffPage.xaml`、`JsonDiffPage.xaml.cs`
- `WpfApp1/Services/JsonGridParser.cs`、`JsonToolService.cs`
- `WpfApp1/Controls/JsonSyntaxLayer.cs`、`JsonDiffEditor.cs`、`GridToggleHeader.cs`
- `WpfApp1/MainWindow.xaml`、`MainWindow.xaml.cs`、`Views/HomePage.xaml`、`HomePage.xaml.cs`
- `WpfApp1/Themes/{LightTheme,DarkTheme,ButtonStyles,InputStyles,ThemeManager}.xaml/.cs`
- `WpfApp1/Services/ToastService.cs`、`WpfApp1/App.xaml(.cs)`、`WpfApp1/WpfApp1.csproj`
- `WpfApp1/页面功能映射.md`、`docs/程序说明.md` 相关章节、`tests/` 目录
