# 数据格式转换

引入 IceFoxs 数据转换插件 0.2.3，固定上游提交 `7ca8e5bb043310a314692510e3cd527738e5d3c7`。上游 MIT 许可证随插件分发。运行 `npm run build:data-converter` 可从 `runtime/index.html` 与本地样式重新生成工作台入口。[上游源码](https://github.com/IceFoxs/dbx-plugin-data-convert/tree/7ca8e5bb043310a314692510e3cd527738e5d3c7)

工作台子页面使用工具箱主题，并经独立消息通道调用宿主的剪贴板、本地文件和存储接口。主题变化在面板打开时即时同步。

YAML 运行库已更新到 js-yaml 4.1.1。依赖的许可证见 `third-party/` 与随 ECharts 发布的 `runtime/vendor/echarts/LICENSE`。[js-yaml 修复记录](https://github.com/advisories/GHSA-mh29-5h37-fv8m)
