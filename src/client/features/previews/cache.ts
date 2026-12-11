import { ImageSource, Texture } from "pixi.js";
export type TextureLease = {
  texture?: unknown;
  width?: number;
  height?: number;
  release(): void;
};
type Entry = {
  texture: Texture;
  bitmap: ImageBitmap;
  refs: number;
  timer?: ReturnType<typeof setTimeout>;
};
/** Per-board leases: late work after disposal is destroyed rather than retained. */
export class PreviewTextureCache {
  private entries = new Map<string, Entry>();
  private loading = new Map<string, Promise<Entry | undefined>>();
  private disposed = false;
  private retired = new Set<Entry>();
  async acquire(key: string, load: () => Promise<ImageBitmap | undefined>): Promise<TextureLease> {
    if (this.disposed) return { release() {} };
    let task = this.loading.get(key);
    const cached = this.entries.get(key);
    if (!task) {
      task = cached
        ? Promise.resolve(cached)
        : load().then((bitmap) => {
            if (!bitmap) return;
            if (this.disposed || this.loading.get(key) !== task) {
              bitmap.close();
              return;
            }
            const source = new ImageSource({ resource: bitmap, autoGenerateMipmaps: true });
            const entry = { texture: new Texture({ source }), bitmap, refs: 0 };
            this.entries.set(key, entry);
            return entry;
          });
      this.loading.set(key, task);
      void task
        .finally(() => {
          if (this.loading.get(key) === task) this.loading.delete(key);
        })
        .catch(() => undefined);
    }
    const entry = await task;
    if (!entry || this.disposed || this.entries.get(key) !== entry) return { release() {} };
    clearTimeout(entry.timer);
    entry.refs++;
    let released = false;
    return {
      texture: entry.texture,
      width: entry.bitmap.width,
      height: entry.bitmap.height,
      release: () => {
        if (released) return;
        released = true;
        entry.refs--;
        if (!entry.refs && !this.disposed) {
          if (this.retired.has(entry)) this.remove(key, entry);
          else entry.timer = setTimeout(() => this.remove(key, entry), 30_000);
        }
      },
    };
  }
  invalidate(key: string) {
    this.loading.delete(key);
    const entry = this.entries.get(key);
    if (entry) {
      this.entries.delete(key);
      clearTimeout(entry.timer);
      // Existing views retain their texture until releasing it.
      if (!entry.refs) this.remove(key, entry);
      else this.retired.add(entry);
    }
  }
  private remove(key: string, entry: Entry) {
    if (this.entries.get(key) === entry) this.entries.delete(key);
    this.retired.delete(entry);
    entry.texture.destroy(true);
    entry.bitmap.close();
  }
  destroy() {
    this.disposed = true;
    for (const [key, entry] of this.entries) {
      clearTimeout(entry.timer);
      this.remove(key, entry);
    }
    this.entries.clear();
    for (const entry of this.retired) this.remove("", entry);
  }
}
