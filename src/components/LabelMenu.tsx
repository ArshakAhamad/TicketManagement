"use client";

import { useRef, useState } from "react";
import { useDismiss } from "@/lib/client/hooks";

interface Props<T extends string> {
  value: T;
  options: readonly T[];
  fills: Record<T, { bg: string; fg: string }>;
  label: string;
  disabled?: boolean;
  onChange: (value: T) => void;
}

/** A full-width coloured cell that opens a small list of choices, like monday.com. */
export function LabelMenu<T extends string>({ value, options, fills, label, disabled, onChange }: Props<T>) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, () => setOpen(false));
  const fill = fills[value];

  return (
    <div className="label-wrap" ref={ref}>
      <button
        type="button"
        className="label-btn"
        style={{ background: fill.bg, color: fill.fg }}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${value}`}
        onClick={() => setOpen((o) => !o)}
      >
        {value}
      </button>
      {open && (
        <div className="label-pop" role="listbox" aria-label={label}>
          {options.map((o) => (
            <button
              key={o}
              type="button"
              role="option"
              aria-selected={o === value}
              className="label-opt"
              style={{ background: fills[o].bg, color: fills[o].fg }}
              onClick={() => {
                setOpen(false);
                if (o !== value) onChange(o);
              }}
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
