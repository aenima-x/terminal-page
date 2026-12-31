import { USER } from '../site';
import {
  type Dir, type Path, commandFor, get, lsLong, lsShort, ps1, resolve, toPath, windowTitle,
} from '../lib/shell';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const out = $('out'), input = $<HTMLInputElement>('input'), screenEl = $('screen'), viewer = $('viewer'), html = document.documentElement;
const boot = JSON.parse($('fs').textContent!) as { root: Dir; cwd: Path };
const root = boot.root;

let cwd = boot.cwd;
/** Lo que muestra la terminal, detrás del visor: un directorio o un ejecutable. */
let at = cwd;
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

function showTab() {
  const tabs = $('tabs'), a = tabs.querySelector<HTMLElement>('[aria-current]');
  if (a) tabs.scrollLeft = a.offsetLeft - (tabs.clientWidth - a.offsetWidth) / 2;
}
function visit(path: Path) {
  for (const a of $('tabs').querySelectorAll('a')) {
    if (a.dataset.path === (path[0] ?? '')) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  showTab();
  const { href, type } = get(root, path)!;
  if (type !== 'file') {
    at = path;
    viewer.hidden = true;
    document.title = path.length ? `${path.at(-1)} — ${USER}` : USER;
  }
  if (pushUrl && location.pathname !== href) history.pushState(null, '', href);
}

/* ---------- Fotos: miniatura que se amplía ---------- */
const photo = $<HTMLDialogElement>('photo');
/** Las imágenes sueltas de un .md no traen link propio: se les agrega. */
function linkPhotos<T extends ParentNode>(scope: T) {
  for (const img of scope.querySelectorAll('.doc img')) {
    if (img.closest('a')) continue;
    const a = document.createElement('a');
    a.href = img.getAttribute('src')!;
    a.dataset.photo = '';
    img.replaceWith(a);
    a.append(img);
  }
  return scope;
}
function showPhoto(a: HTMLAnchorElement) {
  const img = photo.querySelector('img')!;
  img.removeAttribute('src'); // que no se vea la anterior mientras baja
  img.src = a.href;
  img.alt = a.querySelector('img')?.alt ?? '';
  photo.showModal();
}

/* ---------- Efecto de la película Sneakers, como py-sneakers ---------- */
// Sin signos que permitan cortar la línea: el texto no se mueve mientras cambia.
const CIPHER = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghkmnopqrstuvxyz0123456789#&*+=<>@~^ßøæµ';
/** El texto aparece cifrado y se descifra letra por letra. Un clic o una tecla lo termina. */
async function decrypt(els: Element[]) {
  if (reduced.matches) return;
  const texts: Text[] = [];
  for (const el of els) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
  }
  const chars: { span: HTMLElement; char: string; at: number }[] = [];
  const restore = texts.filter(t => t.data.trim()).map(text => {
    const box = document.createElement('span');
    for (const char of text.data) {
      if (/\s/.test(char)) { box.append(char); continue; }
      const span = document.createElement('span');
      span.className = 'cipher';
      box.append(span);
      chars.push({ span, char, at: 900 + Math.random() * 1900 });
    }
    text.replaceWith(box);
    return () => box.replaceWith(text);
  });
  out.setAttribute('aria-busy', 'true');
  html.classList.add('running');
  const start = performance.now();
  let left = chars;
  for (let skipped = false; left.length && !skipped; skipped = await wait(45)) {
    const now = performance.now() - start;
    left = left.filter(({ span, char, at }) => {
      const done = now >= at;
      span.textContent = done ? char : CIPHER[Math.floor(Math.random() * CIPHER.length)];
      if (done) span.className = '';
      return !done;
    });
  }
  skip = undefined;
  for (const r of restore) r();
  html.classList.remove('running');
  out.removeAttribute('aria-busy');
}

/* ---------- Contenido: cada archivo es una página real; se trae y se inserta ---------- */
const cache = new Map<string, Promise<Document>>();
function load(href: string) {
  let p = cache.get(href);
  if (!p) {
    p = fetch(href).then(async r => {
      if (!r.ok) throw new Error(String(r.status));
      return linkPhotos(new DOMParser().parseFromString(await r.text(), 'text/html'));
    });
    p.catch(() => cache.delete(href));
    cache.set(href, p);
  }
  return p;
}

