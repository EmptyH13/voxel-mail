"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePolling } from "@/lib/use-polling";
import { PasswordForm } from "./password-form";

interface Confirmation {
  title: string;
  body: string;
  action: string;
}

interface Panel {
  base: string;
  domain: string;
  owner: boolean;
  confirm: (options: Confirmation) => Promise<boolean>;
  notify: (message: string, error?: boolean) => void;
  api: <T = unknown>(path: string, options?: ApiOptions) => Promise<T>;
}

interface ApiOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  background?: boolean;
}

const PanelContext = createContext<Panel | null>(null);

export function usePanel(): Panel {
  const panel = useContext(PanelContext);
  if (!panel) throw new Error("usePanel outside PanelProvider");
  return panel;
}

export function PanelProvider(props: {
  base: string;
  domain: string;
  username: string;
  owner: boolean;
  children: ReactNode;
}) {
  const { base, domain, owner } = props;
  const [question, setQuestion] = useState<
    (Confirmation & { resolve: (value: boolean) => void }) | null
  >(null);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);

  const confirm = useCallback(
    (options: Confirmation) =>
      new Promise<boolean>((resolve) => setQuestion({ ...options, resolve })),
    [],
  );
  const notify = useCallback(
    (message: string, error = false) => setNotice({ message, error }),
    [],
  );
  const api = useCallback(
    async <T,>(path: string, options: ApiOptions = {}): Promise<T> => {
      const { method = "GET", body, signal, background } = options;
      let response: Response;
      try {
        response = await fetch(`/api/admin${path}`, {
          method,
          signal,
          headers: {
            ...(method !== "GET" && { "content-type": "application/json" }),
            ...(background && { "x-background": "1" }),
          },
          body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
        });
      } catch (error) {
        if (signal?.aborted) throw error;
        throw new Error("Can't reach the server.");
      }
      if (response.status === 401) {
        window.location.assign(`${base}/login`);
        throw new Error("Your session has expired.");
      }
      const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
      if (!response.ok || !data) throw new Error(data?.error ?? "The action could not be completed.");
      return data;
    },
    [base],
  );

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.error ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const value = useMemo(
    () => ({ base, domain, owner, confirm, notify, api }),
    [base, domain, owner, confirm, notify, api],
  );
  const answer = (result: boolean) => {
    question?.resolve(result);
    setQuestion(null);
  };

  return (
    <PanelContext value={value}>
      <Header username={props.username} />
      <main className="mx-auto max-w-6xl px-4 py-6">{props.children}</main>
      {question && (
        <Modal title={question.title} onClose={() => answer(false)} narrow>
          <p className="text-muted">{question.body}</p>
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button className="btn" type="button" autoFocus onClick={() => answer(false)}>
              Cancel
            </button>
            <button className="btn btn-danger" type="button" onClick={() => answer(true)}>
              {question.action}
            </button>
          </div>
        </Modal>
      )}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center"
      >
        {notice && (
          <p
            className={`slab px-4 py-3 ${notice.error ? "text-redstone" : "text-text"}`}
            role={notice.error ? "alert" : undefined}
          >
            {notice.message}
          </p>
        )}
      </div>
    </PanelContext>
  );
}

function Header({ username }: { username: string }) {
  const { base, api, notify } = usePanel();
  const pathname = usePathname();
  const [changing, setChanging] = useState(false);
  const links = [
    { href: base, label: "Overview" },
    { href: `${base}/mail`, label: "Mail" },
    { href: `${base}/accounts`, label: "Accounts" },
    { href: `${base}/settings`, label: "Settings" },
  ];
  const isCurrent = (href: string) =>
    href === base ? pathname === base : pathname.startsWith(href);

  async function logout() {
    try {
      await api("/logout", { method: "POST" });
      window.location.assign(`${base}/login`);
    } catch (error) {
      notify((error as Error).message, true);
    }
  }

  return (
    <header className="border-b-4 border-grass bg-stone">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <nav aria-label="Sections" className="flex flex-wrap gap-2">
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              prefetch={false}
              aria-current={isCurrent(href) ? "page" : undefined}
              className={`btn font-pixel text-lg font-normal ${isCurrent(href) ? "btn-main" : ""}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted">{username}</span>
          <button className="btn" type="button" onClick={() => setChanging(true)}>
            Change password
          </button>
          <button className="btn" type="button" onClick={logout}>
            Sign out
          </button>
        </div>
      </div>
      {changing && <PasswordForm username={username} onClose={() => setChanging(false)} />}
    </header>
  );
}

export function Modal(props: {
  title: string;
  onClose: () => void;
  narrow?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${props.narrow ? "max-w-md" : "max-w-2xl"}`}
      aria-label={props.title}
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
    >
      <h2 className="mb-3 text-2xl break-words">{props.title}</h2>
      {props.children}
    </dialog>
  );
}

export function useApi<T>(path: string, refreshMs: number | null = null) {
  const { api } = usePanel();
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [request, setRequest] = useState({ count: 0, background: false });

  useEffect(() => {
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal, background: request.background })
      .then((data) => setState({ data }))
      .catch((error: Error) => {
        if (!controller.signal.aborted) {
          setState((previous) => ({ data: previous.data, error: error.message }));
        }
      });
    return () => controller.abort();
  }, [api, path, request]);

  usePolling(
    () => setRequest(({ count }) => ({ count: count + 1, background: true })),
    refreshMs,
  );

  const reload = useCallback(
    () => setRequest(({ count }) => ({ count: count + 1, background: false })),
    [],
  );
  return { ...state, reload };
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

export function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  return `?${search}`;
}

export function Pager(props: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(props.total / props.pageSize));
  const { page, onChange } = props;
  useEffect(() => {
    if (page > pages) onChange(pages);
  }, [page, pages, onChange]);
  if (pages === 1) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-center gap-3">
      <button className="btn" type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </button>
      <span className="text-sm text-muted">
        {page} of {pages}
      </span>
      <button
        className="btn"
        type="button"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

export function Status({ error, empty }: { error?: string; empty?: string }) {
  return (
    <p className={`slab p-6 text-center ${error ? "text-redstone" : "text-muted"}`}>
      {error ?? empty ?? "Loading…"}
    </p>
  );
}
