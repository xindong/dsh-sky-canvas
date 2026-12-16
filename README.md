# 无界画布 · Sky Canvas

无界画布让你在 DeepSeek Harness 里用 AI 生成图片、视频和配音。你可以直接在对话里描述想法，也可以在无限画布上选中参考图继续创作。画布会用连线标出每个版本参考了哪张图，方便你回看和比较。

![在无界画布上组织品牌短片的创作简报、参考图和分镜，并从底部向 Agent 发出指令](assets/screenshots/storyboard.webp)

- **在对话里生成**。直接告诉 Agent「生成一张金毛犬在雪地里奔跑的照片」。结果会出现在对话和素材库里，无需打开画布。
- **在画布上接着创作**。右键点击参考图，选择「生成」，用支持图生视频的模型让金毛犬向镜头跑来。也可以右键点击空白处，从文字开始创作。
- **组织素材**。把图片、视频、音频、PDF、Markdown 和 3D 模型拖进画布，也可以加便签、用连线梳理关系。
- **延续创作流程**。从「秘籍」应用可复用的流程，或在 DSH 输入框润色提示词。换会话时，画布和素材还在原位。
- **保留和交付**。在素材库找原件与使用位置。导出 PNG，或将画布和原件打包成 ZIP。

## 开始使用 AIGC

在「无界画布 → 设置 → AIGC 供应商」添加连接，填写服务地址和 API Key，勾选模型并保存。供应商使用不同的模型 ID 时，可为该连接开启一对一映射。通过对话生成时，还需要在 DSH 的「模型」页面配置对话模型。

在「设置 → 生成记录」查看进度。提示词和参考图会发送给所选供应商，可能产生费用。

[生成与配置指南](docs/PLUGIN.zh.md) · [English overview](docs/PLUGIN.md) · [多格式预览说明](docs/previews.md) · [MIT License](LICENSE)

## 安装和发布

无界画布是第三方 DSH 插件，提供预构建的 npm 包。在 DSH Web 的 profile 中运行以下命令。

```sh
dsh plugin --profile web add dsh-sky-canvas
dsh --profile web
```

在左侧打开「无界画布」。插件管理页提供双语标题、说明和 Cindy 无界画布原版 Logo。

发版前先用 `bun run build` 和 `bun run pack:check` 检查产物，再用打出的 tarball 在独立的 DSH Web profile 验证插件管理页、画布、文件导入和 Agent 工具。仓库分支干净且与远程一致后，在仓库根目录发版：

```sh
npm-release --install "bun install --frozen-lockfile" --build "bun run build && bun run pack:check"
```

npm 包提供预构建产物，安装时无需构建。更换目标 profile 时，把命令里的 `web` 替换成该 profile 名。

## 开发导航

先读 [AGENTS.md](./AGENTS.md) 和 [ARCHITECTURE.md](./ARCHITECTURE.md)。

- src/plugin：Host/客户端装配入口，不堆业务。
- src/client/features：generation、workbench、conversations、canvases、images、previews。功能、适配器和测试就近放置。
- src/server：进程内 Hono/Drizzle 后端，持久化业务与前端目录镜像命名。
- src/shared/schemas：共享 Zod 契约；server/db/schema.ts 集中表结构。
- prototype：历史 HTML 参考，不是正式行为依据，不随 npm 包分发。

React 19、Vite SWC、Tailwind v4、本地 shadcn 风格组件、Lucide、Zustand、TanStack Query、Hono RPC、Drizzle、SQLite、Bun、Biome。宿主运行 Node，开发测试用 Bun，不另建账号或网络后端服务。

## 每次修改后的自检与运行实例更新

需要 Bun 1.3.13+。Host Node 要满足 DSH 要求，本项目 engines 为 ^24.22.3 或 >=26.13.1；当前适配 DSH 0.2.3-alpha.4。

```sh
bun install
bun run check          # TypeScript + Biome + bun test
bun run host:refresh   # 构建 + 客户端 smoke + 重启本机 sky-canvas profile
bun run check:node     # 真实 Node 检查已构建 SQLite/Hono/Host 路径
bun run pack:check     # npm pack dry-run 检查，不发布
```

每次修改必须更新运行实例并验证实际页面，不能仅改源码。完整检查的一秒耗时是优化目标，不是保证。host:refresh 是本机联调命令，其他开发者需先配置自己的 DSH 本地构建和 sky-canvas profile。

## 本机联调入口

本机独立 sky-canvas profile 本地链接本仓库，不加载旧插件。使用 ~/Documents/deepseek-harness 已构建的 CLI、真实 Node、127.0.0.1:5188。修改源码后运行 bun run host:refresh；只需重启时可执行：

```sh
dsh-canvas
dsh-canvas --no-open # 不打开浏览器
```

命令链接到 scripts/dsh-local.py，仅关闭该 profile 的旧实例，等待退出再重启，不影响其他 profile。日志在 ~/Library/Logs/dsh-sky-canvas/dsh.log，登录链接由 DSH 生成，不提交 Git。

可选 bun run dev：单进程 Vite/Hono 本机预览图片 API，数据库 data/app.db。预览没有真实 DSH 会话、鉴权与主题环境；交互验收须在宿主中进行，不能将开发服务器部署公网。

## 分发、数据与能力边界

cordis.patch.yml 声明 Host 插件，dsh.client 声明 ModuleLoader 客户端。一个包包含 dist/plugin、dist/client、dist/server、SQL、源码和开发预览。React 使用宿主实例，不重复打包；不需要额外后端进程。

Host 提供 webServer、tools 及原生会话/布局服务。API 为 /sky-canvas/api，复用宿主登录并限制 owner。dataDir 默认 ~/.local/share/dsh-sky-canvas，不同实例使用不同目录，数据不写源码仓库。Node/Bun SQLite 驱动共用 Drizzle 业务。1.0.0 随包提供初始建表 SQL，新数据库首次打开时自动初始化。

选中节点通过正式 agent/pre-step 提供节点信息，不发送二进制附件。已接入多画布、素材库、秘籍、提示词润色、Agent 画布工具、PNG 导出与 ZIP 备份。未验收付费模型完整端到端；仅验证本地同源 Web profile，Electron file:// 与远程 Host 尚未验证。

Better Auth、Litestream、Docker 不属于当前插件技术栈。许可与来源见 [LICENSE](./LICENSE) 和 [THIRD_PARTY.md](./THIRD_PARTY.md)。
