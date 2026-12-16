import {
  auths,
  type Protocol,
  type Provider,
  protocols,
} from "../../../shared/schemas/generation.ts";
import { en } from "./common.ts";
import { ModelMapping } from "./ModelMapping.tsx";
import { Models } from "./Models.tsx";
import { Select } from "./Select.tsx";

const label = "sky:grid sky:min-w-0 sky:gap-1.5 sky:font-medium";
const field =
  "sky:w-full sky:min-w-0 sky:h-9 sky:rounded-md sky:border sky:border-border sky:bg-surface sky:px-2.5 sky:text-[13px] sky:font-normal sky:text-foreground sky:focus:border-primary sky:focus:outline-none sky:focus:ring-2 sky:focus:ring-primary/15";

type Props = {
  draft: Provider;
  set: (p: Provider) => void;
  switchProtocol: (p: Protocol) => void;
  apiKey: string;
  secret: (key: string) => void;
  existing: boolean;
};
export function ProviderFields({ draft, set, switchProtocol, apiKey, secret, existing }: Props) {
  const english = en();
  return (
    <>
      <div className="sky:grid sky:grid-cols-[repeat(auto-fit,minmax(min(140px,100%),1fr))] sky:gap-3">
        <label className={label}>
          {english ? "Connection name" : "连接名称"}{" "}
          <input
            className={field}
            value={draft.name}
            onChange={(e) => set({ ...draft, name: e.target.value })}
          />
        </label>

        <div className={label}>
          {english ? "Protocol" : "协议"}
          <Select
            label={english ? "Protocol" : "协议"}
            choices={Object.keys(protocols)}
            value={draft.protocol}
            onChange={(p) => switchProtocol(p as Protocol)}
          />
        </div>
        <div className={label}>
          {english ? "Auth" : "认证"}
          <Select
            label={english ? "Auth" : "认证"}
            choices={auths}
            value={draft.auth}
            onChange={(auth) => set({ ...draft, auth: auth as Provider["auth"] })}
          />
        </div>
      </div>
      <label className={label}>
        <span>
          Base URL{" "}
          <span className="sky:ml-1 sky:font-normal sky:text-secondary">
            {english ? "Official or trusted proxy" : "官方或可信代理"}
          </span>
        </span>
        <input
          className={field}
          value={draft.base}
          onChange={(e) => set({ ...draft, base: e.target.value })}
        />
      </label>
      <label className={label}>
        API Key
        <input
          className={field}
          type="password"
          autoComplete="new-password"
          value={apiKey}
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
      <ModelMapping draft={draft} set={set} field={field} />
      <Models draft={draft} set={set} />
    </>
  );
}
