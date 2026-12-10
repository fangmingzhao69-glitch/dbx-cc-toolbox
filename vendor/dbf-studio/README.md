# DBF Studio 来源

DBF 文件工作台以 DBF Studio 0.3.9 的前端和 Go 后端为基础，固定上游提交 `b1340fadb613b3cf04a852203b7ce9ab2266c5ae`。工具箱集成保留只读连接另存副本，并校验文件编码和写回前的连接路径、文件版本。前端位于 `ui/tools/dbfstudio`，随插件分发的 MIT 许可证也在该目录。[上游 DBF Studio 源码](https://github.com/qingkong9579/dbx.dbf/tree/b1340fadb613b3cf04a852203b7ce9ab2266c5ae)

在仓库根目录运行 `node scripts/build-dbf-sidecar.mjs` 构建 Windows x64 后端。需要 Go 1.22 或更新版本，脚本支持通过 `CC_DBF_GO` 指定 Go 可执行文件。DBX 启动工具箱的 C# 后端后，由该后端转发 DBF 连接和文件请求。
