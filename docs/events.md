# 事件流（SSE）契约

`GET /sky-canvas/api/events` 是后端到面板的**通知通道**。本文是它的职责边界、协议和维护规则；改动事件流前先读这里，改完同步更新。

## 为什么需要它

Cindy 的页面与常驻后台同源，用 `BroadcastChannel` 在进程内直连，后台可以随时主动推（Cindy ADR 0015；此前的 MCP App 页面只能轮询）。DSH 的后端是独立的 Node 进程，浏览器只能走网络，所以用 SSE 提供同样的"后台主动通知"。没有它，面板只能定时拉取：延迟最高一个轮询周期，并且空闲时也在发请求。

## 职责

事件流**只做三件事**：

1. **数据已变的提示**（`changed`）：告诉面板"某类数据提交了写入，请重新拉取"。不带内容、不带 ID、不带 revision。
2. **短暂状态**（`ready.importing`、`importing`）：只存在于后端内存、面板无处可拉的状态，目前只有"Agent 正在导入"。
3. **页面身份与定向命令**（`command`）：连接时用 `?clientId=` 报上页面身份，**连着流就是在线**；需要页面执行的命令（`open_canvas`）定向推给对应页面。命令是本文唯一"必须送达并回执"的事件，规则见下文"命令与在线状态"。

## 不负责

- **不是数据通道**：文档、画布列表、素材等一律走 REST。事件只是"去拉"的信号，所以丢失、重复、乱序只会影响延迟，不会影响正确性。
- **不是回执通道**：命令的回执是 `POST /workbench/ack`，流只负责单向下发。
- **不是上报通道**：面板到后端的信息（选区租约，15 秒一次）仍走 `PUT /selection/:lease`。
- **不保证送达**：没有事件 ID、不重放（`Last-Event-ID` 不使用）。需要一致性的地方靠"重连 → `ready` → 全量对账"。

## 协议（`src/shared/events.ts`，Zod 校验）

| 事件        | 载荷                          | 何时发                                                                   |
| ----------- | ----------------------------- | ------------------------------------------------------------------------ |
| `ready`     | `{importing: {画布ID: 数量}}` | 每次连接成功后第一条；面板据此补齐可能错过的一切                         |
| `changed`   | `{topics: Topic[]}`           | 有事务提交了写入；40ms 内的多次写入合并成一条                            |
| `importing` | `{canvasId, count}`           | 某画布的 Agent 导入数变化；`0` 表示解锁                                  |
| `command`   | `{id, canvasId}`              | 只发给 `clientId` 对应的页面：`open_canvas` 要它打开某画布；按 `id` 去重 |
| `ping`      | —                             | 每 15 秒，仅用于存活检测；客户端不转发给业务                             |

连接头部另有 `retry: 2000`。响应头带 `Cache-Control: no-cache, no-transform` 与 `X-Accel-Buffering: no`，请求中间层不要缓冲。

### 主题与表

主题由**写入了哪张表**推导（`src/server/events/topics.ts`），不是各处手动发事件，所以不会"忘记发"。数据库层（`db/index.ts`）在执行语句时记录被 `insert/update/delete/replace` 的表，事务**提交后**才通知；读取与回滚不会通知。

| 主题        | 表                                              | 面板的反应                                                            |
| ----------- | ----------------------------------------------- | --------------------------------------------------------------------- |
| `document`  | `canvas_documents`                              | 画布同步先探测 `GET /canvases/:id/revision`，变了才拉整份并按节点应用 |
| `canvases`  | `canvases`                                      | 失效画布列表查询                                                      |
| `assets`    | `canvas_images`、`asset_items`、`asset_objects` | 失效素材与图片查询                                                    |
| `playbooks` | `playbooks`、`playbook_cache`                   | 失效秘籍查询                                                          |
| `settings`  | `plugin_settings`, `generation_providers`       | 失效设置查询                                                          |

`generation_jobs` 的状态由生成记录页轮询。占位、回填和素材入库沿用 document 和 assets 事件。

`asset_previews` 是派生缓存，写入不发送主题，也不触发素材列表刷新。

`events.test.ts` 要求 schema 里的每张表都在映射中（可以显式映射为 `null`），新增表时必须做出选择。

## 面板侧（`src/client/lib/events.ts`）

一个共享连接，最后一个订阅者离开就关闭。**存活由客户端负责**：

- 连接后 8 秒内没收到 `ready`，或此后 45 秒没有任何事件（含 `ping`），判定为 `down`。被缓冲的流看起来正是这样。
- `down` 时按 1s、2s、4s… 最长 30 秒退避重连；成功后 `ready` 触发全量对账。
- 状态对外是 `connecting | live | down`，消费者据此降级：

| 消费者               | live                                               | down                                      |
| -------------------- | -------------------------------------------------- | ----------------------------------------- |
| 画布同步 `syncBoard` | 收到 `document`/`ready` 立即对账；兜底每 16 秒一次 | 每 2 秒对账（等同推送出现之前）           |
| 画布列表             | 事件失效；兜底 30 秒                               | 3 秒                                      |
| 导入锁               | 事件驱动锁定/解锁                                  | 立即放开（fail open，不把用户锁在猜测上） |
| `open_canvas` 命令   | `command` 事件；位置变化时 `presence`，0 轮询      | 每秒 `poll`（含位置与租约）               |

兜底轮询是安全网，不是主路径。`document` 事件之外的主题由 `ServerEvents` 组件统一映射为查询失效；重连后的 `ready` 失效全部查询。

