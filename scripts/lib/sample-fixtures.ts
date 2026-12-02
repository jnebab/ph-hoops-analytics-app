import type {
  RawFibaData,
  RawFibaPbpEvent,
  RawFibaPlayer,
  RawFibaShot,
  RawFibaTeam,
} from "./fiba-types.js";

interface SamplePlayerSpec {
  shirtNumber: string;
  firstName: string;
  familyName: string;
  internationalReference?: string;
  starter: boolean;
}

interface SampleTeamSpec {
  code: string;
  name: string;
  shortName: string;
  color: string;
  players: SamplePlayerSpec[];
}

const ABRA_SPEC: SampleTeamSpec = {
  code: "ABRA",
  name: "Abra Weavers",
  shortName: "Abra",
  color: "#3b82f6",
  players: [
    {
      shirtNumber: "1",
      firstName: "Encho",
      familyName: "Serrano",
      internationalReference: "FIBA-PH-ABRA-01",
      starter: true,
    },
    {
      shirtNumber: "7",
      firstName: "Jason",
      familyName: "Brickman",
      internationalReference: "FIBA-PH-ABRA-07",
      starter: true,
    },
    {
      shirtNumber: "11",
      firstName: "Raven",
      familyName: "Gonzales",
      starter: true,
    },
    {
      shirtNumber: "15",
      firstName: "Geo",
      familyName: "Chiu",
      internationalReference: "FIBA-PH-ABRA-15",
      starter: true,
    },
    {
      shirtNumber: "24",
      firstName: "Mark",
      familyName: "Yee",
      starter: true,
    },
    {
      shirtNumber: "3",
      firstName: "Alfred",
      familyName: "Batino",
      starter: false,
    },
    {
      shirtNumber: "9",
      firstName: "John",
      familyName: "Uduba",
      starter: false,
    },
    {
      shirtNumber: "18",
      firstName: "Kiefer",
      familyName: "Alas",
      starter: false,
    },
    {
      shirtNumber: "27",
      firstName: "Ryan",
      familyName: "Bataller",
      starter: false,
    },
  ],
};

const QUEZON_SPEC: SampleTeamSpec = {
  code: "QUE",
  name: "Quezon Huskers",
  shortName: "Quezon",
  color: "#f59e0b",
  players: [
    {
      shirtNumber: "2",
      firstName: "Judel",
      familyName: "Fuentes",
      internationalReference: "FIBA-PH-QUE-02",
      starter: true,
    },
    {
      shirtNumber: "5",
      firstName: "Ljay",
      familyName: "Gonzales",
      internationalReference: "FIBA-PH-QUE-05",
      starter: true,
    },
    {
      shirtNumber: "10",
      firstName: "Ximone",
      familyName: "Sandagon",
      starter: true,
    },
    {
      shirtNumber: "14",
      firstName: "Christian",
      familyName: "Fajarito",
      starter: true,
    },
    {
      shirtNumber: "23",
      firstName: "Alfrancis",
      familyName: "Tamsi",
      internationalReference: "FIBA-PH-QUE-23",
      starter: true,
    },
    {
      shirtNumber: "6",
      firstName: "Robin",
      familyName: "Rono",
      starter: false,
    },
    {
      shirtNumber: "12",
      firstName: "Will",
      familyName: "Gozum",
      starter: false,
    },
    {
      shirtNumber: "17",
      firstName: "Mon",
      familyName: "Abundo",
      starter: false,
    },
    {
      shirtNumber: "30",
      firstName: "Diego",
      familyName: "Dario",
      starter: false,
    },
  ],
};

function makeGenericTeam(
  code: string,
  name: string,
  shortName: string,
  color: string,
): SampleTeamSpec {
  const surnames = [
    "Santos",
    "Reyes",
    "Cruz",
    "Bautista",
    "Mendoza",
    "Garcia",
    "Flores",
    "Ramos",
    "Torres",
  ];
  return {
    code,
    name,
    shortName,
    color,
    players: surnames.map((familyName, idx) => ({
      shirtNumber: String(idx * 3 + 1),
      firstName: `Player${idx + 1}`,
      familyName,
      starter: idx < 5,
    })),
  };
}

interface ShotTemplate {
  x: number;
  y: number;
  actionType: "2pt" | "3pt";
  subType: string;
}

