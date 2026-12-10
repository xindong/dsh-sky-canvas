// Source: Cindy sky-canvas board/motion.ts (MIT), nodes only; the viewport refit follows the animation.
/**
 * 整理动画：节点从原位置移到新位置，逐帧驱动（事务不进撤销历史）。动画期间暂停向后台保存和远端刷新；
 * 结束时先还原原位置（不进历史），再一次性写入最终位置，撤销仍是「一步回到整理前」。
 * 节点超过 NODE_LIMIT 个、或减少动画（board.motion）时直接到位。
 */
import type { PixiBoard } from "pixiboardjs";

export const motion = { nodes: false };
const NODE_LIMIT = 150;
const DURATION = 520;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export type Move = { id: string; from: { x: number; y: number }; to: { x: number; y: number } };

export function animateMoves(board: PixiBoard, moves: Move[], commit: () => void): Promise<void> {
  if (board.motion.reduced() || moves.length > NODE_LIMIT || motion.nodes) {
    commit();
    return Promise.resolve();
  }
  motion.nodes = true;
  const write = (label: string, place: (m: Move) => { x: number; y: number }) =>
    board.transaction(
      label,
      () => {
        for (const m of moves) board.nodes.update(m.id, place(m));
      },
      { origin: "ui", recordHistory: false },
    );
  return new Promise((resolve) => {
    const start = performance.now();
    const finish = () => {
      try {
        write("Tidy reset", (m) => m.from);
      } catch {
        /* 节点已被删除等：下面的写入按现状处理 */
      }
      motion.nodes = false;
      commit();
      resolve();
    };
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      if (t >= 1) return finish();
      try {
        const e = ease(t);
        write("Tidy frame", (m) => ({
          x: m.from.x + (m.to.x - m.from.x) * e,
          y: m.from.y + (m.to.y - m.from.y) * e,
        }));
      } catch {
        return finish();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
