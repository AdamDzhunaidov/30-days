import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeMetricGridPlacements, metricGridSpan } from "../src/metric-grid.mjs";
import { shiftChallengeTimelineData } from "../src/challenge-timeline.mjs";

test("metric formats expose only compact and wide cards; legacy expanded maps to wide", () => {
  assert.deepEqual(metricGridSpan("compact"), { columns: 1, rows: 1 });
  assert.deepEqual(metricGridSpan("wide"), { columns: 2, rows: 1 });
  assert.deepEqual(metricGridSpan("expanded"), { columns: 2, rows: 1 });
  assert.deepEqual(metricGridSpan("unknown"), { columns: 1, rows: 1 });
});

test("metric grid packs compact, wide and legacy expanded cards without overlap", () => {
  const cards = [
    { id: "calories", layout: "compact" },
    { id: "sleep", layout: "expanded" },
    { id: "protein", layout: "compact" },
    { id: "activity", layout: "wide" }
  ];
  const placements = computeMetricGridPlacements(cards);
  assert.equal(placements.length, cards.length);
  assert.deepEqual(placements.map(item => item.id), cards.map(item => item.id));
  for (let i = 0; i < placements.length; i += 1) {
    for (let j = i + 1; j < placements.length; j += 1) {
      const a = placements[i], b = placements[j];
      const overlap = a.row < b.row + b.rowSpan && a.row + a.rowSpan > b.row &&
        a.column < b.column + b.columnSpan && a.column + a.columnSpan > b.column;
      assert.equal(overlap, false, a.id + " overlaps " + b.id);
    }
  }
});

test("daily metrics default to sleep, prayers and energy while other standards are library presets", () => {
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  assert.ok(app.includes('{id:"sleep",title:"Сон",icon:"🌙",color:"violet",type:"interval",layout:"wide",visible:true,standard:true,glance:true}'));
  assert.ok(app.includes('{id:"prayers",title:"Намазы",icon:"🤲",color:"green",type:"prayers",layout:"wide",visible:true,standard:true,glance:true}'));
  assert.ok(app.includes('{id:"energy",title:"Энергия и настроение",icon:"✨",color:"amber",type:"scale",unit:"/10",layout:"wide",visible:true,standard:true,glance:true}'));
  assert.ok(app.includes('const primaryIds=new Set(["sleep","prayers","energy"])'));
  assert.ok(app.includes('data-metric-template-add'));
  assert.ok(app.includes('item.visible=primaryIds.has(item.id)'));
  assert.ok(!app.includes('data-metric-layout="expanded"'));
  assert.ok(!app.includes('>Расширенная · 4 ячейки</option>'));
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  assert.ok(!css.includes("metric-layout-expanded"));
});

test("metric editor explains value types, conditionally shows settings and renders a live preview", () => {
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  assert.ok(app.includes('Что будем записывать?'));
  assert.ok(app.includes('Начало и конец'));
  assert.ok(app.includes('Создаёшь собственный список ответов и выбираешь один.'));
  assert.ok(app.includes('metric-editor-preview'));
  assert.ok(app.includes('const renderPreview=()=>'));
  assert.ok(app.includes('unitWrap.hidden=!["number","scale"].includes(type.value)'));
  assert.ok(css.includes('.metric-editor-field[hidden]{display:none!important}'));
  assert.ok(css.includes('.metric-preview-card-wide+.metric-preview-empty-slot{display:none}'));
  assert.ok(css.includes(".metric-layout-diagram-compact i:last-child{border-style:dashed;background:transparent;opacity:.45}"));
});

