import * as XLSX from 'xlsx';
import { GYM_DAYS, GYM_SESSIONS, type GymExercise, type GymWeekPlan } from '../api/gymPlan';

const columns = ['Phase', 'Exercise', 'Sets', 'Reps / Time', 'YouTube', 'Notes'] as const;
const clean = (value: unknown) => value === null || value === undefined ? '' : String(value).trim();
const headerKey = (value: unknown) => clean(value).toLowerCase().replace(/[^a-z]/g, '');

export function downloadGymPlanTemplate(plan: GymWeekPlan) {
  const workbook = XLSX.utils.book_new();
  const schedule = [['Day', 'Session'], ...GYM_DAYS.map((day, i) => [day, plan.schedule[i]])];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(schedule), 'Schedule');

  const guide = [
    ['How to use this template'],
    ['1. Schedule sheet: enter one session name for each day. Valid values: ' + [...GYM_SESSIONS, 'Rest'].join(', ')],
    ['2. Every session sheet uses: Phase, Exercise, Sets, Reps / Time, YouTube, Notes.'],
    ['3. Keep the session sheet names unchanged so the schedule can match them.'],
    ['4. Edit the workout rows and schedule, then import this file in Gym Plan > Weekly Plan.'],
    ['5. Import applies to the week currently selected in MyFit Tracker. Use Repeat next week to copy it forward.'],
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(guide), 'How to use');

  for (const name of GYM_SESSIONS) {
    const rows = [[...columns], ...(plan.sessions[name] ?? []).map((row) => [row.phase, row.exercise, row.sets, row.reps, row.youtube, row.notes])];
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!cols'] = [{ wch: 25 }, { wch: 42 }, { wch: 22 }, { wch: 24 }, { wch: 48 }, { wch: 32 }];
    XLSX.utils.book_append_sheet(workbook, sheet, name);
  }

  XLSX.writeFile(workbook, 'Yash_Gym_Schedule_Template.xlsx');
}

export function parseGymPlanWorkbook(buffer: ArrayBuffer): GymWeekPlan {
  const workbook = XLSX.read(buffer, { type: 'array' });
  if (!workbook.SheetNames.length) throw new Error('The workbook contains no sheets.');
  const getSheet = (name: string) => workbook.SheetNames.find((sheetName) => sheetName.trim().toLowerCase() === name.toLowerCase());
  const scheduleName = getSheet('Schedule');
  if (!scheduleName) throw new Error('Add a Schedule sheet with Day and Session columns.');

  const scheduleRows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[scheduleName], { header: 1, defval: '', raw: true });
  const scheduleHeader = (scheduleRows[0] ?? []).map(headerKey);
  const dayColumn = scheduleHeader.indexOf('day');
  const sessionColumn = scheduleHeader.indexOf('session');
  if (dayColumn < 0 || sessionColumn < 0) throw new Error('The Schedule sheet needs Day and Session columns in its first row.');

  const schedule: (GymWeekPlan['schedule'][number] | undefined)[] = Array(7).fill(undefined);
  for (const row of scheduleRows.slice(1)) {
    const rawDay = clean(row[dayColumn]).toLowerCase();
    if (!rawDay) continue;
    const dayIndex = GYM_DAYS.findIndex((day) => day.toLowerCase() === rawDay || day.slice(0, 3).toLowerCase() === rawDay);
    if (dayIndex < 0) throw new Error('Unknown day "' + clean(row[dayColumn]) + '" in the Schedule sheet.');
    if (schedule[dayIndex] !== undefined) throw new Error(GYM_DAYS[dayIndex] + ' appears more than once in the Schedule sheet.');
    const rawSession = clean(row[sessionColumn]);
    const session = GYM_SESSIONS.find((name) => name.toLowerCase() === rawSession.toLowerCase());
    if (!session && !['rest', 'off', '-'].includes(rawSession.toLowerCase())) throw new Error('Unknown session "' + rawSession + '" for ' + GYM_DAYS[dayIndex] + '.');
    schedule[dayIndex] = session ?? 'Rest';
  }
  const missingDays = GYM_DAYS.filter((_day, i) => schedule[i] === undefined);
  if (missingDays.length) throw new Error('Add a schedule row for ' + missingDays.join(', ') + '.');

  const sessions: Record<string, GymExercise[]> = {};
  for (const sessionName of GYM_SESSIONS) {
    const sheetName = getSheet(sessionName);
    if (!sheetName) throw new Error('Add a "' + sessionName + '" sheet using the provided template.');
    const grid = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, defval: '', raw: true });
    const header = (grid[0] ?? []).map(headerKey);
    const index = {
      phase: header.indexOf('phase'), exercise: header.indexOf('exercise'), sets: header.indexOf('sets'),
      reps: header.findIndex((cell) => ['repstime', 'reps', 'time'].includes(cell)),
      youtube: header.findIndex((cell) => ['youtube', 'youtubelink', 'video'].includes(cell)), notes: header.indexOf('notes'),
    };
    if (index.phase < 0 || index.exercise < 0) throw new Error('The "' + sessionName + '" sheet needs Phase and Exercise columns.');
    let lastPhase = '';
    const rows: GymExercise[] = [];
    for (const line of grid.slice(1)) {
      const exercise = clean(line[index.exercise]);
      if (!exercise) continue;
      const phaseValue = clean(line[index.phase]);
      if (phaseValue) lastPhase = phaseValue;
      const row: GymExercise = {
        phase: phaseValue || lastPhase || 'OTHER',
        exercise,
        sets: index.sets >= 0 ? clean(line[index.sets]) : '',
        reps: index.reps >= 0 ? clean(line[index.reps]) : '',
        youtube: index.youtube >= 0 ? clean(line[index.youtube]) : '',
        notes: index.notes >= 0 ? clean(line[index.notes]) : '',
      };
      if (rows.length >= 250) throw new Error('The "' + sessionName + '" sheet exceeds 250 exercises.');
      if (row.phase.length > 80 || row.exercise.length > 120 || row.sets.length > 50 || row.reps.length > 120 || row.youtube.length > 500 || row.notes.length > 300) {
        throw new Error('A value in the "' + sessionName + '" sheet is too long. Shorten the exercise details and try again.');
      }
      rows.push(row);
    }
    sessions[sessionName] = rows;
  }

  for (const [dayIndex, session] of schedule.entries()) {
    if (session && session !== 'Rest' && sessions[session].length === 0) throw new Error('The ' + GYM_DAYS[dayIndex] + ' session "' + session + '" has no exercises.');
  }
  return { schedule: schedule as GymWeekPlan['schedule'], sessions };
}