### 命令与在线状态

`open_canvas` 工具要找到"正在看这个会话的页面"并等它确认，这里的保证比其他事件强：

- **在线 = 连着流**：页面用 `PAGE_ID`（每次加载一个 UUID）连接 `/events?clientId=`；流断开页面立即离线，不再靠租约过期。`HostCommands` 在壳层生命周期内常驻，所以工作台关闭时也在线。
- **位置只在变化时上报**：`POST /workbench/presence`（会话、当前画布、是否可见），在 `ready`、切换画布、页面可见性变化时发送，**不周期上报**。
- **双路投递**：命令推到该页面的所有流；同时只要还没回执，`POST /workbench/poll` 也会返回它。新流连上时服务端重放未回执的命令。页面 `commandRunner` 按 `id` 去重，所以同一条命令走两条路到达只执行、回执一次。
- **降级**：流不是 `live`（被缓冲、断线）时页面每秒 `poll` 一次，同时续 6 秒租约，行为等同推送出现之前；`live` 后停止轮询。服务端对"有流"和"有租约"两种在线方式都认。
- 回执 `POST /workbench/ack` 仍是请求-响应；8 秒无回执、被取消、插件卸载都会让工具明确报错。

### 导入锁

`ImportTracker` 在 `draw_canvas` 批次读取外部字节（文件、URL、二进制 content）到事务提交期间计数，失败也释放。面板收到 `ready.importing` 或 `importing` 就盖状态卡并让画布 `inert`，期间不应用远端变更；解锁时对账一次，整批节点同时到位、同时播放溶解动画。

## 后端（`src/server/events/`、`features/events/`）

- `EventHub` 是唯一的生产者：只把"已发生的事"（提交的写入、导入计数）翻译成事件，不决定、不存储。数据库关闭时通知所有流结束。
- 最多 32 条并发流，超出或关闭后返回 `503`（面板会按退避重试并降级）。`GET /health` 的 `events.streams` 是当前流数。
- 写入时的合并窗口 40ms；`importing` 立即发送，不合并。

## 维护手册

**新增主题**：在 `shared/events.ts` 的 `TOPICS` 加名字 → `topics.ts` 映射相关表 → `ServerEvents.tsx` 的 `TOPIC_QUERIES` 填要失效的查询（TypeScript 会强制补全）→ 本文表格加一行。

**新增事件类型**：先问它是不是"提示或短暂状态"；如果需要携带数据或要求送达，它不属于这里。加入 `serverEventSchema`，在 `EventHub` 产生，在 `events.ts` 的 `NAMES` 注册监听，补测试，更新协议表。

**新增表**：必须在 `TABLE_TOPICS` 里表态，否则测试失败。

**排查**：

- `curl -N http://127.0.0.1:<端口>/sky-canvas/api/events` 应立即看到 `retry` 和 `ready`；`/health` 看流数。
- 面板疑似没推送：浏览器 Network 里看 `events` 是否为 pending 且持续有数据；若中间层缓冲，8 秒后会自动降级为 2 秒轮询，功能不受影响，只是不再实时。
- 写入后没有 `changed`：确认语句是以 `insert/update/delete/replace` 开头（`db/index.ts` 的 `MUTATION`），且表在映射里。

## 测试

- `src/server/events/events.test.ts`：表映射完整性；读取与回滚静默、合并、导入透传、关闭结束；流的格式与 Zod 解析、`ready` 带导入状态、并发上限。
- `src/server/features/canvases/importing.test.ts`：计数、订阅通知、失败也释放。
- `src/client/lib/events.test.ts`：就绪、无效载荷忽略、缓冲检测、退避重连、共享连接。
- `src/server/features/workbench/commands.test.ts`：连着流即在线、断开即离线；命令推流、重放、未回执时仍在 poll；流路由按 `clientId` 定向、拒绝非法 ID。`src/client/features/workbench/commandRunner.test.ts`：双路到达只执行一次，板未就绪时带错误回执。
- `src/client/features/canvases/importLock.test.ts`、`board/sync-push.test.ts`：导入锁；推送拉取、重连补拉、锁定时不应用、突发合并。
- `scripts/node-smoke.ts`（`bun run check:node`）：真实 Node 24 + `@hono/node-server`（插件同款适配器）下，`ready` 立即送达、写入后 `changed` 到达，关闭后流结束。
- 开发宿主（`bun run dev`，已挂载真实的 `HostCommands` 和 `open_canvas` 工具，`POST /sky-canvas/api/dev/tools/open_canvas?sessionId=dev-session`）实测：流 live 时空闲 10 秒无 `/workbench/*` 请求；`open_canvas` 约 100–130ms 完成（含切画布与渲染），每次只有一个 `presence` 和一个 `ack`；会话不匹配时明确报错；堵掉事件流后退回轮询，约 1 秒完成。
- 开发宿主推送实测：推送后 59ms 探测、65ms 拉取；空闲 5 秒 0 请求；导入开始 12ms 出现锁定卡，结束 15ms 内解锁并对账；堵掉事件流后 2 秒内由轮询拉到。

## 未验证

真实 DSH 宿主的 Web 服务是否缓冲 SSE。缓冲时会自动降级（见上），但需要在宿主里用一次"Agent 画一个节点，看几秒内出现"确认；`/health` 的 `events.streams` 大于 0 说明连接已建立。
