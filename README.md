# CC 工具箱 · JSON 解析（DBX 插件）

在 DBX 工作台里直接解析、浏览 JSON——不需要启动外部程序。

正式版 **0.3.7（Windows x64）**。DBX 0.6.54 及以上可在插件中心刷新自托管仓库。详见 [更新说明](docs/release-0.3.7.md)。实体打印及系统队列取消仍待实机验证。

## 项目文档与参考资料

- [文档索引](docs/README.md)：当前维护文档、历史项目说明和 JSON 分析资料。
- [参考仓库说明](docs/参考资料说明.md)：`_references/dbx` 与 `_references/dbx-store` 的用途和独立 Git 管理方式。



## 当前功能

- 在 DBX 查询结果工具栏点击 **JSON 网格**，选择列和行，点击数组或对象查看子项。宿主传入当前结果最多 500 行，受 2 MiB 上下文限制。此页只读，不自动执行 SQL、不保存查询数据到草稿。JSON 数字按收到的文本展示，宿主已经转换并舍入的数值无法还原。
- 工作台左栏收纳 19 个工具。点击图钉固定常用项，Ctrl+Shift+K 搜索。JSON、CSV、拆分编辑器共用最多 50 个页签。JSON 可粘贴自动排版、查看原文定位、列筛选、排序、搜索、分页、脚本筛选、导出。清空仅影响当前页签，超出撤销容量时需确认。
- 其他工具包括 XML、DBF、JSON 与 CSV 比对、Escape、数据转换、临时建表、快速建表、数据验证、Markdown、画板、流程图、发票、票据、首页和设置。DBF 写回须明确授权。数据库查询由 DBX 针对连接逐项授权。
- [验收与维护记录](docs/项目交接.md)列出已验证范围与仍需实测的项目。

## 本地开发和打包

在 Windows x64 使用 Rust MSVC、Windows SDK 和 Node 24。安装 workbench、vendor/ryn-json-grid 与 vendor/print-tools 的锁定依赖，根目录安装 adm-zip、puppeteer-core。PDFium 使用固定摘要的 Docnet.Core 2.6.0 原生库，可通过 dotnet restore sidecar/InvoiceSidecarNoWf 获取。

运行 ./scripts/verify-cr.ps1 生成正式身份的未签名候选包。加 -WithRuntime -WithPlatform 做运行时及平台验证。不要把本地开发包直接当作签名发布包。

## 安装到 DBX

插件仓库已托管到 GitHub Pages（无需本地服务）：

1. DBX → 插件中心 → 设置 → 插件仓库：
   - 仓库 ID `cctoolbox.local`
   - 名称 `CC 工具箱自托管仓库`
   - Catalog URL `https://fangmingzhao69-glitch.github.io/dbx-cc-toolbox/catalog/index.json`
   - 添加仓库
2. 同页「仓库信任设置」：Key ID `cctoolbox-local-2026`，Public Key `/c3/+1FI+BT/jfMp05ZFxjoYuCRbhFKAiv+0d7Br4Qo=` → 保存
3. 刷新插件商店，搜索「CC 工具箱」→ 安装
4. 顶部工具栏/命令面板打开「CC 工具箱 · JSON 解析」

详见 [repo/README.md](repo/README.md)。

> 备用：本地服务 `repo\start-repo.cmd`，或插件中心 → 设置 → 勾选「允许安装未签名开发包」后从文件安装 `dist\*.dbxp`。

## 目录结构

- workbench/ 负责 Vue 工作台和宿主适配。
- native/ 是 Rust 后端和文件迁移入口。
- ui/ 和 vendor/ 提供工具组件、离线资源及旧版测试基线。
- repo/ 提供本地签名与自托管目录生成脚本。
