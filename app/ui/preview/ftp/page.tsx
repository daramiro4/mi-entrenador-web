import { notFound } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { FtpPreview } from "./FtpPreview";

export default function PreviewFtp() {
  if (process.env.UI_PREVIEW !== "1" && process.env.NODE_ENV === "production") notFound();
  return (
    <AppShell active="hoy">
      <h1 className="mb-6 text-3xl font-semibold">Celebración de FTP</h1>
      <FtpPreview />
    </AppShell>
  );
}
