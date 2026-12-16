# DSH Sky Canvas：面向 AI 开发的插件架构

## 产品与交付边界

无界画布让你在 DeepSeek Harness 里用 AI 生成图片、视频和配音。普通对话中的生成结果进入对话和素材库，画布中的生成结果回填到节点并与参考图连线。画布独立于会话，切换会话时可继续对照和编辑作品。

插件以单个 npm 包 `dsh-sky-canvas`（MIT）交付。DSH 负责账号、权限、会话和对话模型。插件负责画布、素材库、AIGC 供应商连接和生成任务。每个连接可独立设置一对一模型 ID 映射，任务与历史记录沿用内置模型 ID。

适配基线：DSH 0.2.3-alpha.4、Cordis 4.2.0-alpha.3；参考同级 deepseek-harness 源码 da0d9842537f4ce472691d53ad9467eaa5a0b0a8。Cindy 版同级 sky-canvas 是画布视觉与动作的对齐来源，不复用旧插件协议。不得修改这两个参考仓库。

## 针对插件的技术栈

| 职责       | 当前选择                                      | 插件中的使用方式                                                |
| ---------- | --------------------------------------------- | --------------------------------------------------------------- |
| 前端       | React 19、TypeScript、Vite SWC                | DSH ModuleLoader 加载；React/React DOM 使用宿主实例             |
| 组件与样式 | Tailwind CSS v4、本地 shadcn 风格组件、Lucide | sky: 前缀，不加载 Preflight；颜色映射 DSH token，随宿主明暗切换 |
| 客户端状态 | Zustand                                       | 当前画布、图片选区、各画布平移视口；不复制宿主当前会话          |
| 异步数据   | TanStack Query                                | 画布与图片 API；不接管 DSH 消息流                               |
| 全栈契约   | Hono RPC、Zod                                 | hc<AppType> 同源调用，共享 schema；不生成 OpenAPI 客户端        |
| 插件后端   | Cordis、DSH webServer、Hono                   | 运行于 DSH 的 Node 进程，挂载宿主路由，不单独监听端口           |
| 数据库     | Drizzle sqlite-proxy、本地 SQLite             | Node 使用 node:sqlite；Bun 开发/测试使用 bun:sqlite，无 sidecar |
| 开发与质检 | Bun、Biome、TypeScript                        | 单根配置，bun test + app.request() + :memory: SQLite            |
| 分发       | 一个 npm 包                                   | Host ESM、客户端 ModuleLoader、SQL、源码随同一包交付            |

本地组件源码放在 components/ui，保留显式 import。不引入独立 Better Auth、Litestream、Docker、账号表或数据库网络服务；宿主认证与本地持久化已经覆盖当前需求。未来改变交付形态时另行设计，不能为了套模板增加空实现。

## 目录导航

```text
dsh-sky-canvas/
├── AGENTS.md                 # AI 修改规则与完成标准
├── ARCHITECTURE.md           # 本文：架构与事实边界
├── README.md                 # 用户入口、开发与联调命令
├── package.json              # 唯一依赖树、单包出口与检查命令
├── biome.json / tsconfig.json / vite.config.ts
├── components.json / drizzle.config.ts
├── cordis.patch.yml / locale/# DSH 插件发现与本地化
├── drizzle/                  # 随包交付的 SQL，保留已存在数据
├── scripts/                  # 构建、真实 Node/客户端/包校验、本机重启
├── prototype/                # 历史 HTML 交互参考，不是运行时，不进入 npm 包
└── src/
    ├── plugin/
    │   ├── index.ts          # Host 生命周期、已鉴权路由与工具注册
    │   └── client.tsx        # 客户端 slot/service 装配；不堆业务实现
    ├── client/
    │   ├── main.tsx          # 仅开发用的画布 API 预览入口
    │   ├── app.css           # Tailwind v4 入口与 DSH 语义颜色映射
    │   ├── standalone.css    # 仅预览页面的根节点尺寸
    │   ├── components/ui/    # 本地可读、可修改的基础组件
    │   ├── lib/              # RPC 客户端和 className 合并工具
    │   └── features/
    │       ├── workbench/    # 主布局、边界、导航状态、宿主契约与样式桥
    │       ├── conversations/# 原生 Chat/Composer 组合、节点上下文、侧栏高亮
    │       ├── canvases/     # 画布切换、工具栏、Query 和本地选择状态
    │       ├── generation/   # 生成节点、供应商配置、模型映射与生成记录
    │       ├── images/       # 图片兼容接口、尺寸读取和 Query
    │       └── previews/     # 多格式出图、卡片/分页/播放、每画布纹理租约
    ├── server/               # 插件进程内后端，不是独立网络服务
    │   ├── index.ts          # 链式汇总 Hono 路由，导出 AppType
    │   ├── dev.ts            # 仅 Vite 本地 API 预览入口
    │   ├── db/
    │   │   ├── index.ts      # 运行时驱动、PRAGMA、版本迁移与访问串行队列
    │   │   └── schema.ts     # 集中表结构
    │   └── features/
    │       ├── canvases/     # 路由、判重与内存 HTTP 回归
    │       ├── generation/   # 连接、参数编译、任务提交与进度跟踪、结果入库
    │       └── images/       # 路由、文件校验与内存 HTTP 回归
    └── shared/schemas/       # 无宿主依赖的纯 Zod 契约
```

持久化业务 canvases/images/archives 前后端镜像命名；assets 本阶段先提供后端接口，素材面板迁移时建立同名前端目录。workbench 后端仅保存临时打开命令及页面确认，conversations 后端保存临时选区；不建立额外会话数据模型。playbooks 后端承载秘籍及官方缓存，面板迁移时补同名前端目录。测试紧贴被测功能，不另设横向 controllers/services/repositories 层。单个 TS/TSX ≤200 行；业务目录层级 ≤3（从 features 起计）。复杂复用逻辑才在同一功能目录拆文件，不能为凑小文件增加跳转。

