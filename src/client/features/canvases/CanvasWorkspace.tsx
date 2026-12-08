import {
  ArrowUpRight,
  Check,
  LayoutGrid,
  LoaderCircle,
  Plus,
  RefreshCw,
  Sparkles,
  SquareDashed,
} from "lucide-react";
import { Button } from "../../components/ui/button.tsx";
import { useCanvases, useCreateCanvas } from "./queries.ts";
import { useCanvasState } from "./state.ts";
export function CanvasWorkspace() {
  const canvases = useCanvases();
  const create = useCreateCanvas();
  const { selectedId, select } = useCanvasState();
  const items = canvases.data?.items ?? [];
  const current = items.find((item) => item.id === selectedId) ?? items[0];
  return (
    <section className="sky-canvas sky:flex sky:flex-col sky:overflow-hidden" aria-label="无界画布">
      <header className="sky:flex sky:items-center sky:justify-between sky:gap-3 sky:border-b sky:border-border sky:bg-surface sky:px-5 sky:py-4">
        <div className="sky:flex sky:items-center sky:gap-3">
          <span className="sky:flex sky:size-9 sky:items-center sky:justify-center sky:rounded-xl sky:bg-muted sky:text-primary">
            <LayoutGrid size={18} />
          </span>
          <div>
            <h1 className="sky:text-base sky:font-semibold sky:tracking-tight">Sky canvas</h1>
            <p className="sky:text-[10px] sky:uppercase sky:tracking-[.18em] sky:text-muted-foreground">
              A place for your next idea
            </p>
          </div>
        </div>
        <span className="sky:rounded-md sky:border sky:border-border sky:px-2 sky:py-1 sky:text-[10px] sky:text-muted-foreground">
          DSH · 基础骨架
        </span>
      </header>
      <div className="sky:flex sky:min-h-0 sky:flex-1">
        <aside
          className="sky:flex sky:w-48 sky:shrink-0 sky:flex-col sky:gap-4 sky:border-r sky:border-border sky:bg-surface sky:p-3 sky:max-[600px]:w-32"
          aria-label="画布列表"
        >
          <Button
            size="sm"
            onClick={() => create.mutate()}
            disabled={create.isPending || canvases.isPending || canvases.isError}
          >
            {create.isPending ? <LoaderCircle className="sky:animate-spin" /> : <Plus />}新建画布
          </Button>
          <div className="sky:flex sky:items-center sky:justify-between sky:px-1 sky:text-xs sky:text-muted-foreground">
            <span>我的画布</span>
            <span>{items.length.toString().padStart(2, "0")}</span>
          </div>
          <nav className="sky:flex sky:min-h-0 sky:flex-1 sky:flex-col sky:gap-1 sky:overflow-auto">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => select(item.id)}
                aria-current={current?.id === item.id ? "page" : undefined}
                className="sky:flex sky:cursor-pointer sky:items-center sky:gap-2 sky:rounded-lg sky:border-0 sky:bg-transparent sky:px-2 sky:py-2.5 sky:text-left sky:text-xs sky:text-muted-foreground sky:hover:bg-muted sky:aria-[current=page]:bg-muted sky:aria-[current=page]:text-foreground"
              >
                <SquareDashed size={14} className="sky:shrink-0" />
                <span className="sky:truncate">{item.name}</span>
              </button>
            ))}
            {canvases.isPending && (
              <p className="sky:px-2 sky:text-xs sky:text-muted-foreground">正在读取…</p>
            )}
          </nav>
          <p className="sky:flex sky:items-center sky:gap-1.5 sky:px-1 sky:text-[10px] sky:text-muted-foreground">
            <Check size={12} />
            本地 SQLite 存储
          </p>
        </aside>
        <main className="sky:relative sky:flex sky:min-w-0 sky:flex-1 sky:flex-col">
          <div className="sky:flex sky:h-12 sky:shrink-0 sky:items-center sky:justify-between sky:border-b sky:border-border sky:px-4 sky:text-xs">
            <span>{current?.name ?? "创作空间"}</span>
            <span className="sky:text-muted-foreground">01 / 基础搭建</span>
          </div>
          <div className="sky-grid sky:flex sky:min-h-72 sky:flex-1 sky:items-center sky:justify-center sky:p-6">
            <div className="sky:w-full sky:max-w-sm sky:rounded-2xl sky:border sky:border-border sky:bg-surface sky:p-6 sky:shadow-sm">
              <span className="sky:mb-5 sky:inline-flex sky:rounded-lg sky:bg-muted sky:p-2.5 sky:text-primary">
                <Sparkles size={20} />
              </span>
              <p className="sky:mb-2 sky:text-[10px] sky:tracking-[.18em] sky:text-muted-foreground">
                START WITH A LITTLE SPACE
              </p>
              <h2 className="sky:mb-3 sky:text-xl sky:font-medium sky:tracking-tight">
                给下一个想法，留块空白。
              </h2>
              <p className="sky:text-xs sky:leading-6 sky:text-muted-foreground">
                {current
                  ? "画布已建立并保存在本机。接下来将在这里接入无限画布引擎、素材与 AI 协作。"
                  : "先创建一块画布。名称、列表与持久化已接通真实后端，编辑引擎将在下一阶段接入。"}
              </p>
              {canvases.error || create.error ? (
                <div role="alert" className="sky:mt-4 sky:text-xs sky:text-red-600">
                  <p>{(canvases.error ?? create.error)?.message}</p>
                  <Button
                    className="sky:mt-2"
                    variant="outline"
                    size="sm"
                    onClick={() => void canvases.refetch()}
                  >
                    <RefreshCw />
                    重新连接
                  </Button>
                </div>
              ) : (
                <Button
                  className="sky:mt-6"
                  variant="outline"
                  size="sm"
                  onClick={() => create.mutate()}
                  disabled={create.isPending || canvases.isPending}
                >
                  {create.isPending ? <LoaderCircle className="sky:animate-spin" /> : <Plus />}
                  创建空白画布
                  <ArrowUpRight />
                </Button>
              )}
            </div>
          </div>
          <footer className="sky:flex sky:items-center sky:justify-between sky:gap-2 sky:border-t sky:border-border sky:px-4 sky:py-2.5 sky:text-[10px] sky:text-muted-foreground">
            <span>单仓库 · 单 npm 包</span>
            <span>React 19 / Hono RPC</span>
          </footer>
        </main>
      </div>
    </section>
  );
}
