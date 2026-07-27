"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const WORDS = ["US Equities", "BIST Assets", "Crypto Holdings", "Entire Portfolio"];
const ROTATION_MS = 2800;
const EXIT_MS = 500;

const WORD_GRADIENT =
  "bg-linear-to-r from-[color-mix(in_oklch,var(--gold)_40%,white)] via-gold to-[color-mix(in_oklch,var(--gold)_70%,black)] bg-clip-text text-transparent";

/**
 * Vertical slide+blur crossfade (not a single key-remount fade): the
 * outgoing word stays mounted for EXIT_MS playing `animate-word-out` while
 * the incoming word plays `animate-word-in`, so both are briefly visible
 * mid-transition instead of vanishing instantly. Fixed `h-[1.2em]` +
 * `overflow-hidden` keeps the headline from jumping as word lengths change.
 */
export function DynamicWord() {
  const indexRef = useRef(0);
  const [current, setCurrent] = useState(0);
  const [outgoing, setOutgoing] = useState<number | null>(null);
  const exitTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const id = setInterval(() => {
      const prev = indexRef.current;
      const next = (prev + 1) % WORDS.length;
      indexRef.current = next;
      setOutgoing(prev);
      setCurrent(next);
      clearTimeout(exitTimeout.current);
      exitTimeout.current = setTimeout(() => setOutgoing(null), EXIT_MS);
    }, ROTATION_MS);
    return () => {
      clearInterval(id);
      clearTimeout(exitTimeout.current);
    };
  }, []);

  return (
    <span className="relative inline-grid h-[1.2em] overflow-hidden align-bottom">
      {outgoing !== null && (
        <span
          key={`out-${outgoing}`}
          aria-hidden="true"
          className={cn("animate-word-out col-start-1 row-start-1 inline-block", WORD_GRADIENT)}
        >
          {WORDS[outgoing]}
        </span>
      )}
      <span
        key={`in-${current}`}
        className={cn("animate-word-in col-start-1 row-start-1 inline-block", WORD_GRADIENT)}
      >
        {WORDS[current]}
      </span>
    </span>
  );
}
