# Cindy → DSH 功能迁移验收清单

唯一产品差异：不上传二进制附件，向当前 DSH 会话传递节点信息。画布和会话独立；复用宿主会话列表、聊天记录、输入框。颜色使用 DSH token；动作、卡片、布局和动画以 Cindy 正式源码为准。

## 已有基础（不代表全功能已完成）

- 已接入：DSH 工作台导航、原生会话切换、退出工作台与会话高亮。
- 后端：SQLite 顺序迁移日志，SDK 文档持久化，revision 乐观锁；原图片保留 ID/字节/位置接入文档。画布列表、新建、自动重名、改名、删除。
- 后端：inspect_canvas 的 map/nodes/assets；draw_canvas 的已有素材/文字 create/update/delete、edits 和连线，复用 SDK 原子写入。导入（content/URL/本地工作目录）、tidy、按起终点删线已迁入工具。
- 素材后端：独立原件存储与 SHA-256 去重，跨画布使用统计、复用及删除在用保护；旧 DSH 图片数据保留。素材面板尚未迁移。
- 备份：Cindy v1 .skycanvas.zip 导出/导入，素材与连线引用重映射、事务回滚、实际重名提示；PNG 尚未迁移。详见 assets-archives.md。
- 上下文：正式 agent/pre-step，按会话隔离、临时 lease、超时释放、预算截断；从后端文档读取选区正文，不信客户端正文，不发送附件。
- 前端基础已接入：PixiBoard 引擎、原生选择/变换/连线/文字编辑、自动保存。页面联调已覆盖便签、图片、会话切换和导航；基础接入不等于全部 Cindy 编辑动作已对齐，详见 page-integration.md。

- 新建业务 ID 已接入与 Cindy 同规则的语义短 ID：页面/Agent 节点、素材、画布、连线、用户秘籍与备份导入。旧记录 ID 保留；全库旧 ID 转换未迁移。
- 本轮五个 Agent 工具后端已接通，含 files/canvases、导入/tidy、open 页面确认、秘籍读写与官方缓存。润色/设置与其余前端仍待迁移。详见 backend-tools.md。
- 多格式预览、Cindy 同款媒体/文件卡片、MD/TXT/HTML/PDF 翻页与页码持久化已接入；音视频控件与模型静态图已迁移。页面逐格式验收及播放限制见 previews.md。Office/压缩包与 Cindy 一样只显示文件卡片。

## 剩余差距与迁移顺序（2026-12-09 复核）

对照 Cindy `apps/page`（约 9100 行）与 `apps/brain`，DSH 已覆盖：引擎、同步、预览/卡片、备份 zip、五个 Agent 工具、ID。未完成按依赖顺序：

