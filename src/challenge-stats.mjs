const DAY_MS=86400000;

function parseDate(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new TypeError("Дата должна быть в формате YYYY-MM-DD.");
 const [year,month,day]=value.split("-").map(Number),date=new Date(Date.UTC(year,month-1,day));
 if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)throw new RangeError("Некорректная календарная дата: "+value);
 return date;
}
function addDays(value,amount){const date=parseDate(value);date.setUTCDate(date.getUTCDate()+amount);return date.toISOString().slice(0,10)}
function maxDate(...values){return values.reduce((a,b)=>a>b?a:b)}
function minDate(...values){return values.reduce((a,b)=>a<b?a:b)}
function mondayOf(value){const date=parseDate(value),offset=(date.getUTCDay()+6)%7;date.setUTCDate(date.getUTCDate()-offset);return date.toISOString().slice(0,10)}
function sameSchedule(a,b){return JSON.stringify(a||{})===JSON.stringify(b||{})}
function applies(schedule,date){
 if(schedule?.type==="weekly"||schedule?.type==="daily")return true;
 if(schedule?.type!=="weekdays")return false;
 const weekday=parseDate(date).getUTCDay()||7;
 return Array.isArray(schedule.weekdays)&&schedule.weekdays.includes(weekday);
}
function defaultResult(){return{total:0,done:0,creditedDone:0,extra:0,missed:0,skipped:0,pending:0,remaining:0,percentage:null}}

/**
 * Shared planned-versus-recorded calculation for a full challenge or a date range.
 * The denominator includes future scheduled dates. Only records up to asOf count.
 * A week has one combined weekly quota even when its schedule changes mid-week:
 * weekly segments contribute proportionally, then the weekly quota is rounded once.
 */
export function calculateChallengeStats({
 startDate,endDate,asOf,rangeStart=startDate,rangeEnd=endDate,
 scheduleForDate,isPaused=()=>false,getEntry=()=>({status:"pending"}),weeklyTargets={}
}){
 parseDate(startDate);parseDate(endDate);parseDate(asOf);parseDate(rangeStart);parseDate(rangeEnd);
 if(typeof scheduleForDate!=="function")throw new TypeError("scheduleForDate must be a function.");
 const from=maxDate(startDate,rangeStart),to=minDate(endDate,rangeEnd);
 if(to<from)return defaultResult();
 const result=defaultResult(),observedTo=minDate(to,asOf);
 let week=mondayOf(from);
 while(week<=to){
  const weekEnd=addDays(week,6),periodStart=maxDate(from,week),periodEnd=minDate(to,weekEnd);
  if(periodEnd>=periodStart){
   const segments=[];
   let segmentStart=periodStart,segmentSchedule=scheduleForDate(periodStart);
   for(let date=addDays(periodStart,1);date<=periodEnd;date=addDays(date,1)){
    const schedule=scheduleForDate(date);
    if(!sameSchedule(schedule,segmentSchedule)){
     segments.push({start:segmentStart,end:addDays(date,-1),schedule:segmentSchedule});
     segmentStart=date;segmentSchedule=schedule;
    }
   }
   segments.push({start:segmentStart,end:periodEnd,schedule:segmentSchedule});

   const weeklySegments=segments.filter(segment=>segment.schedule?.type==="weekly");
   let weeklyRawTarget=0,weeklyAvailable=0,weeklyDone=0,weeklyMissed=0,weeklySkipped=0;
   const singleWeeklySegment=segments.length===1&&weeklySegments.length===1;
   for(const segment of weeklySegments){
    let available=0;
    for(let date=segment.start;date<=segment.end;date=addDays(date,1)){
     if(isPaused(date))continue;
     available++;
     if(date>observedTo)continue;
     const status=getEntry(date)?.status;
     if(status==="done")weeklyDone++;
     else if(status==="missed")weeklyMissed++;
     else if(status==="skipped")weeklySkipped++;
    }
    if(!available)continue;
    weeklyAvailable+=available;
    const targetPerWeek=Math.max(1,Math.min(7,Math.round(Number(segment.schedule.timesPerWeek)||1)));
    weeklyRawTarget+=targetPerWeek*available/7;
   }
   if(weeklyAvailable){
    const saved=singleWeeklySegment&&Number.isInteger(weeklyTargets?.[week])&&weeklyTargets[week]>=0;
    const target=saved?Math.min(Math.max(0,Math.round(Number(weeklySegments[0].schedule.timesPerWeek)||1)),weeklyTargets[week]):Math.max(1,Math.ceil(weeklyRawTarget-1e-9));
    result.total+=target;
    result.done+=weeklyDone;
    result.missed+=weeklyMissed;
    result.skipped+=weeklySkipped;
    const credited=Math.min(target,weeklyDone);
    result.creditedDone+=credited;
    result.extra+=Math.max(0,weeklyDone-target);
    result.pending+=Math.max(0,target-credited-weeklyMissed-weeklySkipped);
   }

   for(const segment of segments){
    if(segment.schedule?.type==="weekly")continue;
    for(let date=segment.start;date<=segment.end;date=addDays(date,1)){
     if(isPaused(date)||!applies(segment.schedule,date))continue;
     result.total++;
     if(date>observedTo){result.pending++;continue}
     const status=getEntry(date)?.status;
     if(status==="done"){result.done++;result.creditedDone++}
     else if(status==="missed"){result.missed++}
     else if(status==="skipped"){result.skipped++}
     else result.pending++;
    }
   }
  }
  week=addDays(week,7);
 }
 result.creditedDone=Math.min(result.total,result.creditedDone);
 result.percentage=result.total?Math.round(result.creditedDone/result.total*100):null;
 result.remaining=Math.max(0,result.total-result.creditedDone);
 return result;
}
