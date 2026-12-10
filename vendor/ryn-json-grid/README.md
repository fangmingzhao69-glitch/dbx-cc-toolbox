# JSON Grid 来源

「JSON 网格编辑」引入 JSON Grid 0.2.3 的源码和原项目测试，固定提交 `6e16c055213408e9ca4e698746e4862a9f1f0f7d`。项目和第三方依赖的许可证随编译产物分发。[JSON Grid 原项目](https://github.com/Ryn-Mic/dbx-json-grid/tree/6e16c055213408e9ca4e698746e4862a9f1f0f7d)

在仓库根目录执行 `npm --prefix vendor/ryn-json-grid ci --ignore-scripts` 和 `npm run build:json-workbench`，产物写入 `ui/tools/jsonworkbench/bundle`。用 `npm --prefix vendor/ryn-json-grid test` 可运行上游测试。
