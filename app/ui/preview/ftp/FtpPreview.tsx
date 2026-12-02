"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { FtpCelebration } from "@/components/dashboard/FtpCelebration";
import { classifyFtp, type FtpOutcome } from "@/lib/ramp-test";

const CASES: { label: string; outcome: FtpOutcome }[] = [
  { label: "Primer FTP", outcome: classifyFtp(null, 214) },
  { label: "Nuevo récord", outcome: classifyFtp(205, 221) },
  { label: "Igual", outcome: classifyFtp(214, 214) },
  { label: "Más bajo", outcome: classifyFtp(225, 214) },
];

export function FtpPreview() {
  const [open, setOpen] = useState<FtpOutcome | null>(null);
  return (
    <div className="flex flex-wrap gap-3">
      {CASES.map((c) => (
        <Button key={c.label} variant="secondary" onClick={() => setOpen(c.outcome)}>
          {c.label}
        </Button>
      ))}
      {open && <FtpCelebration outcome={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
