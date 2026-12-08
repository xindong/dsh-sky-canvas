# DSH Sky Canvas

DeepSeek Harness 的全新画布插件骨架，MIT 开源。单仓库、单 npm 包，前端与后端共享依赖和 Hono RPC 类型。

当前具备真实的画布元数据创建、重名顺延、列表、详情和 SQLite 持久化；DSH 原生右侧页签和只读 sky_canvas_list 工具已经编写。无限画布编辑器、素材与 AI 写入尚未接入；还没有完成真实 DSH 安装联调。仅面向同源 Web profile，不宣称支持 Electron file:// 和远程宿主。

## 本地开发

需要 Bun 1.3.13+；DSH 运行时需要其支持的 Node 24.22.3+。当前适配基线为 DSH 0.2.3-alpha.4。

```sh
bun install
bun run dev
```

按终端地址打开 SPA。开发服务器只绑定本机，使用 data/app.db，不能直接部署为公网服务。表结构与初始迁移在创建连接时初始化。

```sh
bun run check
bun run build
bun run check:node # 必须用真实 Node 24 运行
bun run check:client
bun run pack:check
```

check 包括类型检查、Biome 和 bun test；check:node 检查构建后的 Node SQLite/Hono 路径。pack:check 只检查包，不发布。

## 单包分发

根包包含 dist/plugin、dist/client、dist/web、SQL 迁移与源码。cordis.patch.yml 声明 Host 插件，dsh.client 声明 Web 客户端，客户端以 DSH ModuleLoader 加载，React 由宿主提供。构建后可在 DSH 插件管理中选择本地仓库安装；本阶段未执行安装，待宿主集成验收后再发布。

Host 必须提供 webServer、tools 与 sidebar-right/renderer 客户端服务。API 位于 /sky-canvas/api，要求宿主已登录 owner。dataDir 默认为 ~/.local/share/dsh-sky-canvas；多个宿主实例必须配置不同 dataDir。独立开发数据库与宿主数据库分离。

目录与决策详见 [ARCHITECTURE.md](./ARCHITECTURE.md)。Better Auth、Litestream 和 Docker 留给未来独立服务部署，不作为本地插件依赖。
