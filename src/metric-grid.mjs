export function metricGridSpan(layout) {
  // Legacy expanded cards are rendered as ordinary wide cards after migration.
  if (layout === "wide" || layout === "expanded") return { columns: 2, rows: 1 };
  return { columns: 1, rows: 1 };
}

export function computeMetricGridPlacements(items, columns = 2) {
  if (!Array.isArray(items)) throw new TypeError("items must be an array");
  if (!Number.isInteger(columns) || columns < 1) throw new RangeError("columns must be a positive integer");

  const occupied = [];
  const placements = [];

  const fits = (row, column, rowSpan, columnSpan) => {
    if (column + columnSpan > columns) return false;
    for (let y = row; y < row + rowSpan; y += 1) {
      for (let x = column; x < column + columnSpan; x += 1) {
        if (occupied[y]?.[x]) return false;
      }
    }
    return true;
  };

  const mark = (row, column, rowSpan, columnSpan) => {
    for (let y = row; y < row + rowSpan; y += 1) {
      occupied[y] ||= [];
      for (let x = column; x < column + columnSpan; x += 1) occupied[y][x] = true;
    }
  };

  for (const item of items) {
    const { columns: columnSpan, rows: rowSpan } = metricGridSpan(item?.dataset?.metricLayout ?? item?.layout);
    let placed = false;

    for (let row = 0; row < 10000 && !placed; row += 1) {
      for (let column = 0; column <= columns - columnSpan; column += 1) {
        if (!fits(row, column, rowSpan, columnSpan)) continue;
        mark(row, column, rowSpan, columnSpan);
        placements.push({
          id: item?.dataset?.metricId ?? item?.id,
          row: row + 1,
          column: column + 1,
          rowSpan,
          columnSpan
        });
        placed = true;
        break;
      }
    }

    if (!placed) throw new Error("Unable to place metric card in the two-column grid.");
  }

  return placements;
}
