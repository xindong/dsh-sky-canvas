# 项目协作约定

GitHub：xindong/dsh-sky-canvas 使用 maoxinxin-xd 账号（已确认 ADMIN 与推送权限）。

本插件每次修改后，必须立即重新构建并更新到本机正在运行的 sky-canvas DSH profile（运行 `bun run host:refresh`），然后验证实际页面效果；不得仅改源码就报告完成。此约定覆盖通用的前端不构建偏好。每次修改执行 bun run check，统一类型检查、Biome 和内存回归；耗时如实报告，不承诺全套一秒内完成。

1. 只使用显式 import，禁止自动导入插件。一个根 package.json、一个 npm 包，不创建 workspace 子包。
2. 按业务垂直切片；持久化业务的前后端 features 同名。纯宿主 UI 组合不建空后端。features 起目录不超过 3 层；每个 TS/TSX 不超过 200 行，复用复杂逻辑才按职责拆分。
3. Hono 定义与挂载路由必须链式调用，保留 AppType 全链路推导。共享 Zod schema 是输入校验的唯一来源。
4. SQLite 事务内禁止外部网络 I/O；读后写必须 behavior: immediate。同连接的操作必须遵守串行调度，避免交错事务。
5. 一个 dataDir 只允许一个写入宿主实例。Litestream 若未来启用也不能代替多主数据库。
6. 数据库只能放本地文件系统或单机独占块存储；禁止 NFS/SMB。不要提交 data、密钥、node_modules 或 dist。
7. 重置本地数据库必须同时处理对应 -wal、-shm 与 Litestream 隐藏状态；执行删除前确认目标目录与数据处置授权。
8. 修改后执行 bun run check、bun run host:refresh；交付/提交前执行 check:node 和 pack:check 并在 DSH 页面验证。失败必须修复或明确报告。

DSH Host 是 Node，禁止静态引入 bun:sqlite；Bun 仅为开发/测试运行时。包发布须真实 Node 验证。参考 ARCHITECTURE.md，不绕过宿主鉴权，不抢 frontend fallback，不重复打包 React。页面联调按 docs/page-integration.md 的固定流程与页面脚本验收；只对实际通过的范围标完成，不把基础 SDK 接入等同于深度编辑器、完整 AI 工具或桌面 IPC 全部完成。

遵守 MIT，保留第三方来源说明。不得修改参考仓库；子 Agent 不得继续创建子 Agent。没有用户发布指令时不安装、不发布 npm、不提交插件审核。

画布 UI 与动作以同级 sky-canvas 仓库的 Cindy 版实现为准：Toolbar、CanvasMenu、Composer、SelectionActions、ContextMenu 与 board/runtime 是交互事实来源。只将颜色映射为 DSH 语义 token，不自行增加或改写画布动作；不增加选中计数、节点引用按钮、固定引用或回复写回按钮。选中节点自动进入输入框，移除缩略图即取消选中，发送后保留选区。只使用 DSH 宿主的左侧对话列表，不在画布内复制会话列表。工作台开启时点击宿主会话只更新右侧记录和底部输入框，保留画布、选区及视口；其他工具导航正常。画布保持 root scope，仅原生对话子槽使用 session-maybe 跟随宿主当前会话。HTML 原型未接入的正式能力应保留源版入口并禁用，不用其他动作冒充。

插件专用技术栈与目录以 ARCHITECTURE.md 为准：plugin 仅做宿主装配，client/features 按 workbench、conversations、canvases、images 收拢；server 是进程内插件后端，禁止另起常驻服务器。插件组件样式使用带 sky: 前缀的 Tailwind v4，禁止 CSS Modules 与全局 Preflight；仅 host.css 保留作用于宿主生成节点的局部样式桥；canvases/board/overlays.css 只允许 SDK 自动生成的节点装饰样式（必须限定 data-sky-workbench），保留 Cindy 的选区/手柄/端口动画，不用于 React 组件布局。所有颜色引用 DSH token，无独立主题开关。共享契约用纯 Zod；db/schema.ts 集中表结构。不要引入独立 Better Auth、Litestream、Docker。prototype 是历史参考，不作为实际能力或产品行为的依据。