const ZONE_TEMPLATES: ShotTemplate[] = [
  // Rim (rawX <= 50 -> x~7.5, y~1.7)
  { x: 6.2, y: 50.0, actionType: "2pt", subType: "layup" },
  // Rim (rawX > 50 -> folded basket)
  { x: 94.0, y: 49.0, actionType: "2pt", subType: "dunk" },
  // Paint non-RA
  { x: 14.0, y: 44.0, actionType: "2pt", subType: "hookshot" },
  { x: 85.0, y: 55.0, actionType: "2pt", subType: "floater" },
  // Mid-range
  { x: 22.0, y: 20.0, actionType: "2pt", subType: "jumpshot" },
  { x: 78.0, y: 82.0, actionType: "2pt", subType: "pullup" },
  // Corner 3
  { x: 7.0, y: 5.0, actionType: "3pt", subType: "jumpshot" },
  { x: 93.0, y: 95.0, actionType: "3pt", subType: "jumpshot" },
  // Above the break 3
  { x: 27.5, y: 25.0, actionType: "3pt", subType: "jumpshot" },
  { x: 72.0, y: 74.0, actionType: "3pt", subType: "stepback" },
];

interface ScriptedEvent {
  period: number;
  clock: string;
  tno: 1 | 2;
  pnoIdx: number;
  actionType: string;
  subType: string;
  made?: boolean;
  templateIdx?: number;
  isBenchPoint?: boolean;
  isPaint?: boolean;
  isFastBreak?: boolean;
  isSecondChance?: boolean;
  isOffTurnover?: boolean;
}

function buildPlDict(
  players: SamplePlayerSpec[],
  reverseKeys: boolean,
): { pl: Record<string, RawFibaPlayer>; pnoByIdx: number[] } {
  const pl: Record<string, RawFibaPlayer> = {};
  const pnoByIdx: number[] = [];
  const total = players.length;

  for (let i = 0; i < total; i++) {
    const spec = players[i];
    if (!spec) continue;
    // Rotate/reverse pno keys when requested to prove persistent ID mapping
    const pnoNum = reverseKeys ? total - i : i + 1;
    pnoByIdx.push(pnoNum);
    pl[String(pnoNum)] = {
      pno: pnoNum,
      shirtNumber: spec.shirtNumber,
      name: `${spec.firstName} ${spec.familyName}`,
      firstName: spec.firstName,
      familyName: spec.familyName,
      scoreboardName: `${spec.firstName[0] ?? ""}. ${spec.familyName}`,
      internationalReference: spec.internationalReference ?? "",
      starter: spec.starter ? 1 : 0,
      active: 1,
    };
  }

  return { pl, pnoByIdx };
}

function deterministicHit(
  seed: number,
  period: number,
  idx: number,
  tno: 1 | 2,
  bias: number,
): boolean {
  const hash = ((seed * 97 + period * 53 + idx * 31 + tno * 19) % 100) / 100;
  const threshold = tno === 1 ? 0.36 + bias * 0.04 : 0.35;
  return hash < threshold;
}

