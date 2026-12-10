# DBF Studio 来源

DBF 文件工作台引入 DBF Studio 0.3.6 的前端和 Go 后端，固定在提交 `08b58aed839dea733abc40e75553de96c4919fd1`。前端位于 `ui/tools/dbfstudio`，随插件分发的 MIT 许可证也在该目录。[上游 DBF Studio 源码](https://github.com/qingkong9579/dbx.dbf/tree/08b58aed839dea733abc40e75553de96c4919fd1)

在仓库根目录运行 `node scripts/build-dbf-sidecar.mjs` 构建 Windows x64 后端。需要 Go 1.22 或更新版本，脚本支持通过 `CC_DBF_GO` 指定 Go 可执行文件。DBX 启动工具箱的 C# 后端后，由该后端转发 DBF 连接和文件请求。
