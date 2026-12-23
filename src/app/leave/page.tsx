import type { Metadata } from "next";
import { LeaveNotice } from "@/components/leave-notice";
import { dictionaries } from "@/lib/i18n";
import { requestLocale } from "@/lib/request-locale";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dictionaries[await requestLocale()].leaving, robots: { index: false } };
}

export default function LeavePage() {
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <LeaveNotice />
    </main>
  );
}
