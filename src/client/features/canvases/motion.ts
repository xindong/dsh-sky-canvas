// Source: Cindy sky-canvas ui/motion.ts (MIT).
import type { Transition } from "motion/react";

/**
 * 界面动效的统一参数（Motion，https://motion.dev）。轻、快、不弹跳：
 * - 浮层（下拉、右键菜单、提示）：淡入 + 轻微位移/缩放，150–180ms；
 * - 尺寸变化（缩略图行展开收起、缩略图增删）：200ms 缓出；
 * 系统开启“减少动态效果”时由 MotionConfig reducedMotion="user" 自动关闭位移与缩放。
 */
export const ease = [0.2, 0, 0, 1] as const;
export const quick: Transition = { duration: 0.16, ease };
export const size: Transition = { duration: 0.2, ease };

/** 浮层：从锚点方向轻轻弹出（dy 为起始位移，向上展开的用正数） */
export const pop = (dy = 4) => ({
  initial: { opacity: 0, y: dy, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: dy / 2, scale: 0.98, transition: { duration: 0.12, ease } },
  transition: quick,
});