## 数据与权限链路

React → hc<AppType> 同源 HTTP → DSH webServer required 认证/owner 检查 → Hono → Drizzle → SQLite。

插件在 DSH 宿主进程内提供 HTTP 接口。画布、秘籍和 AIGC 工具遵循宿主权限，共用插件数据库。画布写入和生成结果回填使用同一份 SDK 文档。

后端是画布、素材及原件的唯一权威数据源。素材独立于画布存储，asset_objects 以 SHA-256 去重字节，asset_items 保留业务身份；详情见 docs/assets-archives.md。SQLite 连接开启 WAL（文件库）、foreign_keys、busy_timeout=5000、synchronous=NORMAL、cache_size=-64000。没有 Litestream，不能禁用自动 checkpoint。同一连接的读写进入串行队列，写事务 BEGIN IMMEDIATE；事务内不访问外部网络。名称唯一索引是最终约束。

当前为单 owner、单写实例、本地磁盘，不支持 NFS/SMB、多租户或多人协作。Host dataDir 默认 ~/.local/share/dsh-sky-canvas；开发预览用 data/app.db，两者分离。SQL 路径相对 import.meta.url，与宿主 cwd 无关。1.0.0 启动时在 immediate 事务中执行 drizzle/schema.sql 的幂等建表和索引定义。启动流程只初始化 schema，不复制或改写现有记录。

## 工作台与宿主交互

main 工作台为 root scope，不绑定 Session；sky-canvas.conversation 为 session-maybe scope，跟随宿主当前会话。原生 conversation.content 工厂保留 Composer 与审批接管链，chat 视图通过 React portal 放到右栏。画布底部的输入框（features/composer）只是发送入口：文字经 `ctx.sessions.binding(id).session.prompt` 作为用户消息交给当前会话，不保存本地消息状态；右侧原生 Composer 保留（审批、模型、附件、停止），只隐藏其文本编辑区。没有第二份会话列表。

进入后左侧变为“退出「无界画布」”。宿主点会话先提交 mainView，插件通过公开 layout.panelInfo/selectPanel 保持画布面板；只切右侧记录与底部输入框。打开插件、自动化任务等面板暂时覆盖画布，但保留工作台模式；再次点会话回到工作台。只有显式退出才返回普通聊天模式，不拦截点击、不改写宿主导航。

会话切换不重挂根画布；切其他工具可能重挂工作台，选区保留在 Zustand，视口随 SDK 文档保存并恢复。SidebarSelection 通过 shell.overlay 贡献纯 CSS，使用 DSH mainView 及祖先会话规则恢复侧栏选中底色；不替换列表。host.css 只定位宿主生成的原生对话内部节点，这是无法写入本地 JSX 的必要样式边界；插件自己的布局与节点样式均内聚在 JSX 的 Tailwind 类中。

选区只上报节点 ID，由进程内后端读取权威文档正文。SelectionContext 采用按会话隔离的临时 lease，每 15 秒续期、45 秒失效。正式 agent/pre-step 仅在首步追加有来源和预算上限的节点信息；不改用户输入、不发送二进制附件。真实模型发送的端到端行为仍待验收。

## 当前能力与未完成项

已接入：主工作台、原生会话组合、会话切换保留画布、退出模式、侧栏选中底色、画布创建/改名/删除及重名顺延。PixiBoard SDK 承担基础选择/移动/变换/连线/便签编辑；SQLite 保存 SDK 文档，revision 乐观锁避免静默覆盖，冲突在浏览器保留恢复副本。图片导入保留原件，PNG/JPEG/WebP/GIF 每张 ≤20MiB，BLOB 不随元数据列表返回。图片尺寸和贴图使用 createImageBitmap 解码，并在释放时关闭位图。

已接入素材库、PNG 导出、.skycanvas.zip 备份导入导出、多格式预览、秘籍、提示词润色和 AIGC 生成。工具范围见 docs/backend-tools.md，与 Cindy 版的交互差异见 docs/cindy-migration.md。当前只验证本地同源 Web profile，Electron file:// 与远程 Host 尚未验证。prototype 只保留历史视觉参考。

## 修改后的反馈闭环

1. bun run check：类型穿透、Biome、内存回归。秒级为优化目标，不承诺全套一秒。
2. bun run host:refresh：check → 候选构建 → ModuleLoader 与真实 Node smoke → 原子替换 dist → 重启本机 sky-canvas profile → 校验运行指纹。候选失败保留旧 dist；构建期间源代码变化则拒绝替换。
3. bun run check:node：真实 Node 检查已构建 Host/SQLite/Hono 路径。
4. bun run pack:check：核对 npm 包关键产物，只检查不发布。
5. 用受管浏览器在自己的 DSH 标签执行 scripts/page-check.js 的 verifyWorkbench：验证前后端指纹一致、SDK 启动、便签保存、图片导入、会话切换、高亮、工具导航与退出重入。仅创建/删除测试自己的画布，不发送真实模型消息。浏览器 DOM 模拟动作需要显式失焦事件，不将脚本未派发事件误认为产品行为。详见 docs/page-integration.md。

构建输出 dist/plugin、dist/client、dist/server、dist/shared、dist/drizzle 和开发预览 dist/web，全部属于同一个 npm 包。客户端不能残留 process.env.NODE_ENV，React 不重复打包，DSH 功能包仅 type import。构建、安装、npm 发布、远程推送是不同动作；只有用户授权才发布。
