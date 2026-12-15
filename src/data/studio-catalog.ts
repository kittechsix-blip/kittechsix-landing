// Public editorial inventory. Never auto-import private brain files into this module.
import { listWorkApps, PUBLIC_APPS } from './app-registry.js';
import { releaseUrl } from './release.js';
export interface Project { id: string; name: string; category: string; summary: string; status: string; url: string; description: string; icon?: string; detail?: string }
export const CATEGORIES = ['All projects', 'Clinical tools'];
export const FEATURED_CLINICAL_TOOL_IDS = PUBLIC_APPS;
export const OPEN_PROJECT_IDS = new Set<string>(PUBLIC_APPS);

/** Featured app that has not launched yet: shown as a screenshot preview. */
export function isPreview(id: string): boolean {
  return OPEN_PROJECT_IDS.has(id) && releaseUrl(id) === null;
}
export function isOpenableProject(project: Project): boolean {
  return OPEN_PROJECT_IDS.has(project.id);
}

export function orderFeaturedProjects(projects: Project[], featuredIds: readonly string[]): Project[] {
  const rank = new Map(featuredIds.map((id, index) => [id, index]));
  return [...projects].sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
}
export const PROJECTS: Project[] = listWorkApps().map(app => ({
 id: app.id,
 name: app.name,
 category: 'Clinical tools',
 summary: app.statement,
 status: app.status === 'Live' ? 'Available' : 'In development',
 url: releaseUrl(app.id) ?? '',
 description: app.description, icon: app.iconSrc, detail: '#/work/' + app.id,
})).map(p => isPreview(p.id) ? { ...p, status: 'Coming soon', url: '' } : { ...p, url: releaseUrl(p.id) ?? p.url });
