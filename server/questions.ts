import fs from 'node:fs';
import path from 'node:path';
import type { QuestionCategory, QuestionItem } from '../src/shared/types.ts';

const VALID_CATEGORIES = new Set<QuestionCategory>([
  'Rompehielos/Divertidas',
  'Nostálgicas',
  'Profundas/Románticas',
  'Hipotéticas/Imaginativas',
  'Intimas/Picantes',
]);

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

export function loadQuestionsFromCsv(csvFilePath?: string): QuestionItem[] {
  const resolvedPath =
    csvFilePath ?? path.resolve(process.cwd(), 'data', 'preguntas.csv');

  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`No se encontró el archivo de preguntas en ${resolvedPath}`);
  }

  const raw = fs.readFileSync(resolvedPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= 1) {
    return [];
  }

  const questions: QuestionItem[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 5) continue;

    const id = Number.parseInt(cols[0], 10);
    const texto = cols[1];
    const categoria = cols[2] as QuestionCategory;
    const difNum = Number.parseInt(cols[3], 10);
    const razon = cols[4];

    if (
      Number.isNaN(id) ||
      !texto ||
      !VALID_CATEGORIES.has(categoria) ||
      (difNum !== 1 && difNum !== 2 && difNum !== 3)
    ) {
      continue;
    }

    questions.push({
      id,
      texto,
      categoria,
      dificultad: difNum,
      razon: razon ?? '',
    });
  }

  return questions;
}

export function getCategoryCounts(
  questions: QuestionItem[]
): Record<QuestionCategory, number> {
  const counts: Record<QuestionCategory, number> = {
    'Rompehielos/Divertidas': 0,
    Nostálgicas: 0,
    'Profundas/Románticas': 0,
    'Hipotéticas/Imaginativas': 0,
    'Intimas/Picantes': 0,
  };
  for (const q of questions) {
    counts[q.categoria] = (counts[q.categoria] ?? 0) + 1;
  }
  return counts;
}
