import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { requireEventAccess } from "@/server/services/access";
import { Flash } from "../../../../Flash";
import { updateEventAction } from "../../actions";
import { EventForm } from "../../EventForm";
import { EventNav } from "../../EventNav";

export default async function EditEvent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await guard(requireEventAccess(id, user.id, "read"));
  return (
    <>
      <EventNav eventId={id} name={ctx.event.name} current="/edit" />
      <Flash error={sp.error} ok={sp.ok} />
      <EventForm event={ctx.event} action={updateEventAction.bind(null, id)} submit="Save settings" branding={ctx.limits.branding} />
    </>
  );
}
