"use client";

import { useState } from "react";
import { inputCls, primaryButtonCls } from "./ui";

export type ChatMessage = { role: "user" | "assistant" | "error"; text: string };

/** AI chat used to refine the summary grid and the detailed test cases. */
export function ChatPanel(props: {
  title: string;
  hint: string;
  placeholder: string;
  messages: ChatMessage[];
  busy: boolean;
  disabled?: boolean;
  onSend: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");

  const send = () => {
    const text = draft.trim();
    if (!text || props.busy || props.disabled) return;
    setDraft("");
    props.onSend(text);
  };

  return (
    <div className="flex h-full flex-col rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{props.title}</p>

      <ul className="mb-3 max-h-72 min-h-16 flex-1 space-y-2 overflow-y-auto text-sm">
        {props.messages.length === 0 && <li className="text-xs text-slate-500">{props.hint}</li>}
        {props.messages.map((m, i) => (
          <li
            key={i}
            className={
              m.role === "user"
                ? "ml-6 rounded-lg bg-sky-50 px-3 py-2 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200"
                : m.role === "error"
                  ? "mr-6 rounded-lg bg-red-50 px-3 py-2 text-red-800 dark:bg-red-950/60 dark:text-red-200"
                  : "mr-6 rounded-lg bg-slate-100 px-3 py-2 dark:bg-slate-800"
            }
          >
            {m.text}
          </li>
        ))}
        {props.busy && <li className="mr-6 px-3 text-xs text-slate-500">TestWise is thinking…</li>}
      </ul>

      <div className="flex gap-2">
        <input
          className={inputCls}
          placeholder={props.placeholder}
          value={draft}
          disabled={props.disabled}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
        />
        <button className={primaryButtonCls} onClick={send} disabled={props.busy || props.disabled || !draft.trim()}>
          Send
        </button>
      </div>
    </div>
  );
}
