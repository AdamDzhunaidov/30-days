import test from "node:test";
import assert from "node:assert/strict";
import { calculateDayReportStats } from "../src/day-report.mjs";

test("day report separates done, missed and not relevant without deleting tasks",()=>{
 const stats=calculateDayReportStats({completedAt:"2027-01-02T18:00:00Z",sections:[{tasks:[
  {id:"a",done:true,status:"done",weight:2},{id:"b",done:false,status:"missed",weight:1},
  {id:"c",done:false,status:"na",weight:3},{id:"d",done:false,status:"pending",weight:1}
 ]}]});
 assert.deepEqual(stats,{totalCount:4,eligibleCount:3,doneCount:1,missedCount:2,notRelevantCount:1,percentage:50});
});

test("weighted result ignores tasks marked not relevant",()=>{
 const stats=calculateDayReportStats({sections:[{tasks:[{done:true,status:"done",weight:3},{done:false,status:"missed",weight:1},{done:false,status:"na",weight:3}]}]});
 assert.equal(stats.percentage,75);assert.equal(stats.notRelevantCount,1);
});

test("empty plans and plans made only of not relevant tasks have no percentage",()=>{
 assert.equal(calculateDayReportStats({sections:[]}).percentage,null);
 assert.equal(calculateDayReportStats({sections:[{tasks:[{status:"na"}]}]}).percentage,null);
});
