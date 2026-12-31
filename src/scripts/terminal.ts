import { USER } from '../site';
import {
  type Dir, type Path, commandFor, get, lsLong, lsShort, ps1, resolve, toPath, windowTitle,
} from '../lib/shell';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const out = $('out'), input = $<HTMLInputElement>('input'), screenEl = $('screen'), html = document.documentElement;
const boot = JSON.parse($('fs').textContent!) as { root: Dir; cwd: Path };
const root = boot.root;

let cwd = boot.cwd;
let busy = false;
let pushUrl = true;
let skip: (() => void) | undefined;
const past: string[] = [];
let pos = 0;

/* ---------- Salida ---------- */
const print = (content: string | globalThis.Node, cls = 'out') => {
  const d = document.createElement('div');
  d.className = cls;
  d.append(content);
  out.append(d);
};
const printHtml = (markup: string) => {
  const t = document.createElement('template');
  t.innerHTML = markup;
  print(t.content);
};
const fail = (msg: string) => (print(msg), false);

function visit(path: Path) {
  for (const a of $('tabs').querySelectorAll('a')) {
    if (a.dataset.path === (path[0] ?? '')) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const { href, type } = get(root, path)!;
  if (type === 'dir') document.title = path.length ? `${path.at(-1)} — ${USER}` : USER;
  if (pushUrl && location.pathname !== href) history.pushState(null, '', href);
}

/* ---------- Contenido: cada archivo es una página real; se trae y se inserta ---------- */
const cache = new Map<string, Promise<Document>>();
function load(href: string) {
  let p = cache.get(href);
  if (!p) {
    p = fetch(href).then(async r => {
      if (!r.ok) throw new Error(String(r.status));
      return new DOMParser().parseFromString(await r.text(), 'text/html');
    });
    p.catch(() => cache.delete(href));
    cache.set(href, p);
  }
  return p;
}

/* ---------- Comandos: devuelven false si fallan, y eso corta el && ---------- */
type Result = boolean | void | Promise<boolean | void>;
const COMMANDS: Record<string, (args: string[]) => Result> = {
  ls(args) {
    const flags = args.filter(a => a.startsWith('-')).join('');
    const target = args.find(a => !a.startsWith('-')) ?? '.';
    const path = resolve(target, cwd), node = get(root, path);
    if (!node) return fail(`ls: ${target}: No such file or directory`);
    if (node.type === 'dir') visit(path);
    printHtml(flags.includes('l') ? lsLong(root, path, flags.includes('a')) : lsShort(root, path));
  },
  cd([target = '~']) {
    const path = resolve(target, cwd), node = get(root, path);
    if (!node) return fail(`cd: no such file or directory: ${target}`);
    if (node.type !== 'dir') return fail(`cd: not a directory: ${target}`);
    cwd = path;
    visit(path);
    $('ps1').textContent = ps1(cwd);
    $('title').textContent = windowTitle(cwd);
  },
  async cat(args) {
    if (!args.length) return fail('usage: cat file ...');
    for (const target of args) {
      const path = resolve(target, cwd), node = get(root, path);
      if (!node) return fail(`cat: ${target}: No such file or directory`);
      if (node.type === 'dir') return fail(`cat: ${target}: Is a directory`);
      if (node.type === 'link') { print(node.href); continue; }
      try {
        const doc = await load(node.href);
        const result = document.importNode(doc.getElementById('result')!, true);
        result.removeAttribute('id');
        print(result);
        document.title = doc.title;
        visit(path);
      } catch {
        return fail(`cat: ${target}: Network is unreachable`);
      }
    }
  },
  open([target]) {
    if (!target) return fail('usage: open file');
    const path = resolve(target, cwd), node = get(root, path);
    if (!node) return fail(`The file ${target} does not exist.`);
    if (node.type !== 'link') return execute(commandFor(node, path, cwd));
    const w = window.open(node.href, '_blank');
    if (w) { w.opener = null; return; }
    const a = document.createElement('a');
    a.href = a.textContent = node.href;
    a.target = '_blank';
    a.rel = 'noopener';
    print('Your browser blocked the window:');
    print(a);
  },
  pwd: () => print(['/Users', USER, ...cwd].join('/')),
  whoami: () => print(USER),
  echo: args => print(args.join(' ')),
  history: () => past.forEach((h, i) => print(`${String(i + 1).padStart(5)}  ${h}`, 'out pre')),
  clear: () => out.replaceChildren(),
  help: () => print(`Commands: ${Object.keys(COMMANDS).join(', ')}. Tab completes, ↑ repeats. Or just click any name.`),
  sudo: () => fail(`${USER} is not in the sudoers file.`),
};

async function execute(line: string): Promise<boolean> {
  for (const part of line.split('&&')) {
    const [cmd, ...args] = part.trim().split(/\s+/);
    if (!cmd) continue;
    if (!Object.hasOwn(COMMANDS, cmd)) return fail(`zsh: command not found: ${cmd}`);
    if ((await COMMANDS[cmd](args)) === false) return false;
  }
  return true;
}

async function submit(line: string, clear = false) {
  if (clear) out.replaceChildren();
  const echo = document.createElement('div');
  echo.className = 'echo';
  for (const [cls, text] of [['ps1', ps1(cwd)], ['cmd', line]]) {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    echo.append(s);
  }
  out.append(echo);
  input.value = '';
  drawCursor();
  if (line.trim()) pos = past.push(line);
  await execute(line);
  // Salida larga: queda el comando arriba. Corta: el scroll se clava al final.
  screenEl.scrollTop = echo.isConnected ? echo.offsetTop - 10 : 0;
}

/* ---------- Tipeo ---------- */
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms: number) => new Promise<boolean>(done => {
  const t = setTimeout(() => done(false), ms);
  skip = () => { clearTimeout(t); done(true); };
});
async function type(line: string, show: (text: string) => void) {
  const step = Math.min(45, 650 / line.length);
  for (let i = 1; i <= line.length; i++) {
    show(line.slice(0, i));
    if (await wait(step * (0.6 + Math.random() * 0.8))) return show(line);
  }
  await wait(140);
}

