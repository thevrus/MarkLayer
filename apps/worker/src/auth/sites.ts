import { countOpen, parseOps } from '@marklayer/types/ops';
import type { OwnedLink } from '../../shared/accounts';
import { annotationStore } from '../store';

type OwnedProject = { projectId: string; pages: string[] };

/**
 * Each project's pages this owner holds, in project order, keyed by page id.
 * Grouped by `annotations.project_id`, not `projects.page_ids`: anyone may list
 * any id in a project, but a page's project_id is first-come and only set while
 * the page is open to edit, so a stranger's bundle cannot pull in a page already
 * in a project, nor a locked one.
 */
async function ownedProjects({
  db,
  ownerId,
  projectId = null,
}: {
  db: D1Database;
  ownerId: string;
  projectId?: string | null;
}): Promise<Map<string, OwnedProject>> {
  const rows = await db
    .prepare(
      `SELECT a.id AS id, a.project_id AS project_id
       FROM annotations a
       JOIN projects p ON p.id = a.project_id
       JOIN json_each(p.page_ids) j ON j.value = a.id
       WHERE a.owner_id = ?1 AND (?2 IS NULL OR a.project_id = ?2)
       ORDER BY a.project_id, j.key`,
    )
    .bind(ownerId, projectId)
    .all<{ id: string; project_id: string }>();
  const byPage = new Map<string, OwnedProject>();
  let group: OwnedProject | undefined;
  // Rows arrive sorted by project, so a new project id starts a new group.
  for (const row of rows.results) {
    if (group?.projectId !== row.project_id) group = { projectId: row.project_id, pages: [] };
    // A page listed twice in one project keeps its first position.
    if (byPage.has(row.id)) continue;
    group.pages.push(row.id);
    byPage.set(row.id, group);
  }
  return byPage;
}

/**
 * The dashboard's rows: a project with two or more of this person's pages is
 * one row on the first of them, carrying their count and their open threads.
 * Pages they do not own are neither counted nor read.
 */
export async function withSites({
  db,
  ownerId,
  links,
}: {
  db: D1Database;
  ownerId: string;
  links: OwnedLink[];
}): Promise<OwnedLink[]> {
  const projects = await ownedProjects({ db, ownerId });
  const listed = new Set(links.map((l) => l.id));
  const leads = new Map<string, OwnedProject>();
  const rows: OwnedLink[] = [];
  for (const link of links) {
    const group = projects.get(link.id);
    const lead = group && group.pages.length > 1 ? group.pages[0] : undefined;
    if (group && lead === link.id) leads.set(link.id, group);
    // A later page hides only behind a lead that is itself on the list.
    if (!lead || lead === link.id || !listed.has(lead)) rows.push(link);
  }
  if (leads.size === 0) return rows;

  const pages = await annotationStore(db).getMany([...leads.values()].flatMap((g) => g.pages));
  return rows.map((link) => {
    const group = leads.get(link.id);
    if (!group) return link;
    const openCount = group.pages.reduce((n, id) => n + countOpen(parseOps(pages.get(id)?.ops ?? [])), 0);
    return { ...link, site: { projectId: group.projectId, pageCount: group.pages.length, openCount } };
  });
}

/**
 * The rooms a dashboard action on `id` covers: on a project's row, every page
 * of it this owner holds, lead first; anything else is just `id`.
 */
export async function roomsActedOn({
  db,
  id,
  ownerId,
}: {
  db: D1Database;
  id: string;
  ownerId: string;
}): Promise<string[]> {
  const row = await db
    .prepare('SELECT project_id FROM annotations WHERE id = ? AND owner_id = ?')
    .bind(id, ownerId)
    .first<{ project_id: string | null }>();
  if (!row?.project_id) return [id];
  const group = (await ownedProjects({ db, ownerId, projectId: row.project_id })).get(id);
  return group?.pages[0] === id ? group.pages : [id];
}
