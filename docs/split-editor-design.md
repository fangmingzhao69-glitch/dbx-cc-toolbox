# 拆分编辑器（Split Editor）设计

> 别名：分栏编辑窗口、双栏编辑视图。版本：0.2.16。

## 1. 目标与范围

在「辅助工具」里增加一个**左右并排的双栏文本编辑器**：两个编辑区互不遮挡，可以分别在
两侧打开、编辑、保存不同的文本，也可以打开「同步滚动」对照阅读，或打开「镜像编辑」
把两侧当成同一份文档实时同步。

- **要做**：双栏布局、可拖动的分隔条、逐栏行号与光标位置、自动换行、同步滚动、镜像编辑、
  打开/保存文本文件、拖入文件、交换左右、载入示例、清空、会话自动恢复。
- **不做**：不做 diff（已有 JSON 内容比对 / CSV 内容比对），不做语法高亮，不引入新侧车、
  新权限、第三方依赖或运行时网络请求。
- 纯前端模块，必须同时能在 DBX 沙箱（严格 CSP）与本地预览中运行。

## 2. 按现有项目结构落位

| 关注点 | 现有约定 | 本模块的做法 |
|---|---|---|
| 工具注册 | `ui/js/registry.js` 静态 import + `toolGroups` 清单 | `spliteditor` 加在「辅助工具」组，`mount: mountSplitEditor` |
| 模块契约 | `export default function mount(ctx, panel)` 返回 `{ show, hide, dispose }` | 同一契约；`hide` 时落盘，`dispose` 时移除监听/观察器并 `await preferences.flush()` |
| 搜索 | 工具搜索只匹配「标题 + id + 分组」 | 注册表新增可选 `keywords` 字段；搜索同时匹配它，本模块写入三个别名 |
| 样式 | 全局 CSS 变量（`--bg` / `--surface` / `--border` / `--accent` / `--muted`） | `ui/tools/spliteditor/style.css` 只用变量，跟随明暗主题；不改全局布局 |
| 偏好存储 | `ctx.preferences.read/write`（DBX host.storage，本地预览为 localStorage） | 只用一个键 `cc-toolbox-spliteditor`，读失败/写失败都降级提示，不阻断编辑 |
| 保存文件 | `ctx.saveFile(name, contentType, bytes)` | 每栏各自「保存」，沿用宿主保存对话框；不申请新的文件权限 |
| 主题 | `<html data-theme>` 切换，无需 JS 监听 | 全部颜色来自 CSS 变量，无监听 |
| 测试 | 顶层 `test-*.mjs`；纯函数 Node 直测，浏览器用 puppeteer-core + Edge | 新增 `test-split-editor-core.mjs` 与 `test-split-editor.mjs`；纯函数进 `npm test` |

文件划分：

```
ui/tools/spliteditor/
  core.js        纯函数（比例、行列、换行行号、光标映射、滚动映射、会话校验、文件名）
  template.js    静态 HTML 模板
  index.js       mount：事件、状态、持久化、文件读写、生命周期
  style.css      仅 .se-* 作用域的样式
```

## 3. 界面布局

```
┌ 拆分编辑器   Split Editor · 分栏编辑窗口 · 双栏编辑视图        [状态提示] ┐
│ [交换左右] [同步滚动] [自动换行] [镜像编辑]     [已自动保存] [重置分栏] [示例] [清空两侧] │
├───────────────────────────────┬──┬───────────────────────────────────────┤
│ 左  [未命名-左.txt         ] ● │  │ 右  [未命名-右.txt         ] ●         │
│  1 │ 左侧文本                 │拖│  1 │ 右侧文本                            │
│  2 │ …                        │动│  2 │ …                                   │
│ 行 1，列 1 · 1 行 · 0 字符  [打开][保存] │ 行 1，列 1 · 1 行 · 0 字符 [打开][保存] │
└───────────────────────────────┴──┴───────────────────────────────────────┘
```

- 布局：`grid-template-columns: minmax(0, var(--se-left, 50%)) 8px minmax(0, 1fr)`，
  分隔条占 8px；左右最小各 20%，最大各 80%（`clampRatio`），默认 50 / 50。