/* ---------- Visor ---------- */
async function view(path: Path) {
  const doc = await load(get(root, path)!.href);
  viewer.replaceChildren(...document.importNode(doc.getElementById('viewer')!, true).childNodes);
  viewer.hidden = false;
  document.title = doc.title;
  visit(path);
  $('paper').focus({ preventScroll: true });
}
/** Al cerrar se vuelve a la terminal, a lo que estaba mostrando. */
function closeViewer() {
  visit(at);
  focusInput();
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
        print(document.importNode(doc.querySelector('.doc')!, true));
      } catch {
        return fail(`cat: ${target}: Network is unreachable`);
      }
    }
  },
  async open([target]) {
    if (!target) return fail('usage: open file');
    const path = resolve(target, cwd), node = get(root, path);
    if (!node) return fail(`The file ${target} does not exist.`);
    if (node.type === 'dir' || node.type === 'exec') return execute(commandFor(node, path, cwd));
    if (node.type === 'file') {
      try { return await view(path); } catch { return fail(`open: ${target}: Network is unreachable`); }
    }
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
  'py-sneakers': () => fail('usage: command | py-sneakers'),
  sudo: () => fail(`${USER} is not in the sudoers file.`),
};

/** ./programa */
async function runFile(target: string) {
  const path = resolve(target, cwd), node = get(root, path);
  if (!node) return fail(`zsh: no such file or directory: ${target}`);
  if (node.type !== 'exec') return fail(`zsh: permission denied: ${target}`);
  try {
    const doc = await load(node.href);
    print(document.importNode(doc.querySelector('.doc')!, true));
    visit(path);
  } catch {
    return fail(`${target}: Network is unreachable`);
  }
}

async function execute(line: string, effect = true): Promise<boolean> {
  for (const part of line.split('&&')) {
    const [first, ...pipes] = part.split('|').map(s => s.trim());
    const [cmd, ...args] = first.split(/\s+/);
    if (!cmd && !pipes.length) continue;
    if (!cmd || pipes.includes('')) return fail("zsh: parse error near `|'");
    // El único programa que recibe un pipe es py-sneakers.
    const unknown = pipes.find(p => p !== 'py-sneakers');
    if (unknown) return fail(`zsh: command not found: ${unknown.split(/\s+/)[0]}`);
    const printed = out.childElementCount;
    if (cmd.includes('/')) {
      if ((await runFile(cmd)) === false) return false;
    } else {
      if (!Object.hasOwn(COMMANDS, cmd)) return fail(`zsh: command not found: ${cmd}`);
      if ((await COMMANDS[cmd](args)) === false) return false;
    }
    if (pipes.length && effect) {
      scrollToLast();
      await decrypt([...out.children].slice(printed));
    }
  }
  return true;
}

/** Salida larga: queda el comando arriba. Corta: el scroll se clava al final. */
function scrollToLast() {
  const echo = [...out.querySelectorAll<HTMLElement>('.echo')].at(-1);
  screenEl.scrollTop = echo ? echo.offsetTop - 10 : 0;
}

async function submit(line: string, clear = false, effect = true) {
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
  await execute(line, effect);
  scrollToLast();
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

/** Tipea y ejecuta. Limpia la pantalla, salvo en open, que abre otra ventana. */
async function run(line: string, animate = true) {
  if (busy) return;
  busy = true;
  try {
    if (animate && !reduced.matches) await type(line, t => { input.value = t; drawCursor(); });
    skip = undefined;
    await submit(line, !line.startsWith('open '), animate);
  } finally {
    busy = false;
  }
}

/* ---------- Cursor de bloque ---------- */
function drawCursor() {
  const col = document.activeElement === input ? input.selectionStart ?? 0 : input.value.length;
  $('cursor').style.setProperty('--col', String(col));
  $('cursor').style.marginLeft = `${-input.scrollLeft}px`;
  // Mientras se escribe queda fijo; vuelve a titilar en la pausa.
  for (const blink of $('cursor').getAnimations()) blink.currentTime = 0;
}
for (const ev of ['input', 'keyup', 'focus', 'blur', 'click', 'scroll']) input.addEventListener(ev, drawCursor);
document.addEventListener('selectionchange', drawCursor);
// En touch no se enfoca solo: abriría el teclado.
const focusInput = () => { if (viewer.hidden && matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true }); };

