export const USER = 'aenima';
export const HOST = 'mac';
export const DESCRIPTION = 'Personal site of aenima: bio, open source projects and music gear.';

/** Pestañas: etiqueta y ruta dentro de content/. */
export const TABS: [label: string, path: string][] = [
  ['Home', ''],
  ['Bio', 'bio.md'],
  ['Projects', 'projects'],
  ['Music Gear', 'music-gear'],
  ['Contact', 'contact.md'],
];

/** Links externos: aparecen en el inicio como symlinks. */
export const LINKS = [
  { name: 'github', url: 'https://github.com/', date: '2026-12-12T10:00' },
  { name: 'linkedin', url: 'https://www.linkedin.com/', date: '2026-12-12T10:00' },
];
