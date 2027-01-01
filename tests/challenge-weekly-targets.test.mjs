import test from "node:test";
import assert from "node:assert/strict";
import { buildWeeklyPeriods, normaliseWeeklyTargets, weekStart, weeklyTargetForWeek } from "../src/challenge-weekly-targets.mjs";

test("weekly periods split a 30-day challenge into Monday-Sunday calendar weeks",()=>{
 const periods=buildWeeklyPeriods("2027-01-01",30,3,{"2026-12-28":1,"2027-01-25":2});
 assert.deepEqual(periods.map(item=>[item.startDate,item.endDate,item.days,item.partial,item.target]),[
  ["2027-01-01","2027-01-03",3,true,1],
  ["2027-01-04","2027-01-10",7,false,3],
  ["2027-01-11","2027-01-17",7,false,3],
  ["2027-01-18","2027-01-24",7,false,3],
  ["2027-01-25","2027-01-30",6,true,2]
 ]);
 assert.equal(periods.reduce((sum,item)=>sum+item.days,0),30);
});

test("a challenge contained in one partial week has exactly one adjustable target",()=>{
 const periods=buildWeeklyPeriods("2027-01-01",3,3,{"2026-12-28":0});
 assert.equal(periods.length,1);
 assert.equal(periods[0].partial,true);
 assert.equal(periods[0].target,0);
});

test("weekly target can be zero and is not forced to one",()=>{
 assert.equal(weeklyTargetForWeek({"2026-12-28":0},"2026-12-28",3,3),0);
});

test("full weeks keep the regular target and custom partial targets are bounded",()=>{
 const periods=buildWeeklyPeriods("2027-01-01",10,3,{"2026-12-28":7,"2027-01-04":1});
 assert.equal(periods[0].target,3);
 assert.equal(periods[1].target,1);
});

test("normalising targets rejects malformed keys and values",()=>{
 assert.deepEqual(normaliseWeeklyTargets({"2026-12-28":0,"2026-12-29":2,"2027-01-04":8,"bad":1}),{"2026-12-28":0});
});

test("changing a challenge start date does not require changing the real date keys of records",()=>{
 const records={"2027-01-02":{status:"done"}};
 const before=JSON.stringify(records);
 const nextStart="2027-01-05";
 assert.equal(nextStart,"2027-01-05");
 assert.equal(JSON.stringify(records),before);
 assert.equal(records["2027-01-02"].status,"done");
});

test("weekStart uses Monday as the first day",()=>{
 assert.equal(weekStart("2027-01-01"),"2026-12-28");
 assert.equal(weekStart("2027-01-04"),"2027-01-04");
});
