import test from "node:test";
import assert from "node:assert/strict";
import { finaliseDayTasks } from "../src/day-completion.mjs";

test("day completion keeps done tasks done and marks open tasks missed",()=>{
 const result=finaliseDayTasks([{id:"a",done:true},{id:"b",done:false,status:"pending"}]);
 assert.deepEqual(result.map(task=>task.status),["done","missed"]);
 assert.deepEqual(result.map(task=>task.done),[true,false]);
});

test("not relevant tasks stay excluded and do not become missed",()=>{
 const result=finaliseDayTasks([{id:"a",status:"na",done:false},{id:"b",status:"missed",done:false}]);
 assert.deepEqual(result.map(task=>task.status),["na","missed"]);
});

test("already completed tasks remain completed",()=>{
 const result=finaliseDayTasks([{id:"a",status:"done",done:false}]);
 assert.deepEqual(result,[{id:"a",status:"done",done:true}]);
});
