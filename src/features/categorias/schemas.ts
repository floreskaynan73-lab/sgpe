import { z } from "zod";
import { optionalText, requiredText, uuidField } from "@/lib/actions";

export const categorySchema = z.object({
  // Espaços repetidos viram um só, para "Bebidas  Geladas" não duplicar "Bebidas Geladas".
  name: z.preprocess((v) => (typeof v === "string" ? v.replace(/\s+/g, " ") : v), requiredText("o nome da categoria", 80)),
  description: optionalText("Descrição", 300),
});

export const categoryIdSchema = z.object({ id: uuidField("a categoria") });

export const deleteCategorySchema = z.object({
  id: uuidField("a categoria"),
  /** Destino dos produtos, obrigatório quando a categoria está em uso. */
  move_to: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || z.uuid().safeParse(v).success, "Categoria de destino inválida."),
});