1. 设置·通用（网格/吸附/动画/滚轮，**本阶段已接入**）；设置·发送（你的偏好）**已接入**：偏好存插件设置表，选区资料后追加 `User preferences:`，默认文案随宿主语言（`lang.code`）；清空表示不附加；与 Cindy 的差别：没有「附带资料」示例展开。
2. 素材面板（**已接入**：搜索、全部/使用中/未使用、Shift 连选、放入画布、删除未用、导入；「N 处使用」跳转浮层已接入；非图片素材显示类型图标（Cindy 同样仅图片有缩略图），页面实机验收待补）。
3. 秘籍面板（**已接入**：搜索分页、详情、新建/编辑/复制/删除、md 导入导出、zip 批量导入（跳过 README/目录/隐藏文件；Cindy 面板同样只导入 zip，不导出 zip）、云端刷新；导入按名称（不区分大小写）去重并提示跳过数；按要求不做「引用到对话」）。
4. 画布编辑对齐：**部分接入**——右键菜单补整理/粘贴/恢复比例/下载原件/重新加载，快捷键补缩放(⌘0/+/-)、方向键微调、⇧1；系统剪贴板文件/文本粘贴与拖入提示已接入；便签样式条（色板、便签/纯文字、字号、对齐、编辑）已接入，媒体选中栏（下载/翻页/播放）此前已有；媒体名称标签与非文字节点重命名（右键/Enter）已接入；拖线松手菜单（新建便签并连线 / 导入并连线，导入落在松手点）已接入。
5. PNG 整图/选区导出（**已接入**：画布菜单「导出 PNG」，有选区时只导选区，最高 2x/长边 ≤4096；未做页面实机验收）。
6. 润色：**暂缓（用户 2026-12-09 决定先不做）**。可行性已查明：插件内可用 `ctx.llm.stream({provider, model, messages})` 配合 `ctx.agentDefaultModel.currentSelection()` 调模型；待决定放在画布面板还是接入宿主输入框后再做。
7. 动画：整理 520ms 动画**已接入**（动画期间暂停保存/远端刷新，撤销一步回到整理前，减少动画时直接到位）；选框 200ms/手柄 160ms 已用 SDK 参数；删除溶解（680ms 残影）与新增凝聚（480ms）**已接入**：着色器与参数与 Cindy 一致，拆为 `board/dissolve/` 下 8 个文件，尊重减少动画，载入/切换画布不触发；Agent 写入按节点增量应用（`board/remote.ts`，origin remote，不进撤销历史），所以同样播放；用户导入文件（拖放、粘贴、拖线松手导入）同样整体放后台：全局状态卡（标题、第几个文件、真实进度条）锁定画布，期间不接收推送，上传完成后解锁并一次性拉取，整批同时到位、同时播放凝聚动画（`canvases/lockedImport.ts`；Cindy 的 `importFiles` 同样先锁后放）；Agent 导入期间画布锁定并盖状态卡（`ImportTracker` + `useAgentImportLock`，对齐 Cindy importLock），解锁时整批同时到位、同时播放，不另设延后队列。传输：后端经 SSE 事件流通知、面板按 REST 拉取（Cindy 是同源 BroadcastChannel 直连，DSH 后端是独立进程，用 SSE 代替），事件流失效时自动退回 2 秒轮询；契约与边界见 events.md。面板改动仍整份 PUT（Cindy 是按节点增量）；版本冲突（409）时页面按节点三方合并（基线=上次同步、本地未保存、服务端当前）后重试，只有两边改了同一节点才报「并发修改」（`board/rebase.ts`）。服务端写入接口仍是整份，按节点写入是后续项。
8. 多语言（**部分接入**）：沿用宿主 `ctx.locale` 服务（`register`/`bind`，入口声明 `locale: "sky-canvas"` 得到 `t`），词典在 `src/client/i18n/{zh,en}/`，缺译由类型约束；已迁移画布工具栏、画布菜单、右键/连线菜单、便签条、备份/PNG、同步与导出提示、反馈、设置、素材、秘籍、媒体选中栏/播放控件、工作台外壳、导入与选区同步提示；预览渲染器内部的诊断性错误（解码/超时/Worker 等，仅在开发排查时出现）与缓存里的文档预览占位文字（`[图：…]`、`（空文件）`，改动需升预览 revision）仍为中文；其他宿主语言暂用英文词典。
9. 全量页面回归、媒体连续播放前台验收，最后更新验收清单。联调桥（`bun run dev`，见 page-integration.md）已能在前台浏览器里验收画布、菜单、面板、主题与语言；真实宿主专属项（原生聊天、`open_canvas` 回执、会话导航）仍需 `host:refresh` 后在宿主验收。

## 待逐项迁移和验收

| 范围            | Cindy 事实来源                                              | 后端依赖                                                       | UI/UX 验收                                                               |
| --------------- | ----------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 画布编辑        | BoardHost、board/runtime、editing、textEdit                 | document、assets、revision                                     | 快捷键、右键、拖放、粘贴、便签样式、撤销重做                             |
| 素材导入与库    | brain/assets、files、page/AssetPanel                        | hash 去重、原件、使用次数、归档                                | 搜索、筛选、重用、删除未使用素材                                         |
| 多格式卡片      | mediaRenderer、audioCard、fileCard、mediaPlayback、playback | 预览缓存与通用导入已接通                                       | 格式与翻页已接入；媒体完整播放实机验收待补，详见 previews.md             |
| 备份与导出      | canvasArchive、archiveFormat                                | 素材打包/恢复                                                  | PNG 整图/选区、skycanvas.zip 导出导入、实际重名提示                      |
| 秘籍            | brain/playbooks、cloudBundle、page/PlaybookPanel            | 内置/用户记录、24h 缓存/ETag                                   | 增删改、复制、md/zip、斜杠挂载                                           |
| 润色            | brain/polish、llm、page/PolishPanel                         | DSH 正式模型调用、预设与同步                                   | 输入框原生能力、预设/自定义与取消                                        |
| 设置和多语言    | brain/settings、page/SettingsDialog、prefs、i18n            | 通用/发送偏好                                                  | 跟随宿主中英、主题、减少动画、网格/吸附                                  |
| 全部 Agent 工具 | protocol/tools、brain/main                                  | 五工具后端已接通，详见 backend-tools.md；完整前端撤销/预览待补 | 工具写入实时显示，页面切换不丢状态                                       |
| 动画            | ui/motion、board/motion、board/dissolve、board.css          | 同步不污染撤销历史                                             | 浮层160ms、选框离场200ms、手柄/端口160ms、整理520ms、溶解/凝聚、减少动画 |

## 运行与验证

每个可运行阶段执行 bun run check、bun run host:refresh，并验证实际 DSH 页面。交付前执行 check:node 和 pack:check。禁止仅改源码；禁止将灰色入口当作功能完成。两个参考仓库只读，不发布 npm 或提交审核。

## 数据和架构边界

一个仓库、一个 npm 包、一份依赖树。Node 宿主插件后端；不另起 HTTP 服务。共享 Zod/SDK 契约，业务垂直切片，每个 TS/TSX 不超过 200 行。Cindy 的旧数据迁移、广播通道和任务池不照搬；DSH 接入走宿主正式 API。
