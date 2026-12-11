# Markdown 编辑器来源

工具箱的 Markdown 编辑器引入 `dbx-markdown-editor` 2.0.0，固定上游提交 `dad0bbad19defd05c61d69678d0fb30e9d27c9fa`。iml-editor-lite 内核使用 MIT 许可的 lite-v26.4.6。版权声明、第三方许可证和来源记录随安装包分发。[上游源码](https://github.com/huangqiang008/dbx-markdown-editor/tree/dad0bbad19defd05c61d69678d0fb30e9d27c9fa)

在仓库根目录运行 `npm --prefix vendor/markdown-editor/editor ci --ignore-scripts`、`npm run build:markdown` 和 `node scripts/build-markdown-sidecar.mjs`。Go 后端通过工具箱现有的主侧车转发，使用工具箱自己的设置和会话目录。文件选择器授权所选文件和工作目录，PDF 由本机 Edge 或 Chrome 离线生成。
