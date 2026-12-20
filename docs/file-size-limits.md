# 各工具文件大小限制（0.2.19 更新）

0.2.18 把 CSV 文件预览的上限从 64 MiB 提到 256 MiB 并改为索引式按需解析；
0.2.19 按用户要求把下表列出的其他工具上限一并调大。

| 工具 | 文件 / 文本大小上限（0.2.19） | 调整与说明 |
|---|---|---|
| CSV 文件预览 | **256 MiB** | 0.2.18 起；`PREVIEW_MAX_BYTES`，`indexCsv` 按需解析。 |
| CSV 内容比对 | **128 MiB / 文件**（原 64） | 共用 `readCsvFile` 的默认上限；两侧仍完整解析后比对。 |
| 临时数据建表 | **CSV / TSV / JSON 128 MiB；Excel 128 MiB**（原 64） | `readCsvFile` 默认上限；Excel 分支同步改为 128 MiB。 |
| JSON 数据解析 | **64 MiB**（原 20） | `MAX_TEXT = 64 MiB`；节点 500000、嵌套 256 层等解析保护未改。 |
| JSON 内容比对 | **64 MiB / 文件**（原 20） | 复用 `MAX_TEXT`；结果条数、文本差异行数等展示上限未改。 |
| JSON 网格编辑 | **64 MiB**（原 10） | 工作台 `MAX_INPUT_BYTES` / `MAX_FILE_BYTES`，已从 vendor 源码重新构建 bundle。 |
| XML 数据解析 | **8 Mi 字符；文件约 32 MiB**（原 2 Mi 字符 / 约 8 MiB） | `MAX_XML_CHARS = 8 * 1024 * 1024`；`MAX_XML_FILE_BYTES = 4 * MAX_XML_CHARS + 4`；节点 20000 上限未改。 |
| 数据格式转换（Data Converter） | **表格 / CSV 编辑 64 MiB**（原 20）；**文本 / JSON 导入 64 MiB**（原 16） | `sheetconv.js` 的 `maxFileBytes`、`csvedit.js` 的 `maxBytes`、`TEXT_IMPORT_MAX`、`JSON_IMPORT_MAX`、`IMG_TEXT_FILE_MAX` 同步上调。CSV 编辑 100000 行、DataSQL 2M 字符截断、JSON 分段预览阈值（1 MB / 4 MB）等其他阈值未改。 |
| 票据与证件排版 | **256 MiB / 文件**（原 128） | vendor/print-tools 的 `MAX_FILE_BYTES` 及提示文案；已重新构建 bundle。 |
| 拆分编辑器 | **打开文件 64 MiB**（原 5）；**会话自动保存 8M 字符**（原 4M） | `MAX_FILE_BYTES` / `MAX_SESSION_CHARS`。 |
| DBF 工作台 | 未见总文件大小硬上限 | 分块读取（分块约 4 MiB），备注字段/单元格预览有单独的截断上限（未改）。 |
| 发票打印 | 前端未见总大小硬上限 | 按 `workspace.chunkBytes` 分块上传到侧车；受侧车/磁盘能力限制。 |
| Markdown 编辑器 | 未见显式文件大小限制 | 通过侧车 `fs/read` 读取；超限时由宿主/侧车报错。 |
| Escape、在线绘图、流程图与架构图、首页、系统参数配置 | 未见本地文件大小检查 | 这些工具不读取整份本地文件，或只做剪贴板/本地存储操作。 |

注意：本次只调整上面标注了「原 → 新」的**文件 / 文本大小上限**；节点数、嵌套深度、行数、字符截断等其他保护阈值没有一起改。
若遇到这些次级阈值限制，可再单独评估。

相关位置：`ui/shared/csv.js`（`readCsvFile` 默认 128 MiB，预览传 `maxBytes: 256 MiB`）、`ui/js/json-document.js`、`ui/tools/xml/xml-parser.js`、`ui/tools/xml/xml-file.js`、`ui/tools/dataconvert/runtime/js/sheetconv.js` / `csvedit.js` / `app/18-flow.js` / `app/24-json.js` / `app/14-image.js`、`vendor/print-tools/src/utils/file-parser.ts`、`vendor/ryn-json-grid/src/{core/json.ts,host/bridge.ts,App.tsx,labels.ts}`、`ui/tools/spliteditor/index.js`。