- 每栏：`header`（栏标 + 可编辑文件名 + 未保存标记）→ 行号槽 + `textarea` → `footer`
  （行列、行数/字符数、打开、保存）。
- 分隔条：`role="separator"`、`aria-orientation="vertical"`、`aria-valuemin/max/now`，
  `tabindex="0"`；鼠标拖动实时改比例；←/→ 每次 ±2%，Shift ±10%，Home/End 到 20/80；
  双击恢复 50 / 50。拖动时 `body.se-resizing` 统一光标与禁选。
- 工具栏沿用 `.tool-actions` 的外观，开关类按钮用 `aria-pressed` 表达状态。
- 窄窗口不改为上下堆叠：本工具的定义就是左右并排；仅收紧间距、隐藏别名副标题。

## 4. 交互规格

### 4.1 编辑与行号

- 左右 `textarea` 各自独立，输入只影响自己；`spellcheck=false`，Tab 仍走浏览器默认焦点行为
  （不劫持键盘）。
- 行号槽与 textarea 共用等宽字体、字号与行高；textarea 滚动时同步 `gutter.scrollTop`。
- 自动换行（默认开）：`white-space: pre-wrap`；开启时用 canvas 按实际字体测量每行宽度，
  `ceil(宽度 / 可用宽度)` 得到软换行数，为折行补空行号（`gutterRows`）。关闭换行时一行一号。
  窗口/分栏宽度变化用 `ResizeObserver` 重算；隐藏状态下不计算，切回 `show()` 时补算。
- 每栏页脚实时显示 `第 L 行，第 C 列 · 已选 N 字符`、`N 行 · M 字符`；`selectionchange`
  也会刷新光标位置。
- 「未保存」= `text !== saved`（`saved` 是上次打开/保存时的文本）；提示点仅自己变化。

### 4.2 同步滚动（默认开）

- 任一侧 `scroll` 时按「可滚动范围的比例」设置对侧 `scrollTop` 与 `scrollLeft`：
  `mapScroll(offset, sourceMax, targetMax)`；无滚动余量时映射为 0。
- 用 `programmaticScroll[side]` 标记对侧程序化滚动，忽略它触发的那一次 scroll 事件，
  避免两侧互相触发；标记与实测位置不符时视为用户滚动并清除。
- 关闭同步后只同步自己的行号槽，不再驱动对侧。

### 4.3 镜像编辑（默认关）

- 打开时若两侧文本完全相同：直接开启；此后任一侧 `input` 把全文写入另一侧，并用
  `mapOffset(oldText, newText, offset)`（公共前缀/后缀的变更区间映射）保持另一侧的光标/选区
  相对位置，不抢焦点。
- 两侧内容不同：不清空、不覆盖；在工具栏下方显示一行提示，由用户点「以左侧为准」或
  「以右侧为准」后，把所选一侧的文本复制到另一侧再开启；点「取消」保持关闭。
- 打开文件、载入示例、清空、交换等程序化改文也会遵守镜像（示例两侧内容不同，载入时
  自动关闭镜像）。镜像只关联**文本**，两侧文件名保持各自独立。

### 4.4 文件与文档操作

- 每栏「打开…」触发隐藏 `input[type=file]`；读入 `file.text()`，换行统一为 `\n`，
  `saved = text`（视为未修改），文件名取 `file.name`；超过 64 MiB 拒绝并提示。
- 每栏「保存」：用 `safeFileName` 清洗非法字符（空名回退默认名，无扩展名补 `.txt`），
  调 `ctx.saveFile(name, "text/plain;charset=utf-8", text)`；返回 `true` 才把提交前的文本
  记为 `saved`，点取消保持未保存；写入失败在状态提示里显示原因。`Ctrl/⌘+S` 保存当前焦点栏。
- 拖放：文本文件拖到某一栏即载入该栏（dragover 高亮，离开/放下清除）。
- 「交换左右」：交换两侧文档对象（文件名、文本、saved 基线），刷新两侧；不清空内容。
- 「重置分栏」：比例回 50；双击分隔条同效。
- 「示例」：载入两份写好的中文示例（名称 + 文本），并把 `saved` 设为文本；「清空两侧」
  清空文本与 saved 基线、保留文件名。两者都算显式操作，不弹 `confirm`（沙箱 iframe 会拦截）。

