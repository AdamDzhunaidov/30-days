import test from "node:test";
import assert from "node:assert/strict";
import { calculateChallengeStats } from "../src/challenge-stats.mjs";

const dateAdd=(value,days)=>{const d=new Date(value+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)};
const weekdaySchedule={type:"weekdays",weekdays:[1,3,5]};
const weeklySchedule={type:"weekly",timesPerWeek:3};
const dailySchedule={type:"daily"};

function run({startDate,endDate,asOf,schedule=()=>dailySchedule,records={},paused=()=>false,weeklyTargets={}}){
 return calculateChallengeStats({startDate,endDate,asOf,scheduleForDate:schedule,isPaused:paused,getEntry:date=>records[date]||{status:"pending"},weeklyTargets});
}

test("daily plan includes the full future term, but only past dates contribute statuses",()=>{
 const stats=run({startDate:"2027-01-01",endDate:"2027-01-30",asOf:"2027-01-01",records:{"2027-01-01":{status:"done"}}});
 assert.equal(stats.total,30);
 assert.equal(stats.done,1);
 assert.equal(stats.creditedDone,1);
 assert.equal(stats.percentage,3);
 assert.equal(stats.remaining,29);
});

test("weekday schedule counts only selected days across the full term",()=>{
 const stats=run({startDate:"2027-01-01",endDate:"2027-01-10",asOf:"2027-01-10",schedule:()=>weekdaySchedule,records:{
  "2027-01-01":{status:"done"},"2027-01-02":{status:"done"},"2027-01-03":{status:"done"},"2027-01-04":{status:"done"},"2027-01-06":{status:"missed"},"2027-01-08":{status:"skipped"}
 }});
 assert.equal(stats.total,4);
 assert.equal(stats.done,2);
 assert.equal(stats.missed,1);
 assert.equal(stats.skipped,1);
});

test("90-day three-times-weekly plan is 40 with two three-day edge weeks",()=>{
 const start="2027-01-01",end=dateAdd(start,89);
 const stats=run({startDate:start,endDate:end,asOf:start,schedule:()=>weeklySchedule,weeklyTargets:{
  "2026-12-28":2,"2027-03-29":2
 }});
 assert.equal(stats.total,40);
 assert.equal(stats.percentage,0);
});

test("weekly extras are visible but credited progress is capped at the weekly goal",()=>{
 const stats=run({startDate:"2027-01-04",endDate:"2027-01-10",asOf:"2027-01-10",schedule:()=>weeklySchedule,records:{
  "2027-01-04":{status:"done"},"2027-01-05":{status:"done"},"2027-01-06":{status:"done"},"2027-01-07":{status:"done"}
 }});
 assert.equal(stats.total,3);
 assert.equal(stats.done,4);
 assert.equal(stats.creditedDone,3);
 assert.equal(stats.extra,1);
 assert.equal(stats.percentage,100);
 assert.equal(stats.remaining,0);
});

test("schedule changes apply immediately and old dates keep their previous schedule",()=>{
 const history=[{fromDate:"2027-01-01",schedule:weeklySchedule},{fromDate:"2027-01-03",schedule:weekdaySchedule}];
 const schedule=date=>history.filter(item=>item.fromDate<=date).at(-1).schedule;
 const stats=run({startDate:"2027-01-01",endDate:"2027-01-07",asOf:"2027-01-07",schedule,records:{
  "2027-01-02":{status:"done"},"2027-01-03":{status:"done"},"2027-01-04":{status:"done"},"2027-01-05":{status:"done"},"2027-01-06":{status:"missed"}
 }});
 assert.equal(stats.total,3);
 assert.equal(stats.done,2);
 assert.equal(stats.missed,1);
 assert.equal(stats.skipped,0);
});

test("paused dates do not become planned days",()=>{
 const stats=run({startDate:"2027-01-01",endDate:"2027-01-07",asOf:"2027-01-07",paused:date=>date==="2027-01-02"||date==="2027-01-03"});
 assert.equal(stats.total,5);
});

test("partial weekly override is preserved and bounded by the current weekly target",()=>{
 const stats=run({startDate:"2027-01-01",endDate:"2027-01-03",asOf:"2027-01-03",schedule:()=>weeklySchedule,weeklyTargets:{"2026-12-28":2}});
 assert.equal(stats.total,2);
});

test("weekly-to-weekly schedule changes combine partial quotas only once per calendar week",()=>{
 const history=[{fromDate:"2027-01-04",schedule:{type:"weekly",timesPerWeek:3}},{fromDate:"2027-01-06",schedule:{type:"weekly",timesPerWeek:1}}];
 const schedule=date=>history.filter(item=>item.fromDate<=date).at(-1).schedule;
 const stats=run({startDate:"2027-01-04",endDate:"2027-01-10",asOf:"2027-01-10",schedule,records:{
  "2027-01-04":{status:"done"},"2027-01-05":{status:"done"},"2027-01-06":{status:"done"}
 }});
 assert.equal(stats.total,2);
 assert.equal(stats.done,3);
 assert.equal(stats.creditedDone,2);
 assert.equal(stats.extra,1);
 assert.equal(stats.percentage,100);
});

test("weekday-to-weekly schedule changes count prior selected days plus the prorated new weekly goal",()=>{
 const history=[{fromDate:"2027-01-04",schedule:weekdaySchedule},{fromDate:"2027-01-06",schedule:weeklySchedule}];
 const schedule=date=>history.filter(item=>item.fromDate<=date).at(-1).schedule;
 const stats=run({startDate:"2027-01-04",endDate:"2027-01-10",asOf:"2027-01-10",schedule,records:{
  "2027-01-04":{status:"done"},"2027-01-06":{status:"done"},"2027-01-08":{status:"done"}
 }});
 assert.equal(stats.total,4);
 assert.equal(stats.done,3);
 assert.equal(stats.creditedDone,3);
});
