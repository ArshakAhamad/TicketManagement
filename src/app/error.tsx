"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="boot">
      <div className="boot-card">
        <strong>Something went wrong</strong>
        <span className="muted">Please try again. If it keeps happening, tell the admin.</span>
        <button className="btn" onClick={reset}>Try again</button>
      </div>
    </div>
  );
}
