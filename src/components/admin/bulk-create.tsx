"use client";

import { type FormEvent, useState } from "react";
import type { Visibility } from "@/lib/dto";
import { Modal, usePanel } from "./panel";

const MAX_LINES = 200;

interface Result {
  created: string[];
  existing: string[];
  invalid: string[];
}

export function BulkCreate({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { api, notify, domain } = usePanel();
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("PUBLIC");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const aliases = text.split(/[\s,;]+/).filter(Boolean);
  const tooMany = aliases.length > MAX_LINES;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      setResult(
        await api<Result>("/mailboxes/bulk", { method: "POST", body: { aliases, visibility } }),
      );
      onCreated();
    } catch (reason) {
      setError((reason as Error).message);
    }
    setBusy(false);
  }

  async function copy(created: string[]) {
    try {
      await navigator.clipboard.writeText(created.join("\n"));
      notify("Addresses copied.");
    } catch {
      notify("Could not copy. Select the list and copy it.", true);
    }
  }

  if (result) {
    return (
      <Modal title={`${result.created.length} created`} onClose={onClose} narrow>
        <div className="grid gap-4">
          <ResultList title="Ready to receive mail" items={result.created} />
          <ResultList title="Skipped: already in use" items={result.existing} />
          <ResultList title="Skipped: not valid" items={result.invalid} />
          <div className="flex flex-wrap justify-end gap-3">
            {result.created.length > 0 && (
              <button className="btn" type="button" onClick={() => copy(result.created)}>
                Copy addresses
              </button>
            )}
            <button className="btn btn-main" type="button" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Create several addresses" onClose={onClose} narrow>
      <form onSubmit={submit} className="grid gap-4">
        <label className="block">
          <span className="label">One name per line. @{domain} is added for you.</span>
          <textarea
            className="field min-h-48 font-mono"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={"sales\nsupport\nnews"}
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </label>
        <p className={`text-sm ${tooMany ? "text-redstone" : "text-muted"}`}>
          {aliases.length} of {MAX_LINES} at most
        </p>
        <label>
          <span className="label">Visibility</span>
          <select
            className="field"
            value={visibility}
            onChange={(event) => setVisibility(event.target.value as Visibility)}
          >
            <option value="PUBLIC">Public</option>
            <option value="PRIVATE">Private</option>
          </select>
        </label>
        {error && (
          <p role="alert" className="text-redstone">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <button className="btn" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-main" disabled={busy || tooMany || !aliases.length}>
            Create {aliases.length || ""}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ResultList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="label">{title}</p>
      <ul className="max-h-40 overflow-y-auto border-2 border-edge bg-night px-3 py-2 text-sm">
        {items.map((item) => (
          <li key={item} className="break-all">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
