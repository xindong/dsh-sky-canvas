# 画布工作台交互原型（历史参考）

本目录保留早期视觉探索，不进入 npm 包；历史演示可能与当前会话列表、引用及模式切换行为不同，正式行为以根目录 ARCHITECTURE.md 与 src/client/features 为准。

这是早期画布工作台的 HTML 原型。按下方方式启动静态服务器即可体验，无需启动正式应用。状态保存在当前浏览器的 `localStorage`，不会发送到服务器。

## 可交互内容

- 新建与切换画布、画布节点和对话列表。画布与对话各自独立切换；切换画布会清空节点选择，不会改变当前对话。
- 在当前画布添加节点；对话支持草稿、引用快照和消息记录持久化。
- 发送消息后显示本地模拟回复，不调用真实模型。
- 两个初始画布、三个示例对话和 `./assets/alpine.jpg`、`./assets/forest.jpg` 图片素材由原型页面呈现。

## 与正式插件的边界

本目录只表达 UI 行为和演示数据，不是正式插件 API，也不包含真实 DSH 会话提交。后续接入时，画布状态与对话仍保持独立；原生 DSH 输入框、聊天记录和会话列表由 Host/Client 组件接入，模型调用由 DSH 会话服务负责。当前原型不会改动或发布正式应用。

## 打开完整页面

在本仓库根目录运行：

```sh
python3 -m http.server 4178 --bind 127.0.0.1 --directory prototype
```

打开 http://127.0.0.1:4178/ 。纯 HTML、CSS 与浏览器 ES Module，无需安装依赖或构建。ES Module 和本地保存需要通过 HTTP 打开，而非双击 file://。

图片来自 Unsplash 的公开图片资源，已下载到 assets 供原型离线使用：

- https://images.unsplash.com/photo-1470770841072-f978cf4d019e
- https://images.unsplash.com/photo-1441974231531-c6227db76b6e

图标由本仓库已安装的 lucide-react 导出，遵循 Lucide ISC 许可，见 icons/LICENSE。不使用手写 SVG 路径。

## 视觉与主题

布局和节点形态以 Cindy 无界画布源码为准：居中贴顶悬浮工具栏，底部输入框上方放整理与复位操作；图片直接显示，类型胶囊与名称位于节点上方；便签直角折角，文字为无卡片装饰的文字节点。不添加左下角缩放条、编辑工具条、装饰标题或图片脚注。

颜色统一通过 DSH 的语义 token 映射为本地 --sky-* 变量。独立 HTML 为离线预览保留 DSH 官方样式表副本，来源为 deepseek-harness/packages/client/ui-theme/src/styles 的 base.css 和 design-platform.css，MIT 许可见 vendor/dsh/LICENSE。颜色字面量只存在于官方 token 定义和用户素材配色数据，不在业务界面另定色板。

主题由宿主控制；独立原型跟随系统，并保留上次预览主题偏好。theme.js 仅模拟独立预览所需的 ThemePresenter，正式插件继承宿主 ctx.theme 与 useTheme，不加载此适配器和离线主题副本。接入正式插件时复用当前宿主 token，不额外维护一套全局主题。

选中节点自动以 32px 缩略图进入输入框；移除缩略图即取消选中。没有固定引用、跨画布引用、引用按钮或选中计数；发送附带当时选区，发送后保留选区。仅选择节点不能发送，需文字或秘籍。

画布操作来源：Cindy 仓库 apps/page/src/Toolbar.tsx、CanvasMenu.tsx、Composer.tsx、ui/SelectionActions.tsx、ui/ContextMenu.tsx、board/runtime.ts。DSH 对话列表与聊天记录保留已确认布局，画布与会话独立切换。

单选便签或文字显示色板、形态、字号、对齐和原位编辑；单选图片仅显示下载，多选不显示通用操作条。节点右键菜单保留源版命名。添加直接选文件；N/T 与空白处双击新建便签。输入框仅保留润色与发送，秘籍通过面板或 / 选择后显示独立引用卡，不覆盖草稿。

原型边界：仍是 HTML 演示；整理排版、吸附与文字自动排版不等同于正式 SDK 算法。归档导入/导出、宿主文件管理器和未接入的素材服务保留原位置并禁用；润色与模型回复均为本地演示，不调用真实模型。正式实现直接复用 SDK 和宿主能力。
