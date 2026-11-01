"use client";

import { useEffect } from "react";
import { IconAlert, IconCheck } from "./icons";

export default function Toast({ notice, onDone }) {
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(onDone, notice.kind === "error" ? 6000 : 3200);
    return () => clearTimeout(id);
  }, [notice, onDone]);

  if (!notice) return null;
  return (
    <div key={notice.id} className={`toast toast--${notice.kind} anim-fade-up`} role={notice.kind === "error" ? "alert" : "status"}>
      {notice.kind === "error" ? <IconAlert size={14} /> : <IconCheck size={14} />}
      <span>{notice.text}</span>
    </div>
  );
}
