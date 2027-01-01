const DAY_MS=86400000;

function parseDate(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new TypeError("Дата должна быть в формате YYYY-MM-DD.");
 const [year,month,day]=value.split("-").map(Number),date=new Date(Date.UTC(year,month-1,day));
 if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)throw new RangeError("Некорректная календарная дата: "+value);
 return date;
}
function dateKey(date){return date.toISOString().slice(0,10)}
function addDays(value,amount){const date=parseDate(value);date.setUTCDate(date.getUTCDate()+amount);return dateKey(date)}
function maxDate(...values){return values.reduce((a,b)=>a>b?a:b)}
function minDate(...values){return values.reduce((a,b)=>a<b?a:b)}
function mondayOf(value){const date=parseDate(value),offset=(date.getUTCDay()+6)%7;date.setUTCDate(date.getUTCDate()-offset);return dateKey(date)}
function sameSchedule(a,b){return JSON.stringify(a||{})===JSON.stringify(b||{})}
function applies(schedule,date){
 if(schedule?.type==="weekly"||schedule?.type==="daily")return true;
 if(schedule?.type!=="weekdays")return false;
 const weekday=parseDate(date).getUTCDay()||7;
 return Array.isArray(schedule.weekdays)&&schedule.weekdays.includes(weekday);
}
function defaultResult(){
 return{total:0,done:0,creditedDone:0,extra:0,missed:0,skipped:0,pending:0,remaining:0,percentage:null};
}

/**
 * Calculates the same challenge plan for the whole term, a calendar week,
 * or any other selected date range. Future planned days stay in total;
 * only dates <= asOf contribute recorded statuses.
 */
export function calculateChallengeStats({
 startDate,endDate,asOf,rangeStart=startDate,rangeEnd=endDate,
 scheduleForDate,isPaused=()=>false,getEntry=()=>({status:"pending"}),weeklyTargets={}
}){
 parseDate(startDate);parseDate(endDate);parseDate(asOf);parseDate(rangeStart);parseDate(rangeEnd);
 if(typeof scheduleForDate!=="function")throw new TypeError("scheduleForDate must be a function.");
 const from=maxDate(startDate,rangeStart),to=minDate(endDate,rangeEnd);
 if(to<from)return defaultResult();
 const result=defaultResult();
 const observedTo=minDate(to,asOf);
 const read=(date)=>{
  if(date>observedTo||isPaused(date))return "pending";
  const status=getEntry(date)?.status;
  if(status==="done")result.done++;
  else if(status==="missed")result.missed++;
  else if(status==="skipped")result.skipped++;
  return status||"pending";
 };
 let week=mondayOf(from);
 while(week<=to){
  const weekEnd=addDays(week,6),periodStart=maxDate(from,week),periodEnd=minDate(to,weekEnd);
  if(periodEnd>=periodStart){
   let groupStart=periodStart,groupSchedule=scheduleForDate(periodStart);
   const processGroup=(groupEnd)=>{
    const dates=[];
    for(let date=groupStart;date<=groupEnd;date=addDays(date,1))dates.push(date);
    if(groupSchedule?.type==="weekly"){
     const availableDays=dates.filter(date=>!isPaused(date)).length;
     if(availableDays){
      const targetPerWeek=Math.max(1,Math.min(7,Math.round(Number(groupSchedule.timesPerWeek)||1)));
      const saved=Number.isInteger(weeklyTargets?.[week])&&weeklyTargets[week]>=0&&weeklyTargets[week]<=targetPerWeek;
      const isWeekStart=groupStart===week||groupStart===startDate;
      const target=saved&&isWeekStart?weeklyTargets[week]:Math.min(targetPerWeek,Math.max(1,Math.ceil(targetPerWeek*availableDays/7)));
      result.total+=target;
      let groupDone=0,groupMissed=0,groupSkipped=0;
      for(const date of dates){
       if(isPaused(date)||date>observedTo)continue;
       const status=getEntry(date)?.status;
       if(status==="done"){groupDone++;result.done++}
       else if(status==="missed"){groupMissed++;result.missed++}
       else if(status==="skipped"){groupSkipped++;result.skipped++}
      }
      const credited=Math.min(target,groupDone);
      result.creditedDone+=credited;
      result.extra+=Math.max(0,groupDone-target);
      result.pending+=Math.max(0,target-credited-groupMissed-groupSkipped);
     }
    }else{
     for(const date of dates){
      if(isPaused(date)||!applies(groupSchedule,date))continue;
      result.total++;
      if(date>observedTo)continue;
      const status=getEntry(date)?.status;
      if(status==="done"){result.done++;result.creditedDone++}
      else if(status==="missed")result.missed++;
      else if(status==="skipped")result.skipped++;
      else result.pending++;
     }
    }
   };
   for(let date=addDays(periodStart,1);date<=periodEnd;date=addDays(date,1)){
    const schedule=scheduleForDate(date);
    if(!sameSchedule(schedule,groupSchedule)){
     processGroup(addDays(date,-1));
     groupStart=date;groupSchedule=schedule;
    }
   }
   processGroup(periodEnd);
  }
  week=addDays(week,7);
 }
 result.creditedDone=Math.min(result.total,result.creditedDone);
 result.percentage=result.total?Math.round(result.creditedDone/result.total*100):null;
 result.remaining=Math.max(0,result.total-result.creditedDone);
 return result;
}
