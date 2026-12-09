# 素材与画布备份迁移

## 数据归属

素材独立于画布和会话。asset_items 保留业务身份、名称、类型、MIME、尺寸和导入时间；asset_objects 按 SHA-256 共用原件字节。相同字节的不同素材记录可共用原件；只有最后一条记录被删除时才回收原件。

GET /assets 返回全部素材、每块画布的使用节点数，以及按实际原件去重的 totalBytes。使用情况直接从权威 SDK 文档的节点引用计算，不用浏览器上报计数。一个节点多个槽引用同一素材只计一次。删除时在同一个 immediate 事务中重新核对使用情况，返回 deleted / blocked，不删除仍在用的素材。

新导入图片的原件只写入 asset_objects，原有 canvas_images 保留兼容接口需要的定位记录，不再重复写入图片字节。最初 DSH 图片实现的数据启动时登记成独立素材，保留原 ID 和原件；删除画布不会连带删除独立素材。旧记录中的重复字节暂保留以便兼容，不将其冒充已经完成物理清理。

## 接口

- POST /assets：multipart file、kind，可选 width / height / duration。类型必须显式登记，不能根据「镜头 0.4s」这类名字误判。原件上限 512MiB；当前图片校验支持 PNG / JPEG / WebP / GIF。
- POST /canvases/:id/import：页面通用文件导入，按真实图片头、MIME 与扩展名分类，原件/素材/节点原子保存。原件 GET 支持标准 byte range，供媒体读取和跳转。
- GET/PUT /assets/:id/preview：按 renderer revision 与页码保存/读取预览；上传验证图片头、尺寸和 16MiB 上限，元信息在 X-Sky-Preview-Meta 返回。原件和预览分开，预览随素材级联删除。
- GET /assets/:id/content：原件。沿用宿主 owner 认证，nosniff；文档内容具有 sandbox CSP，不授予它宿主脚本权限。
- POST /canvases/:canvasId/assets/:id：将已有素材放入画布，生成独立节点并登记 SDK 素材表；可指定 x/y。
- POST /assets/delete：批量请求删除未使用素材。
- GET /canvases/:id/archive：生成整块画布的 .skycanvas.zip；X-Sky-Missing-Assets 报告缺失原件数量。
- POST /archives：multipart ZIP，创建全新画布，返回实际唯一名称及节点/素材数量。

所有业务接口均挂载于 /sky-canvas/api。后端运行在 DSH 进程内；文件读取、ZIP 解码在写事务外完成，写事务只做本地校验和数据库操作。

## 备份互通

使用 Cindy 的 sky-canvas-archive / version 1 / canvas.json 格式。保留节点几何、正文、文档元信息、连线和素材原件；清单 kind 优先，随后才使用文档素材类型、节点类型。无扩展名及 application/octet-stream 的 Markdown 不会被误登记成普通文件。支持 STORED 和 DEFLATE，以及包含单层或多层父目录的包。

导入生成独立节点 ID 和素材 ID，重映射节点素材引用、metadata.connections 端点，避免新旧画布互相修改。新增素材、原件和画布在一个事务中落盘；文档非法、缺少清单中声明的文件或连线端点不合法时整体回滚。没有清单的节点资源保留为未解析占位，不指向另一个本地素材。ZIP 包及声明展开总量上限 512MiB，限制条目数量，不写任意文件系统路径。

导出与打包不占用数据库写事务。导出以一个一致的文档/素材快照为准；打包在取出快照后完成。若原件已经缺失，导出仍保留节点并明确提示缺失数量。

## 页面入口和验收

画布菜单沿用 Cindy 的三个原入口：导出 PNG、导出画布、导入画布。本阶段接通后两项；PNG 仍禁用，未用其他动作替代。备份前提交文字、flush 并验证保存成功；阻塞期间使用同类状态卡，完成后从顶部提示。导入成功打开新画布，提示显示最终去重名称。浏览器使用标准下载，不额外申请宿主文件系统权限。

素材面板尚未迁移，素材按钮继续禁用；多格式卡片与分页已接入，实际格式与限制见 previews.md。秘籍、润色、PNG、整理和完整动画仍以迁移清单为准。

验证：assets.test.ts / archives.test.ts 覆盖原件去重、使用统计、在用保护、旧 DSH 图片数据、ZIP 往返、真实类型、连线重映射、事务回滚和异常包。真实 Node smoke 执行素材上传、放入画布及 ZIP 导入导出；scripts/archive-page-check.js 走真实页面菜单，拦截测试下载避免残留文件，最后只删除自己创建的画布与素材。原 scripts/page-check.js 继续验证工作台导航、便签和图片回归。

2026-12-09 验收：运行 build 6a10d3803089，36 项自动回归通过；真实 Node 24 的素材存储和 ZIP 往返通过；npm 包清单 137 个文件通过。受管浏览器的 5 项备份页面检查与 7 项工作台页面检查通过。测试自己的画布和新增素材已在 finally 清理，没有发送模型消息、发布 npm 或提交审核。
