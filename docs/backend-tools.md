# 无界画布的 DSH Agent 工具

Agent 可以在普通对话或指定画布中生成图片、视频和配音。两种入口共用生成任务和素材库，每次请求只提交一次。

## AIGC 生成与跟踪

- `run_aigc` 用于普通对话，无需打开画布。可通过素材 ID 引用参考图。
- `draw_canvas(type="generate")` 用于画布消息或指定画布的请求。传入画布 ID、创作意图和参考节点 ID，插件创建占位节点和连线，完成后回填结果。
- `inspect_aigc` 查询可用模型、连接、进度和历史。结果状态不明时先核实供应商记录，避免重复提交和计费。
- `cancel_aigc` 停止本地跟踪，供应商仍可能继续执行和计费。

## 画布与秘籍

工具由 DSH 注册、调用和销毁。画布与会话独立，省略 canvas_id 时通过当前在线页面的选区租约发现画布。

- inspect_canvas：map/nodes/assets 继续使用 SDK；canvases 返回全部画布与节点数；files 按 1–50 个节点读取原件，返回本机只读副本路径。文字节点返回正文，文本原件 ≤2 MiB 时附最多 20,000 字符。不发送附件。页面提供多格式预览，工具 files 继续返回原件路径，不返回封面附件。
- draw_canvas：create/update/delete 复用 SDK 原子写入；支持 content、HTTP(S) URL、会话本地工作目录内的 path/source.file，便签 content、文档 edits；支持 near、自动避让、连线和按 from/to 删线。tidy 移植 Cindy 的同一套网格/连线布局算法，跳过隐藏、锁定节点，指定缺失 ID 时拒绝整批操作。
- open_canvas：仅在用户明确要求打开时调用。打开已有画布或重名顺延创建新画布，通过 shell.overlay 连接的页面接收命令；匹配调用会话，仅页面真实挂载目标画布并确认后返回成功。页面离线、取消、8 秒超时均明确报错。新建后若页面失败，错误保留已创建 canvas_id 供重试，不重复假报成功。读写不自动打开。
- search_playbook：与 Cindy 相同的 10 条精选兜底、加权模糊排序、分页、1–5 ID 批读与 missing、with_body 最多前两条（第一条完整，后续共 8,000 字预算），持久化使用次数。
- edit_playbook：create/update/delete，局部更新保留缺省字段，官方只读，用户记录 SQLite 持久化。模型说明要求用户明确授权编辑。

## 数据与副作用

导入先在数据库事务外读取网络/文件，再把整批原件、素材记录和 SDK 文档放入同一 immediate 事务；后续节点校验失败时整批回滚。每个导入 ≤64 MiB，每批新字节 ≤256 MiB；重定向最多 6 次，网络 30 秒超时，支持取消。路径用 DSH workingDirectory 的当前目录，拒绝远程环境与越界/符号链接逃逸。不承认跨宿主的 cindy-media 引用。

素材原件 SHA-256 去重，编辑文档生成新原件保留旧素材；files 逐件读取并原子落地为 dataDir/exports 下的只读副本，避免一次取出多份大 BLOB。副本便于后续工具只读访问，随插件数据目录保留；删除数据库素材不自动清理已导出的副本。

官方秘籍从 Cindy 同一地址拉取，24 小时 SQLite TTL、ETag/304、并发单飞、5/15/60 分钟失败退避；离线/无效包保留旧目录。云端校验及随包精选来自 Cindy MIT 源码。启动/搜索触发后台同步，网络不占数据库写锁。没有用户跨设备同步或墓碑协议。

## 验收边界

内存测试覆盖五工具实际注册/执行/注销、打开命令会话匹配与确认、导入/回滚/取消、工作目录逃逸、整理与按端点删线、秘籍读写及云同步缓存。真实 Node smoke 覆盖导入、整理、秘籍读写。页面检查验证新 build、既有工作台交互和打开命令消费。