test("challenge date shift preserves entries across an overlapping year boundary", () => {
  const original = {
    "2026-12-30": { workout: { status: "done", note: "A" }, reading: { status: "done" } },
    "2026-12-31": { workout: { status: "missed", note: "B" }, reading: { status: "done" } },
    "2027-01-01": { workout: { status: "skipped", note: "C" } },
    "2027-01-02": { reading: { status: "done" } }
  };
  const result = shiftChallengeTimelineData({
    oldStart: "2026-12-30",
    newStart: "2026-12-31",
    oldEnd: "2027-01-01",
    records: { "2026-12-30": { status: "done" }, "2026-12-31": { status: "missed" } },
    pausePeriods: [{ startDate: "2026-12-31", endDate: "2027-01-01" }],
    scheduleHistory: [{ fromDate: "2026-12-30", schedule: { type: "daily" } }],
    completedAt: "2027-01-01T10:00:00.000Z",
    habitEntries: original,
    habitId: "workout"
  });

  assert.deepEqual(
    ["2026-12-31", "2027-01-01", "2027-01-02"].map(date => result.habitEntries[date].workout.status),
    ["done", "missed", "skipped"]
  );
  assert.equal(result.habitEntries["2026-12-30"].workout, undefined);
  assert.equal(result.habitEntries["2026-12-30"].reading.status, "done");
  assert.equal(result.habitEntries["2026-12-31"].reading.status, "done");
  assert.equal(result.habitEntries["2027-01-02"].reading.status, "done");
  assert.equal(result.records["2026-12-31"].status, "done");
  assert.equal(result.records["2027-01-01"].status, "missed");
  assert.equal(result.pausePeriods[0].startDate, "2027-01-01");
  assert.equal(result.pausePeriods[0].endDate, "2027-01-02");
  assert.equal(result.scheduleHistory[0].fromDate, "2026-12-31");
  assert.equal(result.completedAt, "2027-01-02T10:00:00.000Z");
  assert.equal(original["2026-12-30"].workout.status, "done", "input data must not be mutated");
});

test("challenge date shift refuses external destination conflicts without mutating input", () => {
  const original = {
    "2026-12-30": { workout: { status: "done" } },
    "2026-12-31": { workout: { status: "missed" } }
  };
  assert.throws(() => shiftChallengeTimelineData({
    oldStart: "2026-12-30",
    newStart: "2026-12-31",
    oldEnd: "2026-12-30",
    habitEntries: original,
    habitId: "workout"
  }), /уже есть запись/);
  assert.deepEqual(original, {
    "2026-12-30": { workout: { status: "done" } },
    "2026-12-31": { workout: { status: "missed" } }
  });
});


test("challenge quick actions use the same persistent entry path as the habit link", () => {
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  assert.ok(app.includes("function challengeCanQuickMark("));
  assert.ok(app.includes("function dailyChallengeActionsMarkup("));
  assert.ok(app.includes("function bindChallengeQuickActions("));
  assert.ok(app.includes("current=getChallengeEntry(ch,date),next=current.status===selectedStatus?"));
  assert.ok(app.includes('current.status===selectedStatus?"pending":selectedStatus'));
  assert.ok(app.includes("data-challenge-status="));
  assert.ok(app.includes("{value:\"done\",icon:\"✓\",label:\"Выполнено\"}"));
  assert.ok(app.includes("return persistHabitEntry(date,ch.linkedHabitId,status,cleanNote)"));
  assert.ok(app.includes("challengeQuickActionMarkup(ch,today(),true)"));
  assert.ok(app.includes("const saved=await persistChallengeEntry(ch,date,next,current.note||\"\")"));
  assert.ok(app.includes("function challengeQuickStatusButtons("));
  assert.ok(app.includes("challenge-detail-quick"));
  assert.ok(app.includes("bindChallengeQuickActions();bindNav();"));
  assert.ok(app.includes("function bindChallengeSorting("));
  assert.ok(app.includes("data-challenge-sort-card"));
  assert.ok(app.includes("dailyChallengeActionsMarkup(selectedDate)"));
});

