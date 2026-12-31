export const USER = 'aenima';
export const HOST = 'mac';
export const DESCRIPTION = 'Personal site of aenima: bio, open source projects and music gear.';

/** Pestañas: etiqueta y ruta dentro de content/. */
export const TABS: [label: string, path: string][] = [
  ['Home', ''],
  ['Who am I', 'whoami'],
  ['Projects', 'projects.md'],
  ['Music Gear', 'music-gear.md'],
  ['Music & Vinyl Records', 'music-and-vinyl.md'],
  ['Contact', 'contact.md'],
];

/** Links externos: aparecen en el inicio como symlinks. */
export const LINKS = [
  { name: 'github', url: 'https://github.com/aenima-x', date: '2026-12-12T10:00' },
  { name: 'linkedin', url: 'https://www.linkedin.com/in/nicolas-rebagliati-698ba613/', date: '2026-12-12T10:00' },
];
