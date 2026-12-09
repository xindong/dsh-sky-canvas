# 第三方来源

本地 Button 组件参考 shadcn/ui 的公开组件模式（Slot + CVA），遵循其 MIT 许可：
https://github.com/shadcn-ui/ui/blob/main/LICENSE.md

底层 DSH API 仅通过 peerDependencies 使用，宿主实现不复制到本项目。

历史 prototype/vendor/dsh 主题样式来自 DSH（附目录内 MIT LICENSE），仅供原型参考；正式插件继承宿主 token。prototype/icons 为 Lucide 导出的图标（ISC，见目录内 LICENSE），Unsplash 图片来源见 prototype/README.md。原型资源不随 npm 包分发。