function generateRealisticQuarterScript(
  seed: number,
  homeLeadBias: number,
  includeQ2MissingSub: boolean,
  hasRunForTno: 1 | 2,
  otPeriods: number,
): ScriptedEvent[] {
  const events: ScriptedEvent[] = [];

  // Quarter 1: starters play, sub bench in at 04:00
  const q1Clocks = [
    "09:42",
    "09:20",
    "08:55",
    "08:30",
    "08:05",
    "07:40",
    "07:15",
    "06:50",
    "06:25",
    "05:55",
    "05:30",
    "05:05",
    "04:40",
    "04:15",
  ];
  for (let i = 0; i < q1Clocks.length; i++) {
    const clock = q1Clocks[i] ?? "05:00";
    const tno: 1 | 2 = i % 2 === 0 ? 1 : 2;
    const pnoIdx = (i + seed) % 5;
    const tplIdx = (seed + i * 3) % ZONE_TEMPLATES.length;
    const tpl = ZONE_TEMPLATES[tplIdx] ?? ZONE_TEMPLATES[0];
    const made = deterministicHit(seed, 1, i, tno, homeLeadBias);
    events.push({
      period: 1,
      clock,
      tno,
      pnoIdx,
      actionType: tpl?.actionType ?? "2pt",
      subType: tpl?.subType ?? "jumpshot",
      made,
      templateIdx: tplIdx,
      isPaint: tplIdx < 4,
      isFastBreak: i === 2 || i === 9,
    });
    if (!made) {
      if (i % 4 === 0) {
        events.push({
          period: 1,
          clock,
          tno,
          pnoIdx: (pnoIdx + 3) % 5,
          actionType: "rebound",
          subType: "offensive",
        });
      } else {
        events.push({
          period: 1,
          clock,
          tno: tno === 1 ? 2 : 1,
          pnoIdx: (pnoIdx + 4) % 5,
          actionType: "rebound",
          subType: "defensive",
        });
      }
    }
  }

  // Mid-Q1 substitutions
  events.push(
    {
      period: 1,
      clock: "04:00",
      tno: 1,
      pnoIdx: 4,
      actionType: "substitution",
      subType: "out",
    },
    {
      period: 1,
      clock: "04:00",
      tno: 1,
      pnoIdx: 5,
      actionType: "substitution",
      subType: "in",
    },
    {
      period: 1,
      clock: "04:00",
      tno: 2,
      pnoIdx: 4,
      actionType: "substitution",
      subType: "out",
    },
    {
      period: 1,
      clock: "04:00",
      tno: 2,
      pnoIdx: 5,
      actionType: "substitution",
      subType: "in",
    },
  );

  // Late Q1 events including turnovers + FTs
  events.push(
    {
      period: 1,
      clock: "03:40",
      tno: 2,
      pnoIdx: 1,
      actionType: "turnover",
      subType: "badpass",
    },
    {
      period: 1,
      clock: "03:25",
      tno: 1,
      pnoIdx: 5,
      actionType: "2pt",
      subType: "layup",
      made: true,
      templateIdx: 0,
      isBenchPoint: true,
      isPaint: true,
      isOffTurnover: true,
    },
    {
      period: 1,
      clock: "02:55",
      tno: 1,
      pnoIdx: 2,
      actionType: "turnover",
      subType: "badpass",
    },
    {
      period: 1,
      clock: "02:35",
      tno: 2,
      pnoIdx: 5,
      actionType: "3pt",
      subType: "jumpshot",
      made: true,
      templateIdx: 6,
      isBenchPoint: true,
      isOffTurnover: true,
    },
    {
      period: 1,
      clock: "01:55",
      tno: 1,
      pnoIdx: 0,
      actionType: "freethrow",
      subType: "1of2",
      made: true,
    },
    {
      period: 1,
      clock: "01:55",
      tno: 1,
      pnoIdx: 0,
      actionType: "freethrow",
      subType: "2of2",
      made: true,
    },
    {
      period: 1,
      clock: "01:20",
      tno: 2,
      pnoIdx: 1,
      actionType: "freethrow",
      subType: "1of2",
      made: true,
    },
    {
      period: 1,
      clock: "01:20",
      tno: 2,
      pnoIdx: 1,
      actionType: "freethrow",
      subType: "2of2",
      made: false,
    },
    {
      period: 1,
      clock: "00:45",
      tno: 1,
      pnoIdx: 3,
      actionType: "rebound",
      subType: "defensive",
    },
    {
      period: 1,
      clock: "00:20",
      tno: 2,
      pnoIdx: 2,
      actionType: "2pt",
      subType: "jumpshot",
      made: false,
      templateIdx: 4,
    },
    {
      period: 1,
      clock: "00:18",
      tno: 1,
      pnoIdx: 3,
      actionType: "rebound",
      subType: "defensive",
    },
  );

  // Quarter 2: bench units enter. Optionally omit sub for pnoIdx 6 on team 1 to test Q2 sub recovery!
  if (!includeQ2MissingSub) {
    events.push(
      {
        period: 2,
        clock: "10:00",
        tno: 1,
        pnoIdx: 2,
        actionType: "substitution",
        subType: "out",
      },
      {
        period: 2,
        clock: "10:00",
        tno: 1,
        pnoIdx: 6,
        actionType: "substitution",
        subType: "in",
      },
    );
  }
  events.push(
    {
      period: 2,
      clock: "10:00",
      tno: 2,
      pnoIdx: 2,
      actionType: "substitution",
      subType: "out",
    },
    {
      period: 2,
      clock: "10:00",
      tno: 2,
      pnoIdx: 6,
      actionType: "substitution",
      subType: "in",
    },
  );

  // Both teams score early in Q2 before the 10-0 run
  events.push(
    {
      period: 2,
      clock: "09:30",
      tno: 1,
      pnoIdx: 6,
      actionType: "2pt",
      subType: "layup",
      made: true,
      templateIdx: 1,
      isBenchPoint: true,
      isPaint: true,
    },
    {
      period: 2,
      clock: "08:50",
      tno: 2,
      pnoIdx: 6,
      actionType: "3pt",
      subType: "jumpshot",
      made: true,
      templateIdx: 8,
      isBenchPoint: true,
    },
    {
      period: 2,
      clock: "08:20",
      tno: 1,
      pnoIdx: 1,
      actionType: "2pt",
      subType: "jumpshot",
      made: true,
      templateIdx: 4,
    },
    {
      period: 2,
      clock: "08:00",
      tno: 2,
      pnoIdx: 3,
      actionType: "2pt",
      subType: "layup",
      made: true,
      templateIdx: 0,
      isPaint: true,
    },
  );

  // Major scoring run in Q2 (10-0 run for `hasRunForTno`)
  const runTeam = hasRunForTno;
  const oppTeam: 1 | 2 = runTeam === 1 ? 2 : 1;
  events.push(
    {
      period: 2,
      clock: "07:45",
      tno: runTeam,
      pnoIdx: 1,
      actionType: "3pt",
      subType: "jumpshot",
      made: true,
      templateIdx: 7,
    },
    {
      period: 2,
      clock: "07:05",
      tno: oppTeam,
      pnoIdx: 0,
      actionType: "turnover",
      subType: "steal",
    },
    {
      period: 2,
      clock: "06:58",
      tno: runTeam,
      pnoIdx: 0,
      actionType: "2pt",
      subType: "dunk",
      made: true,
      templateIdx: 1,
      isFastBreak: true,
      isOffTurnover: true,
      isPaint: true,
    },
    {
      period: 2,
      clock: "06:15",
      tno: oppTeam,
      pnoIdx: 3,
      actionType: "2pt",
      subType: "jumpshot",
      made: false,
      templateIdx: 5,
    },
    {
      period: 2,
      clock: "06:12",
      tno: runTeam,
      pnoIdx: 3,
      actionType: "rebound",
      subType: "defensive",
    },
    {
      period: 2,
      clock: "05:50",
      tno: runTeam,
      pnoIdx: 5,
      actionType: "3pt",
      subType: "jumpshot",
      made: true,
      templateIdx: 9,
      isBenchPoint: true,
    },
    {
      period: 2,
      clock: "05:10",
      tno: runTeam,
      pnoIdx: 1,
      actionType: "2pt",
      subType: "floater",
      made: true,
      templateIdx: 2,
      isPaint: true,
    },
    {
      period: 2,
      clock: "04:40",
      tno: oppTeam,
      pnoIdx: 1,
      actionType: "3pt",
      subType: "jumpshot",
      made: true,
      templateIdx: 8,
    },
  );

  // Rest of Q2: starters return + balanced scoring
  events.push(
    {
      period: 2,
      clock: "04:00",
      tno: 1,
      pnoIdx: 5,
      actionType: "substitution",
      subType: "out",
    },
    {
      period: 2,
      clock: "04:00",
      tno: 1,
      pnoIdx: 4,
      actionType: "substitution",
      subType: "in",
    },
    {
      period: 2,
      clock: "04:00",
      tno: 2,
      pnoIdx: 5,
      actionType: "substitution",
      subType: "out",
    },
    {
      period: 2,
      clock: "04:00",
      tno: 2,
      pnoIdx: 4,
      actionType: "substitution",
      subType: "in",
    },
    {
      period: 2,
      clock: "03:20",
      tno: oppTeam,
      pnoIdx: 0,
      actionType: "3pt",
      subType: "jumpshot",
      made: true,
      templateIdx: 8,
    },
    {
      period: 2,
      clock: "02:50",
      tno: runTeam,
      pnoIdx: 0,
      actionType: "turnover",
      subType: "badpass",
    },
    {
      period: 2,
      clock: "02:35",
      tno: oppTeam,
      pnoIdx: 1,
      actionType: "2pt",
      subType: "layup",
      made: true,
      templateIdx: 0,
      isPaint: true,
      isOffTurnover: true,
    },
    {
      period: 2,
      clock: "01:40",
      tno: runTeam,
      pnoIdx: 3,
      actionType: "2pt",
      subType: "hookshot",
      made: false,
      templateIdx: 3,
    },
    {
      period: 2,
      clock: "01:36",
      tno: runTeam,
      pnoIdx: 4,
      actionType: "rebound",
      subType: "offensive",
    },
    {
      period: 2,
      clock: "01:33",
      tno: runTeam,
      pnoIdx: 4,
      actionType: "2pt",
      subType: "layup",
      made: true,
      templateIdx: 0,
      isSecondChance: true,
      isPaint: true,
    },
    {
      period: 2,
      clock: "00:45",
      tno: oppTeam,
      pnoIdx: 4,
      actionType: "freethrow",
      subType: "1of2",
      made: true,
    },
    {
      period: 2,
      clock: "00:45",
      tno: oppTeam,
      pnoIdx: 4,
      actionType: "freethrow",
      subType: "2of2",
      made: false,
    },
    {
      period: 2,
      clock: "00:42",
      tno: runTeam,
      pnoIdx: 3,
      actionType: "rebound",
      subType: "defensive",
    },
  );

  // Q3 & Q4 scripted possessions (both teams rotate bench players)
  for (const period of [3, 4]) {
    events.push(
      {
        period,
        clock: "10:00",
        tno: 1,
        pnoIdx: 6,
        actionType: "substitution",
        subType: "out",
      },
      {
        period,
        clock: "10:00",
        tno: 1,
        pnoIdx: 2,
        actionType: "substitution",
        subType: "in",
      },
      {
        period,
        clock: "10:00",
        tno: 2,
        pnoIdx: 6,
        actionType: "substitution",
        subType: "out",
      },
      {
        period,
        clock: "10:00",
        tno: 2,
        pnoIdx: 2,
        actionType: "substitution",
        subType: "in",
      },
    );

    const clocks = [
      "09:35",
      "09:08",
      "08:40",
      "08:12",
      "07:45",
      "07:18",
      "06:50",
      "06:22",
      "05:55",
      "05:25",
      "04:55",
      "04:25",
      "03:55",
      "03:25",
      "02:55",
      "02:20",
      "01:45",
      "01:05",
    ];
    for (let i = 0; i < clocks.length; i++) {
      const clock = clocks[i] ?? "01:00";
      const tno: 1 | 2 = (i + period) % 2 === 0 ? 1 : 2;
      const pnoIdx = (i + period) % 5;
      const tplIdx = (seed + period * 3 + i * 2) % ZONE_TEMPLATES.length;
      const tpl = ZONE_TEMPLATES[tplIdx] ?? ZONE_TEMPLATES[0];
      const made = deterministicHit(seed, period, i, tno, homeLeadBias);
      events.push({
        period,
        clock,
        tno,
        pnoIdx,
        actionType: tpl?.actionType ?? "2pt",
        subType: tpl?.subType ?? "jumpshot",
        made,
        templateIdx: tplIdx,
        isPaint: tplIdx < 4,
        isFastBreak: i === 4 || i === 12,
      });

      if (!made) {
        if (i % 4 === 1) {
          events.push({
            period,
            clock,
            tno,
            pnoIdx: 4,
            actionType: "rebound",
            subType: "offensive",
          });
        } else {
          events.push({
            period,
            clock,
            tno: tno === 1 ? 2 : 1,
            pnoIdx: 3,
            actionType: "rebound",
            subType: "defensive",
          });
        }
      }

      if (i === 6) {
        events.push(
          {
            period,
            clock,
            tno: 1,
            pnoIdx: 1,
            actionType: "substitution",
            subType: "out",
          },
          {
            period,
            clock,
            tno: 1,
            pnoIdx: 7,
            actionType: "substitution",
            subType: "in",
          },
        );
      }
      if (i === 11) {
        events.push(
          {
            period,
            clock,
            tno: 1,
            pnoIdx: 7,
            actionType: "substitution",
            subType: "out",
          },
          {
            period,
            clock,
            tno: 1,
            pnoIdx: 1,
            actionType: "substitution",
            subType: "in",
          },
        );
      }
    }

    // Turnovers + free throws each quarter
    events.push(
      {
        period,
        clock: "00:52",
        tno: 1,
        pnoIdx: 2,
        actionType: "turnover",
        subType: "travel",
      },
      {
        period,
        clock: "00:40",
        tno: 2,
        pnoIdx: 1,
        actionType: "turnover",
        subType: "badpass",
      },
      {
        period,
        clock: "00:25",
        tno: 2,
        pnoIdx: 0,
        actionType: "freethrow",
        subType: "1of2",
        made: true,
      },
      {
        period,
        clock: "00:25",
        tno: 2,
        pnoIdx: 0,
        actionType: "freethrow",
        subType: "2of2",
        made: true,
      },
      {
        period,
        clock: "00:12",
        tno: 1,
        pnoIdx: 0,
        actionType: "freethrow",
        subType: "1of2",
        made: true,
      },
      {
        period,
        clock: "00:12",
        tno: 1,
        pnoIdx: 0,
        actionType: "freethrow",
        subType: "2of2",
        made: false,
      },
      {
        period,
        clock: "00:10",
        tno: 2,
        pnoIdx: 3,
        actionType: "rebound",
        subType: "defensive",
      },
    );
  }

  // Optional OT periods (5 min each)
  for (let ot = 1; ot <= otPeriods; ot++) {
    const period = 4 + ot;
    const otEvents: ScriptedEvent[] = [
      {
        period,
        clock: "04:30",
        tno: 1,
        pnoIdx: 0,
        actionType: "3pt",
        subType: "jumpshot",
        made: true,
        templateIdx: 8,
      },
      {
        period,
        clock: "03:55",
        tno: 2,
        pnoIdx: 0,
        actionType: "2pt",
        subType: "layup",
        made: true,
        templateIdx: 0,
        isPaint: true,
      },
      {
        period,
        clock: "03:10",
        tno: 1,
        pnoIdx: 3,
        actionType: "2pt",
        subType: "dunk",
        made: true,
        templateIdx: 1,
        isPaint: true,
      },
      {
        period,
        clock: "02:20",
        tno: 2,
        pnoIdx: 4,
        actionType: "3pt",
        subType: "jumpshot",
        made: true,
        templateIdx: 7,
      },
      {
        period,
        clock: "01:35",
        tno: 1,
        pnoIdx: 1,
        actionType: "2pt",
        subType: "jumpshot",
        made: false,
        templateIdx: 4,
      },
      {
        period,
        clock: "01:32",
        tno: 1,
        pnoIdx: 4,
        actionType: "rebound",
        subType: "offensive",
      },
      {
        period,
        clock: "01:28",
        tno: 1,
        pnoIdx: 4,
        actionType: "2pt",
        subType: "layup",
        made: true,
        templateIdx: 0,
        isSecondChance: true,
        isPaint: true,
      },
      {
        period,
        clock: "00:40",
        tno: 2,
        pnoIdx: 1,
        actionType: "turnover",
        subType: "badpass",
      },
      {
        period,
        clock: "00:18",
        tno: 1,
        pnoIdx: 0,
        actionType: "freethrow",
        subType: "1of2",
        made: true,
      },
      {
        period,
        clock: "00:18",
        tno: 1,
        pnoIdx: 0,
        actionType: "freethrow",
        subType: "2of2",
        made: true,
      },
    ];
    events.push(...otEvents);
  }

  return events;
}

