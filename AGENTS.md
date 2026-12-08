# 项目协作约定

1. 只使用显式 import，禁止自动导入插件。一个根 package.json、一个 npm 包，不创建 workspace 子包。
2. 按业务垂直切片，前后端 features 同名；功能目录不再增加无意义嵌套。每个 TS/TSX 文件不超过 200 行，超出按职责拆分。
3. Hono 定义与挂载路由必须链式调用，保留 AppType 全链路推导。共享 Zod schema 是输入校验的唯一来源。
4. SQLite 事务内禁止外部网络 I/O；读后写必须 behavior: immediate。同连接的操作必须遵守串行调度，避免交错事务。
5. 一个 dataDir 只允许一个写入宿主实例。Litestream 若未来启用也不能代替多主数据库。
6. 数据库只能放本地文件系统或单机独占块存储；禁止 NFS/SMB。不要提交 data、密钥、node_modules 或 dist。
7. 重置本地数据库必须同时处理对应 -wal、-shm 与 Litestream 隐藏状态；执行删除前确认目标目录与数据处置授权。
8. 本任务修改后执行 bun run check（tsc --noEmit && biome check . && bun test），失败必须修复或明确报告。完整自检的一秒目标不是成功承诺。

DSH Host 是 Node，禁止静态引入 bun:sqlite；Bun 仅为开发/测试运行时。包发布须真实 Node 验证。参考 ARCHITECTURE.md，不绕过宿主鉴权，不抢 frontend fallback，不重复打包 React。当前只实现元数据骨架，不把编辑器、媒体、AI 写入和桌面 IPC 标为已完成。

遵守 MIT，保留第三方来源说明。不得修改参考仓库；子 Agent 不得继续创建子 Agent。没有用户发布指令时不安装、不发布 npm、不提交插件审核。
