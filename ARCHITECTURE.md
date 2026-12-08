# DSH Sky Canvas 架构基线

## 交付边界

全新插件，单仓库、单根 package.json、一个 npm 包 dsh-sky-canvas；不依赖或加载旧 DSH 画布插件。当前实现画布元数据创建、列表、详情和本地持久化，尚未接入 PixiBoard 编辑引擎、素材库、节点编辑和 AI 写入。

## 架构与源码依据

- DSH 源码：../deepseek-harness，基线 da0d9842537f4ce472691d53ad9467eaa5a0b0a8，DSH 0.2.3-alpha.4 / Cordis 4.2.0-alpha.3。
- 原生页面参照 ui-sidebar-documentpreview 的 tab registry 与 keyed slot 注册，不使用 iframe，也不占用 frontend fallback。
- 宿主通信参照 host/webserver 的 register、required 鉴权及 owner principal；工具通过 dsh-tools 注册。
- Cindy ../sky-canvas 只提供“后端为权威数据源、页面只提交操作”的设计参考。没有复制旧插件代码或其进程/消息协议。

## 数据链路

React 页面 → Hono hc<AppType> 同源 HTTP → DSH webServer 身份校验 → Hono 链式路由 → Drizzle → 本地 SQLite。

Agent 的 sky_canvas_list 与页面读取同一后端。当前全局画布库只面向单 owner、单宿主实例，不宣称 workspace/session 隔离、多租户或多人协作。dataDir 可配置，不同实例必须使用不同目录。

后端持有唯一写入权。Zustand 只保存当前选择，TanStack Query 管理异步元数据；页面不维护第二份权威文档。写操作串行并在 BEGIN IMMEDIATE 事务中判重和落盘；禁止事务内外部网络 I/O。数据库唯一索引约束标准化名称。

## Bun 与 Node 的边界

DSH Host 运行 Node 24，不能直接加载 bun:sqlite。业务代码使用 Drizzle sqlite-proxy，小型驱动适配层运行时选择 Bun 的 bun:sqlite 或 Node 的 node:sqlite。没有额外 Bun sidecar、数据库服务器或跨进程 IPC。发布时保留 ESM 模块路径，SQL 迁移相对 import.meta.url 定位，不依赖宿主 cwd。

Bun 驱动用于单进程 Vite 开发与 bun test；Node 驱动用于 DSH 插件运行。两条路径必须分别验证，不把 Bun 的 Node 兼容层测试当作真实 Node 验证。

## 前端规范

React 19、Vite SWC、Tailwind v4、Lucide、Zustand、TanStack Query；shadcn 风格基础组件源码位于 components/ui。样式使用 sky 前缀，不注入全局 preflight。DSH 客户端产物使用 ModuleLoader，React/JSX runtime 由宿主提供，避免双 React。

原生 sidebar-right guide 提供打开入口。当前文案为中文、颜色跟随系统偏好，尚未绑定 DSH locale/theme；Electron file://、远程 Host 切换和 IPC 适配尚未实现，因此本阶段仅面向同源 Web profile。standalone SPA 仅用于开发，不作为第二个宿主前端入口。

业务按 features 垂直切片，前后端名称镜像；共享 Zod schema 位于 shared/schemas。db/schema.ts 集中定义表结构。文件目标不超过 200 行，不引入横向 MVC 或 workspace 子包。

## 鉴权、数据库与部署

本地 DSH 模式复用宿主浏览器 Cookie 和 required 路由，只允许 owner。独立开发服务器仅绑定 127.0.0.1，没有生产鉴权能力。Better Auth 是未来独立服务形态的选择，当前不重复建立账号体系。

SQLite 启用 WAL（文件库）、foreign_keys、busy_timeout=5000、synchronous=NORMAL 和 cache_size=-64000；本地不开启 wal_autocheckpoint=0。生产必须单写实例与本地磁盘，不支持 NFS/SMB。

Litestream v0.5+、Docker、对象存储灾备和 Better Auth 不属于本地宿主插件的启动依赖，本次不放置无法验证的生产配置。独立 SaaS 部署前必须新增设计决定、实际核验 Litestream 配置和恢复演练后再实现。SQL 迁移随 npm 包发布；当前只有初始版本，后续演进须增加有版本记录的增量迁移，不得修改已发布迁移。

## 验证与分发

bun run check 统一类型、Biome 和内存 HTTP 回归；毫秒级是优化目标，不保证完整检查在一秒内完成。bun run build 生成同一包内的 Host ESM、客户端 ModuleLoader 和开发 SPA 产物。check:node 在真实 Node 24 对发布产物回归，pack:check 核对 npm 包必需文件。打包验证不等于 DSH 已安装或运行验收。
