"use client";

export function Switch(props: { label: string; name: string; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.on}
      aria-label={props.name}
      onClick={props.onToggle}
      className="flex min-h-10 w-36 items-center gap-2 text-sm"
    >
      <span
        className={`flex h-6 w-11 border-2 border-edge p-0.5 ${props.on ? "justify-end bg-grass" : "bg-night"}`}
      >
        <span className="h-full w-4 bg-text" />
      </span>
      {props.label}
    </button>
  );
}