/* ---------- Reloj de la barra de menú: "Thu Dec 31  4:12 PM" ---------- */
function tick() {
  const now = new Date();
  const part = (o: Intl.DateTimeFormatOptions) => now.toLocaleString('en-US', o);
  const day = `${part({ weekday: 'short' })} ${part({ month: 'short' })} ${now.getDate()}`;
  $('clock').textContent = `${day}\u2002${part({ hour: 'numeric', minute: '2-digit' })}`;
  setTimeout(tick, 60_000 - (Date.now() % 60_000));
}
tick();

/* ---------- Eventos ---------- */
document.addEventListener('click', e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const target = e.target as Element;
  if (busy) {
    e.preventDefault();
    // Mientras se descifra, un link corta el efecto y además navega.
    const link = html.classList.contains('running') && target.closest('a');
    skip?.();
    if (link) setTimeout(() => { if (!busy) link.click(); }, 30);
    return;
  }
  if (target.closest('#photo')) return photo.close();
  const thumb = target.closest<HTMLAnchorElement>('a[data-photo]');
  if (thumb) { e.preventDefault(); return showPhoto(thumb); }
  if (target.closest('[data-close]')) { e.preventDefault(); return closeViewer(); }
  if (target.closest('#zoom')) return void viewer.classList.toggle('zoomed');
  // Links externos dentro de un .md: en otra pestaña, para no perder el sitio.
  const ext = target.closest('a');
  if (ext && /^https?:$/.test(ext.protocol) && ext.origin !== location.origin) {
    ext.target = '_blank';
    ext.rel = 'noopener';
  }
  const a = target.closest<HTMLAnchorElement>('a[data-path]');
  if (a) {
    e.preventDefault();
    const path = toPath(a.dataset.path!), node = get(root, path)!;
    if (node.type === 'file' || node.type === 'exec') load(node.href).catch(() => {}); // se baja mientras se tipea
    // Desde el visor no se anima: el tipeo quedaría tapado.
    run(commandFor(node, path, cwd), !target.closest('#viewer')).then(focusInput);
  } else if (target.closest('.screen') && !target.closest('a') && !String(getSelection())) {
    if (viewer.hidden) focusInput(); else closeViewer();
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !photo.open && !busy && !viewer.hidden) closeViewer();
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
  const files = !!head.trim() || cut > 0;
  const pool = Object.keys(files ? children : COMMANDS);
  const hits = pool.filter(n => n.startsWith(word.slice(cut)));
  if (hits.length !== 1) return;
  const isDir = files && children[hits[0]].type === 'dir';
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
    if (n.type !== 'link' && n.href === href) return p;
    const found = n.type === 'dir' && pathOf(href, n, p);
    if (found) return found;
  }
}
addEventListener('popstate', async () => {
  photo.close();
  const path = pathOf(location.pathname);
  if (!path) return location.reload();
  pushUrl = false;
  while (busy) { skip?.(); await new Promise(r => setTimeout(r, 10)); }
  const node = get(root, path)!;
  if (node.type === 'file') await view(path).catch(() => location.reload());
  else if (path.join('/') === at.join('/')) closeViewer();
  else await run(commandFor(node, path, cwd), false);
  pushUrl = true;
});

/* ---------- Arranque: tipea el comando que ya vino en el HTML ---------- */
html.classList.add('js');
linkPhotos(document);
if (viewer.hidden) at = pathOf(location.pathname) ?? cwd;
showTab();
input.value = '';
drawCursor();
if (html.classList.contains('booting')) {
  const cmd = out.querySelector<HTMLElement>('.echo.live .cmd')!;
  const line = cmd.textContent!;
  busy = true;
  cmd.textContent = '';
  html.classList.add('typing');
  await type(line, t => { cmd.textContent = t; });
  skip = undefined;
  const text = out.querySelector<HTMLElement>('.live > .doc');
  const effect = text && decrypt([text]);
  html.classList.remove('booting', 'typing');
  await effect;
  busy = false;
}
// Recién acá: durante el arranque el prompt está oculto y no puede recibir el foco.
if (viewer.hidden) focusInput(); else $('paper').focus({ preventScroll: true });
for (const c of out.querySelectorAll('.echo .cmd')) past.push(c.textContent!);
pos = past.length;
