import { addDays, countDays, listDates } from './dates';
import { LEVEL_SCORES, type Group, type PeriodResult } from './types';

function roundScore(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Calcule le top 3 pour chaque durée demandée.
 *
 * Un jour non renseigné vaut 0 dans le score global : cela évite qu'une
 * période paraisse parfaite alors que plusieurs personnes n'ont pas répondu.
 * Le détail conserve néanmoins la distinction entre « Impossible » et
 * « Non renseigné ».
 */
export function calculateTopPeriods(group: Group, limit = 3): Map<number, PeriodResult[]> {
  const allDates = listDates(group.startDate, group.endDate);
  const resultsByDuration = new Map<number, PeriodResult[]>();
  const participantCount = group.participants.length;

  for (let duration = group.minDays; duration <= group.maxDays; duration += 1) {
    const results: PeriodResult[] = [];

    if (participantCount === 0 || duration > allDates.length) {
      resultsByDuration.set(duration, []);
      continue;
    }

    for (let startIndex = 0; startIndex <= allDates.length - duration; startIndex += 1) {
      const dates = allDates.slice(startIndex, startIndex + duration);
      let totalScore = 0;
      let answeredCells = 0;

      const participantDetails = group.participants.map((participant) => {
        let participantScore = 0;
        const days = dates.map((date) => {
          const level = participant.availability[date];
          const score = level ? LEVEL_SCORES[level] : 0;
          if (level) answeredCells += 1;
          participantScore += score;
          totalScore += score;
          return { date, level, score };
        });

        return {
          participantId: participant.id,
          firstName: participant.firstName,
          score: roundScore(participantScore / duration),
          days,
        };
      });

      const totalCells = participantCount * duration;
      results.push({
        duration,
        startDate: dates[0],
        endDate: dates[dates.length - 1],
        dates,
        score: roundScore(totalScore / totalCells),
        answeredCells,
        totalCells,
        participantDetails,
      });
    }

    results.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.answeredCells !== a.answeredCells) return b.answeredCells - a.answeredCells;
      return a.startDate.localeCompare(b.startDate);
    });

    resultsByDuration.set(duration, results.slice(0, limit));
  }

  return resultsByDuration;
}

export interface DayAverage {
  date: string;
  /** Moyenne du groupe ce jour-là, de 0 à 100, arrondie au dixième. */
  score: number;
}

/**
 * Moyenne du groupe pour chaque jour de la fenêtre complète du groupe.
 *
 * Même convention que le score global : un jour non renseigné vaut 0.
 * Ce calendrier complet est affiché une seule fois, dans l'analyse
 * détaillée, et non sous chaque période suggérée.
 */
export function groupDayAverages(group: Group): DayAverage[] {
  const participantCount = group.participants.length;
  return listDates(group.startDate, group.endDate).map((date) => {
    if (!participantCount) return { date, score: 0 };
    const total = group.participants.reduce((sum, participant) => {
      const level = participant.availability[date];
      return sum + (level ? LEVEL_SCORES[level] : 0);
    }, 0);
    return { date, score: roundScore(total / participantCount) };
  });
}

export interface AverageScoreColor {
  background: string;
  foreground: string;
}

type Rgb = readonly [number, number, number];

// Dégradé continu : rouge à 0, jaune à 50, vert à 100.
const SCORE_COLOR_STOPS: ReadonlyArray<{ score: number; rgb: Rgb }> = [
  { score: 0, rgb: [220, 38, 38] },
  { score: 50, rgb: [250, 204, 21] },
  { score: 100, rgb: [22, 163, 74] },
];

function interpolateRgb(from: Rgb, to: Rgb, ratio: number): Rgb {
  return [
    Math.round(from[0] + (to[0] - from[0]) * ratio),
    Math.round(from[1] + (to[1] - from[1]) * ratio),
    Math.round(from[2] + (to[2] - from[2]) * ratio),
  ];
}

function relativeLuminance([red, green, blue]: Rgb): number {
  const channel = (value: number) => {
    const normalized = value / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

/**
 * Couleur d'une moyenne journalière : fond interpolé rouge → jaune → vert,
 * texte noir ou blanc selon le contraste réel du fond obtenu.
 */
export function averageScoreColor(score: number): AverageScoreColor {
  const clamped = Math.min(100, Math.max(0, score));
  const upperIndex = SCORE_COLOR_STOPS.findIndex((stop) => clamped <= stop.score);
  const upper = SCORE_COLOR_STOPS[upperIndex === -1 ? SCORE_COLOR_STOPS.length - 1 : upperIndex];
  const lower = SCORE_COLOR_STOPS[Math.max(0, (upperIndex === -1 ? SCORE_COLOR_STOPS.length - 1 : upperIndex) - 1)];
  const span = upper.score - lower.score;
  const rgb =
    span === 0 ? upper.rgb : interpolateRgb(lower.rgb, upper.rgb, (clamped - lower.score) / span);
  const background = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  // Seuil choisi pour garder un contraste lisible sur tout le dégradé :
  // blanc sur le rouge et le vert soutenus, noir sur l'orange/jaune clair.
  const foreground = relativeLuminance(rgb) > 0.28 ? '#111111' : '#ffffff';
  return { background, foreground };
}

export function bestPeriodOverall(group: Group): PeriodResult | undefined {
  let best: PeriodResult | undefined;
  for (const results of calculateTopPeriods(group, 1).values()) {
    const candidate = results[0];
    if (candidate && (!best || candidate.score > best.score)) best = candidate;
  }
  return best;
}

export function validateGroupInput(input: {
  title: string;
  startDate: string;
  endDate: string;
  minDays: number;
  maxDays: number;
}): string[] {
  const errors: string[] = [];
  if (!input.title.trim()) errors.push('Le titre est obligatoire.');
  if (!input.startDate || !input.endDate) errors.push('Choisis une fenêtre de dates.');
  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    errors.push('La date de fin doit être après la date de début.');
  }
  if (!Number.isInteger(input.minDays) || input.minDays < 1) {
    errors.push('La durée minimale doit être d’au moins 1 jour.');
  }
  if (!Number.isInteger(input.maxDays) || input.maxDays < input.minDays) {
    errors.push('La durée maximale doit être supérieure ou égale à la durée minimale.');
  }
  if (input.startDate && input.endDate && input.endDate >= input.startDate) {
    const windowDays = countDays(input.startDate, input.endDate);
    if (input.maxDays > windowDays) {
      errors.push(`La fenêtre contient ${windowDays} jour(s) : réduis la durée maximale.`);
    }
    if (windowDays > 370) errors.push('La fenêtre ne peut pas dépasser 370 jours.');
  }
  return errors;
}

export function datesForPeriod(startDate: string, duration: number): string[] {
  return Array.from({ length: duration }, (_, index) => addDays(startDate, index));
}
