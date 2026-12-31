/** Filesystem y salida de comandos. Lo comparten el build (Astro) y el navegador. */
import { HOST, USER } from '../site';

export type Leaf = { type: 'file' | 'exec' | 'link'; size: number; date: string; href: string };
export type Dir = { type: 'dir'; date: string; href: string; children: Record<string, Node> };
export type Node = Leaf | Dir;
export type Path = string[];

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const same = (a: Path, b: Path) => a.join('/') === b.join('/');

export const toPath = (s: string): Path => s.split('/').filter(Boolean);
export const pretty = (p: Path) => ['~', ...p].join('/');
export const ps1 = (cwd: Path) => `${USER}@${HOST} ${cwd.at(-1) ?? '~'} %`;
export const windowTitle = (cwd: Path) => `${USER} — ${pretty(cwd)} — -zsh`;

/** Resuelve lo que escribe el usuario ("..", "~/contact.md") contra el directorio actual. */
export function resolve(input: string, cwd: Path): Path {
  const out = /^[~/]/.test(input) ? [] : [...cwd];
  for (const s of input.replace(/^~/, '').split('/')) {
    if (s === '..') out.pop();
    else if (s && s !== '.') out.push(s);
  }
  return out;
}

export function get(root: Dir, path: Path): Node | undefined {
  let n: Node | undefined = root;
  for (const s of path) n = n?.type === 'dir' && Object.hasOwn(n.children, s) ? n.children[s] : undefined;
  return n;
}

function shortest(path: Path, cwd: Path) {
  if (cwd.length && same(path, cwd.slice(0, -1))) return '..';
  if (path.length > cwd.length && same(path.slice(0, cwd.length), cwd)) return path.slice(cwd.length).join('/');
  return pretty(path);
}

/** El comando que se tipea al hacer click en algo. */
export function commandFor(node: Node, path: Path, cwd: Path): string {
  if (node.type === 'exec') return `${shortest(path, cwd).replace(/^(?!~)/, './')} | py-sneakers`;
  if (node.type !== 'dir') return `open ${shortest(path, cwd)}`;
  const ls = path.length ? 'ls -la' : 'ls -l';
  if (same(path, cwd)) return ls;
  return path.length ? `cd ${shortest(path, cwd)} && ${ls}` : `cd && ${ls}`;
}

const anchor = (node: Node, path: Path, label: string) =>
  `<a class="${node.type}" href="${esc(node.href)}" data-path="${esc(path.join('/'))}">${esc(label)}</a>`;

function rowsOf(node: Node, path: Path, root: Dir, all: boolean): [Node, Path, string][] {
  if (node.type !== 'dir') return [[node, path, path.at(-1)!]];
  const rows = Object.entries(node.children).map(([k, n]): [Node, Path, string] => [n, [...path, k], k]);
  const up = path.slice(0, -1);
  return all ? [[node, path, '.'], [get(root, up)!, up, '..'], ...rows] : rows;
}

export function lsShort(root: Dir, path: Path): string {
  const rows = rowsOf(get(root, path)!, path, root, false);
  return `<div class="ls">${rows.map(([n, p, name]) => anchor(n, p, name)).join('')}</div>`;
}

export function lsLong(root: Dir, path: Path, all: boolean): string {
  const node = get(root, path)!;
  const rows = rowsOf(node, path, root, all).map(([n, p, name]) => {
    const isDir = n.type === 'dir';
    const entries = isDir ? Object.keys(n.children).length + 2 : 1;
    const perm = { dir: 'drwxr-xr-x', link: 'lrwxr-xr-x', file: '-rw-r--r--', exec: '-rwxr-xr-x' }[n.type];
    const target = n.type === 'link' ? `<span class="dim target"> -&gt; ${esc(n.href.replace(/^https?:\/\/(www\.)?|\/$/g, ''))}</span>` : '';
    return `<tr><td class="c-perm">${perm}</td><td class="c-links num">${entries}</td>` +
      `<td class="c-owner">${USER}</td><td class="c-group">staff</td>` +
      `<td class="num">${isDir ? entries * 32 : n.size}</td><td>${n.date}</td>` +
      `<td class="name">${anchor(n, p, name)}${target}</td></tr>`;
  });
  const total = node.type === 'dir' ? `<div>total ${rows.length * 8}</div>` : '';
  return `${total}<table role="presentation"><tbody>${rows.join('')}</tbody></table>`;
}

/** prev / next al pie del visor. */
export function siblings(root: Dir, path: Path): string {
  const up = path.slice(0, -1), parent = get(root, up) as Dir;
  const files = up.length ? Object.keys(parent.children).filter(k => parent.children[k].type === 'file') : [];
  const i = files.indexOf(path.at(-1)!);
  const item = (label: string, name?: string) =>
    name ? `<span>${label}: ${anchor(parent.children[name], [...up, name], name)}</span>` : '<span></span>';
  return files.length > 1 ? item('prev', files[i - 1]) + item('next', files[i + 1]) : '';
}
