import { db } from "@/server/db";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { requireEventAccess } from "@/server/services/access";
import { Flash } from "../../../../Flash";
import { createExhibitorAction, deleteExhibitorAction } from "../../actions";
import { EventNav } from "../../EventNav";

export default async function Exhibitors({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await guard(requireEventAccess(id, user.id, "read"));
  const list = await db.exhibitor.findMany({ where: { eventId: id }, orderBy: { name: "asc" } });
  return (
    <>
      <EventNav eventId={id} name={ctx.event.name} current="/exhibitors" />
      <Flash error={sp.error} ok={sp.ok} />
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Booth</th>
              <th>Category</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id}>
                <td>
                  {e.name}
                  {e.url && (
                    <div className="small">
                      <a href={e.url}>{e.url}</a>
                    </div>
                  )}
                </td>
                <td>{e.booth}</td>
                <td>{e.category}</td>
                <td>
                  <form action={deleteExhibitorAction.bind(null, id, e.id)}>
                    <button className="danger small" type="submit">
                      Delete
                    </button>
                  </form>
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  No exhibitor yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <h2>Add an exhibitor</h2>
      <form action={createExhibitorAction.bind(null, id)} className="card">
        <div className="row">
          <input name="name" placeholder="Name" required style={{ flex: 2 }} />
          <input name="booth" placeholder="Booth (e.g. B12)" style={{ flex: 1 }} />
          <input name="category" placeholder="Category" style={{ flex: 1 }} />
        </div>
        <input name="url" type="url" placeholder="Website" style={{ marginTop: 8 }} />
        <textarea name="description" placeholder="Description" style={{ marginTop: 8 }} />
        <button type="submit" style={{ marginTop: 8 }}>
          Add
        </button>
      </form>
    </>
  );
}
