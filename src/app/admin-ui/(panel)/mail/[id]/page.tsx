import { Inbox } from "@/components/admin/inbox";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Inbox mailboxId={(await params).id} />;
}