/** Tipea y ejecuta. Limpia la pantalla, salvo en open, que sale del sitio. */
async function run(line: string, animate = true) {
  if (busy) return;
  busy = true;
  try {
    if (animate && !reduced.matches) await type(line, t => { input.value = t; drawCursor(); });
    skip = undefined;
    await submit(line, !line.startsWith('open '));
  } finally {
    busy = false;
  }
}

/* ---------- Cursor de bloque ---------- */
function drawCursor() {
  const col = document.activeElement === input ? input.selectionStart ?? 0 : input.value.length;
  $('cursor').style.setProperty('--col', String(col));
  $('cursor').style.marginLeft = `${-input.scrollLeft}px`;
}
for (const ev of ['input', 'keyup', 'focus', 'blur', 'click', 'scroll']) input.addEventListener(ev, drawCursor);
document.addEventListener('selectionchange', drawCursor);
// En touch no se enfoca solo: abriría el teclado.
const focusInput = () => { if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true }); };

/* ---------- Eventos ---------- */
document.addEventListener('click', e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (busy) { e.preventDefault(); skip?.(); return; }
  const target = e.target as Element;
  const a = target.closest<HTMLAnchorElement>('a[data-path]');
  if (a) {
    e.preventDefault();
    const path = toPath(a.dataset.path!), node = get(root, path)!;
    if (node.type === 'file') load(node.href).catch(() => {}); // se baja mientras se tipea
    run(commandFor(node, path, cwd)).then(focusInput);
  } else if (target.closest('.screen') && !target.closest('a') && !String(getSelection())) focusInput();
});

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  if (busy) return;
  busy = true;
  try { await submit(input.value); } finally { busy = false; }
});

function complete() {
  const [, head = '', word] = input.value.match(/^(.*\s)?(\S*)$/)!;
  const cut = word.lastIndexOf('/') + 1;
  const dir = get(root, resolve(word.slice(0, cut) || '.', cwd));
  const children = dir?.type === 'dir' ? dir.children : {};
  const pool = Object.keys(head.trim() ? children : COMMANDS);
  const hits = pool.filter(n => n.startsWith(word.slice(cut)));
  if (hits.length !== 1) return;
  const isDir = head.trim() && children[hits[0]].type === 'dir';
  input.value = head + word.slice(0, cut) + hits[0] + (isDir ? '/' : ' ');
  drawCursor();
}

input.addEventListener('keydown', e => {
  if (busy) { if (e.key !== 'Tab') e.preventDefault(); skip?.(); return; }
  if (e.key === 'ArrowUp' && pos > 0) { e.preventDefault(); input.value = past[--pos]; }
  else if (e.key === 'ArrowDown' && pos < past.length) { e.preventDefault(); input.value = past[++pos] ?? ''; }
  else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); out.replaceChildren(); }
  else if (e.key === 'Tab' && input.value && !e.shiftKey) { e.preventDefault(); complete(); }
});

function pathOf(href: string, dir = root, path: Path = []): Path | undefined {
  if (dir.href === href) return path;
  for (const [name, n] of Object.entries(dir.children)) {
    const p = [...path, name];
    if (n.type === 'file' && n.href === href) return p;
    const found = n.type === 'dir' && pathOf(href, n, p);
    if (found) return found;
  }
}
addEventListener('popstate', async () => {
  const path = pathOf(location.pathname);
  if (!path) return location.reload();
  pushUrl = false;
  while (busy) { skip?.(); await new Promise(r => setTimeout(r, 10)); }
  await run(commandFor(get(root, path)!, path, cwd), false);
  pushUrl = true;
});

/* ---------- Arranque: tipea el comando que ya vino en el HTML ---------- */
html.classList.add('js');
input.value = '';
drawCursor();
focusInput();
if (html.classList.contains('booting')) {
  const cmd = out.querySelector<HTMLElement>('.echo .cmd')!;
  const line = cmd.textContent!;
  busy = true;
  cmd.textContent = '';
  html.classList.add('typing');
  await type(line, t => { cmd.textContent = t; });
  skip = undefined;
  html.classList.remove('booting', 'typing');
  busy = false;
}
past.push(out.querySelector('.echo .cmd')!.textContent!);
pos = past.length;
