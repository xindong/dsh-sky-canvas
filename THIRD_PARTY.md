# 第三方来源

本地 Button 组件参考 shadcn/ui 的公开组件模式（Slot + CVA），遵循其 MIT 许可：
https://github.com/shadcn-ui/ui/blob/main/LICENSE.md

底层 DSH API 仅通过 peerDependencies 使用，宿主实现不复制到本项目。

历史 prototype/vendor/dsh 主题样式来自 DSH（附目录内 MIT LICENSE），仅供原型参考；正式插件继承宿主 token。prototype/icons 为 Lucide 导出的图标（ISC，见目录内 LICENSE），Unsplash 图片来源见 prototype/README.md。原型资源不随 npm 包分发。

画布数据节点定义和 SDK 选区/手柄动画样式迁自 ../sky-canvas（MIT），来源见各文件头。PixiBoardJS 使用其 MIT npm 包，不复制或修改 SDK 源码。

素材身份/原件分离、使用统计、sky-canvas-archive v1 格式以及状态卡/顶部提示的行为参考 sky-canvas（MIT）的 assets.ts、canvasArchive.ts、StatusCard 和 Toast；通过本项目的 Drizzle/Hono/React 结构实现。ZIP 使用 fflate npm 包（MIT），保留其依赖许可，不修改第三方源码。

整理算法 tidy/tidyGraph/tidyPack、秘籍类型/排序/云包校验与 10 条随包精选迁自 sky-canvas/packages/protocol/src（MIT），按本仓库 200 行上限拆分并保留各文件来源。图片原始尺寸使用 image-size（MIT）。

- src/shared/board/id.ts：语义 ID 规则与生成/校验函数来自 sky-canvas/packages/protocol/src/id.ts（MIT），DSH 接入增加批次预留与持续冲突扩码，强制 Web Crypto；不包含旧 ID 全库迁移。

预览渲染器、媒体/文件卡片、分页与媒体控件迁自 sky-canvas/packages/preview 和 apps/page/src/board（MIT），按文件头保留来源，并拆分为本仓库垂直切片。使用未修改的 npm 库：PDF.js（Apache-2.0）、Pica、Markdown-it、DOMPurify、modern-screenshot、PixiJS、Three.js、mivo-model-viewer（各库许可随依赖保留）。后台视频封面额外使用未修改的 Mediabunny 1.66.5（MPL-2.0，Vanilagy and contributors；https://github.com/Vanilagy/mediabunny）；不改变本仓库 MIT 许可，Mediabunny 的库文件仍按 MPL-2.0 分发，其源码与许可保留在上游及 npm 包中。

插件图标 assets/icon.webp 沿用 Cindy 无界画布原版，来自其插件包的 plugin/assets/icon.webp。

创作流单节点入口和上游结果复用行为参考 Cindy 无界画布 07b2977739e93fd50daac65bac229d547bfb04ce（MIT）的 ContextMenu、GenerationEditor 和 workflow/compiler。DSH 通过自身的预览确认、持久化执行和素材校验实现。
