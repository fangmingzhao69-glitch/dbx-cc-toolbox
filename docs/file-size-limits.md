# 各工具文件大小限制（0.2.18 检查）

本次只调整了 **CSV 文件预览** 的上限（64 MiB → 256 MiB，并改为索引式按需解析）。
其他工具的既有上限保持不变，汇总如下，便于判断是否需要后续调整。

| 工具 | 文件 / 文本大小上限 | 说明 |
|---|---|---|
| CSV 文件预览 | **256 MiB** | `ui/tools/csvviewer/index.js` 的 `PREVIEW_MAX_BYTES`；`indexCsv` 只存每条记录的起止位置，`row(i)` 按需解析。 |
| CSV 内容比对 | 64 MiB / 文件 | 与预览共用 `readCsvFile`，默认上限仍为 64 MiB；两侧都要完整解析 + 比对。 |
| 临时数据建表 | CSV / TSV / JSON 64 MiB；Excel 64 MiB | `readCsvFile` 默认上限 + `ui/tools/import/index.js` 的 Excel 分支。 |
| JSON 数据解析 | 文本 20 MiB | `MAX_TEXT = 20 MiB`；另有节点 500000、嵌套 256 层、单值大小等解析保护。 |
| JSON 内容比对 | 20 MiB / 文件 | 复用 `MAX_TEXT`；结果条数、文本差异行数另有展示上限。 |
| JSON 网格编辑 | 10 MiB | 内置工作台 `File exceeds 10 MiB` / `JSON 文本超过 10 MiB`。 |
| XML 数据解析 | 2 Mi 字符；文件约 8 MiB | `MAX_XML_CHARS = 2 * 1024 * 1024`，`MAX_XML_FILE_BYTES = 4 * MAX_XML_CHARS + 4`。 |
| 数据格式转换（Data Converter） | 表格 / CSV 编辑 20 MiB；文本 / JSON 导入 16 MiB | 另有限制：CSV 编辑 100000 行，DataSQL 超过 2M 字符截断，JSON 页面有 1 MB / 4 MB 的分段预览阈值。 |
| 票据与证件排版 | 128 MiB / 文件 | 内置 print-tools：“文件为空或超过 128 MiB”。 |
| 拆分编辑器 | 打开文件 5 MiB；会话自动保存 4M 字符 | `MAX_FILE_BYTES = 5 MiB`、`MAX_SESSION_CHARS = 4_000_000`。 |
| DBF 工作台 | 未见总文件大小硬上限 | 分块读取（分块约 4 MiB），备注字段/单元格预览有单独的截断上限。 |
| 发票打印 | 前端未见总大小硬上限 | 按 `workspace.chunkBytes` 分块上传到侧车；受侧车/磁盘能力限制。 |
| Markdown 编辑器 | 未见显式文件大小限制 | 通过侧车 `fs/read` 读取；超限时由宿主/侧车报错。 |
| Escape、在线绘图、流程图与架构图、首页、系统参数配置 | 未见本地文件大小检查 | 这些工具不读取整份本地文件，或只做剪贴板/本地存储操作。 |

相关位置：`ui/shared/csv.js`（`readCsvFile` 默认 64 MiB，可选 `maxBytes`）、`ui/js/json-document.js`、`ui/tools/xml/xml-parser.js`、`ui/tools/xml/xml-file.js`、`ui/tools/dataconvert/runtime/js/sheetconv.js` / `csvedit.js` / `18-flow.js` / `24-json.js`、`ui/tools/printtools/bundle/print-tools.js`、`ui/tools/spliteditor/index.js`。