## 5. 状态与持久化

```js
state = {
  docs: { left: { name, text, saved }, right: { name, text, saved } },
  ratio: 50, wrap: true, sync: true, mirror: false
}
```

存储键 `cc-toolbox-spliteditor`（经 `ctx.preferences`）：

```json
{ "version": 1, "ratio": 50, "wrap": true, "sync": true, "mirror": false,
  "left": {"name":"...","text":"...","saved":"..."},
  "right": {"name":"...","text":"...","saved":"..."} }
```

- 启动时 `preferences.read` 异步恢复；用 `touched` 标记防止恢复结果覆盖用户已经开始的输入；
  拿到的数据先过 `sanitizeSession`：非法结构返回 null，逐字段给默认值，`text/saved` 统一换行，
  比例 clamp 到 20–80，`mirror` 仅在两侧文本相等时为 true。
- 输入/选项变化 400ms 防抖写入；`hide()`、`dispose()` 立即写。`dispose()` 返回
  `preferences.flush()`，由壳层的 `close()` 等待，页面关闭不丢最后一段输入。
- 一次会话 JSON 超过 8,000,000 字符时跳过自动保存并在提示栏说明，请用「保存」导出；
  写入抛错（配额等）时提示「自动保存失败」，不阻塞继续编辑。
- 不修改全局 `cc-toolbox-*` 偏好键（theme/wrap/split/tool/zoom/batch）；全部状态留在自己的键里。

## 6. 边界与实现约束

- DBX 沙箱：不 `eval`、不 `new Function`、不 Worker、不发网络请求；只操作自己的 DOM。
- 所有事件监听进一个 `AbortController`（窗口级拖动/`selectionchange` 也在列）；`dispose` 里
  `abort()` + `ResizeObserver.disconnect()` + 取消未执行 `requestAnimationFrame`。
- `textarea.value` 永远使用 LF（读文件先 `normalizeText`）；统计/行列都按 LF 计算。
- 大文本：`textStats` 用单次扫描，不 `split` 整个数组；行号测量每次 rAF 最多重算一栏。
- 不使用 `confirm()`；纯 DOM API，无第三方库。

## 7. 验证

1. `test-split-editor-core.mjs`：`clampRatio` / `normalizeText` / `textStats` / `lineColumnAt` /
   `gutterRows` / `mapOffset` / `mapScroll` / `safeFileName` / `sanitizeSession` 的边界用例。
2. `test-split-editor.mjs`（puppeteer + Edge，本地静态服务）：别名搜索、双栏几何（左右并排）、
   独立输入、行号/统计、分隔条拖动 + 键盘 + 双击、换行切换、同步滚动开/关、交换、示例/清空、
   镜像编辑（相同内容直接开、不同内容的确认分支）、文件载入、保存下载、刷新后会话与选项恢复、
   无 console error。
3. 回归：`npm test`、`npm run test:ui`、`npm run test:route-b`（严格 CSP 沙箱）。
4. 发布后：catalog 的 latestVersion / source / releaseNotes / artifact.sha256 与线上安装包
   SHA-256 一致。

## 8. 验收标准

- 侧边栏「辅助工具」出现「拆分编辑器」；搜索 `Split Editor`、`分栏编辑窗口`、`双栏编辑视图`
  都能找到它。
- 默认 50 / 50 左右并排；拖动分隔条或在分隔条上按 ←/→ 能改宽度，双击恢复。
- 两侧可各自输入、打开、保存；互不影响（镜像关闭时）。
- 同步滚动 / 自动换行 / 镜像编辑 / 交换左右 / 示例 / 清空两侧 按上述语义工作。
- 刷新页面或重新打开插件后，文本、文件名、比例与开关恢复；关闭前最后一段输入不丢。
- 新模块不引入侧车、权限或构建依赖，现有测试全部通过，明暗主题下可读。

