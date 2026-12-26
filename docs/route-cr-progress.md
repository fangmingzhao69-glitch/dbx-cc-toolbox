# C-R 首批样机与验收记录

对应[实施方案](route-cr-implementation.md)。当前开发分支为 `feature/cr-rust-preview`，正式插件基线为 0.2.19。预览身份 `com.cctoolbox.jsongrid.preview`，版本 `0.3.0-alpha.1`。独立入口只注册命令面板和工作台，需宿主存储权限，未注册 DBF 连接。请仅用测试数据。

## 当前能运行的内容

| 路径 | 已验证 | 边界 |
|---|---|---|
| Rust 主程序 | DBX SDK、JSONL 握手、64 KiB 分块、顺序与重复块校验、取消、冲突保护、临时文件提交、上一版保留 | 每个工具使用固定文档槽位，提交的是完整快照。未做跨文件事务、增量存储和历史迁移 |
| JSON | 数字和字符串原文、重复键、深度和节点保护、按页查看、数组子表、缺字段和 null 区分、面包屑 | 行内小文本粘贴 ≤262144 个 UTF-16 码元时先复用保真格式化。更大输入直接交 Rust。每页 100 条、子表至多 20 列，过宽或混合结构显示列表，长字段显示摘要。未接网格编辑和高级脚本 |
| CSV | UTF-8 文件分块写临时文件，Rust 流式扫描并建立记录偏移，按页读取，分段全文搜索后保留原始行号 | 预览 256 MiB、400 万行以内，首行也算一行。前 50 列和长字段摘要。提交完成后才可浏览，未接完整导出与多编码 |
| 拆分编辑器 | 两侧独立保存与恢复、比例按工具保存、同步滚动开关，非 JSON 入口不会读取隐藏正文 | 文本按手动保存，切换期间保留内容。缺少关闭拦截、独立多页签与镜像确认 |
| 宿主 | 参考仓库 dbx-plugin-runtime 在独立临时目录安装预览包、读取入口、激活、RPC、半份提交中断后重开核对上一版 | 使用 LocalDevelopment 策略，只影响测试进程。宿主版本参数为 0.6.84。本机桌面程序为 0.6.84-beta.20261221.2，未做真实窗口及最低版本验收 |

预览文件写入宿主分配的数据目录下 `cr-preview/v1`。JSON、CSV、左栏、右栏分别保留最近两次成功提交的数据。CSV 原文件和草稿均为本地明文。未完成提交不会成为可读的新版本。预览期间运行操作时工具切换暂时禁用，取消可停止上传和分段检索。不要依赖预览版保管唯一副本。

## 重现验证

Windows x64，Rust MSVC stable，Visual Studio C++ 工具和 Windows SDK，Node 24，Edge 或 Chrome。首次准备工作台依赖。根项目如缺测试依赖，可按以下命令补齐。

```powershell
npm install --no-save --package-lock=false adm-zip puppeteer-core
npm --prefix workbench ci
./scripts/verify-cr.ps1
```

附加宿主验证用 `./scripts/verify-cr.ps1 -WithRuntime`。需按 [SDK 来源](../native/vendor/README.md) 准备对应的 DBX 参考源码到 `_references/dbx`。构建产物 `dist/cc-cr-preview.dbxp` 是本地未签名候选包。现有正式发布脚本和插件入口没有切换。自动验证不修改桌面 DBX 的插件目录、信任设置或签名密钥。

| 验证 | 观察结果 |
|---|---|
| [Rust 索引测试](../native/src/index.rs) | 字面量和异常 JSON、重复字段与缺值对齐、含跨行字段的 CSV |
| [沙箱与协议](../test-cr.mjs) | 校验包内摘要，启动实际 Windows 进程。受限 iframe 验证启动隔离、嵌套查看、分页检索和独立保存 |
| [大样本](../test-cr-large.mjs) | 400001 个节点的末页正确。21、64 MiB 文本逐块回读一致。非法输入未覆盖已提交版本。100 万条 CSV 数据加标题，末记录、百万全命中和零命中正确 |
| [参考运行时](../scripts/test-cr-runtime.ps1) | 初次安装发现 commandPalette 不允许指定 default_visible，修正后重复安装、进程重开与恢复通过 |
| 旧代码 | 根目录 npm test 通过，覆盖范围见 [package.json](../package.json)。未对所有旧版原生服务做完整回归 |

## 后续放行条件

C0 和 C1 仍在实施中。先做正式窗口与最低版本兼容、同机 P95 和总内存测量、打印和脚本技术验证。再完成多文档、后台任务调度、失败恢复、CSV 导出和真实编辑联动。C2～C5 仍按方案推进。预览包仅包含部分功能，其体积和直连计时均不能作为完整正式版指标。