本轮不是全部前端完成：素材/秘籍面板、润色及设置面板、完整快捷键与动画仍待迁移。多格式卡片/预览进度见 previews.md。后台写入经前端同步读取可见，尚未将 Agent 远端修改纳入前端撤销历史；不宣称与 Cindy 的完整 undo/redo 对齐。未发送模型消息进行付费端到端测试。

2026-12-09 验收：运行 build ddc52f851b72，48 tests / 0 fail / 226 expect。真实 Node 导入/整理/秘籍 smoke 和包清单 189 文件通过。原 7 项工作台页面回归、3 项命令消费页面回归通过（页面命令投递为本标签 poll 响应注入，真实队列与五工具执行另有内存测试覆盖）。后台窗口亦可接收命令，多个同会话页面优先选择可见页面。页面 fixture 已清理，无模型消息或付费调用。

## 统一语义 ID（2026-12-09）

新建画布 CVS、类型节点 IMG/TXT/MD 等、素材 AIMG/AMD 等、端点连线 LINE_<source>_<target>、用户秘籍 PB 统一使用 shared/board/id.ts（Cindy ADR 0025，MIT）。Web Crypto 均匀随机短码；命中已占用 ID 时重试，连续冲突扩展短码。SDK 页面和 Agent 均配置上下文工厂，备份导入重映射节点/素材/连线，缺失原件分配独立占位 ID。图片导入拆开素材与节点身份，保留图片记录对应关系供旧几何接口更新。

现有 DSH 记录和外部显式指定的节点 ID 保持可读写；本轮未对持久化旧 ID 做全库改号。临时命令、页面租约和导出临时文件继续使用 UUID，与业务语义 ID 分开。官方精选保持稳定 pb_c_* ID。润色 ID 生成/校验函数已提供，润色业务尚未迁移。

ID 阶段验收：build 06519173bcad；51 tests / 0 fail / 305 expect。真实 Node smoke、192 文件包清单通过；受管页面的 7 项工作台回归通过，并额外检查真实页面生成的 CVS/TXT/IMG/AIMG ID。页面测试自己的画布和素材已清理，无模型消息或付费调用。

## 创作流

`inspect_canvas` 的 `map` 返回框和内部依赖，`nodes` 返回归属、成员和数据边。`type="flows"` 浏览已存模板，可按 `query` 搜索或按 `id` 看结构。

用 `draw_canvas` 创建未执行的草稿。以下示例在当前会话所显示的画布上建立一张便签和一步推理。

```json
{
  "type": "flow",
  "op": "create",
  "name": "分镜描述",
  "steps": [
    { "ref": "idea", "kind": "text", "text": "雨后的海边" },
    { "ref": "writer", "kind": "llm", "prompt": "写一段镜头说明", "from": ["idea"] }
  ]
}
```

- `edit` 带 `frameId`，使用 `addSteps`、`updateSteps`、`removeNodeIds`、`addConnections`、`removeConnections` 修改框内内容。数据边使用 `{from,to}`。跨框引用和环会拒绝整批修改。
- 图片输入使用 `kind="image"` 和 `assetId` 或 `fromNodeId`。先导入外部文件。生成步骤使用 `kind="generate"`、`connectionId`、`model`、`intent` 和 `params`。模型与连接取自 `inspect_aigc`。更新时可用 `primaryAssetId` 选择该步骤已有结果。
- `save` 带 `frameId` 保存模板。将返回的模板编号作为 `deploy` 的 `flowId` 展开，可指定 `x`、`y`。展开会分配新编号且不提交生成。

`run_flow` 使用当前会话的模型。先用 `action="preview"` 与 `frame_id` 核对整框计划。向用户说明步骤、缓存与可能计费的操作。取得明确同意后才在同一会话和画布用 `action="confirm"` 回传 `confirmation_id`、`signature` 及 `confirm=true`，并经宿主批准。预览五分钟有效，草稿、模型或连接有变需重新预览。重复确认同一编号只返回已有运行。

`status` 省略 `run_id` 返回该画布最近记录，指定编号可传 `wait_seconds` 等待最多 30 秒。`cancel` 带 `run_id` 取消本地执行，已提交到供应商的请求仍可能计费。未知结果只能先核对原任务。工具不提供从头自动重试。
