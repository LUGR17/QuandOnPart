import { describe, expect, it } from 'vitest';
import {
  averageScoreColor,
  calculateTopPeriods,
  groupDayAverages,
  validateGroupInput,
} from '../src/domain/scoring';
import { AVAILABILITY_LEVELS, LEVEL_SCORES, type Group } from '../src/domain/types';

function makeGroup(): Group {
  return {
    id: 'group_test',
    code: 'TEST01',
    title: 'Test',
    startDate: '2026-08-01',
    endDate: '2026-08-07',
    minDays: 2,
    maxDays: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    participants: [
      {
        id: 'p1',
        firstName: 'Lucas',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        availability: {
          '2026-08-01': 'impossible',
          '2026-08-02': 'sure',
          '2026-08-03': 'sure',
          '2026-08-04': 'sure',
          '2026-08-05': 'probable',
          '2026-08-06': 'maybe',
          '2026-08-07': 'impossible',
        },
      },
      {
        id: 'p2',
        firstName: 'Emma',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        availability: {
          '2026-08-01': 'maybe',
          '2026-08-02': 'sure',
          '2026-08-03': 'probable',
          '2026-08-04': 'sure',
          '2026-08-05': 'sure',
          // 2026-08-06 volontairement non renseigné
          '2026-08-07': 'impossible',
        },
      },
    ],
  };
}

describe('niveaux de disponibilité', () => {
  it('expose les cinq niveaux dans l’ordre, avec leurs valeurs internes', () => {
    expect(AVAILABILITY_LEVELS.map((level) => level.label)).toEqual([
      'Sûr',
      'Probable',
      'Peut-être',
      'Peu probable',
      'Impossible',
    ]);
    expect(LEVEL_SCORES).toEqual({
      sure: 100,
      probable: 75,
      maybe: 50,
      unlikely: 25,
      impossible: 0,
    });
  });

  it('compte Peu probable à 25 dans les moyennes et les périodes', () => {
    const group = makeGroup();
    group.startDate = '2026-08-01';
    group.endDate = '2026-08-05';
    group.minDays = 5;
    group.maxDays = 5;
    group.participants = [
      {
        ...group.participants[0],
        availability: {
          '2026-08-01': 'sure',
          '2026-08-02': 'probable',
          '2026-08-03': 'maybe',
          '2026-08-04': 'unlikely',
          '2026-08-05': 'impossible',
        },
      },
    ];
    expect(groupDayAverages(group).map((day) => day.score)).toEqual([100, 75, 50, 25, 0]);
    const best = calculateTopPeriods(group).get(5)?.[0];
    expect(best?.score).toBe(50);
    expect(best?.participantDetails[0].days[3]).toEqual({
      date: '2026-08-04',
      level: 'unlikely',
      score: 25,
    });
  });
});

describe('calculateTopPeriods', () => {
  it('retourne un top 3 séparé pour chaque durée', () => {
    const results = calculateTopPeriods(makeGroup());
    expect([...results.keys()]).toEqual([2, 3]);
    expect(results.get(2)).toHaveLength(3);
    expect(results.get(3)).toHaveLength(3);
  });

  it('classe la meilleure période de 2 jours en premier', () => {
    const best = calculateTopPeriods(makeGroup()).get(2)?.[0];
    expect(best?.startDate).toBe('2026-08-02');
    expect(best?.endDate).toBe('2026-08-03');
    expect(best?.score).toBe(93.8);
  });

  it('compte un jour non renseigné comme 0 sans le confondre avec Impossible', () => {
    const results = calculateTopPeriods(makeGroup(), 10).get(2) ?? [];
    const period = results.find((item) => item.startDate === '2026-08-05');
    // Lucas : 75 + 50 ; Emma : 100 + non renseigné (0) = 225 / 4.
    expect(period?.score).toBe(56.3);
    expect(period?.answeredCells).toBe(3);
    expect(period?.participantDetails[1].days[1].level).toBeUndefined();
  });

  it('fournit le détail par personne et par jour', () => {
    const best = calculateTopPeriods(makeGroup()).get(3)?.[0];
    expect(best?.participantDetails).toHaveLength(2);
    expect(best?.participantDetails[0].days).toHaveLength(3);
    expect(best?.participantDetails[0].firstName).toBe('Lucas');
  });
});

describe('groupDayAverages', () => {
  it('couvre toute la fenêtre du groupe, jour par jour', () => {
    // Fenêtre complète du 01/08 au 07/08, pas seulement une période suggérée.
    // Non renseigné = 0, comme dans le score global.
    expect(groupDayAverages(makeGroup())).toEqual([
      { date: '2026-08-01', score: 25 },
      { date: '2026-08-02', score: 100 },
      { date: '2026-08-03', score: 87.5 },
      { date: '2026-08-04', score: 100 },
      { date: '2026-08-05', score: 87.5 },
      { date: '2026-08-06', score: 25 },
      { date: '2026-08-07', score: 0 },
    ]);
  });

  it('traverse un changement de mois et d’année sans perdre de jour', () => {
    const group = makeGroup();
    group.startDate = '2026-12-30';
    group.endDate = '2027-01-02';
    group.minDays = 4;
    group.maxDays = 4;
    for (const participant of group.participants) {
      participant.availability = {
        '2026-12-30': 'sure',
        '2026-12-31': 'probable',
        '2027-01-01': 'maybe',
        // 2027-01-02 non renseigné pour les deux.
      };
    }
    expect(groupDayAverages(group)).toEqual([
      { date: '2026-12-30', score: 100 },
      { date: '2026-12-31', score: 75 },
      { date: '2027-01-01', score: 50 },
      { date: '2027-01-02', score: 0 },
    ]);
  });
});

describe('averageScoreColor', () => {
  it('est rouge à 0, jaune à 50 et vert à 100', () => {
    expect(averageScoreColor(0).background).toBe('rgb(220, 38, 38)');
    expect(averageScoreColor(50).background).toBe('rgb(250, 204, 21)');
    expect(averageScoreColor(100).background).toBe('rgb(22, 163, 74)');
  });

  it('interpole entre les bornes, notamment à 40 et 75', () => {
    expect(averageScoreColor(40).background).toBe('rgb(244, 171, 24)');
    expect(averageScoreColor(75).background).toBe('rgb(136, 184, 48)');
  });

  it('borne les scores hors intervalle', () => {
    expect(averageScoreColor(-20)).toEqual(averageScoreColor(0));
    expect(averageScoreColor(140)).toEqual(averageScoreColor(100));
  });

  it('choisit un texte lisible sur chaque zone du dégradé', () => {
    expect(averageScoreColor(0).foreground).toBe('#ffffff');
    expect(averageScoreColor(50).foreground).toBe('#111111');
    expect(averageScoreColor(100).foreground).toBe('#ffffff');
  });
});

describe('validateGroupInput', () => {
  it('refuse une durée supérieure à la fenêtre', () => {
    const errors = validateGroupInput({
      title: 'Week-end',
      startDate: '2026-08-01',
      endDate: '2026-08-03',
      minDays: 2,
      maxDays: 4,
    });
    expect(errors.join(' ')).toContain('réduis la durée maximale');
  });
});
