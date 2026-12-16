// Source: Cindy sky-canvas board/generationMotion.ts (MIT).
const ease = (ms: number, duration: number) => {
  const p = Math.max(0, Math.min(1, ms / duration));
  return p * p * (3 - 2 * p);
};

// 两条曲线叠加：启动时由空卡片渐亮，接单时增加光量，不重置第一段。
export class GenerationMotion {
  private status = "";
  private entry = -Infinity;
  private accepted = Infinity;
  private skipSubmitting = false;

  update(status: string, now: number, still: boolean) {
    if (still || !this.status || (status !== "running" && status !== "submitting")) {
      // 初次加载已有任务，或开启减少动画，直接显示当前状态。
      this.entry = -Infinity;
      this.accepted = status === "running" ? -Infinity : Infinity;
      this.skipSubmitting = status === "running";
    } else if (status !== this.status) {
      if (status === "submitting" || this.status !== "submitting") {
        this.entry = now;
        this.accepted = Infinity;
        this.skipSubmitting = false;
      }
      if (status === "running") {
        // 占位文案还没退完就已接单，跳过中间文案。只调显示节奏，不延迟请求。
        this.skipSubmitting = now - this.entry < 150;
        this.accepted = Math.max(now, this.entry + (this.skipSubmitting ? 160 : 460));
      }
    }
    this.status = status;
  }

  sample(now: number) {
    const age = now - this.entry;
    const run = now - this.accepted;
    const start = ease(age, 480),
      boost = ease(run, 520);
    const idle = age < 150;
    const running = this.skipSubmitting || run >= 130;
    const change = !this.skipSubmitting && run >= 0;
    const fade = idle ? 1 - ease(age, 150) : ease(age - 150, 220);
    const titleAlpha = change ? (running ? ease(run - 130, 210) : 1 - ease(run, 130)) : fade;
    const lift = change ? (running ? 6 * (1 - titleAlpha) : -6 * (1 - titleAlpha)) : 0;
    return {
      status: idle ? "idle" : running ? "running" : "submitting",
      start,
      boost,
      titleAlpha,
      lift,
      modelAlpha: fade,
      shade: ease(age, 300),
      halo: 1 - ease(age, 340),
      light: 0.64 * ease(age, 620) + 0.36 * boost,
      pulse: Math.sin(Math.PI * start) + Math.sin(Math.PI * boost),
    };
  }
}
