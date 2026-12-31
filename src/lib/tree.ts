/** Arma el filesystem a partir de content/ y de los links de site.ts. */
import { type CollectionEntry, getCollection } from 'astro:content';
import { LINKS } from '../site';
import { type Dir, type Node, toPath } from './shell';

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const HALF_YEAR = 182 * 864e5;

/** Como ls: con hora si es reciente, con año si tiene más de seis meses. */
function lsDate(d: Date) {
  const day = `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, '0')}`;
  return Date.now() - d.getTime() > HALF_YEAR
    ? `${day}  ${d.getUTCFullYear()}` : `${day} ${d.toISOString().slice(11, 16)}`;
}

/** El nombre que se ve en la terminal: los ejecutables van sin .md. */
export const nameOf = (f: CollectionEntry<'files'>) => (f.data.exec ? f.id.replace(/\.md$/, '') : f.id);

export async function buildTree(): Promise<Dir> {
  const newDir = (href: string): Dir => ({ type: 'dir', date: '', href, children: {} });
  const root = newDir('/');
  const latest = new Map<Dir, number>();

  const add = (path: string[], date: Date, leaf: (d: string) => Node) => {
    let dir = root;
    const parents = [root];
    path.slice(0, -1).forEach((name, i) => {
      dir = (dir.children[name] ??= newDir(`/${path.slice(0, i + 1).join('/')}/`)) as Dir;
      parents.push(dir);
    });
    dir.children[path.at(-1)!] = leaf(lsDate(date));
    for (const p of parents) latest.set(p, Math.max(latest.get(p) ?? 0, date.getTime()));
  };

  for (const f of await getCollection('files')) {
    add(toPath(nameOf(f)), f.data.date, date => ({
      type: f.data.exec ? 'exec' : 'file', date, size: new TextEncoder().encode(f.body ?? '').length,
      href: `/${f.id.replace(/\.md$/, '')}/`,
    }));
  }
  for (const l of LINKS) {
    add([l.name], new Date(`${l.date}Z`), date => ({ type: 'link', date, size: l.url.length, href: l.url }));
  }

  const finish = (dir: Dir) => {
    dir.date = lsDate(new Date(latest.get(dir) ?? 0));
    dir.children = Object.fromEntries(Object.entries(dir.children).sort(([a], [b]) => (a < b ? -1 : 1)));
    for (const c of Object.values(dir.children)) if (c.type === 'dir') finish(c);
  };
  finish(root);
  return root;
}
