"use client";

import dynamic from "next/dynamic";
import { Component, type FormEvent, type ReactNode, useCallback, useState } from "react";
import { FlatScene } from "./flat-scene";
import { InboxPanel } from "./inbox-panel";
import { Turnstile } from "./turnstile";
import { useInbox } from "./use-inbox";
import { useViewMode } from "./use-view-mode";

const Scene = dynamic(() => import("@/components/scene/scene"), { ssr: false });

class SceneBoundary extends Component<{ onFailure: () => void; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onFailure();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Home({ domain, siteKey }: { domain: string; siteKey: string }) {
  const { mode, choose, fail } = useViewMode();
  const [alias, setAlias] = useState("");
  const [invalid, setInvalid] = useState("");
  const [burst, setBurst] = useState({ id: 0, count: 0 });
  const onArrival = useCallback((count: number) => {
    if (count) setBurst((current) => ({ id: current.id + 1, count }));
  }, []);
  const { inbox, status, error, open, solve, close } = useInbox(onArrival);
  const hasMail = Boolean(inbox?.messages.length);

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = alias.trim().toLowerCase();
    const [name = "", host] = value.split("@");
    if (host !== undefined && host !== domain) {
      setInvalid(`Only @${domain} addresses can be opened here.`);
      return;
    }
    if (!/^[a-z0-9](?:[a-z0-9._+-]*[a-z0-9])?$/.test(name)) {
      setInvalid("Type the part before the @: letters, numbers, dots or dashes.");
      return;
    }
    setInvalid("");
    void open(`${name}@${domain}`);
  }

  const challenge = status === "challenge" && <Turnstile siteKey={siteKey} onToken={solve} />;

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#9cc6e6]">
      {mode === "3d" && (
        <SceneBoundary onFailure={fail}>
          <div className="absolute inset-0">
            <Scene
              panelOpen={Boolean(inbox)}
              doorOpen={hasMail}
              hasMail={hasMail}
              burst={burst}
              onFailure={fail}
            />
          </div>
        </SceneBoundary>
      )}
      {mode === "2d" && <FlatScene doorOpen={hasMail} hasMail={hasMail} panelOpen={Boolean(inbox)} />}

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-4 p-3 sm:p-5">
        <header className="flex items-start justify-between gap-3">
          <p className="slab px-4 py-1.5 font-pixel text-2xl break-all">{domain}</p>
          {mode && (
            <button
              className="btn pointer-events-auto shrink-0"
              type="button"
              onClick={() => choose(mode === "3d" ? "2d" : "3d")}
            >
              {mode === "3d" ? "Simple view" : "3D view"}
            </button>
          )}
        </header>

        <main
          className={
            inbox
              ? "flex min-h-0 lg:absolute lg:inset-y-20 lg:right-5 lg:justify-end"
              : "mx-auto w-full max-w-2xl"
          }
        >
          {inbox ? (
            <InboxPanel
              key={inbox.address}
              inbox={inbox}
              error={error}
              challenge={challenge}
              onClose={close}
            />
          ) : (
            <form onSubmit={submit} noValidate className="slab pointer-events-auto p-4 sm:p-5">
              <h1 className="text-3xl sm:text-4xl">Open your inbox</h1>
              <p className="mt-1 text-muted">No password needed. Just the address.</p>
              <label className="mt-4 block" htmlFor="alias">
                <span className="label">Type your email</span>
              </label>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <div className="field flex items-center gap-1 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-gold">
                  <input
                    id="alias"
                    className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted"
                    value={alias}
                    onChange={(event) => setAlias(event.target.value)}
                    placeholder="name"
                    autoCapitalize="none"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={320}
                    aria-invalid={Boolean(invalid)}
                    aria-describedby="alias-help"
                  />
                  {!alias.includes("@") && <span className="shrink-0 text-muted">@{domain}</span>}
                </div>
                <button className="btn btn-main px-6 text-base" disabled={status === "loading"}>
                  {status === "loading" ? "Opening…" : "Open inbox"}
                </button>
              </div>
              {(invalid || error) && (
                <p role="alert" className="mt-3 text-redstone">
                  {invalid || error}
                </p>
              )}
              {challenge}
              <p id="alias-help" className="mt-3 text-sm text-gold">
                Anyone who knows this address can read its inbox.
              </p>
            </form>
          )}
        </main>
      </div>
      <p aria-live="polite" className="sr-only">
        {inbox && `${inbox.messages.length} messages`}
      </p>
    </div>
  );
}
