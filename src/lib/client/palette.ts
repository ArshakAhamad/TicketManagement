// Colours for priorities and statuses. Every pair keeps readable contrast.
// "Fill" is the solid colour used in table cells; "soft" is the light pill used on cards.

import type { Priority, Status } from "@/lib/types";

export const PRIORITY_FILL: Record<Priority, { bg: string; fg: string }> = {
  High: { bg: "#B42318", fg: "#FFFFFF" },
  Medium: { bg: "#5146C6", fg: "#FFFFFF" },
  Low: { bg: "#475467", fg: "#FFFFFF" },
};

export const STATUS_FILL: Record<Status, { bg: string; fg: string }> = {
  Open: { bg: "#475467", fg: "#FFFFFF" },
  "In progress": { bg: "#2F5BD8", fg: "#FFFFFF" },
  Waiting: { bg: "#F5B544", fg: "#1B2430" },
  Done: { bg: "#167A42", fg: "#FFFFFF" },
};

export const PRIORITY_SOFT: Record<Priority, { bg: string; fg: string }> = {
  High: { bg: "#FEE4E2", fg: "#B42318" },
  Medium: { bg: "#E6E4FB", fg: "#3D33A3" },
  Low: { bg: "#EEF0F3", fg: "#475467" },
};

export const STATUS_SOFT: Record<Status, { bg: string; fg: string }> = {
  Open: { bg: "#EEF0F3", fg: "#344054" },
  "In progress": { bg: "#DCE8FF", fg: "#1D3F9E" },
  Waiting: { bg: "#FEF0C7", fg: "#93370D" },
  Done: { bg: "#D3F2E0", fg: "#14532D" },
};

export const STATUS_DOT: Record<Status, string> = {
  Open: "#475467",
  "In progress": "#2F5BD8",
  Waiting: "#B7791F",
  Done: "#1F8A4C",
};
