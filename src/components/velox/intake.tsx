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
  "border border-rule px-4 py-3 font-mono text-sm tracking-[0.06em] uppercase text-bone/80 hover:border-bone hover:text-bone focus-visible:outline-2 focus-visible:outline-bone disabled:opacity-40 disabled:pointer-events-none";

function Extraction({ x }: { x: IntakeExtraction }) {
  return (
    <div className="border border-rule bg-panel p-4">
      <p className="mb-3 font-mono text-sm tracking-[0.08em] uppercase text-bone">Extracted and applied to case</p>
      <dl className="grid grid-cols-[6.5rem_1fr] gap-y-1.5 text-[15px]">
        {x.fields.map((f) => (
          <div key={f.k} className="contents">
            <dt className="text-dim">{f.k}</dt>
            <dd className="break-words text-bone">{f.v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-dim">Simulated extraction, demo data</p>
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
    <div className="space-y-4">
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
              className={`h-12 border font-mono text-sm tracking-[0.08em] uppercase focus-visible:outline-2 focus-visible:outline-bone ${
                i > 0 ? "-ml-px" : ""
              } ${on ? "border-bone bg-bone font-bold text-desk" : "border-rule text-dim hover:text-bone"}`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`intake-${tab}`} className="space-y-3">
        {tab === "photo" && (
          <label className={`${btn} block cursor-pointer text-center focus-within:border-bone`}>
            {photoName ? `Photo: ${photoName}` : "Upload your own photo"}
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
            <div className="grid grid-cols-2 gap-3">
              <label className={`${btn} cursor-pointer text-center focus-within:border-bone`}>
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
              <p className="text-[15px] text-bone">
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
              placeholder="Describe the theft in your own words, Dutch or English"
              className="w-full resize-none rounded-none border border-rule bg-panel p-3 text-[15px] leading-relaxed text-bone placeholder:text-dim focus-visible:border-bone focus-visible:outline-none"
            />
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className={btn} onClick={() => setText(CHAT_EXAMPLE)}>
                Insert example
              </button>
              <button
                type="button"
                className={`${btn} ${text.trim() ? "border-bone text-bone" : ""}`}
                disabled={!text.trim() || working !== null}
                onClick={() => void runChat()}
              >
                Extract
              </button>
            </div>
            {working === "chat" && (
              <p className="text-[15px] text-bone">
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
