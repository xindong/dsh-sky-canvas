# DSH Sky Canvas：面向 AI 开发的插件架构

## 产品与交付边界

单仓库、单依赖树、一个 npm 包 `dsh-sky-canvas`（MIT）。产品是 DSH 内的画布工作台，不是独立网站或 SaaS。画布库独立于 Session；DSH 负责账号、权限、模型、会话、输入框和消息流，插件负责画布、图片与工作台布局。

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
    │       ├── conversations/# 原生 Chat/Composer 组合、附件、侧栏高亮
    │       ├── canvases/     # 画布切换、工具栏、Query 和本地选择状态
    │       └── images/       # 图片显示/选中/平移、导入和 Query
    ├── server/               # 插件进程内后端，不是独立网络服务
    │   ├── index.ts          # 链式汇总 Hono 路由，导出 AppType
    │   ├── dev.ts            # 仅 Vite 本地 API 预览入口
    │   ├── db/
    │   │   ├── index.ts      # 运行时驱动、PRAGMA、SQL 初始化与访问串行队列
    │   │   └── schema.ts     # 集中表结构
    │   └── features/
    │       ├── canvases/     # 路由、判重与内存 HTTP 回归
    │       └── images/       # 路由、文件校验与内存 HTTP 回归
    └── shared/schemas/       # 无宿主依赖的纯 Zod 契约
```

持久化业务 canvases/images 前后端镜像命名。workbench/conversations 是客户端对宿主的组合，不创建没有业务的后端同名目录。测试紧贴被测功能，不另设横向 controllers/services/repositories 层。单个 TS/TSX ≤200 行；业务目录层级 ≤3（从 features 起计）。复杂复用逻辑才在同一功能目录拆文件，不能为凑小文件增加跳转。

## 数据与权限链路

React → hc<AppType> 同源 HTTP → DSH webServer required 认证/owner 检查 → Hono → Drizzle → SQLite。

HTTP 是宿主浏览器与宿主进程之间的插件传输方式，不意味着有一个独立部署的后端服务。插件工具 sky_canvas_list 复用同一个 Hono 应用及数据库，只读；不绕过 Host 工具权限或创建第二份数据。

后端是画布和图片的唯一权威数据源。SQLite 连接开启 WAL（文件库）、foreign_keys、busy_timeout=5000、synchronous=NORMAL、cache_size=-64000。没有 Litestream，不能禁用自动 checkpoint。同一连接的读写进入串行队列，写事务 BEGIN IMMEDIATE；事务内不访问外部网络。名称唯一索引是最终约束。

当前为单 owner、单写实例、本地磁盘，不支持 NFS/SMB、多租户或多人协作。Host dataDir 默认 ~/.local/share/dsh-sky-canvas；开发预览用 data/app.db，两者分离。SQL 路径相对 import.meta.url，与宿主 cwd 无关。启动按顺序执行当前两个幂等建表脚本；这不是带迁移日志的通用 Drizzle migrator。后续非幂等 ALTER 必须先补版本记录与升级回归，不得直接加入每次启动重放的列表。

## 工作台与宿主交互

main 工作台为 root scope，不绑定 Session；sky-canvas.conversation 为 session-maybe scope，跟随宿主当前会话。原生 conversation.content 工厂保留 Composer 与审批接管链，chat 视图通过 React portal 放到右栏。没有第二份会话列表、输入框或本地消息状态。

进入后左侧变为“退出「无界画布」”。宿主点会话先提交 mainView，插件通过公开 layout.panelInfo/selectPanel 保持画布面板；只切右侧记录与底部输入框。打开插件、自动化任务等面板暂时覆盖画布，但保留工作台模式；再次点会话回到工作台。只有显式退出才返回普通聊天模式，不拦截点击、不改写宿主导航。

会话切换不重挂根画布；切其他工具可能重挂工作台，视口和选区保留在 Zustand。SidebarSelection 通过 shell.overlay 贡献纯 CSS，使用 DSH mainView 及祖先会话规则恢复侧栏选中底色；不替换列表。host.css 只定位宿主生成的原生对话内部节点，这是无法写入本地 JSX 的必要样式边界；插件自己的布局与节点样式均内聚在 JSX 的 Tailwind 类中。

选中图片经 conversations/attachments.ts 加入原生草稿，仅管理自己创建的附件，额外 retain 当前 Session 并在清理时 release。当前 Controller createDrafts/releaseDraftAttachment 绑定 DSH 0.2.3-alpha.4，带运行时检查；不是稳定公开协议。异步换选可取消，发送中不提前释放。原生缩略图删除尚不能反向取消画布选区；发送保留选区，但重复发送同图需重新选择。此项等待宿主正式协议，不猜测发送/删除状态，不增加替代按钮。

## 当前能力与未完成项

已实现：主工作台、原生会话组合、会话切换保留画布、退出模式、侧栏选中底色、画布创建与重名顺延、图片导入/显示/选中/平移及 SQLite 持久化。PNG/JPEG/WebP/GIF 每张 ≤20MiB，BLOB 不随元数据列表返回。

便签/文本/导出入口保留但禁用；PixiBoard 引擎、深度节点编辑、素材库、AI 写入尚未接入。真实模型发送与附件完整端到端行为尚未验收。当前只验证本地同源 Web profile，Electron file:// 与远程 Host 不宣称支持。prototype 只保留历史视觉参考，若与当前交互冲突，以本文及正式源码为准。

## 修改后的反馈闭环

1. bun run check：类型穿透、Biome、内存回归。秒级为优化目标，不承诺全套一秒。
2. bun run host:refresh：构建 → ModuleLoader smoke → 重启本机 sky-canvas profile；每次改动必须更新运行实例，不停在源码。
3. bun run check:node：真实 Node 检查已构建 Host/SQLite/Hono 路径。
4. bun run pack:check：核对 npm 包关键产物，只检查不发布。
5. 用 DSH 实际页面验证本次交互，避免把命令通过当作产品验收。测试不发送真实模型消息。

构建输出 dist/plugin、dist/client、dist/server、dist/shared、dist/drizzle 和开发预览 dist/web，全部属于同一个 npm 包。客户端不能残留 process.env.NODE_ENV，React 不重复打包，DSH 功能包仅 type import。构建、安装、npm 发布、远程推送是不同动作；只有用户授权才发布。
