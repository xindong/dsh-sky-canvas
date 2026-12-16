import { Plug, Plus, RefreshCw } from "lucide-react";
import { useState } from "react";
import {
  mappingError,
  type Protocol,
  type Provider,
  protocols,
} from "../../../shared/schemas/generation.ts";
import { Button } from "../../components/ui/button.tsx";
import { en, read, rpc, useProviders } from "./common.ts";
import { ProviderFields } from "./ProviderFields.tsx";

function initial(protocol: Protocol): Provider {
  const p = protocols[protocol];
  return {
    id: crypto.randomUUID(),
    protocol,
    name: protocol,
    auth: p.auth,
    base: p.url,
    models: [...p.models],
  };
}
export function Providers() {
  const english = en();
  const list = useProviders();
  const [draft, set] = useState<Provider>();
  const [key, secret] = useState("");
  const [busy, lock] = useState(false);
  const [message, info] = useState("");
  function edit(p?: Provider) {
    set(p);
    secret("");
    info("");
  }
  async function run(op: "save" | "verify" | "remove", config: Provider) {
    lock(true);
    info("");
    try {
      if (op === "remove") {
        if (!confirm(english ? "Remove this connection?" : "移除此连接？")) return;
        await read(
          await rpc.remove[":id"].$post(
            { param: { id: config.id } },
            { headers: { "Content-Type": "application/json" } },
          ),
        );
      } else {
        const { models } = await read<{ models: string[] }>(
          await rpc.providers.$post({ json: { op, config, key: key || undefined } }),
        );
        if (op === "verify") {
          if (models.length) set({ ...config, models });
          info(
            models.length
              ? english
                ? "Connected. Review the refreshed selection and save."
                : "连接成功，已刷新勾选项，确认后保存。"
              : english
                ? "Connected. No matching models listed."
                : "连接成功，未列出匹配模型，仍可手动勾选。",
          );
          return;
        }
      }
      edit();
      await list.refetch();
    } catch {
      info(
        english
          ? "Check URL, credentials and /models access."
          : "请检查地址、密钥和 /models 接口权限。",
      );
    } finally {
      lock(false);
    }
  }
  const existing = list.data?.some((p) => p.id === draft?.id);
  const blocked = busy || !!(draft && mappingError(draft));
  const empty = !list.isLoading && !list.error && !list.data?.length;
  return (
    <section
      role="tabpanel"
      aria-label={english ? "AIGC Providers" : "AIGC 供应商"}
      className="sky:flex sky:flex-1 sky:min-h-0 sky:flex-col sky:text-xs"
    >
      {draft ? (
        <fieldset
          disabled={busy}
          className="sky:m-0 sky:flex-1 sky:min-h-0 sky:min-w-0 sky:border-0 sky:p-0 sky:overflow-y-auto"
        >
          <div className="sky:grid sky:gap-4 sky:p-5">
            <ProviderFields
              draft={draft}
              set={set}
              switchProtocol={(protocol) => edit({ ...initial(protocol), id: draft.id })}
              existing={!!existing}
              apiKey={key}
              secret={secret}
            />
          </div>
        </fieldset>
      ) : (
        <div className="sky:flex sky:min-h-0 sky:flex-1 sky:flex-col sky:overflow-y-auto sky:p-5 sky:gap-3">
          {list.data?.map((p) => (
            <div
              key={p.id}
              className="sky:flex sky:flex-wrap sky:items-center sky:gap-2 sky:rounded-lg sky:border sky:border-border sky:p-3"
            >
              <div className="sky:flex-1 sky:min-w-32 sky:break-all">
                <strong className="sky:text-[13px] sky:font-medium">{p.name}</strong>
                <span className="sky:ml-2 sky:text-secondary">
                  {p.protocol} · {p.models.length} {english ? "models" : "个模型"}
                </span>
                <div className="sky:mt-1 sky:text-secondary">{p.base}</div>
              </div>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => edit(p)}>
                {english ? "Manage" : "管理"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="sky:border-0 sky:bg-transparent"
                disabled={busy}
                onClick={() => run("remove", p)}
              >
                {english ? "Remove" : "移除"}
              </Button>
            </div>
          ))}
          <div
            className={
              empty
                ? "sky:m-auto sky:grid sky:justify-items-center sky:gap-3 sky:text-center"
                : "sky:self-end"
            }
          >
            {empty && (
              <>
                <Plug size={24} className="sky:text-secondary" />
                <strong className="sky:text-sm sky:font-medium">
                  {english ? "No connections yet" : "尚未添加连接"}
                </strong>
                <span className="sky:text-secondary">
                  {english
                    ? "Connect a provider to generate images, video or speech."
                    : "连接供应商后，即可在画布中生成图片、视频或语音。"}
                </span>
              </>
            )}
            <Button
              size="sm"
              className="sky:border-0"
              disabled={busy}
              onClick={() => edit(initial("OpenAI"))}
            >
              <Plus />
              {english ? "Add connection" : "添加连接"}
            </Button>
          </div>
        </div>
      )}
      <span role="status" className="sky:px-5 sky:pb-2 sky:empty:hidden sky:text-secondary">
        {list.error ? (english ? "Cannot load providers" : "无法加载 AIGC 供应商") : message}
      </span>
      {draft && (
        <footer className="sky:flex sky:shrink-0 sky:flex-wrap sky:items-center sky:gap-2 sky:border-t sky:border-border sky:px-5 sky:py-3">
          <Button
            size="sm"
            variant="outline"
            disabled={blocked}
            onClick={() => run("verify", draft)}
          >
            <RefreshCw />
            {english ? "Test & refresh" : "测试连接并刷新模型"}
          </Button>
          <div className="sky:ml-auto sky:flex sky:gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="sky:border-0 sky:bg-transparent"
              disabled={busy}
              onClick={() => edit()}
            >
              {english ? "Cancel" : "取消"}
            </Button>
            <Button
              size="sm"
              className="sky:min-w-16 sky:border-0"
              disabled={blocked || !draft.name.trim() || (!existing && !key)}
              onClick={() => run("save", draft)}
            >
              {english ? "Save" : "保存"}
            </Button>
          </div>
        </footer>
      )}
    </section>
  );
}
