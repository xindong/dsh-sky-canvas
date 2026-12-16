import { useState } from "react";
import {
  auths,
  type Protocol,
  type Provider,
  protocols,
} from "../../../shared/schemas/generation.ts";
import { btn, en, field, panel, read, row, rpc, useProviders } from "./common.ts";
import { Models } from "./Models.tsx";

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
  return (
    <div className={panel}>
      {!draft && (
        <>
          {list.data?.map((p) => (
            <div key={p.id} className={row}>
              <div className="sky:flex-1 sky:break-all">
                <strong>{p.name}</strong> · {p.protocol}
                <div className="sky:text-secondary">
                  {p.base} · {p.models.length} {en() ? "models" : "个模型"}
                </div>
              </div>
              <button type="button" className={btn} disabled={busy} onClick={() => edit(p)}>
                {en() ? "Manage" : "管理"}
              </button>
              <button
                type="button"
                className={btn}
                disabled={busy}
                onClick={() => run("remove", p)}
              >
                {en() ? "Remove" : "移除"}
              </button>
            </div>
          ))}
          <button type="button" className={btn} onClick={() => edit(initial("OpenAI"))}>
            {en() ? "+ Add connection" : "＋ 添加连接"}
          </button>
        </>
      )}
      {draft && (
        <fieldset
          disabled={busy}
          className="sky:m-0 sky:grid sky:min-w-0 sky:gap-2 sky:border-0 sky:p-0"
        >
          <label>
            {en() ? "Connection name" : "连接名称"}{" "}
            <input
              className={field}
              value={draft.name}
              onChange={(e) => set({ ...draft, name: e.target.value })}
            />
          </label>

          <div className={row}>
            <label>
              {english ? "Protocol" : "协议"}{" "}
              <select
                className={field}
                value={draft.protocol}
                onChange={(e) => edit({ ...initial(e.target.value as Protocol), id: draft.id })}
              >
                {Object.keys(protocols).map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              {english ? "Auth" : "认证"}{" "}
              <select
                className={field}
                value={draft.auth}
                onChange={(e) => set({ ...draft, auth: e.target.value as Provider["auth"] })}
              >
                {auths.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Base URL · {english ? "Official or trusted proxy" : "官方或可信代理"}
            <input
              className={field + " sky:w-full"}
              value={draft.base}
              onChange={(e) => set({ ...draft, base: e.target.value })}
            />
          </label>
          <label>
            API Key
            <input
              className={field + " sky:w-full"}
              type="password"
              autoComplete="new-password"
              value={key}
              placeholder={
                existing
                  ? english
                    ? "Keep blank to retain. Re-enter for endpoint changes."
                    : "留空保留，地址或认证变化时请重填"
                  : ""
              }
              onChange={(e) => secret(e.target.value)}
            />
          </label>
          <Models draft={draft} set={set} />
          <div className={row}>
            <button type="button" className={btn} onClick={() => run("verify", draft)}>
              {english ? "Test & refresh" : "测试连接并刷新模型"}
            </button>
            <button type="button" className={btn} onClick={() => edit()}>
              {english ? "Cancel" : "取消"}
            </button>
            <button
              type="button"
              className={btn}
              disabled={!draft.name.trim() || (!existing && !key)}
              onClick={() => run("save", draft)}
            >
              {english ? "Save" : "保存"}
            </button>
          </div>
        </fieldset>
      )}
      <span role="status">
        {list.error ? (english ? "Cannot load providers" : "无法加载供应商") : message}
      </span>
    </div>
  );
}
