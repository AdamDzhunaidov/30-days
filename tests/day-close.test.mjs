import test from "node:test";
import assert from "node:assert/strict";
import { closeDayTasks, setTaskRelevance } from "../src/day-close.mjs";
test("closing a day marks unfinished tasks missed and preserves completed tasks",()=>{
 const result=closeDayTasks([{id:"a",done:true,status:"done"},{id:"b",done:false,status:"pending"},{id:"c",done:false,status:"na"},{id:"d",done:false}]);
 assert.deepEqual(result.map(task=>task.status),["done","missed","na","missed"]);
 assert.equal(result[0].done,true);assert.equal(result[1].done,false);assert.equal(result[2].done,false);
});
test("marking a task not relevant preserves it and restores its previous state",()=>{
 const inactive=setTaskRelevance({id:"a",name:"Workout",done:true,status:"done"},false);
 assert.equal(inactive.id,"a");assert.equal(inactive.status,"na");assert.equal(inactive.done,false);
 assert.equal(setTaskRelevance(inactive,true).status,"done");assert.equal(setTaskRelevance(inactive,true).done,true);
});
test("restoring unfinished tasks preserves pending or missed status",()=>{
 assert.equal(setTaskRelevance(setTaskRelevance({id:"a",status:"pending",done:false},false),true).status,"pending");
 assert.equal(setTaskRelevance(setTaskRelevance({id:"b",status:"missed",done:false},false),true).status,"missed");
});
test("closing a day leaves non-relevant tasks outside the missed group",()=>{
 const result=closeDayTasks([{id:"a",status:"na"},{id:"b",status:"pending"}]);
 assert.equal(result.filter(task=>task.status==="missed").length,1);assert.equal(result.filter(task=>task.status==="na").length,1);
});
