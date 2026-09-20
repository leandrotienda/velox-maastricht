"use client";

import { useState } from "react";
import {
  CHAT_EXAMPLE,
  extractChat,
  extractReceipt,
  type IntakeExtraction,
} from "@/lib/mock-intake";

type Tab = "photo" | "receipt" | "chat";

const TABS: { id: Tab; label: string }[] = [
  { id: "photo", label: "Photo" },
  { id: "receipt", label: "Receipt" },
  { id: "chat", label: "Chat" },
];

const btn =
  "border border-rule px-3 py-2 font-mono text-[10px] tracking-[0.16em] uppercase text-dim hover:border-signal hover:text-signal focus-visible:outline-2 focus-visible:outline-signal disabled:opacity-40 disabled:pointer-events-none";

function Extraction({ x }: { x: IntakeExtraction }) {
  return (
    <div className="border border-rule bg-desk p-3">
      <p className="font-mono text-[10px] tracking-[0.16em] uppercase text-signal mb-2">
        Extracted · applied to case
      </p>
      <dl className="grid grid-cols-[5.5rem_1fr] gap-y-1 font-mono text-[11px]">
        {x.fields.map((f) => (
          <div key={f.k} className="contents">
            <dt className="text-dim">{f.k}</dt>
            <dd className="text-bone break-words">{f.v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 font-mono text-[9px] tracking-[0.14em] uppercase text-dim">
        Simulated extraction · demo data
      </p>
    </div>
  );
}

interface IntakeProps {
  photoName: string | null;
  onPhoto: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onExtracted: (x: IntakeExtraction) => void;
}

export function Intake({ photoName, onPhoto, onExtracted }: IntakeProps) {
  const [tab, setTab] = useState<Tab>("photo");
  const [working, setWorking] = useState<"receipt" | "chat" | null>(null);
  const [receipt, setReceipt] = useState<IntakeExtraction | null>(null);
  const [chat, setChat] = useState<IntakeExtraction | null>(null);
  const [text, setText] = useState("");

  const runReceipt = async (file?: File) => {
    setWorking("receipt");
    const x = await extractReceipt(file);
    setReceipt(x);
    setWorking(null);
    onExtracted(x);
  };

  const runChat = async () => {
    setWorking("chat");
    const x = await extractChat(text);
    setChat(x);
    setWorking(null);
    onExtracted(x);
  };

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Case intake" className="grid grid-cols-3">
        {TABS.map((t, i) => {
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={on}
              aria-controls={`intake-${t.id}`}
              onClick={() => setTab(t.id)}
              className={`border px-2 py-2 font-mono text-[10px] tracking-[0.16em] uppercase focus-visible:outline-2 focus-visible:outline-signal ${
                i > 0 ? "-ml-px" : ""
              } ${on ? "border-signal bg-signal text-desk font-bold" : "border-rule text-dim hover:text-bone"}`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`intake-${tab}`} className="space-y-3">
        {tab === "photo" && (
          <label className={`${btn} block cursor-pointer text-center focus-within:border-signal`}>
            {photoName ? `Photo: ${photoName}` : "Upload your bike photo"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={onPhoto}
              className="sr-only"
            />
          </label>
        )}

        {tab === "receipt" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <label className={`${btn} cursor-pointer text-center focus-within:border-signal`}>
                Upload PDF
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  disabled={working !== null}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void runReceipt(f);
                    e.target.value = "";
                  }}
                  className="sr-only"
                />
              </label>
              <button type="button" className={btn} disabled={working !== null} onClick={() => void runReceipt()}>
                Sample receipt
              </button>
            </div>
            {working === "receipt" && (
              <p className="font-mono text-[11px] text-signal">
                Reading document<span className="v-blink">_</span>
              </p>
            )}
            {receipt && working !== "receipt" && <Extraction x={receipt} />}
          </>
        )}

        {tab === "chat" && (
          <>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              placeholder="Describe the theft in your own words (Dutch or English)"
              className="w-full resize-none rounded-none border border-rule bg-desk p-2 font-mono text-xs text-bone placeholder:text-dim focus-visible:border-signal focus-visible:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={btn} onClick={() => setText(CHAT_EXAMPLE)}>
                Insert example
              </button>
              <button
                type="button"
                className={`${btn} ${text.trim() ? "border-signal text-signal" : ""}`}
                disabled={!text.trim() || working !== null}
                onClick={() => void runChat()}
              >
                Extract
              </button>
            </div>
            {working === "chat" && (
              <p className="font-mono text-[11px] text-signal">
                Parsing report<span className="v-blink">_</span>
              </p>
            )}
            {chat && working !== "chat" && <Extraction x={chat} />}
          </>
        )}
      </div>
    </div>
  );
}
