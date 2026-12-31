import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const files = defineCollection({
  // El id es la ruta tal cual, con .md: es el nombre que se ve en la terminal.
  loader: glob({ base: './content', pattern: '**/*.md', generateId: ({ entry }) => entry }),
  schema: ({ image }) => z.object({
    title: z.string(),
    date: z.coerce.date(),
    description: z.string().optional(),
    /** Ejecutable: se lista sin .md, se corre con ./nombre y su texto sale en la terminal. */
    exec: z.boolean().default(false),
    specs: z.record(z.string(), z.coerce.string()).optional(),
    photos: z.array(z.object({ src: image(), alt: z.string() })).default([]),
  }),
});

export const collections = { files };
