import type { Metadata } from "next";
import { LeaveNotice } from "@/components/leave-notice";

export const metadata: Metadata = { title: "Leaving this site", robots: { index: false } };

export default function LeavePage() {
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <LeaveNotice />
    </main>
  );
}
