// Adapted from Cindy sky-canvas/packages/preview (MIT).
import type { ASSET_KINDS } from "../../../shared/schemas/asset.schema.ts";
export type AssetKind = (typeof ASSET_KINDS)[number];

/**
 * 预览服务（ADR 0012 §4）：一种格式一个渲染器。
 * 新增节点类型或文件格式时，只需实现一个 PreviewRenderer 并注册；导入、缓存、解析流程不变。
 *
 * - runtime "page"：浏览器能解码的格式，在画布页用签名地址直接读原件生成（图片缩略图、视频封面帧）。
 * - runtime "node"：浏览器做不了的格式（PDF、Office、3D），在 Node 工作进程生成（ADR 0011）。
 */
export type PreviewRuntime = "page" | "node";

export type PreviewInput = {
  /** 原件可读地址：页面里是宿主签发的同源地址 */
  url: string;
  kind: AssetKind;
  mime: string;
  /** 原件文件名（含扩展名）：按扩展名选解析器的格式（3D 模型）需要 */
  name?: string;
  /** 原件字节数：渲染器据此跳过过大的文件 */
  bytes?: number;
  /** 输出长边上限 */
  maxEdge: number;
  /** 文档的第几页（从 1 开始）；不分页的格式忽略 */
  page?: number;
  signal?: AbortSignal;
};

export type PreviewOutput<Image = unknown> = {
  /** 存档用的编码结果（webp / png）；若走异步后台编码则改由 blobPromise 提供 */
  blob?: Blob;
  /** 异步编码落盘 Promise：提供时页面可先拿 image 立刻上屏，后台完成高压缩编码后再落盘 */
  blobPromise?: Promise<Blob>;
  /** 已解码的位图，页面可直接做纹理，避免再解码一次 */
  image?: Image;
  width: number;
  height: number;
  /** 原件固有尺寸与时长：导入时测不出的，在这里补齐 */
  intrinsicWidth?: number;
  intrinsicHeight?: number;
  duration?: number;
  /** 文档总页数（分页格式才有） */
  pageCount?: number;
  /** true：原件本身不超过预算，不必存档预览，直接用原件 */
  useOriginal?: boolean;
};

export interface PreviewRenderer<Image = unknown> {
  /** 稳定标识，参与缓存键，只用小写字母、数字和连字符 */
  readonly id: string;
  /** 输出算法变化时递增，新请求自然使用新缓存 */
  readonly revision: number;
  readonly runtime: PreviewRuntime;
  readonly kinds: readonly AssetKind[];
  supports?(input: { kind: AssetKind; mime: string; name?: string }): boolean;
  render(input: PreviewInput): Promise<PreviewOutput<Image>>;
}

/** 缓存键：渲染器 id + 版本。后台按它匹配已存档的预览。 */
export const previewKey = (renderer: Pick<PreviewRenderer, "id" | "revision">) =>
  `${renderer.id}-r${renderer.revision}`;

export class PreviewRegistry<Image = unknown> {
  private readonly renderers: PreviewRenderer<Image>[] = [];

  register(renderer: PreviewRenderer<Image>): () => void {
    if (!/^[a-z0-9-]{1,40}$/.test(renderer.id))
      throw new Error(`预览渲染器 id 无效：${renderer.id}`);
    if (this.renderers.some((r) => r.id === renderer.id))
      throw new Error(`预览渲染器重复注册：${renderer.id}`);
    this.renderers.push(renderer);
    return () => {
      const i = this.renderers.indexOf(renderer);
      if (i >= 0) this.renderers.splice(i, 1);
    };
  }

  /** 后注册的优先，方便覆盖内置渲染器。 */
  find(
    kind: AssetKind,
    mime: string,
    runtime: PreviewRuntime,
    name?: string,
  ): PreviewRenderer<Image> | undefined {
    for (let i = this.renderers.length - 1; i >= 0; i--) {
      const r = this.renderers[i];
      if (
        r.runtime === runtime &&
        r.kinds.includes(kind) &&
        (r.supports?.({ kind, mime, name }) ?? true)
      )
        return r;
    }
    return undefined;
  }

  /** 每种素材当前生效的缓存键（一类素材可有多个渲染器，按文件格式分工），随 asset.resolve 发给后台。 */
  keys(runtime: PreviewRuntime): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const r of this.renderers)
      if (r.runtime === runtime)
        for (const kind of r.kinds) {
          out[kind] ??= [];
          out[kind].push(previewKey(r));
        }
    return out;
  }
}
