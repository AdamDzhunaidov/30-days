const DAY_MS = 86400000;

function assertDateKey(value, label) {
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) {
    throw new TypeError(label + " must be a YYYY-MM-DD date.");
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new RangeError(label + " is not a valid calendar date.");
  }
  return date;
}

export function shiftDateKey(value, days) {
  const date = assertDateKey(value, "date");
  if (!Number.isInteger(days)) throw new TypeError("days must be an integer.");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function shiftChallengeTimelineData({
  oldStart,
  newStart,
  oldEnd,
  records = {},
  pausePeriods = [],
  scheduleHistory = [],
  completedAt = null,
  habitEntries = {},
  habitId = null
}) {
  assertDateKey(oldStart, "oldStart");
  assertDateKey(newStart, "newStart");
  assertDateKey(oldEnd, "oldEnd");
  if (newStart === oldStart) {
    return { deltaDays: 0, records: { ...records }, pausePeriods: pausePeriods.map(item => ({ ...item })),
      scheduleHistory: scheduleHistory.map(item => ({ ...item })), completedAt, habitEntries, habitMoves: [] };
  }

  const deltaDays = Math.round((assertDateKey(newStart, "newStart") - assertDateKey(oldStart, "oldStart")) / DAY_MS);
  const shiftedRecords = {};
  for (const [date, entry] of Object.entries(records || {})) {
    assertDateKey(date, "record date");
    shiftedRecords[shiftDateKey(date, deltaDays)] = entry;
  }

  const shiftedPauses = (pausePeriods || []).map(period => ({
    ...period,
    startDate: shiftDateKey(period.startDate, deltaDays),
    endDate: period.endDate ? shiftDateKey(period.endDate, deltaDays) : null
  }));
  const shiftedHistory = (scheduleHistory || []).map(item => ({
    ...item,
    fromDate: shiftDateKey(item.fromDate, deltaDays)
  }));
  let shiftedCompletedAt = completedAt;
  if (completedAt) {
    const completedDate = String(completedAt).slice(0, 10);
    if (/^\\d{4}-\\d{2}-\\d{2}$/.test(completedDate)) {
      assertDateKey(completedDate, "completedAt");
      shiftedCompletedAt = shiftDateKey(completedDate, deltaDays) + String(completedAt).slice(10);
    }
  }

  let shiftedHabitEntries = habitEntries;
  const habitMoves = [];
  if (habitId) {
    for (const [date, dayEntries] of Object.entries(habitEntries || {})) {
      if (date < oldStart || date > oldEnd || !dayEntries || !Object.prototype.hasOwnProperty.call(dayEntries, habitId)) continue;
      habitMoves.push({ from: date, to: shiftDateKey(date, deltaDays), entry: dayEntries[habitId] });
    }

    const sourceDates = new Set(habitMoves.map(move => move.from));
    for (const move of habitMoves) {
      const destinationEntry = habitEntries?.[move.to]?.[habitId];
      if (destinationEntry && !sourceDates.has(move.to)) {
        throw new Error("На новой дате " + move.to + " уже есть запись связанной привычки. Перенос отменён, чтобы не потерять историю.");
      }
    }

    // Work on a copy and delete every source before writing destinations. This avoids
    // overwriting entries when the old and new date ranges overlap (for example, +1 day).
    shiftedHabitEntries = Object.fromEntries(
      Object.entries(habitEntries || {}).map(([date, entries]) => [date, { ...entries }])
    );
    for (const move of habitMoves) {
      const sourceEntries = shiftedHabitEntries[move.from];
      if (!sourceEntries) continue;
      delete sourceEntries[habitId];
      if (!Object.keys(sourceEntries).length) delete shiftedHabitEntries[move.from];
    }
    for (const move of habitMoves) {
      shiftedHabitEntries[move.to] ||= {};
      shiftedHabitEntries[move.to][habitId] = move.entry;
    }
  }

  return {
    deltaDays,
    records: shiftedRecords,
    pausePeriods: shiftedPauses,
    scheduleHistory: shiftedHistory,
    completedAt: shiftedCompletedAt,
    habitEntries: shiftedHabitEntries,
    habitMoves
  };
}