function buildGamePayload(options: {
  gameId: string;
  label: string;
  date: string;
  home: SampleTeamSpec;
  away: SampleTeamSpec;
  reverseHomeKeys?: boolean;
  reverseAwayKeys?: boolean;
  seed: number;
  homeLeadBias: number;
  includeQ2MissingSub: boolean;
  hasRunForTno: 1 | 2;
  otPeriods?: number;
  winnerTno: 1 | 2;
}): RawFibaData {
  const {
    gameId,
    label,
    date,
    home,
    away,
    reverseHomeKeys = false,
    reverseAwayKeys = false,
    seed,
    homeLeadBias,
    includeQ2MissingSub,
    hasRunForTno,
    otPeriods = 0,
    winnerTno,
  } = options;

  const homeBuilt = buildPlDict(home.players, reverseHomeKeys);
  const awayBuilt = buildPlDict(away.players, reverseAwayKeys);

  const script = generateRealisticQuarterScript(
    seed,
    homeLeadBias,
    includeQ2MissingSub,
    hasRunForTno,
    otPeriods,
  );

  let s1 = 0;
  let s2 = 0;

  const totals = {
    1: {
      fgm: 0,
      fga: 0,
      twoM: 0,
      twoA: 0,
      threeM: 0,
      threeA: 0,
      ftm: 0,
      fta: 0,
      orb: 0,
      drb: 0,
      tov: 0,
      paint: 0,
      offTov: 0,
      secondChance: 0,
      fastBreak: 0,
      bench: 0,
    },
    2: {
      fgm: 0,
      fga: 0,
      twoM: 0,
      twoA: 0,
      threeM: 0,
      threeA: 0,
      ftm: 0,
      fta: 0,
      orb: 0,
      drb: 0,
      tov: 0,
      paint: 0,
      offTov: 0,
      secondChance: 0,
      fastBreak: 0,
      bench: 0,
    },
  };

  const shots1: RawFibaShot[] = [];
  const shots2: RawFibaShot[] = [];
  const pbp: RawFibaPbpEvent[] = [];
  let actionNumber = 1;

  for (const ev of script) {
    const pnoArr = ev.tno === 1 ? homeBuilt.pnoByIdx : awayBuilt.pnoByIdx;
    const pno = pnoArr[ev.pnoIdx] ?? 1;
    const t = totals[ev.tno];
    const teamSpec = ev.tno === 1 ? home : away;
    const playerSpec = teamSpec.players[ev.pnoIdx];
    const playerName = playerSpec
      ? `${playerSpec.firstName} ${playerSpec.familyName}`
      : `Player ${pno}`;

    let pts = 0;
    let x: number | undefined;
    let y: number | undefined;

    if (ev.actionType === "2pt" || ev.actionType === "3pt") {
      const tpl = ZONE_TEMPLATES[ev.templateIdx ?? 0] ?? ZONE_TEMPLATES[0];
      x = tpl?.x ?? 10;
      y = tpl?.y ?? 50;
      const made = Boolean(ev.made);
      t.fga += 1;
      if (ev.actionType === "3pt") {
        t.threeA += 1;
        if (made) {
          t.fgm += 1;
          t.threeM += 1;
          pts = 3;
        }
      } else {
        t.twoA += 1;
        if (made) {
          t.fgm += 1;
          t.twoM += 1;
          pts = 2;
        }
      }
      if (made) {
        if (ev.isPaint) t.paint += pts;
        if (ev.isFastBreak) t.fastBreak += pts;
        if (ev.isSecondChance) t.secondChance += pts;
        if (ev.isOffTurnover) t.offTov += pts;
        if (ev.isBenchPoint) t.bench += pts;
      }

      const shotEntry: RawFibaShot = {
        id: `${gameId}-${ev.tno}-${actionNumber}`,
        actionNumber,
        period: ev.period,
        clock: ev.clock,
        pno,
        tno: ev.tno,
        player: playerName,
        actionType: ev.actionType,
        subType: ev.subType,
        x,
        y,
        r: made ? 1 : 0,
      };
      if (ev.tno === 1) shots1.push(shotEntry);
      else shots2.push(shotEntry);
    } else if (ev.actionType === "freethrow") {
      t.fta += 1;
      if (ev.made) {
        t.ftm += 1;
        pts = 1;
      }
    } else if (ev.actionType === "rebound") {
      if (ev.subType === "offensive") t.orb += 1;
      else t.drb += 1;
    } else if (ev.actionType === "turnover") {
      t.tov += 1;
    }

    if (pts > 0) {
      if (ev.tno === 1) s1 += pts;
      else s2 += pts;
    }

    pbp.push({
      period: ev.period,
      clock: ev.clock,
      actionNumber,
      tno: ev.tno,
      pno,
      actionType: ev.actionType,
      subType: ev.subType,
      scoring: pts > 0 ? 1 : 0,
      s1,
      s2,
      success: ev.made ? 1 : 0,
      ...(x !== undefined ? { x } : {}),
      ...(y !== undefined ? { y } : {}),
      player: playerName,
    });
    actionNumber += 1;
  }

  // Ensure the designated winner finishes ahead cleanly via late clutch basket
  if ((winnerTno === 1 && s1 <= s2) || (winnerTno === 2 && s2 <= s1)) {
    const gap = Math.abs(s1 - s2) + 3;
    const finalPeriod = 4 + otPeriods;
    const t = totals[winnerTno];
    const pnoArr = winnerTno === 1 ? homeBuilt.pnoByIdx : awayBuilt.pnoByIdx;
    const pno = pnoArr[0] ?? 1;
    const winnerSpec = winnerTno === 1 ? home : away;
    const playerSpec = winnerSpec.players[0];
    const playerName = playerSpec
      ? `${playerSpec.firstName} ${playerSpec.familyName}`
      : `Player ${pno}`;
    const numThrees = Math.ceil(gap / 3);

    for (let k = 0; k < numThrees; k++) {
      const tpl = ZONE_TEMPLATES[8];
      t.fga += 1;
      t.fgm += 1;
      t.threeA += 1;
      t.threeM += 1;
      if (winnerTno === 1) s1 += 3;
      else s2 += 3;

      const shotEntry: RawFibaShot = {
        id: `${gameId}-${winnerTno}-${actionNumber}`,
        actionNumber,
        period: finalPeriod,
        clock: `00:0${Math.max(1, 5 - k)}`,
        pno,
        tno: winnerTno,
        player: playerName,
        actionType: "3pt",
        subType: "jumpshot",
        x: tpl?.x ?? 27.5,
        y: tpl?.y ?? 25,
        r: 1,
      };
      if (winnerTno === 1) shots1.push(shotEntry);
      else shots2.push(shotEntry);

      pbp.push({
        period: finalPeriod,
        clock: `00:0${Math.max(1, 5 - k)}`,
        actionNumber,
        tno: winnerTno,
        pno,
        actionType: "3pt",
        subType: "jumpshot",
        scoring: 1,
        s1,
        s2,
        success: 1,
        x: tpl?.x ?? 27.5,
        y: tpl?.y ?? 25,
        player: playerName,
      });
      actionNumber += 1;
    }
  }

  const buildRawTeam = (
    spec: SampleTeamSpec,
    score: number,
    t: (typeof totals)[1],
    pl: Record<string, RawFibaPlayer>,
    shot: RawFibaShot[],
  ): RawFibaTeam => ({
    name: spec.name,
    shortName: spec.shortName,
    code: spec.code,
    color: spec.color,
    score,
    tot_sFieldGoalsMade: t.fgm,
    tot_sFieldGoalsAttempted: t.fga,
    tot_sTwoPointersMade: t.twoM,
    tot_sTwoPointersAttempted: t.twoA,
    tot_sThreePointersMade: t.threeM,
    tot_sThreePointersAttempted: t.threeA,
    tot_sFreeThrowsMade: t.ftm,
    tot_sFreeThrowsAttempted: t.fta,
    tot_sReboundsOffensive: t.orb,
    tot_sReboundsDefensive: t.drb,
    tot_sTurnovers: t.tov,
    tot_sPointsInThePaint: t.paint,
    tot_sPointsFromTurnovers: t.offTov,
    tot_sPointsSecondChance: t.secondChance,
    tot_sPointsFastBreak: t.fastBreak,
    tot_sBenchPoints: t.bench,
    pl,
    shot,
  });

  return {
    gameId,
    label,
    date,
    tm: {
      "1": buildRawTeam(home, s1, totals[1], homeBuilt.pl, shots1),
      "2": buildRawTeam(away, s2, totals[2], awayBuilt.pl, shots2),
    },
    pbp,
  };
}