test("challenge system keeps immediate schedules, complete persistence and coordinated planner controls", () => {
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  const stats = readFileSync(new URL("../src/challenge-stats.mjs", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  assert.ok(!app.includes("nextScheduleEffectiveDate"));
  assert.ok(app.includes("CURRENT_SCHEMA_VERSION=9"));
  assert.ok(app.includes("weeklyTargets=normaliseWeeklyTargets(source.weeklyTargets)"));
  assert.ok(app.includes("sortOrder,linkedHabitId"));
  assert.ok(app.includes("challengeSettings.showInPlanner"));
  assert.ok(app.includes("id=\"challenges-in-planner\""));
  assert.ok(app.includes('data-challenge-menu-up'));
  assert.ok(app.includes('data-challenge-menu-down'));
  assert.ok(app.includes('list.addEventListener("touchstart"'));
  assert.ok(app.includes('list.addEventListener("touchmove"'));
  assert.ok(app.includes("challengeRulesMarkup(ch)"));
  assert.ok(app.includes("excerpt"));
  assert.ok(stats.includes("creditedDone"));
  assert.ok(stats.includes("weeklyTargets"));
  assert.ok(css.includes(".challenge-tile.is-future"));
  assert.ok(css.includes(".challenge-tile.is-rest"));
  assert.ok(css.includes(".challenge-status-action.is-done.is-selected"));
  assert.ok(css.includes(".challenge-rules[open]>summary>b::after"));
});

test("challenge milestones are shown once and only after progress increases", () => {
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  assert.ok(app.includes("function showChallengeMilestone(ch,previousPercentage)"));
  assert.ok(app.includes('const milestones=[25,50,75,100]'));
  assert.ok(app.includes("challenge-milestone-toast"));
  assert.ok(app.includes("localStorage.setItem(CHALLENGE_MILESTONE_KEY"));
  assert.ok(css.includes(".challenge-milestone-toast.is-visible"));
});

test("challenge detail page exposes the same one-tap three-state controls", () => {
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  assert.ok(app.includes('(challengeCanQuickMark(ch,today())?'));
  assert.ok(app.includes('challengeQuickActionMarkup(ch,today())'));
  assert.ok(app.includes("bindChallengeQuickActions();bindNav();"));
});

test("challenge editor explains the two tracking modes in plain language", () => {
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  assert.ok(app.includes("Отдельный учёт — только в челлендже"));
  assert.ok(app.includes("Общий учёт · "));
  assert.ok(app.includes("Расписание берётся из привычки"));
});

test("task time picker markup remains valid and analytics stays connected", () => {
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  assert.ok(app.includes('aria-label="Время"></span><button type="button" class="time-clear"'));
  assert.equal(app.includes('aria-label="Время" ">'), false);
  assert.ok(app.includes("function bindTimePicker(root,id)"));
  assert.ok(app.includes("function openDayTaskMenu(sid,id)"));
  assert.ok(app.includes("function editDayTask(sid,id)"));
  assert.ok(app.includes("function analyticsChallengePanel()"));
  assert.ok(app.includes("analyticsChallengePanel()"));
  assert.ok(app.includes("calculateChallengeStats("));
  assert.ok(app.includes("weeklyTargets,sortOrder"));
  assert.ok(app.includes("challengeRulesMarkup(ch)"));
  assert.ok(app.includes("challenges-in-planner"));
});


test("metric drag is started only from an explicit handle and preserves native page scrolling", () => {
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  assert.ok(app.includes('class="metric-drag-handle"'));
  assert.ok(app.includes('event.target.closest(".metric-drag-handle")'));
  assert.ok(app.includes("container.setPointerCapture(event.pointerId)"));
  assert.ok(app.includes("timer=setTimeout(startDrag,320)"));
  assert.ok(css.includes(".metrics-items>.metric-layout{touch-action:pan-y}"));
  assert.ok(css.includes("touch-action:none"));
  assert.ok(css.includes("metric-drag-handle"));
  assert.ok(!app.includes('event.target.closest(".metric-layout[data-metric-id]")'));
});

test("mobile asset versions and service worker shell cache are advanced together", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.ok(html.includes("./src/app.js?v=76"));
  assert.ok(html.includes("./src/styles/app.css?v=62"));
  assert.ok(sw.includes("30-days-shell-v82"));
  assert.ok(sw.includes("./src/app.js?v=76"));
  assert.ok(sw.includes("./src/styles/app.css?v=62"));
  assert.ok(sw.includes("./src/day-close.mjs"));
  assert.ok(sw.includes("./src/day-report.mjs"));
  assert.ok(sw.includes("./assets/wallpapers/mountain-lake.webp"));
  assert.ok(sw.includes('url.hostname==="images.unsplash.com"'));
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  assert.ok(app.includes('min="0" max="85"'));
  assert.ok(app.includes('"mountain-lake"'));
  assert.ok(app.includes('"sunset-lake"'));
});


test("v0.62 uses a full-screen saved report, functional report actions and glass completion sheet",()=>{
 const app=readFileSync(new URL("../src/app.js",import.meta.url),"utf8");
 const css=readFileSync(new URL("../src/styles/app.css",import.meta.url),"utf8");
 assert.ok(app.includes("data-report-action=\"edit\""));
 assert.ok(app.includes("data-report-action=\"marks\""));
 assert.ok(app.includes("data-report-action=\"history\""));
 assert.ok(app.includes("data-report-action=\"analytics\""));
 assert.ok(app.includes("choice(\"done\""));
 assert.ok(app.includes("day-report-ring"));
 assert.ok(css.includes(".modal.day-report-modal"));
 assert.ok(css.includes(".modal.day-finish-modal"));
 assert.ok(css.includes("rgba(218,236,248,.43)"));
});
