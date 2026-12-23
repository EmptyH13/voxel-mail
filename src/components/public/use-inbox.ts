"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MessageDto, MessageSummaryDto } from "@/lib/dto";
import { useCooldown } from "@/lib/use-cooldown";
import { usePolling } from "@/lib/use-polling";
import { OPEN_WAIT_SECONDS } from "@/lib/wait";

const REFRESH_MS = 10_000;

export class ChallengeError extends Error {}
class WaitError extends Error {}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Can't reach the server. Check your connection.");
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response.status === 403 && data?.error === "challenge") throw new ChallengeError();
  if (response.headers.has("retry-after")) throw new WaitError(data?.error);
  if (!response.ok || !data) throw new Error(data?.error ?? "Something went wrong. Try again.");
  return data;
}

export const fetchMessage = (address: string, id: string, signal: AbortSignal) =>
  post<MessageDto>("/api/inbox/message", { address, id }, signal);

export interface OpenInbox {
  address: string;
  messages: MessageSummaryDto[];
}

export function useInbox(onArrival: (count: number, isNew: boolean) => void) {
  const [inbox, setInbox] = useState<OpenInbox | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "challenge">("idle");
  const [error, setError] = useState("");
  const { left: wait, start: startWait } = useCooldown(OPEN_WAIT_SECONDS);
  const pending = useRef("");
  const refresh = useRef<() => Promise<void>>(async () => {});
  const address = inbox?.address;

  const open = useCallback(
    async (target: string, token?: string) => {
      pending.current = target;
      setStatus("loading");
      setError("");
      try {
        const { messages } = await post<{ messages: MessageSummaryDto[] }>("/api/inbox", {
          address: target,
          token,
        });
        setInbox({ address: target, messages });
        setStatus("idle");
        startWait();
        onArrival(messages.length, false);
      } catch (reason) {
        if (reason instanceof ChallengeError) {
          setStatus("challenge");
          return;
        }
        setStatus("idle");
        if (reason instanceof WaitError) startWait();
        else setError((reason as Error).message);
      }
    },
    [onArrival, startWait],
  );

  const solve = useCallback((token: string) => void open(pending.current, token), [open]);
  const close = useCallback(() => {
    setInbox(null);
    setError("");
    setStatus("idle");
  }, []);

  const reload = useCallback(() => refresh.current(), []);

  useEffect(() => {
    if (!address || status !== "idle") return;
    const controller = new AbortController();
    let busy = false;
    refresh.current = async () => {
      if (busy) return;
      busy = true;
      try {
        const { messages } = await post<{ messages: MessageSummaryDto[] }>(
          "/api/inbox",
          { address },
          controller.signal,
        );
        setInbox((current) => {
          if (current?.address !== address) return current;
          const known = new Set(current.messages.map(({ id }) => id));
          const arrived = messages.filter(({ id }) => !known.has(id)).length;
          if (arrived) queueMicrotask(() => onArrival(arrived, true));
          return { address, messages };
        });
        setError("");
      } catch (reason) {
        if (controller.signal.aborted) return;
        if (reason instanceof ChallengeError) {
          pending.current = address;
          setStatus("challenge");
        } else if (!(reason instanceof WaitError)) setError((reason as Error).message);
      }
      busy = false;
    };
    return () => {
      controller.abort();
      refresh.current = async () => {};
    };
  }, [address, status, onArrival]);
  usePolling(reload, address && status === "idle" ? REFRESH_MS : null, true);

  return { inbox, status, error, open, solve, close, reload, wait };
}