export interface SampleFixtureSet {
  playoffs: Array<{ filename: string; data: RawFibaData }>;
  finals: Array<{ filename: string; data: RawFibaData }>;
}

/**
 * Generates realistic Genius Sports FIBA LiveStats `data.json` payloads:
 * - 4 earlier 2026 MPBL Playoff games for league-wide playoff benchmarks
 * - 3 Abra Weavers vs. Quezon Huskers National Finals games (including home/away flip in G2,
 *   permuted `pl` keys, a Q2 missing-sub scenario, and 1 OT game in G3).
 */
export function createSampleFixtures(): SampleFixtureSet {
  const playoffs = [
    {
      filename: "po-sf-north-1.json",
      data: buildGamePayload({
        gameId: "mpbl-2026-po-1",
        label: "North Semis G1",
        date: "2026-10-12",
        home: makeGenericTeam("PAM", "Pampanga Giant Lanterns", "Pampanga", "#10b981"),
        away: makeGenericTeam("SJK", "San Juan Knights", "San Juan", "#ec4899"),
        seed: 1,
        homeLeadBias: 1,
        includeQ2MissingSub: false,
        hasRunForTno: 1,
        winnerTno: 1,
      }),
    },
    {
      filename: "po-sf-north-2.json",
      data: buildGamePayload({
        gameId: "mpbl-2026-po-2",
        label: "North Semis G2",
        date: "2026-10-15",
        home: makeGenericTeam("NEV", "Nueva Ecija Rice Vanguards", "Nueva Ecija", "#8b5cf6"),
        away: makeGenericTeam("CAL", "Caloocan Batang Kankaloo", "Caloocan", "#06b6d4"),
        seed: 2,
        homeLeadBias: 0,
        includeQ2MissingSub: false,
        hasRunForTno: 2,
        winnerTno: 2,
      }),
    },
    {
      filename: "po-sf-south-1.json",
      data: buildGamePayload({
        gameId: "mpbl-2026-po-3",
        label: "South Semis G1",
        date: "2026-10-18",
        home: makeGenericTeam("BAT", "Batangas City Tanduay", "Batangas", "#ef4444"),
        away: makeGenericTeam("ZAM", "Zamboanga Master Sardines", "Zamboanga", "#14b8a6"),
        seed: 3,
        homeLeadBias: 1,
        includeQ2MissingSub: false,
        hasRunForTno: 1,
        winnerTno: 1,
      }),
    },
    {
      filename: "po-sf-south-2.json",
      data: buildGamePayload({
        gameId: "mpbl-2026-po-4",
        label: "South Semis G2",
        date: "2026-10-21",
        home: makeGenericTeam("DAV", "Davao Occidental Tigers", "Davao", "#f97316"),
        away: makeGenericTeam("SCW", "South Cotabato Warriors", "SoCot", "#6366f1"),
        seed: 4,
        homeLeadBias: 1,
        includeQ2MissingSub: false,
        hasRunForTno: 1,
        winnerTno: 1,
      }),
    },
  ];

  const finals = [
    {
      filename: "g1.json",
      data: buildGamePayload({
        gameId: "mpbl-2026-finals-g1",
        label: "Game 1",
        date: "2026-11-04",
        home: ABRA_SPEC,
        away: QUEZON_SPEC,
        seed: 5,
        homeLeadBias: 1,
        includeQ2MissingSub: true,
        hasRunForTno: 1,
        winnerTno: 1,
      }),
    },
    {
      filename: "g2.json",
      data: buildGamePayload({
        gameId: "mpbl-2026-finals-g2",
        label: "Game 2",
        date: "2026-11-07",
        home: QUEZON_SPEC,
        away: ABRA_SPEC,
        reverseHomeKeys: true,
        reverseAwayKeys: true,
        seed: 6,
        homeLeadBias: 1,
        includeQ2MissingSub: true,
        hasRunForTno: 1,
        winnerTno: 1,
      }),
    },
    {
      filename: "g3.json",
      data: buildGamePayload({
        gameId: "mpbl-2026-finals-g3",
        label: "Game 3 (OT)",
        date: "2026-11-10",
        home: ABRA_SPEC,
        away: QUEZON_SPEC,
        seed: 7,
        homeLeadBias: 0,
        includeQ2MissingSub: true,
        hasRunForTno: 2,
        otPeriods: 1,
        winnerTno: 1,
      }),
    },
  ];

  return { playoffs, finals };
}
