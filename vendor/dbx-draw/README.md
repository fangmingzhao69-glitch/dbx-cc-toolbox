# DBX Draw 来源

「流程图与架构图」引入 DBX Draw 0.3.22，固定上游提交 `e10b4a55150e72eea58203ada60fbe406b6ce83a`。集成源码保留 Apache-2.0 许可证，draw.io、MathJax、Vue、图形库和其他依赖的署名与许可证随安装包分发。[DBX Draw 原项目](https://github.com/ccllzz111/dbx-plugin-draw/tree/e10b4a55150e72eea58203ada60fbe406b6ce83a)

绘图编辑器使用隔离页面，以便它的虚拟文件系统在处理 draw.io 和公式字体资源时保持独立。工作台通过工具箱桥接读取本地资源、保存、导出及复制 XML，并接受工具箱当前主题。

在仓库根目录执行 `npm --prefix vendor/dbx-draw ci --ignore-scripts` 和 `npm run build:diagrams`。构建先验证 `ui/tools/diagrams/runtime/drawio` 的原图形资源，再将固定版本的 MathJax 和编辑器写入同一工具目录。运行 `npm --prefix vendor/dbx-draw run check` 和 `npm --prefix vendor/dbx-draw test` 可执行类型检查及上游测试。
