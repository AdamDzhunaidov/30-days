const DAY_MS=86400000;
function parseDate(value){
  if(typeof value!=="string"||!/^\\d{4}-\\d{2}-\\d{2}$/.test(value))throw new Error("Некорректная дата.");
  const [year,month,day]=value.split("-").map(Number);
  const date=new Date(Date.UTC(year,month-1,day));
  if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)throw new Error("Несуществующая дата.");
  return date;
}
function key(date){return date.toISOString().slice(0,10)}
function addDays(value,amount){const date=parseDate(value);date.setUTCDate(date.getUTCDate()+amount);return key(date)}
export function weekStart(value){
  const date=parseDate(value),offset=(date.getUTCDay()+6)%7;
  date.setUTCDate(date.getUTCDate()-offset);
  return key(date);
}
export function buildWeeklyPeriods(startDate,durationDays,target,overrides={}){
  const start=parseDate(startDate),duration=Number(durationDays),weeklyTarget=Number(target);
  if(!Number.isInteger(duration)||duration<1||duration>3650)throw new Error("Некорректная длительность челленджа.");
  if(!Number.isInteger(weeklyTarget)||weeklyTarget<1||weeklyTarget>7)throw new Error("Недельная цель должна быть от 1 до 7.");
  const end=addDays(startDate,duration-1),periods=[];
  for(let monday=weekStart(startDate);monday<=end;monday=addDays(monday,7)){
    const sunday=addDays(monday,6),from=monday>startDate?monday:startDate,to=sunday<end?sunday:end;
    const days=Math.round((parseDate(to)-parseDate(from))/DAY_MS)+1,partial=days<7;
    const defaultTarget=partial?Math.min(weeklyTarget,Math.ceil(weeklyTarget*days/7)):weeklyTarget;
    const raw=overrides?.[monday],selected=Number.isInteger(raw)&&raw>=0&&raw<=weeklyTarget?raw:defaultTarget;
    periods.push({weekStart:monday,startDate:from,endDate:to,days,partial,target:selected,weeklyTarget});
  }
  return periods;
}
export function normaliseWeeklyTargets(value){
  const result={};
  if(!value||typeof value!=="object"||Array.isArray(value))return result;
  for(const [week,raw] of Object.entries(value)){
    try{if(weekStart(week)===week&&Number.isInteger(raw)&&raw>=0&&raw<=7)result[week]=raw}catch{}
  }
  return result;
}
export function weeklyTargetForWeek(targets,week,weeklyTarget,availableDays=7){
  const clean=normaliseWeeklyTargets(targets),keyWeek=weekStart(week);
  if(Object.prototype.hasOwnProperty.call(clean,keyWeek))return Math.min(weeklyTarget,clean[keyWeek]);
  if(availableDays<=0)return 0;
  return Math.min(weeklyTarget,Math.max(1,Math.ceil(weeklyTarget*availableDays/7)));
}
