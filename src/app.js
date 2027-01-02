import { computeMetricGridPlacements } from "./metric-grid.mjs";
import { shiftChallengeTimelineData } from "./challenge-timeline.mjs";
import { buildWeeklyPeriods, normaliseWeeklyTargets, weekStart, weeklyTargetForWeek } from "./challenge-weekly-targets.mjs";
import { calculateChallengeStats } from "./challenge-stats.mjs";
import { closeDayTasks, setTaskRelevance } from "./day-close.mjs";
import { calculateDayReportStats } from "./day-report.mjs";
const SECTION_SEED=[{id:"morning",name:"Утро",icon:"🌅",tasks:[]},{id:"work",name:"Работа",icon:"💼",tasks:[]},{id:"personal",name:"Личное",icon:"👤",tasks:[]},{id:"activity",name:"Активность",icon:"💪",tasks:[]},{id:"growth",name:"Саморазвитие",icon:"📚",tasks:[]},{id:"evening",name:"Вечер",icon:"🌆",tasks:[]}];
const TASK_RECOMMENDATIONS={morning:[{name:"Проснуться и встать",icon:"🌅"},{name:"Утренняя молитва или тихое время",icon:"🤲"},{name:"Заправить кровать",icon:"🛏️"},{name:"Умыться",icon:"💧"},{name:"Почистить зубы",icon:"🪥"},{name:"Принять душ",icon:"🚿"},{name:"Уход за собой",icon:"🧴"},{name:"Завтрак",icon:"🍳"},{name:"Прочитать несколько страниц",icon:"📖"},{name:"Составить план на день",icon:"📝"}],evening:[{name:"Прогулка после ужина",icon:"🚶"},{name:"Вечерний уход",icon:"🧴"},{name:"Подвести итоги дня",icon:"📓"},{name:"Подготовить вещи на завтра",icon:"🎒"},{name:"Подготовиться ко сну",icon:"🌙"}]};
const HABIT_RECOMMENDATIONS=[{name:"Питание",icon:"🥗"},{name:"Режим сна",icon:"🌙"},{name:"Физическая активность",icon:"💪"},{name:"Контроль контента",icon:"📵"},{name:"Без вредных привычек",icon:"🌱"}];
const today=()=>dateKey(new Date());
function dateKey(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
function fromKey(k){const [y,m,d]=k.split("-").map(Number);return new Date(y,m-1,d,12)}
function shift(k,n){const d=fromKey(k);d.setDate(d.getDate()+n);return dateKey(d)}
function monthKey(k){return k.slice(0,7)}
const key="30days-data-v1",DB_NAME="30days-local",CURRENT_SCHEMA_VERSION=9;
const BACKGROUND_DB_NAME="30days-assets",BACKGROUND_PREF_KEY="30days-background-settings-v1",BACKGROUND_FALLBACK_KEY="30days-background-image-v1";
const CHALLENGE_DEMO_KEY="30days-challenge-demo-hidden-v1";
const CHALLENGE_MILESTONE_KEY="30days-challenge-milestones-v1";
let db=emptyDB(),idb=null,backgroundDB=null,backgroundObjectUrl=null,backgroundSettings={mode:"none",preset:"aurora",dim:62},storageMode="local",selectedDate=today(),screen="day",calendarMonth=monthKey(today()),selectedHabitId=null,habitCalendarMonth=monthKey(today()),selectedChallengeId=null,challengeCalendarExpanded=false;
const app=document.querySelector("#app");let detailsOpen={metrics:false,reflection:false};
const THEME_STORAGE_KEY="30days-theme";
const THEME_VALUES=["system","light","dark"];
function readThemePreference(){try{const value=localStorage.getItem(THEME_STORAGE_KEY);return THEME_VALUES.includes(value)?value:"system"}catch{return"system"}}
function applyTheme(preference=readThemePreference()){
 const value=THEME_VALUES.includes(preference)?preference:"system";
 document.documentElement.dataset.theme=value;
 const dark=value==="dark"||(value==="system"&&(typeof window.matchMedia!=="function"||window.matchMedia("(prefers-color-scheme: dark)").matches));
 const meta=document.querySelector('meta[name="theme-color"]');
 if(meta)meta.setAttribute("content",dark?"#101B2A":"#F3F6F8");
 applyWallpaperLayer();
}
applyTheme();
if(typeof window.matchMedia==="function"){
 const systemThemeQuery=window.matchMedia("(prefers-color-scheme: dark)");
 const syncSystemTheme=()=>{if(readThemePreference()==="system")applyTheme("system")};
 if(typeof systemThemeQuery.addEventListener==="function")systemThemeQuery.addEventListener("change",syncSystemTheme);
 else if(typeof systemThemeQuery.addListener==="function")systemThemeQuery.addListener(syncSystemTheme);
}

const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const METRIC_COLOR_PALETTE={
 turquoise:"#45C8A8",blue:"#78BDE7",violet:"#A99AF1",amber:"#EAB16E",coral:"#E68E9A",green:"#84C9A1"
};
function normaliseMetricColor(value,fallback="turquoise"){
 return Object.prototype.hasOwnProperty.call(METRIC_COLOR_PALETTE,value)?value:fallback;
}
function metricColorValue(value){return METRIC_COLOR_PALETTE[normaliseMetricColor(value)]}
function metricDefaultColor(id){
 return({sleep:"violet",calories:"amber",protein:"coral",steps:"blue",workout:"green",screenTime:"violet",scrolling:"coral",prayers:"green",quran:"blue",energy:"amber"})[id]||"turquoise";
}
function defaultMetricDefinitions(){return[
 {id:"sleep",title:"Сон",icon:"🌙",color:"violet",type:"interval",layout:"wide",visible:true,standard:true,glance:true},
 {id:"prayers",title:"Намазы",icon:"🤲",color:"green",type:"prayers",layout:"wide",visible:true,standard:true,glance:true},
 {id:"energy",title:"Энергия и настроение",icon:"✨",color:"amber",type:"scale",unit:"/10",layout:"wide",visible:true,standard:true,glance:true},
 {id:"steps",title:"Шаги",icon:"👣",color:"blue",type:"number",unit:"шагов",layout:"compact",visible:false,standard:true,glance:false},
 {id:"calories",title:"Калории",icon:"🔥",color:"amber",type:"number",unit:"ккал",layout:"compact",visible:false,standard:true,glance:false},
 {id:"protein",title:"Белок",icon:"🥩",color:"coral",type:"number",unit:"г",layout:"compact",visible:false,standard:true,glance:false},
 {id:"workout",title:"Активность",icon:"🏋️",color:"green",type:"choice",options:["Силовая","Кардио","Прогулка","Растяжка","Отдых"],layout:"wide",visible:false,standard:true,glance:false},
 {id:"screenTime",title:"Экранное время",icon:"⏱️",color:"violet",type:"duration",durationFormat:"hoursMinutes",layout:"compact",visible:false,standard:true,glance:false},
 {id:"scrolling",title:"Бесцельное залипание",icon:"📵",color:"coral",type:"number",unit:"мин",layout:"compact",visible:false,standard:true,glance:false},
 {id:"quran",title:"Чтение",icon:"📖",color:"blue",type:"reading",mode:"pages",unit:"стр.",durationFormat:"minutes",layout:"compact",visible:false,standard:true,glance:false}
]}
function normaliseMetricDefinitions(items){
 const source=Array.isArray(items)?items:defaultMetricDefinitions(),seen=new Set(),allowed=["number","duration","interval","choice","checkbox","scale","text","reading","prayers"],result=[];
 for(const raw of source){
  if(!isRecord(raw))continue;
  const id=String(raw.id||"").trim().slice(0,80),title=String(raw.title||"").trim().slice(0,70),type=allowed.includes(raw.type)?raw.type:"number";
  if(!id||!title||seen.has(id))continue;
  seen.add(id);
  result.push({
   id,title,icon:String(raw.icon||"✦").slice(0,8),color:normaliseMetricColor(raw.color,metricDefaultColor(id)),
   type,unit:String(raw.unit||"").slice(0,20),
   layout:raw.layout==="expanded"?"wide":(["compact","wide"].includes(raw.layout)?raw.layout:(type==="interval"||type==="prayers"||type==="choice"||id==="energy"||type==="reading"&&raw.mode==="both"?"wide":"compact")),
   mode:["pages","time","both"].includes(raw.mode)?raw.mode:"pages",
   durationFormat:raw.durationFormat==="hoursMinutes"||(type==="duration"&&id==="screenTime"&&raw.durationFormat===undefined)?"hoursMinutes":"minutes",
   options:Array.isArray(raw.options)?raw.options.map(value=>String(value).trim().slice(0,32)).filter(Boolean).slice(0,12):[],
   visible:raw.visible!==false,standard:raw.standard===true,glance:raw.glance===true
  });
 }
 return result.slice(0,300);
}
function ensureMetricDefinitions(){
 db.metricDefinitions=normaliseMetricDefinitions(Array.isArray(db.metricDefinitions)?db.metricDefinitions:defaultMetricDefinitions());
 db.metricDefinitionArchive=normaliseMetricDefinitions(db.metricDefinitionArchive||[]);
 if(Number(db.metricLibraryVersion||0)<1){
  const defaults=defaultMetricDefinitions(),defaultById=new Map(defaults.map(item=>[item.id,item]));
  const primaryIds=new Set(["sleep","prayers","energy"]),existingIds=new Set(db.metricDefinitions.map(item=>item.id));
  for(const item of db.metricDefinitions){
   const preset=defaultById.get(item.id);
   if(preset){
    item.standard=true;
    item.visible=primaryIds.has(item.id);
    item.glance=primaryIds.has(item.id);
    if(primaryIds.has(item.id))item.layout="wide";
   }
   if(item.layout==="expanded")item.layout="wide";
  }
  for(const preset of defaults)if(!existingIds.has(preset.id))db.metricDefinitions.push({...preset});
  db.metricLibraryVersion=1;
 }
 const reading=db.metricDefinitions.find(item=>item.id==="quran");
 if(reading&&reading.title==="Чтение Корана")reading.title="Чтение";
}
function emptyDB(){return{schemaVersion:CURRENT_SCHEMA_VERSION,days:{},habits:[],habitsEnabled:false,template:null,templates:[],challenges:[],challengeSettings:{showInPlanner:true},habitEntries:{},reflectionItems:defaultReflectionItems(),reflectionItemArchive:[],metricDefinitions:defaultMetricDefinitions(),metricDefinitionArchive:[],threshold:70}}
function isRecord(value){return !!value&&typeof value==="object"&&!Array.isArray(value)}

function defaultReflectionItems(){
 return[
  {id:"good",title:"Что получилось хорошо?",type:"text",icon:"✦"},
  {id:"improve",title:"Что улучшить завтра?",type:"text",icon:"↗"},
  {id:"thought",title:"Главная мысль дня",type:"text",icon:"◌"}
 ];
}
function normaliseReflectionItems(items){
 const source=Array.isArray(items)?items:[],seen=new Set(),result=[];
 for(const raw of source){
  if(!isRecord(raw))continue;
  const id=String(raw.id||"").trim().slice(0,80),title=String(raw.title||"").trim().slice(0,90),type=["text","number","scale","choice"].includes(raw.type)?raw.type:"text";
  if(!id||!title||seen.has(id))continue;
  seen.add(id);result.push({id,title,type,icon:String(raw.icon||"✦").slice(0,8)});
 }
 return result.slice(0,30);
}
function ensureReflectionItems(){
 if(!Array.isArray(db.reflectionItems))db.reflectionItems=defaultReflectionItems();
 else db.reflectionItems=normaliseReflectionItems(db.reflectionItems);
 if(!Array.isArray(db.reflectionItemArchive))db.reflectionItemArchive=[];
 else db.reflectionItemArchive=normaliseReflectionItems(db.reflectionItemArchive);
}
function reflectionTypeLabel(type){return type==="number"?"Число":type==="scale"?"Оценка 1–10":type==="choice"?"Да / нет":"Текст"}
function reflectionFilledCount(day){
 const answers=isRecord(day?.reflection)?day.reflection:{};
 return(db.reflectionItems||[]).filter(item=>String(answers[item.id]??"").trim()!=="").length;
}
function reflectionFieldMarkup(item,day,index){
 const value=String(day.reflection?.[item.id]??""),id="reflection-"+item.id;
 let control="";
 if(item.type==="number")control='<input id="'+esc(id)+'" type="number" step="1" inputmode="numeric" data-reflection="'+esc(item.id)+'" value="'+esc(value)+'" placeholder="Введи число">';
 else if(item.type==="scale")control='<select id="'+esc(id)+'" data-reflection="'+esc(item.id)+'"><option value="">Выбрать оценку</option>'+Array.from({length:10},(_,i)=>String(i+1)).map(n=>'<option value="'+n+'" '+(value===n?"selected":"")+'>'+n+(n==="10"?" — максимум":"")+'</option>').join("")+'</select>';
 else if(item.type==="choice")control='<select id="'+esc(id)+'" data-reflection="'+esc(item.id)+'"><option value="">Выбрать ответ</option><option value="Да" '+(value==="Да"?"selected":"")+'>Да</option><option value="Нет" '+(value==="Нет"?"selected":"")+'>Нет</option></select>';
 else control='<textarea id="'+esc(id)+'" rows="2" maxlength="1600" data-reflection="'+esc(item.id)+'" placeholder="Запиши свои мысли…">'+esc(value)+'</textarea>';
 return '<div class="reflection-item" data-reflection-item="'+esc(item.id)+'"><div class="reflection-item-heading"><span class="reflection-item-index">'+String(index+1).padStart(2,"0")+'</span><label for="'+esc(id)+'">'+esc(item.title)+'</label><small>'+esc(reflectionTypeLabel(item.type))+'</small></div>'+control+'</div>';
}
function refreshReflectionCount(date){
 if(date!==selectedDate)return;
 const day=db.days?.[date];if(!day)return;
 const count=reflectionFilledCount(day),total=(db.reflectionItems||[]).length;
 app.querySelectorAll(".reflection-summary-count").forEach(element=>element.textContent=count+"/"+total);
}
function reflectionPanelMarkup(day){const items=Array.isArray(db.reflectionItems)?db.reflectionItems:[],count=reflectionFilledCount(day);return '<details class="panel collapsible reflection-panel" data-panel="reflection" '+(detailsOpen.reflection?"open":"")+'><summary><span><strong>Итоги дня</strong></span><b class="reflection-summary-count">'+count+'/'+items.length+'</b><i>⌄</i></summary>'+(items.length?items.map((item,index)=>reflectionFieldMarkup(item,day,index)).join(""):'<div class="reflection-empty"><strong>Пока нет пунктов</strong><span>Добавь их в настройках ежедневника.</span></div>')+'</details>'}

function reflectionSettingsMarkup(){
 const items=Array.isArray(db.reflectionItems)?db.reflectionItems:[],archived=Array.isArray(db.reflectionItemArchive)?db.reflectionItemArchive:[];
 const rows=items.map((item,index)=>'<div class="reflection-setting-row" data-reflection-setting-row="'+esc(item.id)+'"><span class="reflection-setting-number">'+String(index+1).padStart(2,"0")+'</span><span class="reflection-setting-copy"><strong>'+esc(item.title)+'</strong><small>'+esc(reflectionTypeLabel(item.type))+'</small></span><div class="reflection-setting-actions"><button type="button" class="mini" data-reflection-move="up" data-reflection-id="'+esc(item.id)+'" aria-label="Переместить вверх" '+(index===0?"disabled":"")+'>↑</button><button type="button" class="mini" data-reflection-move="down" data-reflection-id="'+esc(item.id)+'" aria-label="Переместить вниз" '+(index===items.length-1?"disabled":"")+'>↓</button><button type="button" class="mini" data-reflection-edit="'+esc(item.id)+'">Изменить</button><button type="button" class="mini reflection-remove" data-reflection-remove="'+esc(item.id)+'" aria-label="Удалить пункт">×</button></div></div>').join("");
 const archivedRows=archived.map(item=>'<div class="reflection-archived-row"><span class="reflection-setting-copy"><strong>'+esc(item.title)+'</strong><small>'+esc(reflectionTypeLabel(item.type))+' · ответы сохранены в истории</small></span><button type="button" class="mini" data-reflection-restore="'+esc(item.id)+'">Вернуть</button></div>').join("");
 return '<section class="panel reflection-settings-panel"><div class="panel-heading"><h2>Мои итоги дня</h2><span class="reflection-settings-count">'+items.length+'/30</span></div><p class="subtle">Собери собственный ежедневный обзор. Изменение списка не удаляет ответы, которые уже сохранены в истории.</p><div class="reflection-settings-list">'+(rows||'<p class="reflection-settings-empty">Пункты пока не добавлены. Можно собрать свой набор с нуля.</p>')+'</div><div class="reflection-settings-footer"><button type="button" class="primary" id="reflection-add" '+(items.length>=30?"disabled":"")+'>＋ Добавить пункт</button><button type="button" class="secondary" id="reflection-defaults">Вернуть стандартные пункты</button></div>'+(archivedRows?'<details class="reflection-archive"><summary>Архив пунктов · '+archived.length+'</summary>'+archivedRows+'</details>':'')+'</section>';
}
async function persistReflectionItems(nextItems,nextArchive=db.reflectionItemArchive||[]){
 const beforeItems=JSON.parse(JSON.stringify(db.reflectionItems||[])),beforeArchive=JSON.parse(JSON.stringify(db.reflectionItemArchive||[]));
 db.reflectionItems=normaliseReflectionItems(nextItems);db.reflectionItemArchive=normaliseReflectionItems(nextArchive);
 try{await save(true);renderPlannerSettings();return true}
 catch(error){db.reflectionItems=beforeItems;db.reflectionItemArchive=beforeArchive;renderPlannerSettings();alert("Не удалось сохранить пункты итогов. Изменения отменены.");console.error(error);return false}
}
function openReflectionItemEditor(id=null){
 const current=id?(db.reflectionItems||[]).find(item=>item.id===id):null;if(id&&!current)return;
 const item=current||{id:crypto.randomUUID(),title:"",type:"text",icon:"✦"};
 const el=modal('<div class="reflection-editor-kicker"></div><h2>'+(current?"Изменить пункт":"Новый пункт итогов")+'</h2><p class="subtle">Добавь вопрос или показатель, который хочешь видеть в ежедневном обзоре.</p><div class="field"><label for="reflection-item-title">Название пункта</label><input id="reflection-item-title" type="text" maxlength="90" value="'+esc(item.title)+'" placeholder="Например, за что я благодарен?"></div><div class="field"><label for="reflection-item-type">Тип ответа</label><select id="reflection-item-type"><option value="text" '+(item.type==="text"?"selected":"")+'>Развёрнутый текст</option><option value="number" '+(item.type==="number"?"selected":"")+'>Число</option><option value="scale" '+(item.type==="scale"?"selected":"")+'>Оценка от 1 до 10</option><option value="choice" '+(item.type==="choice"?"selected":"")+'>Да / нет</option></select></div><p class="form-error" id="reflection-editor-error" role="alert" hidden></p><div class="reflection-editor-actions"><button type="button" class="primary" id="reflection-editor-save">Сохранить пункт</button><button type="button" class="secondary" id="reflection-editor-cancel">Отмена</button></div>');
 const title=el.querySelector("#reflection-item-title"),type=el.querySelector("#reflection-item-type"),error=el.querySelector("#reflection-editor-error"),saveButton=el.querySelector("#reflection-editor-save");
 el.querySelector("#reflection-editor-cancel").onclick=()=>el.remove();
 saveButton.onclick=async()=>{
  const text=title.value.trim();if(!text){error.textContent="Напиши название пункта.";error.hidden=false;title.focus();return}
  const next=JSON.parse(JSON.stringify(db.reflectionItems||[])),updated={...item,title:text,type:type.value};
  if(current){const index=next.findIndex(entry=>entry.id===id);if(index<0)return;next[index]=updated}
  else{if(next.length>=30){error.textContent="Можно добавить не более 30 пунктов.";error.hidden=false;return}next.push(updated)}
  saveButton.disabled=true;saveButton.textContent="Сохранение…";
  const saved=await persistReflectionItems(next);if(saved)el.remove();else{saveButton.disabled=false;saveButton.textContent="Сохранить пункт"}
 };
}
function openReflectionItemDelete(id){
 const item=(db.reflectionItems||[]).find(entry=>entry.id===id);if(!item)return;
 const el=modal('<div class="reflection-delete-mark">−</div><h2>Убрать пункт из итогов?</h2><p>«'+esc(item.title)+'» исчезнет из текущего шаблона. Ответы прошлых дней останутся доступны в архиве, и пункт можно будет вернуть.</p><div class="reflection-delete-actions"><button type="button" class="danger-button" id="reflection-delete-confirm">Убрать пункт</button><button type="button" class="secondary" id="reflection-delete-cancel">Отмена</button></div>');
 const button=el.querySelector("#reflection-delete-confirm");el.querySelector("#reflection-delete-cancel").onclick=()=>el.remove();
 button.onclick=async()=>{
  button.disabled=true;
  const next=(db.reflectionItems||[]).filter(entry=>entry.id!==id),archive=(db.reflectionItemArchive||[]).filter(entry=>entry.id!==id).concat({...item,archivedAt:new Date().toISOString()});
  const saved=await persistReflectionItems(next,archive);if(saved)el.remove();else button.disabled=false;
 };
}
function openReflectionDefaults(){
 const el=modal('<div class="reflection-default-mark">✦</div><h2>Вернуть стандартные пункты?</h2><p>Три стандартных вопроса снова появятся в итогах дня. Твои собственные вопросы уйдут в архив вместе с названиями, а все ответы останутся в истории.</p><div class="reflection-delete-actions"><button type="button" class="primary" id="reflection-defaults-confirm">Вернуть стандартные</button><button type="button" class="secondary" id="reflection-defaults-cancel">Отмена</button></div>');
 const button=el.querySelector("#reflection-defaults-confirm");el.querySelector("#reflection-defaults-cancel").onclick=()=>el.remove();
 button.onclick=async()=>{
  button.disabled=true;
  const items=defaultReflectionItems(),defaultIds=new Set(items.map(item=>item.id)),currentCustom=(db.reflectionItems||[]).filter(item=>!defaultIds.has(item.id)).map(item=>({...item,archivedAt:new Date().toISOString()}));
  const archive=(db.reflectionItemArchive||[]).filter(item=>!defaultIds.has(item.id)&&!currentCustom.some(active=>active.id===item.id)).concat(currentCustom);
  const saved=await persistReflectionItems(items,archive);if(saved)el.remove();else button.disabled=false;
 };
}
function bindReflectionSettings(){
 app.querySelector("#reflection-add")?.addEventListener("click",()=>openReflectionItemEditor());
 app.querySelector("#reflection-defaults")?.addEventListener("click",openReflectionDefaults);
 app.querySelectorAll("[data-reflection-edit]").forEach(button=>button.onclick=()=>openReflectionItemEditor(button.dataset.reflectionEdit));
 app.querySelectorAll("[data-reflection-remove]").forEach(button=>button.onclick=()=>openReflectionItemDelete(button.dataset.reflectionRemove));
 app.querySelectorAll("[data-reflection-restore]").forEach(button=>button.onclick=async()=>{
  const id=button.dataset.reflectionRestore,item=(db.reflectionItemArchive||[]).find(entry=>entry.id===id);
  if(!item||((db.reflectionItems||[]).length>=30))return;
  const next=(db.reflectionItems||[]).concat(item),archive=(db.reflectionItemArchive||[]).filter(entry=>entry.id!==id);
  await persistReflectionItems(next,archive);
 });
 app.querySelectorAll("[data-reflection-move]").forEach(button=>button.onclick=async()=>{
  const next=JSON.parse(JSON.stringify(db.reflectionItems||[])),index=next.findIndex(item=>item.id===button.dataset.reflectionId),target=index+(button.dataset.reflectionMove==="up"?-1:1);
  if(index<0||target<0||target>=next.length)return;
  [next[index],next[target]]=[next[target],next[index]];await persistReflectionItems(next);
 });
}

function isValidDateKey(value){
 if(typeof value!=="string")return false;
 const parts=value.split("-");if(parts.length!==3||parts.some(part=>!/^\d+$/.test(part)))return false;
 const [year,month,day]=parts.map(Number),date=new Date(Date.UTC(year,month-1,day));
 return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;
}
function normaliseSchedule(source){
 const value=isRecord(source)?source:{},rawType=String(value.type||"daily"),type=["daily","weekdays","weekly"].includes(rawType)?rawType:"daily";
 const weekdays=Array.isArray(value.weekdays)?Array.from(new Set(value.weekdays.map(Number).filter(day=>Number.isInteger(day)&&day>=1&&day<=7))).sort((a,b)=>a-b):[];
 return{type,weekdays:type==="weekdays"?(weekdays.length?weekdays:[1,2,3,4,5]):[],timesPerWeek:type==="weekly"?Math.max(1,Math.min(7,Math.round(Number(value.timesPerWeek)||3))):null};
}
function normaliseScheduleHistory(history,startDate,schedule){
 const source=Array.isArray(history)?history:[],byDate=new Map();
 for(const item of source)if(isRecord(item)&&isValidDateKey(item.fromDate))byDate.set(item.fromDate,normaliseSchedule(item.schedule));
 if(!byDate.size)byDate.set(startDate,normaliseSchedule(schedule));
 if(!byDate.has(startDate)){const keys=[...byDate.keys()].sort(),eligible=keys.filter(date=>date<=startDate),selected=eligible.length?eligible[eligible.length-1]:keys[0];byDate.set(startDate,byDate.get(selected)||normaliseSchedule(schedule))}
 return[...byDate.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([fromDate,value])=>({fromDate,schedule:value}));
}
function scheduleForEntity(entity,date){
 const history=Array.isArray(entity?.scheduleHistory)?entity.scheduleHistory:[];
 let selected=null;
 for(const item of history)if(isValidDateKey(item?.fromDate)&&item.fromDate<=date)selected=item.schedule;
 return normaliseSchedule(selected||entity?.schedule);
}
function updateScheduleHistory(entity,nextSchedule,effectiveDate){
 const current=scheduleForEntity(entity,effectiveDate);
 const history=normaliseScheduleHistory(entity.scheduleHistory,entity.startDate||today(),entity.schedule);
 if(JSON.stringify(current)===JSON.stringify(normaliseSchedule(nextSchedule)))return history;
 const kept=history.filter(item=>item.fromDate<effectiveDate);
 kept.push({fromDate:effectiveDate,schedule:normaliseSchedule(nextSchedule)});
 return kept;
}
function normaliseHabit(habit,index=0){
 const source=isRecord(habit)?habit:{},archived=source.status==="archived"||source.archived===true||source.active===false;
 const startDate=isValidDateKey(source.startDate)?source.startDate:today(),schedule=normaliseSchedule(source.schedule);
 return{...source,id:String(source.id||("legacy-habit-"+(index+1))),name:String(source.name||"Привычка без названия"),icon:String(source.icon||"•"),description:String(source.description||""),active:source.active!==false&&!archived,status:archived?"archived":"active",schedule,scheduleHistory:normaliseScheduleHistory(source.scheduleHistory,startDate,schedule),startDate,createdAt:source.createdAt||null,updatedAt:source.updatedAt||null,archivedAt:source.archivedAt||null};
}
function addHabitSchedule(habit){if(!isRecord(habit))return habit;Object.assign(habit,normaliseHabit(habit));return habit}
function syncHabitMaster(habit,remove=false){
 if(!isRecord(habit))return;
 if(!Array.isArray(db.habits))db.habits=[];
 const index=db.habits.findIndex(item=>item.id===habit.id);
 if(remove){if(index>=0)db.habits[index]={...db.habits[index],active:false,status:"archived",archivedAt:new Date().toISOString()};return}
 const next=normaliseHabit({...habit,active:habit.active!==false,status:habit.active===false?"archived":"active"});
 if(index>=0)db.habits[index]={...db.habits[index],...next};else db.habits.push(next);
}
function normaliseChallenge(challenge,index=0){
 const source=isRecord(challenge)?challenge:{},rawRecords=isRecord(source.records)?source.records:isRecord(source.days)?source.days:{},records={};
 for(const [date,value] of Object.entries(rawRecords)){
  if(!isRecord(value)||!isValidDateKey(date))continue;
  const oldStatus=value.status||"pending",status=["passed","success"].includes(oldStatus)?"done":["violation","failed"].includes(oldStatus)?"missed":["done","missed","skipped","pending"].includes(oldStatus)?oldStatus:"pending";
  records[date]={...value,status,note:String(value.note??value.description??""),updatedAt:value.updatedAt||null};
  delete records[date].description;
 }
 const status=["archived","paused","completed","scheduled"].includes(source.status)?source.status:"active",startDate=isValidDateKey(source.startDate)?source.startDate:today();
 const pausePeriods=Array.isArray(source.pausePeriods)?source.pausePeriods.filter(period=>isRecord(period)&&isValidDateKey(period.startDate)).map(period=>({startDate:period.startDate,endDate:isValidDateKey(period.endDate)?period.endDate:null})):[];
 const schedule=normaliseSchedule(source.schedule),weeklyTargets=normaliseWeeklyTargets(source.weeklyTargets);
 const sortOrder=Number.isFinite(Number(source.sortOrder))?Number(source.sortOrder):index;
 return{...source,id:String(source.id||("challenge-"+startDate+"-"+index)),name:String(source.name||source.title||"Мой челлендж"),title:String(source.title||source.name||"Мой челлендж"),icon:String(source.icon||""),color:["teal","blue","amber","violet","coral"].includes(source.color)?source.color:"teal",description:String(source.description||source.rules||""),startDate,durationDays:Math.max(1,Math.min(3650,Number(source.durationDays)||30)),schedule,scheduleHistory:normaliseScheduleHistory(source.scheduleHistory,startDate,schedule),weeklyTargets,sortOrder,linkedHabitId:source.linkedHabitId?String(source.linkedHabitId):null,status,records,pausePeriods,createdAt:source.createdAt||null,updatedAt:source.updatedAt||null,completedAt:source.completedAt||null,archivedAt:source.archivedAt||null};
}
function migrateChallengeAndHabitData(data){
 if(!isRecord(data.days))data.days={};
 if(!Array.isArray(data.habits))data.habits=[];
 if(!Array.isArray(data.templates))data.templates=[];
 const challengeSources=Array.isArray(data.challenges)?data.challenges.filter(isRecord):[];
 if(isRecord(data.challenge)){
  const legacy=normaliseChallenge(data.challenge,challengeSources.length);
  if(!challengeSources.some(item=>String(item?.id||"")===legacy.id)){
   const empty=legacy.id==="challenge-30-days"&&Object.keys(legacy.records).length===0;
   if(!empty)challengeSources.push(legacy);
  }
 }
 const seen=new Set();
 data.challenges=challengeSources.map((item,index)=>normaliseChallenge(item,index)).filter(item=>{if(seen.has(item.id))return false;seen.add(item.id);return true});
 delete data.challenge;
 if(!isRecord(data.habitEntries))data.habitEntries={};
 const firstHabitDateById=new Map();
 for(const [date,day] of Object.entries(data.days).sort(([a],[b])=>a.localeCompare(b))){
  for(const habit of day?.habitDefinitions||[])if(habit?.id&&!firstHabitDateById.has(String(habit.id)))firstHabitDateById.set(String(habit.id),date);
 }
 const candidates=[...data.habits];
 for(const template of data.templates)if(Array.isArray(template?.habitDefinitions))candidates.push(...template.habitDefinitions);
 if(isRecord(data.template)&&Array.isArray(data.template.habitDefinitions))candidates.push(...data.template.habitDefinitions);
 for(const day of Object.values(data.days))if(isRecord(day)&&Array.isArray(day.habitDefinitions))candidates.push(...day.habitDefinitions);
 const byId=new Map();let generated=0;
 for(const item of candidates){
  if(!isRecord(item))continue;
  const id=String(item.id||"").trim()||"legacy-habit-"+(++generated),startDate=isValidDateKey(item.startDate)?item.startDate:firstHabitDateById.get(id)||today(),normal=normaliseHabit({...item,id,startDate},byId.size),existing=byId.get(id);
  byId.set(id,existing?{...normal,...existing,schedule:normaliseSchedule(existing.schedule||normal.schedule)}:normal);
 }
 data.habits=Array.from(byId.values());
 for(const template of data.templates)if(Array.isArray(template?.habitDefinitions))for(const habit of template.habitDefinitions)addHabitSchedule(habit);
 if(isRecord(data.template)&&Array.isArray(data.template.habitDefinitions))for(const habit of data.template.habitDefinitions)addHabitSchedule(habit);
 for(const [date,day] of Object.entries(data.days)){
  if(!isRecord(day))continue;
  if(!isRecord(day.habitChecks))day.habitChecks={};
  if(Array.isArray(day.habitDefinitions))for(const habit of day.habitDefinitions){if(!isValidDateKey(habit.startDate))habit.startDate=firstHabitDateById.get(String(habit.id||""))||date;addHabitSchedule(habit)}
  const entries=isRecord(data.habitEntries[date])?data.habitEntries[date]:(data.habitEntries[date]={});
  for(const [habitId,entry] of Object.entries(entries)){
   if(!isRecord(entry)){delete entries[habitId];continue}
   const status=["done","missed","skipped","pending"].includes(entry.status)?entry.status:"pending",note=String(entry.note||"");
   if(status==="pending"&&!note){delete entries[habitId];continue}
   entries[habitId]={...entry,status,note,updatedAt:entry.updatedAt||null};
  }
  for(const [habitId,checked] of Object.entries(day.habitChecks))if(checked===true&&!isRecord(entries[habitId]))entries[habitId]={status:"done",note:"",updatedAt:day.completedAt||day.createdAt||null};
  for(const [habitId,entry] of Object.entries(entries)){if(entry.status==="done")day.habitChecks[habitId]=true;else delete day.habitChecks[habitId]}
  if(!Object.keys(entries).length)delete data.habitEntries[date];
 }
 return data;
}
function migrateHabitChallengeSchema(data){
 migrateChallengeAndHabitData(data);
 for(const habit of data.habits||[])addHabitSchedule(habit);
 for(const challenge of data.challenges||[])challenge.schedule=normaliseSchedule(challenge.schedule);
}
const DATA_MIGRATIONS={
 1(data){if(!isRecord(data.days))data.days={};if(!Array.isArray(data.habits))data.habits=[];},
 2(data){if(typeof data.habitsEnabled!=="boolean")data.habitsEnabled=(data.habits||[]).length>0||Object.values(data.days||{}).some(day=>(day?.habitDefinitions||[]).length>0)||(data.template?.habitDefinitions||[]).length>0||(data.templates||[]).some(template=>(template?.habitDefinitions||[]).length>0);},
 3(data){if(!Number.isFinite(Number(data.threshold)))data.threshold=70;},
 4(data){if(data.templates!==undefined&&!Array.isArray(data.templates))data.templates=[];},
 5(data){migrateChallengeAndHabitData(data);},
 6(data){migrateHabitChallengeSchema(data);},
 7(data){
  migrateHabitChallengeSchema(data);
  for(const habit of data.habits||[])Object.assign(habit,normaliseHabit(habit));
  for(const challenge of data.challenges||[])Object.assign(challenge,normaliseChallenge(challenge));
 },
 8(data){data.metricDefinitions=normaliseMetricDefinitions(data.metricDefinitions||defaultMetricDefinitions());if(!Array.isArray(data.metricDefinitionArchive))data.metricDefinitionArchive=[];},
 9(data){if(!isRecord(data.challengeSettings))data.challengeSettings={};if(typeof data.challengeSettings.showInPlanner!=="boolean")data.challengeSettings.showInPlanner=true;const list=Array.isArray(data.challenges)?data.challenges:[];data.challenges=list.map((item,index)=>normaliseChallenge(item,index));}
};
function migrateData(source){
 const data=isRecord(source)?JSON.parse(JSON.stringify(source)):emptyDB();
 let version=Number.isSafeInteger(data.schemaVersion)&&data.schemaVersion>=0?data.schemaVersion:0;
 if(version>CURRENT_SCHEMA_VERSION)throw new Error("Данные созданы более новой версией приложения. Обнови приложение перед восстановлением этой копии.");
 while(version<CURRENT_SCHEMA_VERSION){const next=version+1,migration=DATA_MIGRATIONS[next];if(typeof migration!=="function")throw new Error("Не найдена миграция данных версии "+next+".");migration(data);data.schemaVersion=next;version=next;}
 migrateChallengeAndHabitData(data);data.schemaVersion=CURRENT_SCHEMA_VERSION;return data;
}
function loadLegacy(){try{const v=JSON.parse(localStorage.getItem(key));return v&&typeof v==="object"?v:emptyDB()}catch{return emptyDB()}}

const WALLPAPER_PRESETS={
 aurora:"radial-gradient(ellipse at 18% 18%,rgba(36,190,160,.42),transparent 42%),radial-gradient(ellipse at 82% 28%,rgba(91,105,218,.36),transparent 44%),linear-gradient(145deg,#101C28,#172B36 55%,#111923)",
 ocean:"radial-gradient(ellipse at 20% 20%,rgba(37,148,190,.48),transparent 46%),radial-gradient(ellipse at 80% 75%,rgba(28,112,150,.36),transparent 44%),linear-gradient(145deg,#101E2B,#142F3D)",
 violet:"radial-gradient(ellipse at 18% 20%,rgba(150,112,216,.42),transparent 46%),radial-gradient(ellipse at 85% 72%,rgba(78,75,161,.38),transparent 45%),linear-gradient(145deg,#171726,#26223B)",
 ember:"radial-gradient(ellipse at 15% 15%,rgba(213,132,79,.4),transparent 44%),radial-gradient(ellipse at 80% 75%,rgba(158,75,86,.35),transparent 45%),linear-gradient(145deg,#241A1C,#302329)",
 graphite:"radial-gradient(ellipse at 50% 0%,rgba(111,133,145,.24),transparent 52%),linear-gradient(145deg,#121A20,#202A32)"
};
const PHOTO_WALLPAPERS={
 "mountain-lake":{label:"Зимние горы",src:"./assets/wallpapers/mountain-lake.webp"},
 "forest-lake":{label:"Горное утро",src:"https://images.unsplash.com/photo-1470770841072-f978cf4d019e?w=900&q=82"},
 "snow-peaks":{label:"Снежные вершины",src:"https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=900&q=82"},
 "green-valley":{label:"Зелёная долина",src:"https://images.unsplash.com/photo-1448375240586-882707db888b?w=900&q=82"},
 "sunset-lake":{label:"Тихий вечер",src:"https://images.unsplash.com/photo-1500534623283-312aade485b7?w=900&q=82"}
};
function defaultBackgroundSettings(){return{mode:"photo",photo:"mountain-lake",preset:"aurora",dim:20}}
function normaliseBackgroundSettings(source){
 const value=isRecord(source)?source:{},mode=["none","preset","photo","image"].includes(value.mode)?value.mode:"none";
 const preset=Object.prototype.hasOwnProperty.call(WALLPAPER_PRESETS,value.preset)?value.preset:"aurora";
 const photo=Object.prototype.hasOwnProperty.call(PHOTO_WALLPAPERS,value.photo)?value.photo:"mountain-lake";
 const dim=Number.isFinite(Number(value.dim))?Math.max(0,Math.min(85,Math.round(Number(value.dim)))):20;
 return{mode,preset,photo,dim};
}
function readBackgroundSettings(){
 try{const saved=localStorage.getItem(BACKGROUND_PREF_KEY);return saved===null?defaultBackgroundSettings():normaliseBackgroundSettings(JSON.parse(saved))}
 catch{return defaultBackgroundSettings()}
}
function saveBackgroundSettings(){
 backgroundSettings=normaliseBackgroundSettings(backgroundSettings);
 localStorage.setItem(BACKGROUND_PREF_KEY,JSON.stringify(backgroundSettings));
}
function applyWallpaperLayer(){
 const mode=backgroundSettings.mode;
 let layer="none";
 if(mode==="preset")layer=WALLPAPER_PRESETS[backgroundSettings.preset]||WALLPAPER_PRESETS.aurora;
 else if(mode==="photo")layer='url("'+(PHOTO_WALLPAPERS[backgroundSettings.photo]||PHOTO_WALLPAPERS["mountain-lake"]).src+'")';
 else if(mode==="image"&&backgroundObjectUrl)layer='url("'+backgroundObjectUrl+'")';
 const root=document.documentElement;
 root.classList.toggle("has-wallpaper",mode!=="none"&&(mode!=="image"||!!backgroundObjectUrl));
 root.style.setProperty("--app-wallpaper",layer);
 root.style.setProperty("--wallpaper-dim",String(backgroundSettings.dim/100));
 const theme=root.dataset.theme||"system";
 const light=theme==="light"||(theme==="system"&&typeof matchMedia==="function"&&matchMedia("(prefers-color-scheme: light)").matches);
 root.style.setProperty("--wallpaper-overlay",light?"rgba(244,247,250,"+(backgroundSettings.dim/100)+")":"rgba(8,14,20,"+(backgroundSettings.dim/100)+")");
}
function openBackgroundDB(){
 return new Promise((resolve,reject)=>{
  if(!("indexedDB"in window)){reject(new Error("IndexedDB недоступна"));return}
  const request=indexedDB.open(BACKGROUND_DB_NAME,1);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("assets"))request.result.createObjectStore("assets")};
  request.onsuccess=()=>{backgroundDB=request.result;backgroundDB.onversionchange=()=>backgroundDB.close();resolve(backgroundDB)};
  request.onerror=()=>reject(request.error||new Error("Не удалось открыть хранилище фона"));
 });
}
function readBackgroundBlobFromDB(){
 if(!backgroundDB)return Promise.resolve(null);
 return new Promise((resolve,reject)=>{
  const transaction=backgroundDB.transaction("assets","readonly"),request=transaction.objectStore("assets").get("wallpaper");
  request.onsuccess=()=>resolve(request.result instanceof Blob?request.result:null);
  request.onerror=()=>reject(request.error||new Error("Не удалось прочитать изображение"));
 });
}
function writeBackgroundBlobToDB(blob){
 if(!backgroundDB)return Promise.reject(new Error("Локальное хранилище изображений недоступно"));
 return new Promise((resolve,reject)=>{
  const transaction=backgroundDB.transaction("assets","readwrite");
  transaction.objectStore("assets").put(blob,"wallpaper");
  transaction.oncomplete=resolve;transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error);
 });
}
function deleteBackgroundBlobFromDB(){
 if(!backgroundDB)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  const transaction=backgroundDB.transaction("assets","readwrite");
  transaction.objectStore("assets").delete("wallpaper");
  transaction.oncomplete=resolve;transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error);
 });
}
function blobToDataUrl(blob){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||""));reader.onerror=()=>reject(reader.error||new Error("Не удалось подготовить изображение"));
  reader.readAsDataURL(blob);
 });
}
async function dataUrlToBlob(value){
 const response=await fetch(value);if(!response.ok)throw new Error("Не удалось прочитать изображение из резервной копии");
 const blob=await response.blob();if(!blob.type.startsWith("image/"))throw new Error("Файл фона имеет неподдерживаемый формат");
 return blob;
}
async function readBackgroundBlob(){
 try{if(backgroundDB){const blob=await readBackgroundBlobFromDB();if(blob)return blob}}
 catch(error){console.warn("Не удалось прочитать фон из IndexedDB.",error)}
 try{const fallback=localStorage.getItem(BACKGROUND_FALLBACK_KEY);return fallback?await dataUrlToBlob(fallback):null}
 catch(error){console.warn("Не удалось прочитать резервный локальный фон.",error);return null}
}
async function storeBackgroundBlob(blob){
 if(backgroundDB){
  await writeBackgroundBlobToDB(blob);
  try{localStorage.removeItem(BACKGROUND_FALLBACK_KEY)}catch{}
  return;
 }
 const dataUrl=await blobToDataUrl(blob);
 try{localStorage.setItem(BACKGROUND_FALLBACK_KEY,dataUrl)}
 catch(error){throw new Error("Браузер не смог сохранить изображение. Выбери файл меньшего размера.")}
}
async function removeStoredBackground(){
 if(backgroundDB)await deleteBackgroundBlobFromDB();
 try{localStorage.removeItem(BACKGROUND_FALLBACK_KEY)}catch{}
 if(backgroundObjectUrl){URL.revokeObjectURL(backgroundObjectUrl);backgroundObjectUrl=null}
}
async function compressBackgroundImage(file){
 if(!file||!String(file.type||"").startsWith("image/"))throw new Error("Выбери изображение в формате JPG, PNG или WebP.");
 if(file.size>30*1024*1024)throw new Error("Файл слишком большой. Максимальный исходный размер — 30 МБ.");
 const source=URL.createObjectURL(file);
 try{
  const image=await new Promise((resolve,reject)=>{
   const element=new Image();element.onload=()=>resolve(element);element.onerror=()=>reject(new Error("Не удалось открыть изображение. Попробуй JPG или PNG."));
   element.src=source;
  });
  const maxEdge=1800,scale=Math.min(1,maxEdge/Math.max(image.naturalWidth||image.width,image.naturalHeight||image.height));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round((image.naturalWidth||image.width)*scale));canvas.height=Math.max(1,Math.round((image.naturalHeight||image.height)*scale));
  const context=canvas.getContext("2d");if(!context)throw new Error("Не удалось подготовить изображение");
  context.drawImage(image,0,0,canvas.width,canvas.height);
  let blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.84));
  if(!blob)throw new Error("Не удалось сжать изображение. Попробуй другой файл.");
  if(blob.size>5.5*1024*1024){
   const compact=document.createElement("canvas"),compactScale=.78;
   compact.width=Math.max(1,Math.round(canvas.width*compactScale));compact.height=Math.max(1,Math.round(canvas.height*compactScale));
   const compactContext=compact.getContext("2d");if(!compactContext)throw new Error("Не удалось оптимизировать изображение");
   compactContext.drawImage(canvas,0,0,compact.width,compact.height);
   const compactBlob=await new Promise(resolve=>compact.toBlob(resolve,"image/jpeg",.72));
   if(!compactBlob)throw new Error("Не удалось оптимизировать изображение");
   blob=compactBlob;
  }
  if(blob.size>6*1024*1024)throw new Error("Изображение слишком детализированное. Выбери фотографию поменьше.");
  return blob;
 }finally{URL.revokeObjectURL(source)}
}
async function initBackgroundStorage(){
 backgroundSettings=readBackgroundSettings();
 try{await openBackgroundDB()}catch(error){backgroundDB=null;console.warn("Для фона используется резервное локальное хранилище.",error)}
 const blob=await readBackgroundBlob();
 if(blob){
  if(backgroundObjectUrl)URL.revokeObjectURL(backgroundObjectUrl);
  backgroundObjectUrl=URL.createObjectURL(blob);
  if(backgroundSettings.mode==="none")backgroundSettings.mode="image";
 }else if(backgroundSettings.mode==="image"){
  backgroundSettings.mode="none";try{saveBackgroundSettings()}catch{}
 }
 applyWallpaperLayer();
}
async function setBackgroundImage(file){
 const blob=await compressBackgroundImage(file);
 await storeBackgroundBlob(blob);
 if(backgroundObjectUrl)URL.revokeObjectURL(backgroundObjectUrl);
 backgroundObjectUrl=URL.createObjectURL(blob);
 backgroundSettings.mode="image";saveBackgroundSettings();applyWallpaperLayer();
}
async function getBackgroundBackupData(){
 const appearance={theme:readThemePreference(),background:normaliseBackgroundSettings(backgroundSettings),backgroundDataUrl:null};
 if(appearance.background.mode==="image"){
  const blob=await readBackgroundBlob();
  if(blob)appearance.backgroundDataUrl=await blobToDataUrl(blob);
  else appearance.background={...appearance.background,mode:"none"};
 }
 return appearance;
}
async function restoreBackgroundFromBackup(appearance){
 if(!isRecord(appearance))return;
 if(THEME_VALUES.includes(appearance.theme)){
  try{localStorage.setItem(THEME_STORAGE_KEY,appearance.theme)}catch{}
  applyTheme(appearance.theme);
 }
 const next=normaliseBackgroundSettings(appearance.background);
 if(next.mode==="image"&&typeof appearance.backgroundDataUrl==="string"&&appearance.backgroundDataUrl.length<9*1024*1024){
  const blob=await dataUrlToBlob(appearance.backgroundDataUrl);
  await storeBackgroundBlob(blob);
  if(backgroundObjectUrl)URL.revokeObjectURL(backgroundObjectUrl);
  backgroundObjectUrl=URL.createObjectURL(blob);
 }else{
  if(next.mode==="image")next.mode="none";
  await removeStoredBackground();
 }
 backgroundSettings=next;saveBackgroundSettings();applyWallpaperLayer();
}

function openDB(){return new Promise((resolve,reject)=>{if(!("indexedDB"in window)){reject(new Error("IndexedDB недоступен"));return}const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains("state"))r.result.createObjectStore("state")};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function writeDB(v){return new Promise((resolve,reject)=>{if(!idb){try{localStorage.setItem(key,JSON.stringify(v));resolve()}catch(e){reject(e)}return}const tx=idb.transaction("state","readwrite");tx.objectStore("state").put(v,"main");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
async function initStorage(){
 let stored=null;
 try{idb=await openDB()}catch(error){idb=null;storageMode="local";console.warn("IndexedDB недоступна, используется localStorage.",error)}
 if(idb){
  try{stored=await new Promise((resolve,reject)=>{const request=idb.transaction("state","readonly").objectStore("state").get("main");request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});storageMode="indexeddb"}
  catch(error){try{idb.close()}catch{}idb=null;throw new Error("Не удалось безопасно прочитать IndexedDB. Приложение остановило загрузку, чтобы не заменить более свежие данные устаревшей копией: "+error.message)}
 }
 if(!stored)stored=loadLegacy();
 db=migrateData(stored||emptyDB());ensureTemplate();ensureReflectionItems();ensureMetricDefinitions();
 if(!db.days[today()])db.days[today()]=createDay(today());
 await writeDB(db);
 try{await initBackgroundStorage()}catch(error){console.warn("Не удалось восстановить персональный фон. Приложение продолжит работу без него.",error)}
}
let saveQueue=Promise.resolve();function save(silent=false){db.schemaVersion=CURRENT_SCHEMA_VERSION;let snapshot;try{snapshot=JSON.parse(JSON.stringify(db))}catch(e){console.error(e);if(!silent)alert("Не удалось подготовить данные к сохранению.");return Promise.reject(e)}saveQueue=saveQueue.catch(()=>{}).then(()=>writeDB(snapshot));saveQueue.catch(e=>{console.error(e);if(!silent)alert("Ошибка сохранения. Не закрывай страницу.")});return saveQueue}
function ensureTemplate(){if(typeof db.habitsEnabled!=="boolean"){const hasHabits=(db.habits||[]).length>0||Object.values(db.days||{}).some(d=>(d.habitDefinitions||[]).length>0)||Array.isArray(db.templates)&&db.templates.some(t=>(t.habitDefinitions||[]).length>0);db.habitsEnabled=hasHabits}if(!Array.isArray(db.templates)||!db.templates.length){if(!db.template||!Array.isArray(db.template.sections)){db.template={name:"Основной шаблон",sections:SECTION_SEED.map(s=>({id:s.id,name:s.name,icon:s.icon,tasks:s.tasks.map((name,i)=>({id:s.id+"-t"+i,name,description:"",weight:1}))})),habitDefinitions:(db.habits||[]).map(h=>({...h}))}}db.templates=[{...db.template,id:db.template.id||"template-main",archived:false}];db.activeTemplateId=db.templates[0].id}if(!db.primaryTemplateId||!db.templates.some(t=>t.id===db.primaryTemplateId&&!t.archived))db.primaryTemplateId=db.activeTemplateId;let active=db.templates.find(t=>t.id===db.activeTemplateId&&!t.archived);if(!active){active=db.templates.find(t=>!t.archived)||db.templates[0];db.activeTemplateId=active.id}if(!Array.isArray(active.habitDefinitions))active.habitDefinitions=(db.habits||[]).map(h=>({...h}));db.template=active;for(const t of db.templates)if(!Array.isArray(t.habitDefinitions))t.habitDefinitions=(db.habits||[]).map(h=>({...h}));for(const d of Object.values(db.days||{})){if(!Array.isArray(d.habitDefinitions))d.habitDefinitions=(db.habits||[]).map(h=>({...h}))}db.schemaVersion=CURRENT_SCHEMA_VERSION} function templateStateSnapshot(){return JSON.stringify({templates:db.templates,activeTemplateId:db.activeTemplateId,primaryTemplateId:db.primaryTemplateId,template:db.template,habits:db.habits,habitsEnabled:db.habitsEnabled})}
function restoreTemplateState(snapshot){const old=JSON.parse(snapshot);db.templates=old.templates;db.activeTemplateId=old.activeTemplateId;db.primaryTemplateId=old.primaryTemplateId;db.template=old.template;db.habits=old.habits;db.habitsEnabled=old.habitsEnabled;ensureTemplate()}
async function persistTemplateState(snapshot,message="Не удалось сохранить шаблон. Изменения отменены."){try{ensureTemplate();await save(true);renderPlannerSettings();return true}catch(error){restoreTemplateState(snapshot);renderPlannerSettings();alert(message);return false}}
function createDay(k){ensureTemplate();const template=db.templates.find(t=>t.id===db.primaryTemplateId&&!t.archived)||db.template;return{date:k,sections:template.sections.map(s=>({...s,tasks:s.tasks.map(t=>({...t,id:crypto.randomUUID(),done:false,status:"pending"}))})),habitDefinitions:(db.habits||[]).filter(h=>h.active!==false&&h.status!=="archived").map(h=>JSON.parse(JSON.stringify(h))),habitChecks:{},metrics:{},reflection:{},createdAt:new Date().toISOString()}}
function getDay(k=selectedDate,create=false){if(!db.days[k]&&create){db.days[k]=createDay(k);save()}return db.days[k]||null}
function getHabitEntry(date,id){const entry=db.habitEntries?.[date]?.[id];if(isRecord(entry)&&["done","missed","skipped","pending"].includes(entry.status))return entry;if(db.days?.[date]?.habitChecks?.[id])return{status:"done",note:"",updatedAt:null};return{status:"pending",note:"",updatedAt:null}}
function setHabitEntry(date,id,status,note=""){if(!isRecord(db.habitEntries))db.habitEntries={};if(!isRecord(db.habitEntries[date]))db.habitEntries[date]={};if(!["done","missed","skipped","pending"].includes(status)||(status==="pending"&&!String(note||"").trim()))delete db.habitEntries[date][id];else db.habitEntries[date][id]={status,note:String(note||""),updatedAt:new Date().toISOString()};if(!Object.keys(db.habitEntries[date]).length)delete db.habitEntries[date];const day=db.days?.[date];if(day){if(!isRecord(day.habitChecks))day.habitChecks={};if(status==="done")day.habitChecks[id]=true;else delete day.habitChecks[id]}}
function scheduleAppliesOnDate(schedule,date){const value=normaliseSchedule(schedule);if(value.type==="daily"||value.type==="weekly")return true;const weekday=fromKey(date).getDay()||7;return value.weekdays.includes(weekday)}
function syncHabitRecord(day,id,checked){setHabitEntry(day?.date||selectedDate,id,checked?"done":"pending","")}
function taskStats(tasks){
 const source=Array.isArray(tasks)?tasks:[],eligible=source.filter(task=>task.status!=="na");
 const totalPoints=eligible.reduce((sum,task)=>sum+(Number(task.weight)||1),0);
 const completed=eligible.filter(task=>task.done),completedPoints=completed.reduce((sum,task)=>sum+(Number(task.weight)||1),0);
 return{hasTasks:source.length>0,total:eligible.length,done:completed.length,percentage:totalPoints?Math.round(completedPoints/totalPoints*100):null};
}
function progress(d){if(!d)return null;return taskStats((d.sections||[]).flatMap(section=>section.tasks||[])).percentage}
function fmt(k,opts={weekday:"long",day:"numeric",month:"long",year:"numeric"}){return new Intl.DateTimeFormat("ru-RU",opts).format(fromKey(k))}
function nav(){return '<nav class="nav" aria-label="Основная навигация"><button class="'+(screen==="day"?"active":"")+'" data-screen="day"><span>☷</span>День</button><button class="'+(screen==="challenge"?"active":"")+'" data-screen="challenge"><span>◷</span>Челленджи</button><button class="'+(screen==="analytics"?"active":"")+'" data-screen="analytics"><span>▥</span>Аналитика</button><button class="'+(screen==="settings"?"active":"")+'" data-screen="settings"><span>⚙</span>Настройки</button></nav>'}
function header(title,sub=""){return '<header class="top"><div>'+(sub?'<div class="eyebrow">'+esc(sub)+'</div>':"")+'<h1>'+esc(title)+'</h1></div><div class="brand">30<br>DAYS<small class="build-tag">v0.62</small></div></header>'}
function render(){if(screen==="calendar")return renderCalendar();if(screen==="habit")return renderHabitDetail();if(screen==="settings")return renderSettings();if(screen==="plannerSettings")return renderPlannerSettings();if(screen==="analytics")return renderAnalytics();if(screen==="challenge"){if(selectedChallengeId){const challenge=db.challenges?.find(item=>item.id===selectedChallengeId);if(challenge)return renderChallengeDetail(challenge);selectedChallengeId=null}return renderChallenge()}renderDay()}
function ensureChallengeList(){if(!Array.isArray(db.challenges))db.challenges=[];db.challenges=db.challenges.map((challenge,index)=>normaliseChallenge(challenge,index));if(!isRecord(db.challengeSettings))db.challengeSettings={showInPlanner:true};if(typeof db.challengeSettings.showInPlanner!=="boolean")db.challengeSettings.showInPlanner=true;return db.challenges}
function challengeRecords(ch){if(!isRecord(ch.records))ch.records=isRecord(ch.days)?ch.days:{};return ch.records}
function challengeDescription(ch){return String(ch?.description||"").trim()}
function challengeStatusLabel(status){return status==="done"||status==="passed"?"Выполнено":status==="missed"||status==="violation"?"Не выполнено":status==="skipped"?"Пропущено":"Не отмечено"}
function challengeIsExpired(ch){return !["archived","completed","paused"].includes(ch.status)&&ch.startDate<=today()&&challengeEffectiveEndDate(ch)<today()}
function challengeStateLabel(ch){
 if(ch.status==="archived")return"Архив";
 if(ch.status==="completed"||challengeIsExpired(ch))return"Завершён";
 if(ch.status==="paused")return"На паузе";
 if(ch.startDate>today())return"Запланирован";
 return"Активен";
}
function challengeIsPaused(ch,date){
 return(ch.pausePeriods||[]).some(period=>isValidDateKey(period.startDate)&&date>=period.startDate&&(!isValidDateKey(period.endDate)||date<period.endDate));
}
function challengePauseDays(ch,start,endExclusive){
 let count=0;
 for(let date=start;date<endExclusive;date=shift(date,1))if(challengeIsPaused(ch,date))count++;
 return count;
}
function moveChallengeTimeline(ch,newStartDate){
 const oldStart=ch.startDate;if(oldStart===newStartDate)return;
 const oldEnd=challengeEffectiveEndDate(ch);
 const shifted=shiftChallengeTimelineData({
  oldStart,newStart:newStartDate,oldEnd,
  records:challengeRecords(ch),pausePeriods:ch.pausePeriods||[],
  scheduleHistory:normaliseScheduleHistory(ch.scheduleHistory,oldStart,ch.schedule),
  completedAt:ch.completedAt,habitEntries:db.habitEntries||{},habitId:ch.linkedHabitId||null
 });
 if(ch.linkedHabitId){
  // Clear all source mirrors before writing destinations so overlapping date ranges stay intact.
  for(const move of shifted.habitMoves){const sourceDay=db.days?.[move.from];if(sourceDay?.habitChecks)delete sourceDay.habitChecks[ch.linkedHabitId]}
  for(const move of shifted.habitMoves){
   const targetDay=db.days?.[move.to];if(!targetDay)continue;
   if(!isRecord(targetDay.habitChecks))targetDay.habitChecks={};
   if(move.entry.status==="done")targetDay.habitChecks[ch.linkedHabitId]=true;
   else delete targetDay.habitChecks[ch.linkedHabitId];
  }
  db.habitEntries=shifted.habitEntries;
 }
 ch.startDate=newStartDate;ch.records=shifted.records;ch.pausePeriods=shifted.pausePeriods;
 ch.scheduleHistory=shifted.scheduleHistory;ch.completedAt=shifted.completedAt;
}
function challengeEffectiveEndDate(ch){
 const base=shift(ch.startDate,(Number(ch.durationDays)||30)-1);
 const planned=shift(base,challengePauseDays(ch,ch.startDate,shift(today(),1)));
 const completedDate=isValidDateKey(String(ch.completedAt||"").slice(0,10))?String(ch.completedAt).slice(0,10):null;
 return completedDate&&completedDate<planned?completedDate:planned;
}
function challengeDayNumber(ch,date){
 if(!isValidDateKey(date)||date<ch.startDate||challengeIsPaused(ch,date))return null;
 const elapsed=Math.round((fromKey(date)-fromKey(ch.startDate))/86400000)+1;
 return elapsed-challengePauseDays(ch,ch.startDate,shift(date,1));
}
function challengeScheduleForDate(ch,date){
 if(ch.linkedHabitId){
  const habit=habitProfile(ch.linkedHabitId);
  if(habit)return habitScheduleForDate(habit,date);
 }
 return scheduleForEntity(ch,date);
}
function challengeDateScheduled(ch,date){
 const schedule=challengeScheduleForDate(ch,date);
 return scheduleAppliesOnDate(schedule,date);
}
function challengeInRange(ch,date){
 return date>=ch.startDate&&date<=challengeEffectiveEndDate(ch)&&!challengeIsPaused(ch,date)&&challengeDateScheduled(ch,date);
}
function getChallengeEntry(ch,date){
 if(ch.linkedHabitId&&habitProfile(ch.linkedHabitId))return getHabitEntry(date,ch.linkedHabitId);
 const entry=challengeRecords(ch)[date];
 if(isRecord(entry)&&["done","missed","skipped","pending"].includes(entry.status))return entry;
 return{status:"pending",note:"",updatedAt:null};
}
async function persistChallengeEntry(ch,date,status,note=""){
 const cleanNote=String(note||"").trim();
 if(ch.linkedHabitId&&habitProfile(ch.linkedHabitId))return persistHabitEntry(date,ch.linkedHabitId,status,cleanNote);
 const records=challengeRecords(ch),before=records[date]?JSON.parse(JSON.stringify(records[date])):null;
 if(!["done","missed","skipped","pending"].includes(status))return false;
 if(status==="pending"&&!cleanNote)delete records[date];
 else records[date]={status,note:cleanNote,updatedAt:new Date().toISOString()};
 try{await save(true);return true}
 catch(error){if(before)records[date]=before;else delete records[date];console.error(error);alert("Не удалось сохранить результат челленджа. Изменения отменены.");return false}
}
function challengeWeeklyTarget(ch,week,schedule,availableDays,partial){
 const saved=normaliseWeeklyTargets(ch.weeklyTargets);
 if(Object.prototype.hasOwnProperty.call(saved,week))return saved[week];
 return weeklyTargetForWeek(saved,week,schedule.timesPerWeek,availableDays);
}
function challengeWeeklyPeriodsMarkup(startDate,durationDays,target,overrides={}){
 const periods=buildWeeklyPeriods(startDate,durationDays,target,overrides).filter(period=>period.partial);
 if(!periods.length)return '<p class="challenge-weekly-note">Все недели полные — цель '+target+' раз в неделю.</p>';
 return '<div class="challenge-weekly-periods"><div class="challenge-weekly-periods-heading"><strong>Цель в неполные недели</strong><small>Выбери удобное количество выполнений. Любой день недели подходит.</small></div>'+periods.map((period,index)=>'<label class="challenge-weekly-period"><span><strong>'+(periods.length===1?'Единственная неполная неделя':index===0?'Первая неделя':index===periods.length-1?'Последняя неделя':'Неполная неделя')+'</strong><small>'+fmt(period.startDate,{day:"numeric",month:"short"})+' — '+fmt(period.endDate,{day:"numeric",month:"short"})+' · '+period.days+' дн.</small></span><select data-weekly-target="'+period.weekStart+'" aria-label="Цель на '+fmt(period.startDate,{day:"numeric",month:"short"})+' — '+fmt(period.endDate,{day:"numeric",month:"short"})+'">'+Array.from({length:target+1},(_,n)=>'<option value="'+n+'" '+(n===period.target?'selected':'')+'>'+n+(n===1?' раз':n>=2&&n<=4?' раза':' раз')+'</option>').join('')+'</select></label>').join('')+'</div>';
}
function syncChallengeWeeklyPeriods(el){
 const host=el.querySelector("#challenge-weekly-periods");if(!host)return;
 const type=el.querySelector("#challenge-schedule-type")?.value||"daily",link=el.querySelector("#challenge-link")?.value;
 const start=el.querySelector("#challenge-start")?.value,duration=Number(el.querySelector("#challenge-duration")?.value),target=Number(el.querySelector("#challenge-times")?.value||3);
 if(type!=="weekly"||link||!isValidDateKey(start)||!Number.isInteger(duration)||duration<1||duration>3650||!Number.isInteger(target)||target<1||target>7){host.innerHTML="";host.hidden=true;return}
 const previous={};
 host.querySelectorAll("[data-weekly-target]").forEach(input=>previous[input.dataset.weeklyTarget]=Number(input.value));
 host.innerHTML=challengeWeeklyPeriodsMarkup(start,duration,target,previous);host.hidden=false;
}
function challengeStats(ch){
 return calculateChallengeStats({startDate:ch.startDate,endDate:challengeEffectiveEndDate(ch),asOf:today(),scheduleForDate:date=>challengeScheduleForDate(ch,date),isPaused:date=>challengeIsPaused(ch,date),getEntry:date=>getChallengeEntry(ch,date),weeklyTargets:normaliseWeeklyTargets(ch.weeklyTargets)});
}
function challengeRangeStats(ch,rangeStart,rangeEnd){
 return calculateChallengeStats({startDate:ch.startDate,endDate:challengeEffectiveEndDate(ch),asOf:today(),rangeStart,rangeEnd,scheduleForDate:date=>challengeScheduleForDate(ch,date),isPaused:date=>challengeIsPaused(ch,date),getEntry:date=>getChallengeEntry(ch,date),weeklyTargets:normaliseWeeklyTargets(ch.weeklyTargets)});
}
function showChallengeMilestone(ch,previousPercentage){
 const current=challengeStats(ch).percentage??0,previous=Number.isFinite(previousPercentage)?previousPercentage:0;
 if(current<=previous)return;
 const milestones=[25,50,75,100],crossed=milestones.filter(value=>previous<value&&current>=value);
 if(!crossed.length)return;
 let seenByChallenge={};
 try{const raw=JSON.parse(localStorage.getItem(CHALLENGE_MILESTONE_KEY)||"{}");if(raw&&typeof raw==="object"&&!Array.isArray(raw))seenByChallenge=raw}catch{}
 const seen=Array.isArray(seenByChallenge[ch.id])?seenByChallenge[ch.id]:[];
 const fresh=crossed.filter(value=>!seen.includes(value));
 if(!fresh.length)return;
 seenByChallenge[ch.id]=[...new Set([...seen,...crossed])];
 try{localStorage.setItem(CHALLENGE_MILESTONE_KEY,JSON.stringify(seenByChallenge))}catch{}
 const milestone=Math.max(...fresh),copy=({25:["Отличное начало!","Пройдено 25% челленджа."],50:["Половина пути!","Ты выполнил половину плана."],75:["Финиш уже близко!","Осталась последняя четверть."],100:["Цель достигнута!","Полный план выполнен."]})[milestone];
 document.querySelector(".challenge-milestone-toast")?.remove();
 const toast=document.createElement("div");
 toast.className="challenge-milestone-toast";
 toast.setAttribute("role","status");toast.setAttribute("aria-live","polite");
 toast.innerHTML='<span class="challenge-milestone-mark" aria-hidden="true">✦</span><span><strong>'+copy[0]+'</strong><small>'+copy[1]+'</small></span><b>'+milestone+'%</b>';
 document.body.append(toast);
 requestAnimationFrame(()=>toast.classList.add("is-visible"));
 setTimeout(()=>{toast.classList.remove("is-visible");setTimeout(()=>toast.remove(),240)},2800);
}
function challengeColorValue(color){return({teal:"#38BFA5",blue:"#6FADEB",amber:"#E7B56D",violet:"#A88AE8",coral:"#EA887E"})[color]||"#38BFA5"}
function challengeDemoHidden(){try{return localStorage.getItem(CHALLENGE_DEMO_KEY)==="1"}catch{return false}}
function hideChallengeDemo(){try{localStorage.setItem(CHALLENGE_DEMO_KEY,"1")}catch{}}
function challengeDemoDotsMarkup(){return Array.from({length:39},(_,index)=>'<span class="challenge-demo-dot '+(index<36?"is-done":"is-pending")+'" aria-hidden="true"></span>').join("")}
function challengeDemoCard(){return '<section class="challenge-demo-card" style="--challenge-accent:#38BFA5"><div class="challenge-demo-top"><span class="challenge-demo-label">ПРИМЕР · НЕ ВЛИЯЕТ НА ТВОЮ СТАТИСТИКУ</span><span class="challenge-demo-icon">💪</span></div><h2>90 дней тренировок</h2><p>Три тренировки каждую неделю. Постепенно формируем устойчивую привычку.</p><div class="challenge-demo-stats"><div><strong>92%</strong><small>прогресс</small></div><div><strong>36 / 39</strong><small>тренировок</small></div><div><strong>3</strong><small>осталось</small></div></div><div class="challenge-demo-progress"><span></span></div><div class="challenge-demo-dots">'+challengeDemoDotsMarkup()+'</div><div class="challenge-demo-actions"><button type="button" class="primary" data-challenge-demo-open>Посмотреть пример</button><button type="button" class="secondary" data-challenge-demo-dismiss>Убрать пример</button></div></section>'}
function openChallengeDemoPreview(){
 const el=modal('<div class="challenge-demo-preview"><span class="challenge-demo-label">ДЕМОНСТРАЦИОННЫЙ ЧЕЛЛЕНДЖ</span><h2>90 дней тренировок</h2><p class="subtle">Пример того, как может выглядеть твоя цель после нескольких недель регулярной работы.</p><div class="challenge-demo-preview-hero"><span>💪</span><div><strong>36 из 39</strong><small>тренировок выполнено</small></div><b>92%</b></div><div class="challenge-demo-stats"><div><strong>90</strong><small>дней</small></div><div><strong>3</strong><small>раза в неделю</small></div><div><strong>13</strong><small>недель</small></div></div><h3>Прогресс по тренировкам</h3><div class="challenge-demo-dots">'+challengeDemoDotsMarkup()+'</div><p class="subtle">36 отметок выполнено, 3 ещё впереди. Это только пример: он не сохраняется в календаре и не участвует в твоей аналитике.</p><button class="primary full" type="button" data-demo-create-similar>Создать похожий челлендж</button><button class="secondary full" type="button" data-demo-close>Закрыть</button></div>');
 el.querySelector("[data-demo-create-similar]").onclick=()=>{el.remove();openChallengeEditor(null,{name:"Тренировки",icon:"💪",description:"Три тренировки в неделю. Главное — регулярность и постепенный прогресс.",durationDays:90,color:"teal",schedule:{type:"weekly",timesPerWeek:3}})};
 el.querySelector("[data-demo-close]").onclick=()=>el.remove();
}

function challengeCanQuickMark(ch,date=today()){
 if(!ch||["archived","completed","paused"].includes(ch.status)||date>today())return false;
 return challengeInRange(ch,date);
}

function challengeQuickStatusButtons(ch,date,compact=false){
 const entry=getChallengeEntry(ch,date),statuses=[{value:"done",icon:"✓",label:"Выполнено"},{value:"missed",icon:"×",label:"Не выполнено"},{value:"skipped",icon:"−",label:"Пропущено"}];
 return '<div class="challenge-status-actions '+(compact?"is-compact":"")+'" role="group" aria-label="Результат челленджа">'+statuses.map(item=>'<button type="button" class="challenge-status-action is-'+item.value+(entry.status===item.value?" is-selected":"")+'" data-challenge-quick="'+esc(ch.id)+'" data-challenge-quick-date="'+esc(date)+'" data-challenge-status="'+item.value+'" aria-label="'+item.label+': '+esc(ch.name)+'" aria-pressed="'+(entry.status===item.value)+'" title="'+item.label+'"><span aria-hidden="true">'+item.icon+'</span><span class="sr-only">'+item.label+'</span></button>').join("")+'</div>';
}
function challengeQuickActionMarkup(ch,date=today(),compact=false){
 if(!challengeCanQuickMark(ch,date))return"";
 return challengeQuickStatusButtons(ch,date,compact);
}
function dailyChallengeActionsMarkup(date){
 if(date>today()||db.challengeSettings?.showInPlanner===false)return"";
 const list=(db.challenges||[]).filter(ch=>challengeCanQuickMark(ch,date)).sort((a,b)=>(Number(a.sortOrder)||0)-(Number(b.sortOrder)||0));
 if(!list.length)return"";
 const completed=list.filter(ch=>getChallengeEntry(ch,date).status==="done").length;
 const heading=date===today()?"Челленджи сегодня":"Челленджи · "+fmt(date,{day:"numeric",month:"long"}),subheading=date===today()?"Выполнено сегодня":"Результаты за выбранную дату";
 return '<section class="panel challenge-quick-panel"><div class="challenge-quick-heading"><div><h2>'+heading+'</h2><p>'+subheading+'</p></div><strong class="challenge-quick-count">'+completed+' / '+list.length+'</strong></div><div class="challenge-quick-list">'+list.map(ch=>{
  const schedule=challengeScheduleForDate(ch,date),linked=ch.linkedHabitId?habitProfile(ch.linkedHabitId):null;
  return '<div class="challenge-quick-row"><button type="button" class="challenge-quick-open" data-challenge-open-from-day="'+esc(ch.id)+'" aria-label="Открыть челлендж '+esc(ch.name)+'"><span class="challenge-quick-icon">'+esc(ch.icon||"🎯")+'</span><span class="challenge-quick-copy"><strong>'+esc(ch.name)+'</strong><small>'+esc(linked?"Общий учёт с привычкой":habitScheduleText(schedule))+'</small></span></button>'+challengeQuickActionMarkup(ch,date)+'</div>';
 }).join("")+'</div></section>';
}
function bindChallengeQuickActions(){
 app.querySelectorAll("[data-challenge-quick]").forEach(button=>button.onclick=async event=>{
  event.preventDefault();event.stopPropagation();if(button.disabled)return;
  const ch=db.challenges?.find(item=>item.id===button.dataset.challengeQuick),date=button.dataset.challengeQuickDate||today(),selectedStatus=button.dataset.challengeStatus;
  if(!challengeCanQuickMark(ch,date)||!["done","missed","skipped"].includes(selectedStatus))return;
  const previousPercentage=challengeStats(ch).percentage??0,current=getChallengeEntry(ch,date),next=current.status===selectedStatus?"pending":selectedStatus;
  const group=button.closest(".challenge-status-actions");
  if(group)group.querySelectorAll("button").forEach(item=>item.disabled=true);
  const saved=await persistChallengeEntry(ch,date,next,current.note||"");
  if(saved){render();if(next==="done"){const latest=db.challenges?.find(item=>item.id===ch.id)||ch;showChallengeMilestone(latest,previousPercentage)}}else if(group)group.querySelectorAll("button").forEach(item=>item.disabled=false);
 });
 app.querySelectorAll("[data-challenge-open-from-day]").forEach(button=>button.onclick=()=>{
  selectedChallengeId=button.dataset.challengeOpenFromDay;challengeCalendarExpanded=false;screen="challenge";render();
 });
}
function challengeWeeklyHistoryMarkup(ch){
 const currentMonday=weekStart(today()),weeks=[];
 for(let offset=-4;offset<=0;offset++){
  const from=shift(currentMonday,offset*7),to=shift(from,6);
  if(to<ch.startDate||from>challengeEffectiveEndDate(ch))continue;
  const stats=challengeRangeStats(ch,from,to),percent=stats.total?Math.round(Math.min(stats.creditedDone,stats.total)/stats.total*100):0;
  weeks.push({from,to,stats,percent});
 }
 if(!weeks.length)return '<p class="subtle">Недельная динамика появится после начала челленджа.</p>';
 return '<div class="challenge-week-history">'+weeks.map(item=>'<div class="challenge-week-history-row"><div class="challenge-week-history-copy"><strong>'+(item.from===currentMonday?"Эта неделя":fmt(item.from,{day:"numeric",month:"short"}))+'</strong><small>'+item.stats.creditedDone+'/'+item.stats.total+' выполнено</small></div><div class="challenge-week-history-track"><i style="width:'+item.percent+'%"></i></div><b>'+item.percent+'%</b></div>').join("")+'</div>';
}
function challengeRulesMarkup(ch){
 const description=challengeDescription(ch);
 if(!description)return"";
 const isLong=description.length>135||description.split("\n").length>2;
 if(!isLong)return '<section class="challenge-rules challenge-rules-short"><strong>Правила челленджа</strong><p>'+esc(description)+'</p></section>';
 const preview=description.replace(/\s+/g," ").trim(),excerpt=preview.length>118?preview.slice(0,118).trimEnd()+"…":preview;
 return '<details class="challenge-rules"><summary><span><strong>Правила челленджа</strong><small>'+esc(excerpt)+'</small></span><b>Показать полностью⌄</b></summary><p>'+esc(description)+'</p></details>';
}


function challengeCard(ch){
 const stats=challengeStats(ch),end=challengeEffectiveEndDate(ch),state=challengeStateLabel(ch),progress=stats.percentage===null?0:stats.percentage,ratio=stats.total?stats.creditedDone+" из "+stats.total:"План не рассчитан";
 const schedule=challengeScheduleForDate(ch,today()>=ch.startDate?today():ch.startDate),quick=challengeQuickActionMarkup(ch,today(),true);
 return '<article class="challenge-card challenge-card-v2" data-challenge-sort-card="'+esc(ch.id)+'" style="--challenge-accent:'+challengeColorValue(ch.color)+'"><button class="challenge-card-main" data-challenge-open="'+esc(ch.id)+'"><span class="challenge-card-icon">'+esc(ch.icon||"🎯")+'</span><span class="challenge-card-copy"><strong>'+esc(ch.name)+'</strong><small>'+esc(state)+' · '+esc(habitScheduleText(schedule))+'</small><small>'+fmt(ch.startDate,{day:"numeric",month:"short"})+' — '+fmt(end,{day:"numeric",month:"short",year:"numeric"})+'</small></span><span class="challenge-card-progress"><strong>'+(stats.percentage===null?"—":stats.percentage+"%")+'</strong><small>'+esc(ratio)+'</small></span></button><div class="challenge-card-track"><i style="width:'+progress+'%"></i></div><div class="challenge-card-footer"><span>'+(stats.remaining===0?"Цель достигнута":"Осталось "+stats.remaining)+'</span><div class="challenge-card-actions">'+quick+'<button type="button" class="mini" data-challenge-menu="'+esc(ch.id)+'" aria-label="Действия с челленджем" title="Действия">⋯</button></div></div></article>';
}
function moveChallengeOrder(challengeId,direction){
 const active=db.challenges.filter(ch=>!["archived","completed"].includes(ch.status)&&!challengeIsExpired(ch)).sort((a,b)=>(Number(a.sortOrder)||0)-(Number(b.sortOrder)||0));
 const index=active.findIndex(ch=>ch.id===challengeId),target=index+direction;
 if(index<0||target<0||target>=active.length)return Promise.resolve(false);
 [active[index],active[target]]=[active[target],active[index]];
 const previous=active.map(ch=>({id:ch.id,sortOrder:ch.sortOrder}));
 active.forEach((ch,order)=>{ch.sortOrder=order});
 return save(true).then(()=>{renderChallenge();return true}).catch(error=>{
  previous.forEach(item=>{const ch=db.challenges.find(entry=>entry.id===item.id);if(ch)ch.sortOrder=item.sortOrder});
  console.error(error);alert("Не удалось сохранить порядок челленджей. Прежний порядок восстановлен.");renderChallenge();return false;
 });
}
function bindChallengeSorting(){
 const list=app.querySelector("#challenge-active-list");if(!list)return;
 let timer=null,dragged=null,startY=0,pointerId=null,startOrder=[];
 const clearTimer=()=>{if(timer!==null){clearTimeout(timer);timer=null}};
 const activate=card=>{
  dragged=card;startOrder=[...list.querySelectorAll("[data-challenge-sort-card]")].map(item=>item.dataset.challengeSortCard);dragged.classList.add("is-dragging");
  try{if(pointerId!==null)dragged.setPointerCapture(pointerId)}catch{}
 };
 const moveAt=y=>{
  if(!dragged)return;
  const cards=[...list.querySelectorAll("[data-challenge-sort-card]")].filter(card=>card!==dragged);
  const before=cards.find(card=>y<card.getBoundingClientRect().top+card.getBoundingClientRect().height/2);
  if(before)list.insertBefore(dragged,before);else list.appendChild(dragged);
 };
 const finish=async()=>{
  clearTimer();
  if(!dragged)return;
  const card=dragged,order=[...list.querySelectorAll("[data-challenge-sort-card]")].map(item=>item.dataset.challengeSortCard),changed=order.join("|")!==startOrder.join("|");
  dragged=null;card.classList.remove("is-dragging");startOrder=[];
  if(!changed)return;
  card.dataset.justDragged="1";setTimeout(()=>{delete card.dataset.justDragged},700);
  const previous=db.challenges.map(ch=>({id:ch.id,sortOrder:ch.sortOrder}));
  order.forEach((id,index)=>{const ch=db.challenges.find(item=>item.id===id);if(ch)ch.sortOrder=index});
  try{await save(true);renderChallenge()}
  catch(error){previous.forEach(item=>{const ch=db.challenges.find(entry=>entry.id===item.id);if(ch)ch.sortOrder=item.sortOrder});console.error(error);alert("Не удалось сохранить порядок. Прежний порядок восстановлен.");renderChallenge()}
 };
 const cancel=()=>{clearTimer();if(dragged)renderChallenge();dragged=null;startOrder=[]};
 list.addEventListener("pointerdown",event=>{
  if(event.pointerType==="touch")return;
  const card=event.target.closest("[data-challenge-sort-card]");
  if(!card||event.button!==0||event.target.closest(".challenge-card-actions,.challenge-status-actions"))return;
  startY=event.clientY;pointerId=event.pointerId;clearTimer();
  timer=setTimeout(()=>activate(card),430);
 });
 list.addEventListener("pointermove",event=>{
  if(event.pointerType==="touch")return;
  if(!dragged){if(timer!==null&&Math.abs(event.clientY-startY)>10)clearTimer();return}
  event.preventDefault();moveAt(event.clientY);
 });
 list.addEventListener("pointerup",event=>{if(event.pointerType!=="touch")void finish()});
 list.addEventListener("pointercancel",event=>{if(event.pointerType!=="touch")cancel()});
 list.addEventListener("touchstart",event=>{
  if(event.touches.length!==1)return;
  const card=event.target.closest("[data-challenge-sort-card]");
  if(!card||event.target.closest(".challenge-card-actions,.challenge-status-actions"))return;
  startY=event.touches[0].clientY;pointerId=null;clearTimer();
  timer=setTimeout(()=>activate(card),430);
 },{passive:true});
 list.addEventListener("touchmove",event=>{
  if(!dragged){if(timer!==null&&event.touches.length&&Math.abs(event.touches[0].clientY-startY)>10)clearTimer();return}
  if(event.cancelable)event.preventDefault();
  if(event.touches.length)moveAt(event.touches[0].clientY);
 },{passive:false});
 list.addEventListener("touchend",()=>{void finish()},{passive:true});
 list.addEventListener("touchcancel",cancel,{passive:true});
}

function renderChallenge(){
 ensureChallengeList();
 const active=db.challenges.filter(ch=>!["archived","completed"].includes(ch.status)&&!challengeIsExpired(ch)).sort((a,b)=>(Number(a.sortOrder)||0)-(Number(b.sortOrder)||0));
 const completed=db.challenges.filter(ch=>ch.status==="completed"||challengeIsExpired(ch));
 const archived=db.challenges.filter(ch=>ch.status==="archived");
 const hasReal=db.challenges.length>0,showDemo=!hasReal&&!challengeDemoHidden();
 const content=items=>items.length?items.map(challengeCard).join(""):'<p class="subtle">Пока нет завершённых челленджей.</p>';
 const emptyState='<section class="challenge-empty-state"><span class="challenge-empty-icon">✦</span><h2>Твоя следующая цель начинается здесь</h2><p>Выбери направление, задай срок и отмечай каждый шаг. Мы покажем, как меняется твой прогресс.</p><button class="primary" id="challenge-create-empty">＋ Создать первый челлендж</button></section>';
 app.innerHTML='<main class="shell challenge-hub">'+header("Челленджи")+
 '<section class="challenge-hub-hero"><div class="challenge-hub-kicker">ТВОИ ЦЕЛИ</div><h2>Ставь цели.<br>Двигайся вперёд.</h2><p>Превращай намерения в последовательные действия. Маленький прогресс каждый день складывается в большой результат.</p><button class="challenge-create-cta" id="challenge-create">＋ Новый челлендж</button><span class="challenge-hub-orbit orbit-one"></span><span class="challenge-hub-orbit orbit-two"></span></section>'+
 (showDemo?challengeDemoCard():active.length?'<section class="challenge-list-section"><div class="challenge-section-heading"><div><span class="challenge-section-kicker">ТВОИ ЦЕЛИ</span><h2>Активные челленджи</h2></div><span class="challenge-section-count">'+active.length+'</span></div><p class="challenge-sort-hint">Удерживай карточку, чтобы изменить порядок.</p><div class="challenge-active-list" id="challenge-active-list">'+content(active)+'</div></section>':!hasReal?emptyState:'<section class="challenge-empty-state compact"><span class="challenge-empty-icon">✦</span><h2>Время для новой цели</h2><p>Создай следующий челлендж и продолжай свой путь.</p><button class="primary" id="challenge-create-empty">＋ Создать челлендж</button></section>')+
 (completed.length?'<section class="challenge-list-section"><div class="challenge-section-heading"><div><span class="challenge-section-kicker">РЕЗУЛЬТАТЫ</span><h2>Завершённые</h2></div><span class="challenge-section-count">'+completed.length+'</span></div>'+content(completed)+'</section>':'')+
 (archived.length?'<section class="challenge-list-section"><details class="challenge-archive"><summary><span>Архив</span><span class="challenge-section-count">'+archived.length+'</span></summary>'+content(archived)+'</details></section>':'')+nav()+'</main>';
 bindChallengeQuickActions();bindChallengeSorting();
 app.querySelector("#challenge-create").onclick=()=>openChallengeEditor(null);
 app.querySelector("#challenge-create-empty")?.addEventListener("click",()=>openChallengeEditor(null));
 app.querySelector("[data-challenge-demo-open]")?.addEventListener("click",openChallengeDemoPreview);
 app.querySelector("[data-challenge-demo-dismiss]")?.addEventListener("click",()=>{hideChallengeDemo();renderChallenge()});
 app.querySelectorAll("[data-challenge-open]").forEach(button=>button.onclick=()=>{if(button.closest("[data-challenge-sort-card]")?.dataset.justDragged==="1")return;selectedChallengeId=button.dataset.challengeOpen;challengeCalendarExpanded=false;screen="challenge";render()});
 app.querySelectorAll("[data-challenge-edit]").forEach(button=>button.onclick=()=>openChallengeEditor(button.dataset.challengeEdit));
 app.querySelectorAll("[data-challenge-menu]").forEach(button=>button.onclick=()=>{
  const challenge=db.challenges.find(item=>item.id===button.dataset.challengeMenu);if(!challenge)return;
  const activeForOrder=db.challenges.filter(item=>!["archived","completed"].includes(item.status)&&!challengeIsExpired(item)).sort((a,b)=>(Number(a.sortOrder)||0)-(Number(b.sortOrder)||0)),position=activeForOrder.findIndex(item=>item.id===challenge.id);
  const menu=modal('<div class="challenge-menu-sheet"><span class="challenge-menu-kicker">УПРАВЛЕНИЕ ЦЕЛЬЮ</span><h2>'+esc(challenge.name)+'</h2>'+(position>=0?'<div class="challenge-menu-order"><button type="button" class="secondary full" data-challenge-menu-up '+(position===0?"disabled":"")+'>Переместить выше</button><button type="button" class="secondary full" data-challenge-menu-down '+(position===activeForOrder.length-1?"disabled":"")+'>Переместить ниже</button></div>':"")+'<button type="button" class="secondary full" data-challenge-menu-open>Открыть челлендж</button><button type="button" class="secondary full" data-challenge-menu-edit>Изменить</button><button type="button" class="secondary full" data-challenge-menu-history>История и календарь</button><button type="button" class="danger-action full" data-challenge-menu-delete>Удалить челлендж</button><button type="button" class="secondary full" data-challenge-menu-close>Отмена</button></div>');
  menu.querySelector("[data-challenge-menu-up]")?.addEventListener("click",()=>{menu.remove();void moveChallengeOrder(challenge.id,-1)});
  menu.querySelector("[data-challenge-menu-down]")?.addEventListener("click",()=>{menu.remove();void moveChallengeOrder(challenge.id,1)});
  menu.querySelector("[data-challenge-menu-open]").onclick=()=>{menu.remove();selectedChallengeId=challenge.id;challengeCalendarExpanded=false;screen="challenge";render()};
  menu.querySelector("[data-challenge-menu-edit]").onclick=()=>{menu.remove();openChallengeEditor(challenge.id)};
  menu.querySelector("[data-challenge-menu-history]").onclick=()=>{menu.remove();selectedChallengeId=challenge.id;challengeCalendarExpanded=true;screen="challenge";render()};
  menu.querySelector("[data-challenge-menu-delete]").onclick=()=>{menu.remove();openChallengeDeleteConfirmation(challenge)};
  menu.querySelector("[data-challenge-menu-close]").onclick=()=>menu.remove();
 });
 bindNav();
}
function openChallengeEditor(id,seed={}){
 const existing=id?db.challenges.find(item=>item.id===id):null;
 if(id&&!existing)return;
 const ch=existing?JSON.parse(JSON.stringify(existing)):null,initial=isRecord(seed)?seed:{};
 const linkedHabitAtOpen=ch?.linkedHabitId?habitProfile(ch.linkedHabitId):null;
 const editorStartDate=ch?.startDate||initial.startDate||today();
 const schedule=normaliseSchedule(linkedHabitAtOpen?habitScheduleForDate(linkedHabitAtOpen,editorStartDate):ch?.schedule||initial.schedule),availableHabits=(db.habits||[]).filter(h=>(h.active!==false&&h.status!=="archived")||h.id===ch?.linkedHabitId);
 const weekdayNames=[{id:1,name:"Пн"},{id:2,name:"Вт"},{id:3,name:"Ср"},{id:4,name:"Чт"},{id:5,name:"Пт"},{id:6,name:"Сб"},{id:7,name:"Вс"}];
 const weekdayMarkup=weekdayNames.map(day=>'<label class="weekday-option"><input type="checkbox" data-challenge-weekday value="'+day.id+'" '+(schedule.weekdays.includes(day.id)?"checked":"")+'><span>'+day.name+'</span></label>').join("");
 const habitOptions=availableHabits.map(habit=>'<option value="'+esc(habit.id)+'" '+((ch?.linkedHabitId||initial.linkedHabitId)===habit.id?"selected":"")+'>'+"Общий учёт · "+esc(habit.icon+" "+habit.name)+'</option>').join("");
 const icons=["🎯","💪","🏃","🏋️","🚴","🧘","📚","📖","✍️","🧠","📵","🌙","🥗","🤲","💧","🛌","💻","☀️","⭐","✨","🎨","🧭","🧹","🌱"];
 const presets=[
  {id:"workouts",name:"Тренировки",icon:"💪",description:"Три тренировки в неделю. Главное — регулярность и постепенный прогресс.",type:"weekly",times:3,duration:90},
  {id:"reading",name:"Ежедневное чтение",icon:"📖",description:"Читать каждый день хотя бы 20 минут.",type:"daily",duration:30},
  {id:"focus",name:"Без развлекательного контента",icon:"📵",description:"Каждый день осознанно ограничивать развлекательный контент.",type:"daily",duration:30},
  {id:"sleep",name:"Режим сна",icon:"🌙",description:"Соблюдать выбранное время сна каждый день.",type:"daily",duration:30},
  {id:"nutrition",name:"Питание",icon:"🥗",description:"Следовать своему плану питания каждый день.",type:"daily",duration:30},
  {id:"prayer",name:"Регулярные молитвы",icon:"🤲",description:"Соблюдать свой план молитв каждый день.",type:"daily",duration:30}
 ];
 const selectedIcon=ch?.icon||initial.icon||"🎯",selectedColor=ch?.color||initial.color||"teal",startValue=ch?.startDate||initial.startDate||today(),durationValue=ch?.durationDays||initial.durationDays||30;
 const iconMarkup=icons.map(icon=>'<button type="button" class="challenge-icon-option '+(icon===selectedIcon?"is-selected":"")+'" data-challenge-icon="'+icon+'" aria-label="Значок '+icon+'" aria-pressed="'+(icon===selectedIcon)+'">'+icon+'</button>').join("");
 const colors=[["teal","Бирюзовый"],["blue","Голубой"],["amber","Янтарный"],["violet","Фиолетовый"],["coral","Коралловый"]];
 const colorMarkup=colors.map(([value,label])=>'<button type="button" class="challenge-color-option '+(value===selectedColor?"is-selected":"")+'" data-challenge-color="'+value+'" aria-label="'+label+'" aria-pressed="'+(value===selectedColor)+'" style="--swatch:'+challengeColorValue(value)+'"><span></span></button>').join("");
 const presetMarkup=!ch?'<details class="challenge-presets"><summary><span class="challenge-presets-mark">✦</span><span><strong>Начать с готового примера</strong><small>Заполним основные параметры за тебя</small></span><span class="challenge-presets-chevron">⌄</span></summary><div class="challenge-preset-list">'+presets.map(item=>'<button type="button" class="challenge-preset" data-challenge-preset="'+item.id+'"><span>'+item.icon+'</span><span>'+item.name+'</span><b>›</b></button>').join("")+'</div></details>':"";
 const durationPresets=[7,30,60,90].map(value=>'<button type="button" class="challenge-duration-preset '+(Number(durationValue)===value?"is-selected":"")+'" data-duration-preset="'+value+'">'+value+' дней</button>').join("");
 const html='<div class="challenge-editor-heading"><span class="challenge-editor-kicker">СОЗДАНИЕ ЧЕЛЛЕНДЖА</span><h2>'+(ch?"Настроить челлендж":"Создай свою цель")+'</h2><p>Простой план. Понятный срок. Видимый прогресс.</p></div>'+
 '<div class="challenge-editor-preview" id="challenge-editor-preview" style="--challenge-accent:'+challengeColorValue(selectedColor)+'"><div class="challenge-editor-preview-top"><span>ТВОЯ НОВАЯ ЦЕЛЬ</span><span class="challenge-editor-preview-icon" id="challenge-preview-icon">'+esc(selectedIcon)+'</span></div><strong id="challenge-preview-name">'+esc(ch?.name||initial.name||"Название челленджа")+'</strong><p id="challenge-preview-description">'+esc(ch?.description||initial.description||"Каждый маленький шаг приближает к результату.")+'</p><div class="challenge-editor-preview-bottom"><span id="challenge-preview-duration">'+durationValue+' дней</span><span id="challenge-preview-frequency">'+esc(habitScheduleText(schedule))+'</span></div></div>'+
 '<div class="challenge-editor-block"><div class="challenge-field-head"><label for="challenge-name">Название</label><button type="button" class="challenge-icon-picker" id="challenge-icon-open"><span id="challenge-icon-current">'+esc(selectedIcon)+'</span><small>Значок</small><b>⌄</b></button></div><input id="challenge-name" maxlength="80" value="'+esc(ch?.name||initial.name||"")+'" placeholder="Например, 90 дней тренировок"><input id="challenge-icon" type="hidden" value="'+esc(selectedIcon)+'"><div class="challenge-icon-grid" id="challenge-icon-grid" hidden>'+iconMarkup+'</div></div>'+
 '<div class="challenge-editor-block"><label for="challenge-description">Правила и описание <span>необязательно</span></label><textarea id="challenge-description" rows="2" maxlength="1200" placeholder="Что именно считаем выполнением?">'+esc(ch?.description||initial.description||"")+'</textarea></div>'+
 presetMarkup+
 '<div class="challenge-editor-grid"><div class="challenge-editor-block"><label for="challenge-duration">Продолжительность</label><div class="challenge-duration-field"><input id="challenge-duration" type="number" min="1" max="3650" step="1" value="'+durationValue+'"><span>дней</span></div><div class="challenge-duration-presets">'+durationPresets+'</div></div><div class="challenge-editor-block"><label for="challenge-start">Дата начала</label><input id="challenge-start" type="date" value="'+esc(startValue)+'"></div></div>'+
 '<div class="challenge-editor-block"><label>Частота выполнения</label><select id="challenge-schedule-type" class="visually-hidden" aria-hidden="true"><option value="daily" '+(schedule.type==="daily"?"selected":"")+'>Каждый день</option><option value="weekdays" '+(schedule.type==="weekdays"?"selected":"")+'>Выбранные дни недели</option><option value="weekly" '+(schedule.type==="weekly"?"selected":"")+'>Несколько раз в неделю</option></select><div class="challenge-frequency-options" role="group" aria-label="Частота">'+[{value:"daily",label:"Каждый день"},{value:"weekdays",label:"По дням"},{value:"weekly",label:"Раз в неделю"}].map(item=>'<button type="button" class="challenge-frequency-option '+(schedule.type===item.value?"is-selected":"")+'" data-schedule-pick="'+item.value+'" aria-pressed="'+(schedule.type===item.value)+'">'+item.label+'</button>').join("")+'</div><div id="challenge-schedule-fields" '+(ch?.linkedHabitId?"hidden":"")+'><div class="challenge-weekdays-wrap" id="challenge-weekdays-field" '+(schedule.type==="weekdays"?"":"hidden")+'><label>Выбери дни недели</label><div class="weekday-options">'+weekdayMarkup+'</div></div><div class="challenge-weekly-target" id="challenge-times-field" '+(schedule.type==="weekly"?"":"hidden")+'><label for="challenge-times">Цель в неделю</label><div><input id="challenge-times" type="number" min="1" max="7" step="1" value="'+(schedule.timesPerWeek||3)+'"><span>раза</span></div></div></div></div><div id="challenge-weekly-periods" '+(schedule.type==="weekly"&&!ch?.linkedHabitId?"":"hidden")+'>'+challengeWeeklyPeriodsMarkup(startValue,durationValue,schedule.timesPerWeek||3,ch?.weeklyTargets||{})+'</div>'+
 '<div class="challenge-editor-block"><label>Цветовая тема</label><div class="challenge-color-options" role="group" aria-label="Цветовая тема">'+colorMarkup+'</div><p class="challenge-color-hint">Цвет выделяет карточку, прогресс и выполненные дни календаря. Статусы ошибок остаются красными.</p><select id="challenge-color" class="visually-hidden" aria-hidden="true">'+colors.map(([value,label])=>'<option value="'+value+'" '+(value===selectedColor?"selected":"")+'>'+label+'</option>').join("")+'</select></div>'+
 '<div class="challenge-advanced challenge-link-settings"><div class="challenge-link-heading"><strong>Где учитывать выполнение?</strong><small>Необязательно</small></div><label for="challenge-link">Режим учёта</label><select id="challenge-link"><option value="">Отдельный учёт — только в челлендже</option>'+habitOptions+'</select><p class="subtle" id="challenge-link-help">'+(ch?.linkedHabitId?'Отметки из челленджа и привычки «'+esc(linkedHabitAtOpen?.name||"выбранной привычки")+'» общие. Расписание берётся из привычки.':'Челлендж хранит свои отметки, календарь и расписание. Привычки остаются независимыми.')+'</p></div>'+
 '<p class="form-error" id="challenge-editor-error" role="alert" hidden></p><button class="primary challenge-editor-save" id="challenge-editor-save">'+(ch?"Сохранить изменения":"Создать челлендж")+'</button><button class="secondary" data-challenge-editor-close>Отмена</button>';
 const el=modal(html),type=el.querySelector("#challenge-schedule-type"),scheduleFields=el.querySelector("#challenge-schedule-fields"),weekdaysField=el.querySelector("#challenge-weekdays-field"),timesField=el.querySelector("#challenge-times-field"),link=el.querySelector("#challenge-link"),error=el.querySelector("#challenge-editor-error"),saveButton=el.querySelector("#challenge-editor-save"),iconInput=el.querySelector("#challenge-icon"),colorInput=el.querySelector("#challenge-color"),durationInput=el.querySelector("#challenge-duration");
 const syncSchedule=()=>{
  if(!type)return;
  weekdaysField.hidden=type.value!=="weekdays";timesField.hidden=type.value!=="weekly";
  el.querySelectorAll("[data-schedule-pick]").forEach(button=>{const selected=button.dataset.schedulePick===type.value;button.classList.toggle("is-selected",selected);button.setAttribute("aria-pressed",String(selected))});
  const label=el.querySelector("#challenge-preview-frequency"),selectedHabit=link.value?habitProfile(link.value):null;
  const previewSchedule=selectedHabit?habitScheduleForDate(selectedHabit,el.querySelector("#challenge-start").value):normaliseSchedule({type:type.value,weekdays:Array.from(el.querySelectorAll("[data-challenge-weekday]:checked")).map(input=>Number(input.value)),timesPerWeek:Number(el.querySelector("#challenge-times")?.value||3)});
  if(label)label.textContent=habitScheduleText(previewSchedule);
  syncChallengeWeeklyPeriods(el);
 };
 const syncPreview=()=>{
  const name=el.querySelector("#challenge-name").value.trim(),description=el.querySelector("#challenge-description").value.trim(),icon=iconInput.value||"🎯",color=colorInput.value;
  el.querySelector("#challenge-preview-name").textContent=name||"Название челленджа";
  el.querySelector("#challenge-preview-description").textContent=description||"Каждый маленький шаг приближает к результату.";
  el.querySelector("#challenge-preview-icon").textContent=icon;el.querySelector("#challenge-icon-current").textContent=icon;
  el.querySelector("#challenge-preview-duration").textContent=(durationInput.value||"30")+" дней";
  el.querySelector("#challenge-editor-preview").style.setProperty("--challenge-accent",challengeColorValue(color));
 };
 type?.addEventListener("change",syncSchedule);link.onchange=()=>{
  scheduleFields.hidden=!!link.value;
  const selectedHabit=link.value?habitProfile(link.value):null,help=el.querySelector("#challenge-link-help");
  if(help)help.textContent=selectedHabit
   ?"Отметки из челленджа и привычки «"+selectedHabit.name+"» будут общими. Расписание берётся из привычки."
   :"У челленджа будут собственные отметки, календарь и расписание. Привычки не изменяются.";
  syncSchedule();
 };
 el.querySelector("#challenge-icon-open").onclick=()=>{const grid=el.querySelector("#challenge-icon-grid");grid.hidden=!grid.hidden};
 el.querySelectorAll("[data-challenge-icon]").forEach(button=>button.onclick=()=>{
  iconInput.value=button.dataset.challengeIcon;el.querySelectorAll("[data-challenge-icon]").forEach(item=>item.classList.toggle("is-selected",item===button));el.querySelector("#challenge-icon-grid").hidden=true;syncPreview();
 });
 el.querySelectorAll("[data-challenge-color]").forEach(button=>button.onclick=()=>{
  colorInput.value=button.dataset.challengeColor;el.querySelectorAll("[data-challenge-color]").forEach(item=>{const selected=item===button;item.classList.toggle("is-selected",selected);item.setAttribute("aria-pressed",String(selected))});syncPreview();
 });
 el.querySelectorAll("[data-schedule-pick]").forEach(button=>button.onclick=()=>{type.value=button.dataset.schedulePick;syncSchedule()});
 el.querySelectorAll("[data-duration-preset]").forEach(button=>button.onclick=()=>{durationInput.value=button.dataset.durationPreset;el.querySelectorAll("[data-duration-preset]").forEach(item=>item.classList.toggle("is-selected",item===button));syncPreview()});
 el.querySelectorAll("[data-challenge-preset]").forEach(button=>button.onclick=()=>{
  const preset=presets.find(item=>item.id===button.dataset.challengePreset);if(!preset)return;
  el.querySelector("#challenge-name").value=preset.name;iconInput.value=preset.icon;el.querySelector("#challenge-description").value=preset.description;durationInput.value=String(preset.duration||30);
  link.value="";link.dispatchEvent(new Event("change"));scheduleFields.hidden=false;type.value=preset.type;
  el.querySelectorAll("[data-challenge-weekday]").forEach(input=>input.checked=false);
  el.querySelector("#challenge-times").value=String(preset.times||3);
  el.querySelectorAll("[data-challenge-icon]").forEach(item=>item.classList.toggle("is-selected",item.dataset.challengeIcon===preset.icon));
  el.querySelector("#challenge-icon-grid").hidden=true;
  el.querySelectorAll("[data-duration-preset]").forEach(item=>item.classList.toggle("is-selected",Number(item.dataset.durationPreset)===Number(preset.duration||30)));
  syncSchedule();syncPreview();button.closest("details").open=false;
 });
 ["#challenge-name","#challenge-description","#challenge-duration"].forEach(selector=>el.querySelector(selector).addEventListener("input",syncPreview));
 el.querySelector("#challenge-start").addEventListener("change",()=>{syncSchedule();syncPreview()});
 durationInput.addEventListener("input",()=>syncChallengeWeeklyPeriods(el));
 el.querySelectorAll("[data-challenge-weekday]").forEach(input=>input.addEventListener("change",syncSchedule));
 el.querySelector("#challenge-times")?.addEventListener("input",syncSchedule);
 el.querySelector("[data-challenge-editor-close]").onclick=()=>el.remove();
 syncSchedule();syncPreview();
 saveButton.onclick=async()=>{
  const name=el.querySelector("#challenge-name").value.trim(),startDate=el.querySelector("#challenge-start").value,durationDays=Number(durationInput.value),linkedHabitId=link.value||null;
  if(!name){error.textContent="Введи название челленджа.";error.hidden=false;el.querySelector("#challenge-name").focus();return}
  if(!isValidDateKey(startDate)){error.textContent="Укажи корректную дату начала.";error.hidden=false;return}
  if(ch&&startDate!==ch.startDate&&ch.linkedHabitId){
   const message=linkedHabitId===ch.linkedHabitId
    ?"Челлендж связан с привычкой. Её общие отметки в периоде челленджа переместятся на новые даты. История не будет удалена. Продолжить?"
    :"Связь с прежней привычкой изменится. Её история останется на исходных датах, а отметки челленджа будут перенесены на новую дату начала. Продолжить?";
   if(!confirm(message))return;
  }
  if(!Number.isInteger(durationDays)||durationDays<1||durationDays>3650){error.textContent="Продолжительность должна быть от 1 до 3650 дней.";error.hidden=false;return}
  const selectedHabit=linkedHabitId?habitProfile(linkedHabitId):null;
  if(linkedHabitId&&!selectedHabit){error.textContent="Выбранная привычка больше не найдена.";error.hidden=false;return}
  if(selectedHabit&&startDate<selectedHabit.startDate){error.textContent="Дата начала челленджа не может быть раньше начала выбранной привычки.";error.hidden=false;return}
  let nextSchedule;
  if(selectedHabit)nextSchedule=habitScheduleForDate(selectedHabit,startDate);
  else{
   const scheduleType=type?.value||"daily",days=Array.from(el.querySelectorAll("[data-challenge-weekday]:checked")).map(input=>Number(input.value)),times=Number(el.querySelector("#challenge-times")?.value||3);
   if(scheduleType==="weekdays"&&!days.length){error.textContent="Выбери хотя бы один день недели.";error.hidden=false;return}
   if(scheduleType==="weekly"&&(!Number.isInteger(times)||times<1||times>7)){error.textContent="Укажи цель от 1 до 7 раз в неделю.";error.hidden=false;return}
   nextSchedule=normaliseSchedule({type:scheduleType,weekdays:days,timesPerWeek:times});
  }
  const weeklyTargets=ch?normaliseWeeklyTargets(ch.weeklyTargets):{};
  const scheduleEffectiveDate=startDate>today()?startDate:today(),effectiveTargetWeek=weekStart(scheduleEffectiveDate);
  const scheduleChangedForTargets=!!ch&&JSON.stringify(scheduleForEntity(ch,scheduleEffectiveDate))!==JSON.stringify(nextSchedule),targetPlanChangedForTargets=!!ch&&(scheduleChangedForTargets||startDate!==ch.startDate||durationDays!==ch.durationDays);
  if(nextSchedule.type==="weekly"){
   const periods=buildWeeklyPeriods(startDate,durationDays,nextSchedule.timesPerWeek,weeklyTargets);
   const selectedPartial=new Map([...el.querySelectorAll("[data-weekly-target]")].map(input=>[input.dataset.weeklyTarget,Number(input.value)]));
   for(const period of periods){
    if(!Object.prototype.hasOwnProperty.call(weeklyTargets,period.weekStart)||targetPlanChangedForTargets&&period.weekStart>=effectiveTargetWeek)weeklyTargets[period.weekStart]=period.target;
    if(period.partial&&selectedPartial.has(period.weekStart)&&(period.weekStart>=effectiveTargetWeek||!Object.prototype.hasOwnProperty.call(ch?.weeklyTargets||{},period.weekStart)))weeklyTargets[period.weekStart]=Math.min(nextSchedule.timesPerWeek,Math.max(0,selectedPartial.get(period.weekStart)));
   }
  }
  const timestamp=new Date().toISOString(),icon=iconInput.value.trim()||"🎯",description=el.querySelector("#challenge-description").value.trim(),color=colorInput.value;
  const snapshot=JSON.parse(JSON.stringify(db.challenges||[])),habitEntriesSnapshot=JSON.parse(JSON.stringify(db.habitEntries||{})),dayChecksSnapshot=Object.fromEntries(Object.entries(db.days||{}).map(([date,day])=>[date,day?.habitChecks?JSON.parse(JSON.stringify(day.habitChecks)):null]));
  if(ch){
   const index=db.challenges.findIndex(item=>item.id===ch.id),current=db.challenges[index];
   if(!current){error.textContent="Челлендж больше не найден.";error.hidden=false;return}
   const oldSchedule=scheduleForEntity(current,today()),oldStart=current.startDate,oldLinkedHabitId=current.linkedHabitId||null,oldEnd=challengeEffectiveEndDate(current),scheduleChanged=!linkedHabitId&&JSON.stringify(oldSchedule)!==JSON.stringify(nextSchedule),startChanged=startDate!==oldStart,linkChanged=linkedHabitId!==oldLinkedHabitId;
   if(linkChanged&&startChanged){
    const records={...challengeRecords(current)};
    if(oldLinkedHabitId){
     for(let date=oldStart;date<=oldEnd;date=shift(date,1)){
      const entry=getHabitEntry(date,oldLinkedHabitId);
      if(entry.status!=="pending"||String(entry.note||"").trim())records[date]={status:entry.status||"pending",note:entry.note||"",updatedAt:entry.updatedAt||timestamp};
     }
    }
    // Move the challenge's own timeline first, without mutating either habit journal.
    const shifted={
     records,
     pausePeriods:current.pausePeriods||[],
     scheduleHistory:normaliseScheduleHistory(current.scheduleHistory,oldStart,current.schedule),
     completedAt:current.completedAt
    };
    if(linkedHabitId){
     const conflicts=[];
     for(const [date,entry] of Object.entries(shifted.records)){
      if(!entry?.status||entry.status==="pending"&&!String(entry.note||"").trim())continue;
      const existing=getHabitEntry(date,linkedHabitId),hasExisting=existing.status!=="pending"||String(existing.note||"").trim();
      if(hasExisting&&(existing.status!==entry.status||String(existing.note||"")!==String(entry.note||"")))conflicts.push(date);
     }
     if(conflicts.length){error.textContent="На выбранных датах новой привычки уже есть другие отметки ("+conflicts.slice(0,3).join(", ")+"). Сначала разреши эти совпадения.";error.hidden=false;return}
     for(const [date,entry] of Object.entries(shifted.records)){
      if(entry?.status&& (entry.status!=="pending"||String(entry.note||"").trim()))setHabitEntry(date,linkedHabitId,entry.status,entry.note||"");
     }
    }
    current.records=shifted.records;current.pausePeriods=shifted.pausePeriods;
    current.scheduleHistory=shifted.scheduleHistory;current.completedAt=shifted.completedAt;
    current.startDate=startDate;current.linkedHabitId=linkedHabitId;
   }else{
    if(linkChanged){
     const records={...challengeRecords(current)};
     if(oldLinkedHabitId){
      for(let date=oldStart;date<=oldEnd;date=shift(date,1)){
       const entry=getHabitEntry(date,oldLinkedHabitId);
       if(entry.status!=="pending"||String(entry.note||"").trim())records[date]={status:entry.status||"pending",note:entry.note||"",updatedAt:entry.updatedAt||timestamp};
      }
     }
     if(linkedHabitId){
      const conflicts=[];
      for(const [date,entry] of Object.entries(records)){
       if(!entry?.status||(entry.status==="pending"&&!String(entry.note||"").trim()))continue;
       const existing=getHabitEntry(date,linkedHabitId),hasExisting=existing.status!=="pending"||String(existing.note||"").trim();
       if(hasExisting&&(existing.status!==entry.status||String(existing.note||"")!==String(entry.note||"")))conflicts.push(date);
      }
      if(conflicts.length){error.textContent="У выбранной привычки уже есть другие отметки ("+conflicts.slice(0,3).join(", ")+"). Сначала разреши эти совпадения.";error.hidden=false;return}
      for(const [date,entry] of Object.entries(records)){
       if(entry?.status&&(entry.status!=="pending"||String(entry.note||"").trim()))setHabitEntry(date,linkedHabitId,entry.status,entry.note||"");
      }
     }
     current.records=records;
    }
    current.linkedHabitId=linkedHabitId;
    if(startChanged){current.startDate=startDate;}
   }
   let history=normaliseScheduleHistory(current.scheduleHistory,current.startDate,current.schedule);
   if(scheduleChanged)history=updateScheduleHistory({...current,startDate},nextSchedule,startDate>today()?startDate:today());
   Object.assign(current,{name,icon,description,color,startDate,durationDays,schedule:nextSchedule,scheduleHistory:history,weeklyTargets,linkedHabitId,updatedAt:timestamp});
   if(current.status==="scheduled"&&current.startDate<=today())current.status="active";
  }else{
   const next={id:crypto.randomUUID(),name,title:name,icon,description,color,startDate,durationDays,schedule:nextSchedule,scheduleHistory:[{fromDate:startDate,schedule:nextSchedule}],linkedHabitId,status:startDate>today()?"scheduled":"active",records:{},weeklyTargets,sortOrder:Math.max(-1,...(db.challenges||[]).map(item=>Number(item.sortOrder)||0))+1,pausePeriods:[],createdAt:timestamp,updatedAt:timestamp,archivedAt:null};
   db.challenges.push(next);selectedChallengeId=next.id;
  }
  saveButton.disabled=true;saveButton.textContent="Сохранение…";
  try{
   await save(true);
   if(!ch)hideChallengeDemo();
   el.remove();challengeCalendarExpanded=false;renderChallenge();
  }catch(saveError){
   db.challenges=snapshot;db.habitEntries=habitEntriesSnapshot;for(const [date,checks] of Object.entries(dayChecksSnapshot)){const day=db.days?.[date];if(!day)continue;if(checks===null)delete day.habitChecks;else day.habitChecks=checks}if(!ch)selectedChallengeId=null;
   error.textContent="Не удалось сохранить челлендж. Изменения отменены.";error.hidden=false;
   saveButton.disabled=false;saveButton.textContent=ch?"Сохранить изменения":"Создать челлендж";
   console.error(saveError);
  }
 };
}

function openChallengeDay(ch,date){
 if(!challengeInRange(ch,date)||date>today())return;
 const initial=getChallengeEntry(ch,date),day=challengeDayNumber(ch,date),sharedHabit=ch.linkedHabitId?habitProfile(ch.linkedHabitId):null;
 const choices=[{value:"done",icon:"✓",label:"Выполнено",hint:"Сегодня сделал шаг к цели"},{value:"missed",icon:"×",label:"Не выполнено",hint:"Не получилось выполнить"},{value:"skipped",icon:"–",label:"Пропущено",hint:"Осознанно пропускаю день"}];
 const el=modal('<div class="challenge-modal-kicker">ДЕНЬ '+day+'</div><h2>'+fmt(date,{weekday:"long",day:"numeric",month:"long",year:"numeric"})+'</h2>'+challengeRulesMarkup(ch)+(sharedHabit?'<p class="subtle">Отметка общая с привычкой «'+esc(sharedHabit.name)+'».</p>':'')+'<div class="challenge-result-heading">Как прошёл этот день?</div><div class="challenge-result-options">'+choices.map(choice=>'<button type="button" class="challenge-result-choice is-'+choice.value+(initial.status===choice.value?" is-selected":"")+'" data-challenge-result="'+choice.value+'" aria-pressed="'+(initial.status===choice.value)+'"><span class="challenge-result-icon">'+choice.icon+'</span><span><strong>'+choice.label+'</strong><small>'+choice.hint+'</small></span><i aria-hidden="true">'+(initial.status===choice.value?"✓":"")+'</i></button>').join("")+'</div><input type="hidden" id="challenge-day-status" value="'+(initial.status==="pending"?"":initial.status)+'"><div class="field challenge-note-field"><label for="challenge-day-note">Заметка <span>необязательно</span></label><textarea id="challenge-day-note" rows="2" maxlength="1200" placeholder="Что помогло или помешало?">'+esc(initial.note||"")+'</textarea></div><p class="form-error" id="challenge-day-error" role="alert" hidden></p><button class="primary" id="challenge-day-save" disabled>Сначала выбери результат</button><button class="secondary" data-challenge-day-close>Закрыть без изменений</button>');
 const button=el.querySelector("#challenge-day-save"),error=el.querySelector("#challenge-day-error"),statusField=el.querySelector("#challenge-day-status");
 el.querySelectorAll("[data-challenge-result]").forEach(choice=>choice.onclick=()=>{
  statusField.value=choice.dataset.challengeResult;
  el.querySelectorAll("[data-challenge-result]").forEach(item=>{const selected=item===choice;item.classList.toggle("is-selected",selected);item.setAttribute("aria-pressed",String(selected));item.querySelector("i").textContent=selected?"✓":""});
  button.disabled=false;button.textContent="Сохранить результат";
 });
 if(initial.status!=="pending"){button.disabled=false;button.textContent="Сохранить изменения"}
 el.querySelector("[data-challenge-day-close]").onclick=()=>el.remove();
 button.onclick=async()=>{
  if(!statusField.value)return;
  const status=statusField.value,note=el.querySelector("#challenge-day-note").value.trim(),previousPercentage=challengeStats(ch).percentage??0;
  button.disabled=true;button.textContent="Сохраняем…";
  const ok=await persistChallengeEntry(ch,date,status,note);
  if(ok){el.remove();renderChallengeDetail(ch);const tile=app.querySelector('[data-challenge-day="'+date+'"]');if(tile&&status==="done"){tile.classList.remove("celebrate");void tile.offsetWidth;tile.classList.add("celebrate");showChallengeMilestone(ch,previousPercentage)}}
  else{error.textContent="Не удалось сохранить запись. Данные не изменены. Проверь хранилище и повтори попытку.";error.hidden=false;button.disabled=false;button.textContent="Повторить сохранение"}
 };
}

function challengeTile(ch,date){
 const entry=getChallengeEntry(ch,date),paused=challengeIsPaused(ch,date),scheduled=challengeInRange(ch,date),future=date>today(),current=date===today();
 const status=paused?"paused":scheduled?entry.status:"rest",futureScheduled=future&&scheduled;
 const classes=status==="done"?"is-passed":status==="missed"?"is-violation":status==="skipped"?"is-skipped":status==="paused"?"is-paused":status==="rest"?"is-rest":"is-pending";
 const disabled=future||paused||!scheduled||ch.status==="archived";
 const mark=status==="done"?"✓":status==="missed"?"×":status==="skipped"?"−":status==="paused"?"Ⅱ":"";
 const statusText=status==="paused"?"на паузе":status==="rest"?"вне расписания":challengeStatusLabel(status);
 const label=fmt(date,{weekday:"long",day:"numeric",month:"long"})+": "+statusText;
 return '<button class="challenge-tile '+classes+(current?" is-current":"")+(futureScheduled?" is-future":"")+'" data-challenge-day="'+date+'" aria-label="'+esc(label)+'" '+(disabled?"disabled":"")+'><span class="challenge-tile-number">'+fromKey(date).getDate()+'</span><span class="challenge-tile-mark">'+mark+'</span></button>';
}

async function persistChallengeMutation(ch,mutate,message){
 const before=JSON.parse(JSON.stringify(db.challenges||[]));
 try{mutate();await save(true);return true}
 catch(error){db.challenges=before;console.error(error);alert(message||"Не удалось сохранить изменения челленджа. Изменения отменены.");return false}
}
function challengeCalendarMarkup(ch,expanded){
 const end=challengeEffectiveEndDate(ch),to=expanded?end:(end<shift(ch.startDate,29)?end:shift(ch.startDate,29)),months=[],weekdays=["Пн","Вт","Ср","Чт","Пт","Сб","Вс"];
 for(let month=monthKey(ch.startDate);month<=monthKey(to);){
  const [year,monthNumber]=month.split("-").map(Number),first=dateKey(new Date(year,monthNumber-1,1,12)),last=dateKey(new Date(year,monthNumber,0,12)),periodStart=first>ch.startDate?first:ch.startDate,periodEnd=last<to?last:to,offset=(fromKey(periodStart).getDay()+6)%7,cells=[];
  for(let i=0;i<offset;i++)cells.push('<div class="challenge-calendar-blank" aria-hidden="true"></div>');
  for(let date=periodStart;date<=periodEnd;date=shift(date,1))cells.push(challengeTile(ch,date));
  const weekdayHead='<div class="challenge-weekdays" aria-hidden="true">'+weekdays.map(day=>'<span>'+day+'</span>').join("")+'</div>';
  months.push('<section class="challenge-calendar-month"><h3>'+new Intl.DateTimeFormat("ru-RU",{month:"long",year:"numeric"}).format(fromKey(periodStart))+'</h3>'+weekdayHead+'<div class="challenge-grid">'+cells.join("")+'</div></section>');
  month=monthKey(shift(last,1));
 }
 return months.join("");
}
async function openChallengeDeleteConfirmation(ch){
 const linked=(db.habits||[]).find(habit=>habit.id===ch.linkedHabitId);
 const el=modal('<div class="challenge-delete-mark">×</div><h2>Удалить челлендж?</h2><p class="challenge-delete-name">'+esc(ch.icon||"🎯")+' '+esc(ch.name)+'</p><p class="challenge-delete-copy">Будут удалены настройки челленджа и его собственный календарь отметок. Это действие нельзя отменить.</p><div class="challenge-delete-preserve"><span>✓</span><p>'+(linked?'Связанная привычка «'+esc(linked.name)+'» и её история останутся на месте.':'Остальные задачи, привычки и история ежедневника останутся без изменений.')+'</p></div><p class="form-error" id="challenge-delete-error" role="alert" hidden></p><div class="challenge-delete-actions"><button type="button" class="danger-button" id="challenge-delete-confirm">Удалить челлендж</button><button type="button" class="secondary" id="challenge-delete-cancel">Оставить</button></div>');
 const button=el.querySelector("#challenge-delete-confirm"),cancel=el.querySelector("#challenge-delete-cancel"),error=el.querySelector("#challenge-delete-error");
 cancel.onclick=()=>el.remove();
 button.onclick=async()=>{
  if(button.disabled)return;
  const before=JSON.parse(JSON.stringify(db.challenges||[]));button.disabled=true;cancel.disabled=true;button.textContent="Удаление…";
  db.challenges=(db.challenges||[]).filter(item=>item.id!==ch.id);
  try{await save(true);selectedChallengeId=null;el.remove();renderChallenge()}
  catch(saveError){db.challenges=before;error.textContent="Не удалось удалить челлендж. Данные восстановлены.";error.hidden=false;button.disabled=false;cancel.disabled=false;button.textContent="Удалить челлендж";console.error(saveError)}
 };
}


function renderChallengeDetail(ch){
 const end=challengeEffectiveEndDate(ch),stats=challengeStats(ch),state=challengeStateLabel(ch);
 const schedule=challengeScheduleForDate(ch,today()>=ch.startDate?today():ch.startDate),expanded=challengeCalendarExpanded;
 const linked=ch.linkedHabitId?habitProfile(ch.linkedHabitId):null;
 const ended=ch.status==="completed"||!!ch.completedAt||challengeIsExpired(ch);
 const currentWeekStart=weekStart(today()),weekStats=challengeRangeStats(ch,currentWeekStart,shift(currentWeekStart,6));
 const progress=stats.percentage===null?0:stats.percentage;
 const allCalendarEnd=challengeCalendarMarkup(ch,expanded);
 let actions="";
 if(ch.status==="paused")actions+='<button class="primary full" data-challenge-resume>Продолжить челлендж</button>';
 else if(!["archived","completed"].includes(ch.status)&&!challengeIsExpired(ch)&&ch.startDate<=today())actions+='<button class="secondary full" data-challenge-pause>Поставить на паузу</button><button class="secondary full" data-challenge-finish>Завершить досрочно</button>';
 if(ch.status==="archived")actions+='<button class="primary full" data-challenge-unarchive>Вернуть в активные</button>';
 else actions+='<button class="secondary full" data-challenge-archive>В архив</button>';
 actions+='<button class="secondary full" data-challenge-duplicate>Создать копию</button>';
 const hasWeekPlan=weekStats.total>0,weekPercent=weekStats.percentage===null?0:weekStats.percentage;
 app.innerHTML='<main class="shell challenge-detail challenge-detail-v2" style="--challenge-accent:'+challengeColorValue(ch.color)+'"><div class="challenge-detail-toolbar"><button class="mini" data-challenge-back>‹ Все челленджи</button><button class="mini" data-challenge-edit="'+esc(ch.id)+'">Настроить</button></div>'+
 '<section class="panel challenge-overview challenge-hero-panel" style="--challenge-accent:'+challengeColorValue(ch.color)+'"><div class="challenge-overview-top"><div class="challenge-overview-copy"><div class="challenge-detail-icon">'+esc(ch.icon||"🎯")+'</div><span class="challenge-state">'+esc(state)+'</span><h2>'+esc(ch.name)+'</h2><p class="subtle">'+esc(habitScheduleText(schedule))+'</p></div><div class="challenge-count" style="--progress-value:'+progress+'%"><strong>'+progress+'%</strong><span>общий прогресс</span></div></div><p class="challenge-date-line">'+fmt(ch.startDate,{day:"numeric",month:"long",year:"numeric"})+' — '+fmt(end,{day:"numeric",month:"long",year:"numeric"})+' · '+ch.durationDays+' дней</p>'+(linked?'<p class="challenge-linked">Общий учёт с привычкой <strong>'+esc(linked.icon+" "+linked.name)+'</strong>. Изменения синхронизируются.</p>':'')+'<div class="challenge-progress"><div class="challenge-progress-track"><div style="width:'+progress+'%"></div></div><div class="challenge-progress-caption"><span>Выполнено '+stats.creditedDone+' из '+stats.total+'</span><span>'+stats.remaining+' осталось</span></div></div>'+(stats.extra?'<p class="challenge-extra-note">＋ '+stats.extra+' дополнительных выполнений сверх плана</p>':'')+'<div class="challenge-stat-grid"><div><strong>'+stats.remaining+'</strong><span>Осталось до цели</span></div><div><strong>'+stats.missed+'</strong><span>Не выполнено</span></div><div><strong>'+stats.skipped+'</strong><span>Пропущено</span></div><div><strong>'+stats.extra+'</strong><span>Сверх плана</span></div></div></section>'+
 (challengeCanQuickMark(ch,today())?'<section class="panel challenge-detail-quick"><div class="panel-heading"><h2>Отметить сегодня</h2><span class="subtle">Быстрый выбор результата</span></div>'+challengeQuickActionMarkup(ch,today())+'</section>':"")+
 '<section class="panel challenge-week-panel"><div class="panel-heading"><h2>Эта неделя</h2><strong class="challenge-week-ratio">'+(hasWeekPlan?weekStats.creditedDone+' / '+weekStats.total:'—')+'</strong></div><div class="challenge-week-track"><i style="width:'+weekPercent+'%"></i></div><div class="challenge-week-caption"><span>'+(hasWeekPlan?weekPercent+'% недельной цели':'На этой неделе нет плановых дней')+'</span><span>'+(hasWeekPlan?weekStats.remaining+' осталось':'')+'</span></div>'+challengeWeeklyHistoryMarkup(ch)+'</section>'+
 '<section class="panel challenge-calendar-panel"><div class="panel-heading"><h2>Календарь</h2>'+(expanded?'<button class="mini challenge-calendar-collapse" data-challenge-calendar-collapse>Свернуть</button>':'')+'</div><p class="subtle">'+(expanded?"Весь срок челленджа — по месяцам.":"Первые 30 календарных дней. Открой полный календарь для всей истории.")+'</p>'+allCalendarEnd+(!expanded&&end>shift(ch.startDate,29)?'<button class="secondary full" data-challenge-calendar-expand>Показать весь календарь</button>':"")+'<div class="challenge-legend"><span><i class="legend-dot passed"></i> Выполнено</span><span><i class="legend-dot violation"></i> Не выполнено</span><span><i class="legend-dot skipped"></i> Пропущено</span><span><i class="legend-dot pending"></i> Не отмечено</span><span><i class="legend-dot paused"></i> Пауза</span><span><i class="legend-dot rest"></i> Вне расписания</span><span><i class="legend-dot future"></i> Будущий день</span></div></section>'+
 challengeRulesMarkup(ch)+(ended?'<section class="panel"><h2>Челлендж завершён</h2><p class="subtle">История сохранена. Прошлые отметки можно исправить.</p></section>':"")+'<section class="panel challenge-actions">'+actions+'</section>'+nav()+'</main>';
 app.querySelector("[data-challenge-back]").onclick=()=>{selectedChallengeId=null;challengeCalendarExpanded=false;renderChallenge()};
 app.querySelector("[data-challenge-edit]").onclick=()=>openChallengeEditor(ch.id);
 app.querySelector("[data-challenge-calendar-expand]")?.addEventListener("click",()=>{challengeCalendarExpanded=true;renderChallengeDetail(ch)});
 app.querySelector("[data-challenge-calendar-collapse]")?.addEventListener("click",()=>{challengeCalendarExpanded=false;renderChallengeDetail(ch)});
 app.querySelectorAll("[data-challenge-day]").forEach(button=>button.onclick=()=>openChallengeDay(ch,button.dataset.challengeDay));
 app.querySelector("[data-challenge-pause]")?.addEventListener("click",async()=>{
  if(!confirm("Поставить челлендж на паузу? Срок остановится, а дата завершения сдвинется."))return;
  await persistChallengeMutation(ch,()=>{ch.pausePeriods=Array.isArray(ch.pausePeriods)?ch.pausePeriods:[];ch.pausePeriods.push({startDate:today(),endDate:null});ch.status="paused";ch.updatedAt=new Date().toISOString()}, "Не удалось поставить челлендж на паузу.");
  const latest=db.challenges.find(item=>item.id===ch.id);if(latest)renderChallengeDetail(latest);else renderChallenge();
 });
 app.querySelector("[data-challenge-resume]")?.addEventListener("click",async()=>{
  await persistChallengeMutation(ch,()=>{const period=[...(ch.pausePeriods||[])].reverse().find(item=>!item.endDate);if(period)period.endDate=today();ch.status=ch.startDate>today()?"scheduled":"active";ch.updatedAt=new Date().toISOString()}, "Не удалось продолжить челлендж.");
  const latest=db.challenges.find(item=>item.id===ch.id);if(latest)renderChallengeDetail(latest);else renderChallenge();
 });
 app.querySelector("[data-challenge-finish]")?.addEventListener("click",async()=>{
  if(!confirm("Завершить челлендж сейчас? История сохранится."))return;
  await persistChallengeMutation(ch,()=>{ch.status="completed";ch.completedAt=new Date().toISOString();ch.updatedAt=new Date().toISOString()}, "Не удалось завершить челлендж.");
  const latest=db.challenges.find(item=>item.id===ch.id);if(latest)renderChallengeDetail(latest);else renderChallenge();
 });
 app.querySelector("[data-challenge-archive]")?.addEventListener("click",async()=>{
  if(!confirm("Переместить челлендж в архив? Результаты останутся доступны."))return;
  await persistChallengeMutation(ch,()=>{ch.status="archived";ch.archivedAt=new Date().toISOString();ch.updatedAt=new Date().toISOString()}, "Не удалось архивировать челлендж.");
  const latest=db.challenges.find(item=>item.id===ch.id);if(latest)renderChallengeDetail(latest);else renderChallenge();
 });
 app.querySelector("[data-challenge-unarchive]")?.addEventListener("click",async()=>{
  await persistChallengeMutation(ch,()=>{ch.status=ch.startDate>today()?"scheduled":"active";ch.archivedAt=null;ch.updatedAt=new Date().toISOString()}, "Не удалось восстановить челлендж.");
  const latest=db.challenges.find(item=>item.id===ch.id);if(latest)renderChallengeDetail(latest);else renderChallenge();
 });
 app.querySelector("[data-challenge-duplicate]")?.addEventListener("click",async()=>{
  const copy={...JSON.parse(JSON.stringify(ch)),id:crypto.randomUUID(),name:ch.name+" — копия",title:ch.name+" — копия",startDate:today(),status:"active",records:{},pausePeriods:[],linkedHabitId:null,scheduleHistory:[{fromDate:today(),schedule:normaliseSchedule(schedule)}],weeklyTargets:{},sortOrder:Math.max(-1,...(db.challenges||[]).map(item=>Number(item.sortOrder)||0))+1,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),archivedAt:null,completedAt:null};
  const before=JSON.parse(JSON.stringify(db.challenges));db.challenges.push(copy);
  try{await save(true);selectedChallengeId=copy.id;challengeCalendarExpanded=false;renderChallengeDetail(copy)}
  catch(error){db.challenges=before;alert("Не удалось создать копию челленджа. Изменения отменены.");console.error(error)}
 });
 bindChallengeQuickActions();bindNav();
}

function renderDay(){const d=getDay(selectedDate),p=progress(d),isFuture=selectedDate>today();let body="";
if(!d){body='<section class="panel empty-day"><div class="empty-icon">◷</div><h2>Записи за этот день пока нет</h2><p class="subtle">Пустые дни не считаются выполненными и не заполняются автоматически.</p><button class="primary" data-create-day '+(isFuture?"disabled":"")+'>Создать запись за день</button></section>'}
else{const dayTaskStats=taskStats((d.sections||[]).flatMap(section=>section.tasks||[])),progressTitle=dayTaskStats.total?dayTaskStats.done+" из "+dayTaskStats.total+" задач выполнено":dayTaskStats.hasTasks?"Нет задач для оценки":"План пока пустой",progressHint=dayTaskStats.total?"Важность задач учитывается в процентах":dayTaskStats.hasTasks?"Все добавленные задачи отмечены как неактуальные":"Добавь задачи в разделы, чтобы начать отслеживание";body='<section class="progress day-progress"><div class="progress-row"><div class="progress-copy"><span class="subtle">Выполнение дня</span><div class="progress-detail">'+progressTitle+'</div></div><strong class="percent">'+(p===null?"—":p+"%")+'</strong></div><div class="track"><div class="fill" style="width:'+(p||0)+'%"></div></div><div class="progress-actions"><span class="progress-note">'+progressHint+'</span><button class="day-finish-action" data-finish-day '+(isFuture?"disabled":"")+'>'+(d.completedAt?'Итог дня':'Завершить день')+'</button></div></section><div id="sections">'+(d.sections||[]).map(s=>{const stats=taskStats(s.tasks),subtitle=stats.total?stats.done+" из "+stats.total+" выполнено":stats.hasTasks?"Все задачи не актуальны":"Пока нет задач",count=stats.total?stats.done+"/"+stats.total:"";return '<section class="section"><button class="section-head" data-toggle="'+esc(s.id)+'" data-edit-section="'+esc(s.id)+'" aria-expanded="true" aria-controls="list-'+esc(s.id)+'"><span class="section-icon">'+esc(s.icon)+'</span><span class="section-heading"><strong>'+esc(s.name)+'</strong><small>'+subtitle+'</small></span>'+(count?'<span class="section-count">'+count+'</span>':'')+'<span class="chevron">⌄</span></button>'+(stats.percentage===null?'':'<div class="section-progress-track" aria-hidden="true"><div class="section-progress-fill" style="width:'+stats.percentage+'%"></div></div>')+'<div class="task-list" id="list-'+esc(s.id)+'">'+s.tasks.map(t=>'<div class="task '+(t.done?"done":t.status==="na"?"na":"")+'" role="button" tabindex="0" aria-label="'+(t.status==="na"?"Вернуть задачу в план: ":t.done?"Снять отметку: ":"Отметить задачу: ")+esc(t.name)+'" aria-pressed="'+(t.done?"true":"false")+'" aria-keyshortcuts="F2" aria-description="Enter или Пробел — отметить; F2 или удержание — редактировать." data-task-row="'+esc(s.id)+'|'+esc(t.id)+'" data-edit-task="'+esc(s.id)+'|'+esc(t.id)+'"><span class="check '+(t.done?"done":"")+'">'+(t.done?"✓":"")+'</span><span class="task-main">'+(t.icon?'<span class="task-icon">'+esc(t.icon)+'</span>':'')+'<span class="task-name">'+esc(t.name)+'</span>'+(t.status==="na"?'<small class="task-na-label">Неактуально</small>':"")+(t.time?'<small class="task-time">'+esc(t.time)+'</small>':'')+'</span></div>').join("")+(['morning','work','personal','activity','growth','evening'].includes(s.id)?'<button class="add" data-add="'+esc(s.id)+'">＋ Добавить задачу</button>':"")+'</div></section>'}).join("")+'</div><button class="secondary full" data-save-template>Сохранить этот день как шаблон</button>'+(db.habitsEnabled?'<section class="panel"><div class="panel-heading"><h2>Ключевые привычки</h2><button class="mini" data-add-day-habit>＋ Добавить</button></div>'+(d.habitDefinitions||[]).filter(h=>h.active!==false&&habitIsScheduled(h,selectedDate)).map(h=>{const entry=getHabitEntry(selectedDate,h.id),status=entry.status||"pending";return '<div class="habit" data-habit-row="'+esc(h.id)+'"><button type="button" class="habit-main" data-habit-toggle="'+esc(h.id)+'" aria-label="'+esc(h.name)+': '+habitStatusLabel(status)+'. Нажми, чтобы изменить отметку'+'" aria-pressed="'+(status==="done"?"true":"false")+'"><span class="habit-status-mark '+(status==="done"?"done":status==="missed"?"missed":status==="skipped"?"skipped":"pending")+'" aria-hidden="true">'+(status==="done"?"✓":status==="missed"?"×":status==="skipped"?"–":"")+'</span><span class="habit-icon">'+esc(h.icon||'•')+'</span><span class="habit-name">'+esc(h.name)+'</span><span class="habit-state-label">'+habitStatusLabel(status)+'</span></button><button type="button" class="habit-menu-btn" data-habit-menu="'+esc(h.id)+'" aria-label="Действия: '+esc(h.name)+'" title="Действия">⋯</button></div>'}).join("")+'</section>':'')+metricsPanelMarkup(d)+reflectionPanelMarkup(d)}
if(d){body=body.replace('</section><div id="sections">','</section>'+dailyChallengeActionsMarkup(selectedDate)+'<div id="sections">')}else{body+=dailyChallengeActionsMarkup(selectedDate)}
app.innerHTML='<main class="shell">'+header("Ежедневник")+'<div class="date-tools"><button class="icon-btn" data-prev aria-label="Предыдущий день">‹</button><button class="date-open" data-calendar>'+fmt(selectedDate,{day:"numeric",month:"long",year:"numeric"})+' <span>▦</span></button><button class="icon-btn" data-next aria-label="Следующий день" '+(selectedDate>=today()?"disabled":"")+'>›</button></div>'+body+nav()+'</main>';
bindChallengeQuickActions();app.querySelector("[data-prev]").onclick=()=>{selectedDate=shift(selectedDate,-1);render()};app.querySelector("[data-next]").onclick=()=>{if(selectedDate<today()){selectedDate=shift(selectedDate,1);render()}};app.querySelector("[data-calendar]").onclick=()=>{calendarMonth=monthKey(selectedDate);screen="calendar";render()};app.querySelector("[data-create-day]")?.addEventListener("click",()=>{getDay(selectedDate,true);render()});
app.querySelectorAll("[data-task-row]").forEach(row=>{const toggle=()=>{const [sid,id]=row.dataset.taskRow.split("|"),t=getDay().sections.find(s=>s.id===sid)?.tasks.find(x=>x.id===id);if(!t)return;if(t.status==="na"){Object.assign(t,setTaskRelevance(t,true))}else{t.done=!t.done;t.status=t.done?"done":"pending"}save();render()};row.onclick=toggle;row.onkeydown=e=>{if(e.key==="F2"){e.preventDefault();const [sid,id]=row.dataset.taskRow.split("|");editDayTask(sid,id);return}if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle()}}});
app.querySelectorAll("[data-habit-toggle]").forEach(button=>button.onclick=async()=>{const id=button.dataset.habitToggle,current=getHabitEntry(selectedDate,id),next=current.status==="done"?"pending":"done";if(await persistHabitEntry(selectedDate,id,next,current.note||""))render()});app.querySelectorAll("[data-habit-menu]").forEach(button=>button.onclick=()=>{
 const id=button.dataset.habitMenu,habit=habitProfile(id)||(d.habitDefinitions||[]).find(item=>item.id===id);if(!habit)return;
 const registered=habitProfile(id),archived=registered&&(registered.status==="archived"||registered.active===false);
 const menu=modal('<h2>Действия с привычкой</h2><p class="habit-menu-name">'+esc(habit.name)+'</p><button type="button" class="secondary full" data-habit-history>История</button><button type="button" class="secondary full" data-habit-edit>Изменить</button>'+(registered?'<button type="button" class="secondary full" data-habit-archive>'+(archived?'Вернуть из архива':'В архив')+'</button>':'')+'<button type="button" class="danger-action full" data-habit-delete>Удалить навсегда</button>');
 menu.querySelector("[data-habit-history]").onclick=()=>{menu.remove();selectedHabitId=id;habitCalendarMonth=monthKey(selectedDate);screen="habit";render()};
 menu.querySelector("[data-habit-edit]").onclick=()=>{menu.remove();editHabitProfile(id)};
 menu.querySelector("[data-habit-archive]")?.addEventListener("click",()=>{void setHabitArchived(id,!archived,menu)});
 menu.querySelector("[data-habit-delete]").onclick=()=>{void deleteHabitPermanently(id,menu)};
 });app.querySelector("[data-add-day-habit]")?.addEventListener("click",()=>editHabitProfile(null));
app.querySelector("[data-save-template]")?.addEventListener("click",()=>saveDayAsTemplate(d));app.querySelector("[data-finish-day]")?.addEventListener("click",()=>d.completedAt?showDayReport(d):finishDay(d));app.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>openAdd(b.dataset.add));app.querySelectorAll("[data-toggle]").forEach(b=>b.onclick=()=>{const section=b.closest(".section"),list=section?.querySelector(".task-list");if(!list)return;const collapsed=list.classList.toggle("hidden");b.setAttribute("aria-expanded",String(!collapsed));section.classList.toggle("is-collapsed",collapsed)});
app.querySelectorAll("[data-metric-scale]").forEach(input=>input.oninput=()=>{const output=app.querySelector('[data-metric-scale-value="'+input.dataset.metricScale+'"]');if(output)output.textContent=input.value});
app.querySelectorAll("[data-metric]").forEach(input=>input.onchange=()=>{
 const id=input.dataset.metric,raw=input.type==="checkbox"?(input.checked?"1":""):input.value.trim(),maxValue=input.dataset.metricMax;
 if(maxValue&&raw&&(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)>Number(maxValue))){
  setFieldStatus(input,"Допустимое значение: целое число от 0 до "+maxValue+".",true);
  input.value=String(getDay(selectedDate)?.metrics?.[id]??"");input.focus();return;
 }
 void persistDayField(selectedDate,"metrics",id,raw,input);
});
app.querySelectorAll("[data-metric-step]").forEach(button=>button.onclick=()=>{
 const input=app.querySelector('#metric-'+button.dataset.metricStep);if(!input)return;
 const current=Number(input.value)||0,delta=Number(button.dataset.delta)||0,maxValue=Number(input.dataset.metricMax)||Infinity;
 input.value=String(Math.max(0,Math.min(maxValue,current+delta)));
 input.dispatchEvent(new Event("change",{bubbles:true}));
});
app.querySelectorAll("[data-sleep-part]").forEach(input=>input.onchange=()=>{
 const start=app.querySelector('[data-sleep-part="start"]')?.value||"",end=app.querySelector('[data-sleep-part="end"]')?.value||"",hidden=app.querySelector("#metric-sleep"),duration=app.querySelector("[data-sleep-duration]");
 hidden.value=start&&end?start+" — "+end:start?"Лёг "+start:end?"Проснулся "+end:"";
 if(duration)duration.textContent=start&&end?sleepDurationText(start,end):"Выбери время отбоя и подъёма";
 hidden.dispatchEvent(new Event("change",{bubbles:true}));
});
app.querySelectorAll("[data-metric-duration-part]").forEach(input=>input.onchange=()=>{const id=input.dataset.metricDurationPart,parts=app.querySelectorAll('[data-metric-duration-part="'+id+'"]'),hours=parts[0]?.value??"",minutes=parts[1]?.value??"",hidden=app.querySelector("#metric-"+id);if(!hidden)return;if(hours!==""&&(!Number.isInteger(Number(hours))||Number(hours)<0||Number(hours)>99)){input.value="";return}if(minutes!==""&&(!Number.isInteger(Number(minutes))||Number(minutes)<0||Number(minutes)>59)){input.value="";return}hidden.value=hours!==""||minutes!==""?(String(Number(hours)||0)+" ч "+String(Number(minutes)||0)+" мин"):"";hidden.dispatchEvent(new Event("change",{bubbles:true}))});
app.querySelectorAll("[data-metric-duration-minutes]").forEach(input=>input.onchange=()=>{
 const id=input.dataset.metricDurationMinutes,hidden=app.querySelector("#metric-"+id),raw=input.value.trim();
 if(raw!==""&&(!/^\d+$/.test(raw)||Number(raw)>1440)){input.value=parseDurationMinutes(hidden?.value);return}
 if(hidden){hidden.value=raw?String(Number(raw))+" мин":"";hidden.dispatchEvent(new Event("change",{bubbles:true}))}
});
app.querySelectorAll("[data-metric-interval-part]").forEach(input=>input.onchange=()=>{const id=input.dataset.metricIntervalPart,parts=app.querySelectorAll('[data-metric-interval-part="'+id+'"]'),start=parts[0]?.value||"",end=parts[1]?.value||"",hidden=app.querySelector("#metric-"+id);if(hidden){hidden.value=start&&end?start+" — "+end:start?"Начало "+start:end?"Конец "+end:"";hidden.dispatchEvent(new Event("change",{bubbles:true}))}});
app.querySelectorAll("[data-metric-choice]").forEach(button=>button.onclick=()=>{const id=button.dataset.metricChoice,hidden=app.querySelector("#metric-"+id);if(!hidden)return;hidden.value=button.dataset.choiceValue;app.querySelectorAll('[data-metric-choice="'+id+'"]').forEach(item=>{const selected=item===button;item.classList.toggle("is-selected",selected);item.setAttribute("aria-pressed",String(selected))});hidden.dispatchEvent(new Event("change",{bubbles:true}))});
app.querySelectorAll("[data-screen-time-part]").forEach(input=>input.onchange=()=>{
 const hours=app.querySelector('[data-screen-time-part="hours"]')?.value??"",minutes=app.querySelector('[data-screen-time-part="minutes"]')?.value??"",hidden=app.querySelector("#metric-screenTime");
 if(hours!==""&&(!Number.isInteger(Number(hours))||Number(hours)<0||Number(hours)>23)){input.value="";return}
 if(minutes!==""&&(!Number.isInteger(Number(minutes))||Number(minutes)<0||Number(minutes)>59)){input.value="";return}
 hidden.value=hours!==""||minutes!==""?(String(Number(hours)||0)+" ч "+String(Number(minutes)||0)+" мин"):"";
 hidden.dispatchEvent(new Event("change",{bubbles:true}));
});
app.querySelectorAll("[data-workout-choice]").forEach(button=>button.onclick=()=>{
 const input=app.querySelector("#metric-workout");if(!input)return;
 input.value=button.dataset.workoutChoice;
 app.querySelectorAll("[data-workout-choice]").forEach(item=>item.classList.toggle("is-selected",item===button));
 input.dispatchEvent(new Event("change",{bubbles:true}));
});
app.querySelectorAll("[data-prayer-toggle]").forEach(button=>button.onclick=async()=>{
 const day=db.days?.[selectedDate];if(!day)return;
 const keys=["fajr","dhuhr","asr","maghrib","isha"],key=button.dataset.prayerToggle;
 const previous=JSON.stringify({checks:day.prayerChecks,metrics:day.metrics?{...day.metrics}:undefined});
 const hadChecks=isRecord(day.prayerChecks),checks=hadChecks?{...day.prayerChecks}:Object.fromEntries(keys.map(item=>[item,null]));
 if(!hadChecks&&String(day.metrics?.prayers??"").trim()!==""&&Number.isFinite(Number(day.metrics.prayers)))checks._legacyCount=Number(day.metrics.prayers);
 checks[key]=checks[key]===true?false:true;day.prayerChecks=checks;
 const known=keys.filter(item=>typeof checks[item]==="boolean").length,done=keys.filter(item=>checks[item]===true).length;
 if(known===5){if(!isRecord(day.metrics))day.metrics={};day.metrics.prayers=String(done)}
 try{
  button.disabled=true;await save(true);
  app.querySelectorAll("[data-prayer-toggle]").forEach(item=>{
   const selected=checks[item.dataset.prayerToggle]===true;
   item.classList.toggle("is-checked",selected);item.setAttribute("aria-pressed",String(selected));item.querySelector(".prayer-toggle-mark").textContent=selected?"✓":"";
  });
  const summary=app.querySelector("[data-prayer-summary]"),count=app.querySelector("[data-prayer-count]");
  if(summary)summary.textContent=known===5?done+" из 5 выполнено":"Отмечено "+done+" · не уточнено "+(5-known);
  if(count)count.textContent=done+"/5";
  refreshMetricsSummary(selectedDate);
 }catch(errorSaving){
  const old=JSON.parse(previous);
  if(old.checks===undefined)delete day.prayerChecks;else day.prayerChecks=old.checks;
  if(old.metrics===undefined)delete day.metrics;else day.metrics=old.metrics;
  alert("Не удалось сохранить отметку. Изменения отменены.");console.error(errorSaving);
 }finally{button.disabled=false}
});
app.querySelectorAll("[data-reflection]").forEach(input=>input.onchange=()=>void persistDayField(selectedDate,"reflection",input.dataset.reflection,input.value,input));
 app.querySelectorAll("[data-reflection-manage]").forEach(button=>button.onclick=()=>{screen="plannerSettings";renderPlannerSettings();requestAnimationFrame(()=>app.querySelector(".reflection-settings-panel")?.scrollIntoView({behavior:"smooth",block:"start"}))});
app.querySelectorAll("details[data-panel]").forEach(el=>el.addEventListener("toggle",()=>{detailsOpen[el.dataset.panel]=el.open}));bindMetricDrag();bindNav()}
const NUMERIC_METRIC_LIMITS={calories:20000,protein:1000,steps:200000,prayers:5,quran:10000,scrolling:1440};
let dayFieldSaveQueue=Promise.resolve();
function setFieldStatus(input,message,isError=false){
 if(!input)return;
 const field=input.closest(".field");if(!field)return;
 let status=field.querySelector("[data-field-status]");
 if(!status){status=document.createElement("small");status.className="field-status";status.dataset.fieldStatus="";input.insertAdjacentElement("afterend",status)}
 status.textContent=message;status.classList.toggle("is-error",isError);status.setAttribute("role",isError?"alert":"status");
}
function persistDayField(date,collection,id,value,input){
 const next=String(value??"").trim();
 const operation=dayFieldSaveQueue.catch(()=>{}).then(async()=>{
  const day=db.days?.[date];
  if(!day){setFieldStatus(input,"Не удалось найти запись этого дня.",true);return false}
  const bucket=isRecord(day[collection])?day[collection]:(day[collection]={});
  const had=Object.prototype.hasOwnProperty.call(bucket,id),previous=bucket[id];
  if(next)bucket[id]=next;else delete bucket[id];
  try{await save(true);if(collection==="metrics")refreshMetricsSummary(date);if(collection==="reflection")refreshReflectionCount(date);return true}
  catch(error){
   if(had)bucket[id]=previous;else delete bucket[id];
   if(input&&input.value===String(value??""))input.value=had?String(previous):"";
   setFieldStatus(input,"Не удалось сохранить. Значение восстановлено.",true);console.error(error);return false;
  }
 });
 dayFieldSaveQueue=operation;
 return operation;
}

function parseSleepMetric(value){
 const raw=String(value||""),match=raw.match(/(\d{1,2}:\d{2})\s*[—–-]\s*(\d{1,2}:\d{2})/);
 if(match)return{start:match[1],end:match[2]};
 const startOnly=raw.match(/(?:Лёг|Начало)\s+(\d{1,2}:\d{2})/i),endOnly=raw.match(/(?:Проснулся|Конец)\s+(\d{1,2}:\d{2})/i);
 return{start:startOnly?startOnly[1]:"",end:endOnly?endOnly[1]:""};
}
function sleepDurationText(start,end){
 if(!start||!end)return"Выбери время отбоя и подъёма";
 const parts=value=>{const [hour,minute]=value.split(":").map(Number);return hour*60+minute};
 let minutes=parts(end)-parts(start);if(minutes<0)minutes+=1440;
 return Math.floor(minutes/60)+" ч "+String(minutes%60).padStart(2,"0")+" мин сна";
}
function metricPrayerMarkup(d,def={title:"Намазы",icon:"🤲"}){const names=[["fajr","Фаджр"],["dhuhr","Зухр"],["asr","Аср"],["maghrib","Магриб"],["isha","Иша"]],checks=isRecord(d.prayerChecks)?d.prayerChecks:null,done=checks?names.filter(([key])=>checks[key]===true).length:0;return '<div class="field metric-card prayer-metric-card metric-span-wide" style="--metric-accent:'+metricColorValue(def.color)+'"><div class="metric-card-heading"><span class="metric-icon">'+esc(def.icon||"🤲")+'</span><strong>'+esc(def.title||"Намазы")+'</strong><b class="metric-card-value" data-prayer-count>'+done+'/5</b></div><div class="prayer-toggles">'+names.map(([key,label])=>'<button type="button" class="prayer-toggle '+(checks?.[key]===true?"is-checked":"")+'" data-prayer-toggle="'+key+'" aria-pressed="'+(checks?.[key]===true)+'"><span class="prayer-toggle-mark">'+(checks?.[key]===true?"✓":"")+'</span><small>'+label+'</small></button>').join("")+'</div><input type="hidden" id="metric-prayers" data-metric="prayers" value="'+esc(d.metrics?.prayers||"")+'"></div>'}
function metricSleepMarkup(d,def={title:"Сон",icon:"🌙"}){const current=parseSleepMetric(d.metrics?.sleep),raw=String(d.metrics?.sleep||"");return '<div class="field metric-card metric-sleep-card metric-span-wide" style="--metric-accent:'+metricColorValue(def.color)+'"><div class="metric-card-heading"><span class="metric-icon">'+esc(def.icon||"🌙")+'</span><strong>'+esc(def.title||"Сон")+'</strong></div><div class="sleep-inputs"><label><span>Лёг</span><input type="time" data-sleep-part="start" value="'+esc(current.start)+'" aria-label="Время отхода ко сну"></label><label><span>Проснулся</span><input type="time" data-sleep-part="end" value="'+esc(current.end)+'" aria-label="Время пробуждения"></label></div><div class="sleep-duration" data-sleep-duration>'+esc(current.start&&current.end?sleepDurationText(current.start,current.end):raw)+'</div><input type="hidden" id="metric-sleep" data-metric="sleep" value="'+esc(raw)+'"></div>'}
function metricNumericMarkup(label,id,unit,placeholder,d,icon,max=1000000,color="turquoise"){const raw=String(d.metrics?.[id]??""),maxValue=NUMERIC_METRIC_LIMITS[id]||max;return '<div class="field metric-card metric-numeric-card" style="--metric-accent:'+metricColorValue(color)+'"><div class="metric-card-heading"><span class="metric-icon">'+esc(icon||"✦")+'</span><strong>'+esc(label)+'</strong></div><div class="metric-direct-entry"><input id="metric-'+esc(id)+'" class="metric-direct-input" data-metric="'+esc(id)+'" type="number" min="0" max="'+maxValue+'" step="1" inputmode="numeric" data-metric-max="'+maxValue+'" value="'+esc(raw)+'" placeholder="'+esc(placeholder||"0")+'" aria-label="'+esc(label)+'"><span class="metric-direct-unit">'+esc(unit||"")+'</span></div></div>'}
function metricTextMarkup(label,id,placeholder,d,icon,unit,color="turquoise"){const raw=String(d.metrics?.[id]??"");return '<div class="field metric-card metric-text-card" style="--metric-accent:'+metricColorValue(color)+'"><div class="metric-card-heading"><span class="metric-icon">'+esc(icon||"✦")+'</span><strong>'+esc(label)+'</strong></div><input id="metric-'+esc(id)+'" data-metric="'+esc(id)+'" type="text" maxlength="160" value="'+esc(raw)+'" placeholder="'+esc(placeholder||"")+'"></div>'}
function parseDurationMinutes(value){
 const raw=String(value??"").trim();if(!raw)return"";
 if(/^\d+$/.test(raw))return String(Math.min(1440,Number(raw)));
 const match=raw.match(/(\d+)\s*(?:ч|час[а-я]*)\s*(\d+)?\s*(?:мин[а-я]*)?/i);
 if(match)return String(Math.min(1440,(Number(match[1])||0)*60+(Number(match[2])||0)));
 const minuteMatch=raw.match(/(\d+)\s*(?:мин|мину[тты]*)/i);
 return minuteMatch?String(Math.min(1440,Number(minuteMatch[1])||0)):"";
}
function parseScreenTimeMetric(value){
 const raw=String(value||""),clock=raw.match(/(\d{1,2}):(\d{2})/);
 if(clock)return{hours:Math.min(99,Number(clock[1])||0),minutes:Math.min(59,Number(clock[2])||0)};
 const parts=raw.match(/(\d+)\s*(?:ч|час[а-я]*)\s*(\d+)?\s*(?:мин[а-я]*)?/i);
 if(parts)return{hours:Math.min(99,Number(parts[1])||0),minutes:Math.min(59,Number(parts[2])||0)};
 return{hours:"",minutes:""};
}
function metricDurationMarkup(def,d,id=def.id,title=def.title){
 const raw=String(d.metrics?.[id]??""),colorStyle='--metric-accent:'+metricColorValue(def.color);
 if(def.durationFormat==="minutes"){
  const minutes=parseDurationMinutes(raw);
  return '<div class="field metric-card metric-duration-card metric-duration-minutes" style="'+colorStyle+'"><div class="metric-card-heading"><span class="metric-icon">'+esc(def.icon||"⏱️")+'</span><strong>'+esc(title)+'</strong></div><div class="metric-direct-entry"><input type="number" min="0" max="1440" step="1" inputmode="numeric" data-metric-duration-minutes="'+esc(id)+'" value="'+esc(minutes)+'" placeholder="0" aria-label="'+esc(title)+', минуты"><span class="metric-direct-unit">мин</span></div><input type="hidden" id="metric-'+esc(id)+'" data-metric="'+esc(id)+'" value="'+esc(raw)+'"></div>';
 }
 const parsed=parseScreenTimeMetric(raw);
 return '<div class="field metric-card metric-duration-card" style="'+colorStyle+'"><div class="metric-card-heading"><span class="metric-icon">'+esc(def.icon||"⏱️")+'</span><strong>'+esc(title)+'</strong></div><div class="screen-time-inputs"><label><span>Часы</span><input type="number" min="0" max="99" step="1" data-metric-duration-part="'+esc(id)+'" data-part="hours" value="'+esc(parsed.hours===""?"":parsed.hours)+'" placeholder="0"></label><label><span>Минуты</span><input type="number" min="0" max="59" step="1" data-metric-duration-part="'+esc(id)+'" data-part="minutes" value="'+esc(parsed.minutes===""?"":parsed.minutes)+'" placeholder="0"></label></div><input type="hidden" id="metric-'+esc(id)+'" data-metric="'+esc(id)+'" value="'+esc(raw)+'"></div>';
}
function metricIntervalMarkup(def,d){const raw=String(d.metrics?.[def.id]||""),parts=parseSleepMetric(raw);return '<div class="field metric-card metric-span-wide" style="--metric-accent:'+metricColorValue(def.color)+'"><div class="metric-card-heading"><span class="metric-icon">'+esc(def.icon||"◷")+'</span><strong>'+esc(def.title)+'</strong></div><div class="sleep-inputs"><label><span>Начало</span><input type="time" data-metric-interval-part="'+esc(def.id)+'" data-part="start" value="'+esc(parts.start)+'"></label><span class="sleep-separator">→</span><label><span>Конец</span><input type="time" data-metric-interval-part="'+esc(def.id)+'" data-part="end" value="'+esc(parts.end)+'"></label></div><input type="hidden" id="metric-'+esc(def.id)+'" data-metric="'+esc(def.id)+'" value="'+esc(raw)+'"></div>'}
function metricChoiceMarkup(def,d){const stored=String(d.metrics?.[def.id]||""),choices=def.options?.length?def.options:["Да","Нет"],value=def.id==="workout"&&!choices.includes(stored)?"":stored;return '<div class="field metric-card metric-choice-card" style="--metric-accent:'+metricColorValue(def.color)+'"><div class="metric-card-heading"><span class="metric-icon">'+esc(def.icon||"✦")+'</span><strong>'+esc(def.title)+'</strong></div><input type="hidden" id="metric-'+esc(def.id)+'" data-metric="'+esc(def.id)+'" value="'+esc(value)+'"><div class="metric-choice-grid">'+choices.map(choice=>'<button type="button" class="metric-choice '+(value===choice?"is-selected":"")+'" data-metric-choice="'+esc(def.id)+'" data-choice-value="'+esc(choice)+'" aria-pressed="'+(value===choice)+'">'+esc(choice)+'</button>').join("")+'</div></div>'}
function metricReadingMarkup(def,d){const mode=def.mode||"pages",parts=[],base=def.id;if(mode==="pages"||mode==="both")parts.push(metricNumericMarkup("Страницы",base,"стр.","0",d,def.icon,10000,def.color));if(mode==="time"||mode==="both")parts.push(metricDurationMarkup({...def,title:"Время чтения",durationFormat:"minutes"},d,base+"Minutes","Время чтения"));return '<div class="metric-reading-wrap '+(mode==="both"?"metric-span-wide":"")+'" style="--metric-accent:'+metricColorValue(def.color)+'">'+(mode==="both"?'<div class="metric-card-heading"><span class="metric-icon">'+esc(def.icon||"📖")+'</span><strong>'+esc(def.title||"Чтение")+'</strong></div>':"")+'<div class="metric-reading-fields">'+parts.join("")+'</div></div>'}
function metricDefinitionMarkup(def,d){
 let markup="";
 if(def.type==="interval")markup=def.id==="sleep"?metricSleepMarkup(d,def):metricIntervalMarkup(def,d);
 else if(def.type==="prayers")markup=metricPrayerMarkup(d,def);
 else if(def.type==="reading")markup=metricReadingMarkup(def,d);
 else if(def.type==="duration")markup=metricDurationMarkup(def,d);
 else if(def.type==="choice")markup=metricChoiceMarkup(def,d);
 else if(def.type==="number")markup=metricNumericMarkup(def.title,def.id,def.unit,"0",d,def.icon,1000000,def.color);
 else if(def.type==="scale"){const value=String(d.metrics?.[def.id]??"");markup='<div class="field metric-card metric-scale-card" style="--metric-accent:'+metricColorValue(def.color)+'"><div class="metric-card-heading"><span class="metric-icon">'+esc(def.icon||"✦")+'</span><strong>'+esc(def.title)+'</strong></div><div class="metric-scale-reading"><strong data-metric-scale-value="'+esc(def.id)+'">'+(value?esc(value):"—")+'</strong><span>/ 10</span></div><input class="metric-scale-range" id="metric-'+esc(def.id)+'" type="range" min="1" max="10" step="1" data-metric-scale="'+esc(def.id)+'" data-metric="'+esc(def.id)+'" value="'+(value||"5")+'" aria-label="'+esc(def.title)+', оценка от 1 до 10"><div class="metric-scale-ends"><span>Очень низко</span><span>Отлично</span></div></div>'}
 else if(def.type==="checkbox")markup='<label class="metric-card metric-check-card" style="--metric-accent:'+metricColorValue(def.color)+'"><span class="metric-icon">'+esc(def.icon||"✦")+'</span><strong>'+esc(def.title)+'</strong><input type="checkbox" data-metric="'+esc(def.id)+'" '+(String(d.metrics?.[def.id]??"")==="1"?"checked":"")+'></label>';
 else markup=metricTextMarkup(def.title,def.id,"Записать…",d,def.icon,def.unit,def.color);
 const layout=["compact","wide"].includes(def.layout)?def.layout:(def.type==="interval"||def.type==="prayers"||def.type==="choice"||def.id==="energy"?"wide":"compact");
 return '<div class="metric-layout metric-layout-'+layout+'" data-metric-id="'+esc(def.id)+'" data-metric-layout="'+layout+'"><button type="button" class="metric-drag-handle" aria-label="Переместить показатель '+esc(def.title)+'" title="Удерживай, чтобы переместить" draggable="false"><span aria-hidden="true">⠿</span></button>'+markup+'</div>';
}
let metricDragCleanup=null;
function layoutMetricGrid(container){
 if(!container)return;
 const cards=[...container.children].filter(node=>node.matches(".metric-layout[data-metric-id],.metric-drag-placeholder[data-metric-id]"));
 const placements=computeMetricGridPlacements(cards,2);
 const byId=new Map(cards.map(node=>[node.dataset.metricId,node]));
 for(const placement of placements){
  const node=byId.get(placement.id);if(!node)continue;
  node.style.gridColumn=placement.column+" / span "+placement.columnSpan;
  node.style.gridRow=placement.row+" / span "+placement.rowSpan;
 }
}
function bindMetricDrag(){
 if(metricDragCleanup){metricDragCleanup();metricDragCleanup=null}
 const container=app.querySelector(".metrics-items");if(!container)return;
 layoutMetricGrid(container);
 let pending=null,drag=null,timer=null,animationFrame=0;
 const clearTimer=()=>{if(timer)clearTimeout(timer);timer=null};
 const preventTouchScroll=event=>{if(drag&&event.cancelable)event.preventDefault()};
 const detachDragState=()=>{
  if(animationFrame)cancelAnimationFrame(animationFrame);animationFrame=0;
  document.removeEventListener("touchmove",preventTouchScroll,{passive:false});
  document.body.classList.remove("metric-drag-active");
 };
 const resetFloating=()=>{
  if(!drag)return;
  drag.placeholder.replaceWith(drag.card);drag.floating.remove();
  for(const node of drag.originalOrder)container.appendChild(node);
  drag=null;detachDragState();layoutMetricGrid(container);
 };
 const moveFloating=(x,y)=>{
  if(!drag)return;
  drag.x=x;drag.y=y;
  drag.floating.style.left=(x-drag.offsetX)+"px";
  drag.floating.style.top=(y-drag.offsetY)+"px";
 };
 const placePlaceholder=(x,y)=>{
  if(!drag)return;
  const hit=document.elementFromPoint(x,y)?.closest(".metric-layout[data-metric-id],.metric-drag-placeholder[data-metric-id]");
  if(!hit||!container.contains(hit)||hit===drag.placeholder)return;
  const rect=hit.getBoundingClientRect();
  const dx=Math.abs(x-(rect.left+rect.width/2))/Math.max(1,rect.width/2);
  const dy=Math.abs(y-(rect.top+rect.height/2))/Math.max(1,rect.height/2);
  const useHorizontal=rect.width<rect.height*1.35&&dx>dy;
  const before=useHorizontal?x<rect.left+rect.width/2:y<rect.top+rect.height/2;
  if(before){if(drag.placeholder.nextElementSibling!==hit)container.insertBefore(drag.placeholder,hit)}
  else if(drag.placeholder!==hit.nextElementSibling)container.insertBefore(drag.placeholder,hit.nextElementSibling);
  layoutMetricGrid(container);
 };
 const autoScroll=()=>{
  if(!drag)return;
  const edge=84,upper=drag.y<edge,lower=drag.y>window.innerHeight-edge;
  if(upper)window.scrollBy(0,-Math.max(4,Math.ceil((edge-drag.y)/8)));
  else if(lower)window.scrollBy(0,Math.max(4,Math.ceil((drag.y-(window.innerHeight-edge))/8)));
  moveFloating(drag.x,drag.y);placePlaceholder(drag.x,drag.y);
  animationFrame=requestAnimationFrame(autoScroll);
 };
 const startDrag=()=>{
  if(!pending||!pending.card.isConnected)return;
  const card=pending.card,rect=card.getBoundingClientRect(),originalOrder=[...container.children];
  const placeholder=document.createElement("div");
  placeholder.className="metric-layout metric-drag-placeholder metric-layout-"+card.dataset.metricLayout;
  placeholder.dataset.metricId=card.dataset.metricId;placeholder.dataset.metricLayout=card.dataset.metricLayout;placeholder.setAttribute("aria-hidden","true");
  placeholder.style.minHeight=rect.height+"px";
  card.replaceWith(placeholder);
  const floating=card.cloneNode(true);
  floating.classList.add("metric-drag-floating");floating.setAttribute("aria-hidden","true");
  floating.style.position="fixed";floating.style.left=rect.left+"px";floating.style.top=rect.top+"px";
  floating.style.width=rect.width+"px";floating.style.height=rect.height+"px";floating.style.zIndex="10000";floating.style.pointerEvents="none";
  floating.style.margin="0";floating.style.transform="scale(1.025)";
  document.body.appendChild(floating);
  drag={card,placeholder,floating,originalOrder,pointerId:pending.pointerId,
   offsetX:pending.x-rect.left,offsetY:pending.y-rect.top,x:pending.x,y:pending.y,moved:false};
  pending=null;clearTimer();document.body.classList.add("metric-drag-active");
  document.addEventListener("touchmove",preventTouchScroll,{passive:false});
  animationFrame=requestAnimationFrame(autoScroll);
 };
 const onPointerDown=event=>{
  if(!event.isPrimary||(event.pointerType==="mouse"&&event.button!==0))return;
  const handle=event.target.closest(".metric-drag-handle");
  if(!handle||!container.contains(handle))return;
  const card=handle.closest(".metric-layout[data-metric-id]");
  if(!card)return;
  clearTimer();pending={card,pointerId:event.pointerId,x:event.clientX,y:event.clientY};
  try{container.setPointerCapture(event.pointerId)}catch(error){}
  timer=setTimeout(startDrag,320);
 };
 const onPointerMove=event=>{
  if(drag&&event.pointerId===drag.pointerId){
   if(event.cancelable)event.preventDefault();
   const moved=Math.abs(event.clientX-drag.x)+Math.abs(event.clientY-drag.y)>1;
   drag.moved=drag.moved||moved;moveFloating(event.clientX,event.clientY);placePlaceholder(drag.x,drag.y);return;
  }
  if(!pending||event.pointerId!==pending.pointerId)return;
  if(Math.hypot(event.clientX-pending.x,event.clientY-pending.y)>10){clearTimer();pending=null}
 };
 const onPointerUp=async event=>{
  if(drag&&event.pointerId===drag.pointerId){
   const state=drag,orderBefore=state.originalOrder.map(node=>node.dataset?.metricId).filter(Boolean);
   const orderAfter=[...container.querySelectorAll(":scope > .metric-layout[data-metric-id],:scope > .metric-drag-placeholder[data-metric-id]")].map(node=>node.dataset.metricId);
   state.placeholder.replaceWith(state.card);state.floating.remove();state.card.classList.remove("is-dragging");
   drag=null;detachDragState();layoutMetricGrid(container);
   const previous=JSON.parse(JSON.stringify(db.metricDefinitions||[]));
   if(!state.moved||orderBefore.join("|")===orderAfter.join("|"))return;
   const byId=new Map(previous.filter(item=>item.visible!==false).map(item=>[item.id,item]));
   const next=orderAfter.map(id=>byId.get(id)).filter(Boolean);
   const hidden=previous.filter(item=>item.visible===false);
   if(next.length!==previous.filter(item=>item.visible!==false).length){renderDay();return}
   db.metricDefinitions=next.concat(hidden);
   try{await save(true);renderDay()}
   catch(error){db.metricDefinitions=previous;renderDay();alert("Не удалось сохранить порядок показателей. Прежний порядок восстановлен.");console.error(error)}
   return;
  }
  if(pending&&event.pointerId===pending.pointerId){clearTimer();pending=null}
 };
 const onPointerCancel=event=>{
  if(drag&&event.pointerId===drag.pointerId){resetFloating();return}
  if(pending&&event.pointerId===pending.pointerId){clearTimer();pending=null}
 };
 const onWindowBlur=()=>{clearTimer();pending=null;if(drag)resetFloating()};
 container.addEventListener("pointerdown",onPointerDown);
 document.addEventListener("pointermove",onPointerMove,{passive:false});
 document.addEventListener("pointerup",onPointerUp);
 document.addEventListener("pointercancel",onPointerCancel);
 window.addEventListener("blur",onWindowBlur);
 metricDragCleanup=()=>{
  clearTimer();pending=null;if(drag)resetFloating();
  container.removeEventListener("pointerdown",onPointerDown);
  document.removeEventListener("pointermove",onPointerMove,{passive:false});
  document.removeEventListener("pointerup",onPointerUp);
  document.removeEventListener("pointercancel",onPointerCancel);
  window.removeEventListener("blur",onWindowBlur);
 };
}
function metricFilledCount(day){const defs=(db.metricDefinitions||[]).filter(item=>item.visible!==false);return defs.filter(def=>(def.id==="workout"&&!((def.options||[]).includes(String(day.metrics?.[def.id]??"")))?false:String(day.metrics?.[def.id]??"").trim()!=="")||(def.type==="reading"&&String(day.metrics?.[def.id+"Minutes"]??"").trim()!=="")||(def.type==="prayers"&&Object.values(day.prayerChecks||{}).some(value=>value===true))).length}
function metricGlanceValue(id,day){
 const value=String(day.metrics?.[id]??"");
 if(id==="sleep"){const sleep=parseSleepMetric(value);return sleep.start&&sleep.end?sleepDurationText(sleep.start,sleep.end).replace(" сна",""):value||"—"}
 if(id==="prayers"){const count=Object.values(day.prayerChecks||{}).filter(Boolean).length;return count?count+"/5":"—"}
 if(id==="energy")return value?value+"/10":"—";
 if(!value)return"—";
 if(id==="protein")return value+" г";
 if(id==="calories")return value+" ккал";
 if(id==="steps")return Number(value).toLocaleString("ru-RU");
 return value
}
function metricsGlanceMarkup(day){const cards=(db.metricDefinitions||[]).filter(def=>def.visible!==false&&def.glance);return '<div class="metrics-glance">'+cards.map(def=>'<div class="metrics-glance-item" style="--metric-accent:'+metricColorValue(def.color)+'"><span>'+esc(def.icon)+' '+esc(def.title.toLocaleUpperCase("ru-RU"))+'</span><strong data-metrics-glance="'+esc(def.id)+'">'+esc(metricGlanceValue(def.id,day))+'</strong></div>').join("")+'</div>'}
function metricsPanelMarkup(d){ensureMetricDefinitions();const visible=(db.metricDefinitions||[]).filter(def=>def.visible!==false);return '<details class="panel collapsible metrics-panel" data-panel="metrics" '+(detailsOpen.metrics?"open":"")+'><summary><span><strong>Показатели дня</strong></span><b class="metrics-summary-count">'+metricFilledCount(d)+'/'+visible.length+'</b><i>⌄</i></summary>'+metricsGlanceMarkup(d)+'<div class="metrics-items">'+visible.map(def=>metricDefinitionMarkup(def,d)).join("")+'</div></details>'}
function refreshMetricsSummary(date){if(date!==selectedDate)return;const day=db.days?.[date];if(!day)return;const count=metricFilledCount(day);app.querySelectorAll("[data-metrics-glance]").forEach(element=>element.textContent=metricGlanceValue(element.dataset.metricsGlance,day));const summary=app.querySelector(".metrics-summary-count");if(summary)summary.textContent=count+"/"+(db.metricDefinitions||[]).filter(item=>item.visible!==false).length}

function reflection(label,id,d){return reflectionFieldMarkup({id,title:label,type:"text"},d,0)}
function habitStatusLabel(status){return status==="done"?"Выполнено":status==="missed"?"Не выполнено":status==="skipped"?"Пропущено":"Не отмечено"}
function habitProfile(id){return(db.habits||[]).find(habit=>habit.id===id)||null}
function habitScheduleText(schedule){
 const value=normaliseSchedule(schedule);
 if(value.type==="daily")return"Каждый день";
 if(value.type==="weekdays")return"По дням: "+value.weekdays.map(day=>["","Пн","Вт","Ср","Чт","Пт","Сб","Вс"][day]).join(", ");
 const n=value.timesPerWeek;return n===1?"1 раз в неделю":n<5?n+" раза в неделю":n+" раз в неделю";
}
function habitScheduleForDate(habit,date){return scheduleForEntity(habit,date)}
function habitIsScheduled(habit,date){
 if(!isValidDateKey(date)||date<habit.startDate)return false;
 if(habit.archivedAt&&date>String(habit.archivedAt).slice(0,10))return false;
 return scheduleAppliesOnDate(habitScheduleForDate(habit,date),date);
}
function habitRangeStats(habit,start,end){
 const from=start>habit.startDate?start:habit.startDate,to=end<today()?end:today();
 if(to<from)return{total:0,done:0,missed:0,skipped:0,pending:0,percentage:null};
 let total=0,done=0,missed=0,skipped=0;
 const read=date=>{const entry=getHabitEntry(date,habit.id);if(entry.status==="done")done++;else if(entry.status==="missed")missed++;else if(entry.status==="skipped")skipped++};
 const first=fromKey(from),firstMonday=dateKey(fromKey(shift(from,-((first.getDay()+6)%7))));
 const archivedEnd=habit.status==="archived"&&habit.archivedAt?String(habit.archivedAt).slice(0,10):"9999-12-31";
 for(let week=firstMonday;week<=to;week=shift(week,7)){
  const weekEnd=shift(week,6),periodStart=week>from?week:from,periodEnd=weekEnd<to?weekEnd:to;
  if(periodEnd<periodStart)continue;
  const schedule=scheduleForEntity(habit,periodStart);
  if(schedule.type==="weekly"){
   const expectedStart=habit.startDate>week?habit.startDate:week,expectedEnd=archivedEnd<weekEnd?archivedEnd:weekEnd;
   if(expectedEnd<expectedStart)continue;
   const available=Math.round((fromKey(expectedEnd)-fromKey(expectedStart))/86400000)+1,partial=expectedStart!==week||expectedEnd!==weekEnd;
   total+=partial?Math.max(1,Math.ceil(schedule.timesPerWeek*available/7)):schedule.timesPerWeek;
   for(let date=periodStart;date<=periodEnd;date=shift(date,1))if(scheduleForEntity(habit,date).type==="weekly")read(date);
  }else{
   for(let date=periodStart;date<=periodEnd;date=shift(date,1))if(habitIsScheduled(habit,date)){total++;read(date)}
  }
 }
 return{total,done,missed,skipped,pending:Math.max(0,total-done-missed-skipped),percentage:total?Math.round(Math.min(done,total)/total*100):null};
}
async function persistHabitEntry(date,id,status,note=""){
 const before=db.habitEntries?.[date]?.[id]?JSON.parse(JSON.stringify(db.habitEntries[date][id])):null,day=db.days?.[date],beforeCheck=day?.habitChecks?.[id];
 setHabitEntry(date,id,status,note);
 try{await save(true);return true}
 catch(error){
  if(!isRecord(db.habitEntries[date]))db.habitEntries[date]={};
  if(before)db.habitEntries[date][id]=before;else delete db.habitEntries[date][id];
  if(!Object.keys(db.habitEntries[date]).length)delete db.habitEntries[date];
  if(day){if(beforeCheck)day.habitChecks[id]=true;else delete day.habitChecks[id]}
  alert("Не удалось сохранить отметку привычки. Изменения отменены.");console.error(error);return false;
 }
}
function habitManagerHTML(){
 const habits=db.habits||[],active=habits.filter(h=>h.status!=="archived"&&h.active!==false),archived=habits.filter(h=>h.status==="archived"||h.active===false);
 const row=habit=>'<div class="habit-manager-row"><span class="habit-manager-icon">'+esc(habit.icon||"•")+'</span><span class="habit-manager-copy"><strong>'+esc(habit.name)+'</strong><small>'+esc(habitScheduleText(habit.schedule))+(habit.status==="archived"||habit.active===false?" · архив":"")+'</small></span><button class="mini" data-habit-manage="'+esc(habit.id)+'">Настроить</button></div>';
 return(active.length?active.map(row).join(""):'<p class="subtle">Постоянных привычек пока нет.</p>')+(archived.length?'<details class="habit-archive"><summary>Архив · '+archived.length+'</summary>'+archived.map(row).join('')+'</details>':'');
}
function bindHabitManager(){
 app.querySelector("#habit-add")?.addEventListener("click",()=>editHabitProfile(null));
 app.querySelectorAll("[data-habit-manage]").forEach(button=>button.onclick=()=>editHabitProfile(button.dataset.habitManage));
}
async function setHabitArchived(id,archived,sourceModal=null){
 const habit=habitProfile(id);if(!habit)return false;
 const snapshot=JSON.stringify(db),wasArchived=habit.status==="archived"||habit.active===false;
 if(wasArchived===archived){sourceModal?.remove();return true}
 habit.active=!archived;habit.status=archived?"archived":"active";habit.archivedAt=archived?(habit.archivedAt||new Date().toISOString()):null;habit.updatedAt=new Date().toISOString();
 syncHabitTodaySnapshot(habit);
 try{
  await save(true);sourceModal?.remove();render();return true;
 }catch(error){
  db=JSON.parse(snapshot);ensureTemplate();
  alert("Не удалось изменить состояние привычки. Все изменения отменены.");
  console.error(error);return false;
 }
}
async function deleteHabitPermanently(id,sourceModal=null){
 const registered=habitProfile(id);
 const snapshotHabit=Object.values(db.days||{}).map(day=>(day.habitDefinitions||[]).find(item=>item.id===id)).find(Boolean);
 const name=registered?.name||snapshotHabit?.name||"эту привычку";
 if(!registered&&!snapshotHabit)return false;
 const linked=(db.challenges||[]).filter(challenge=>challenge.linkedHabitId===id);
 const detail=linked.length
  ?" Связанные челленджи останутся самостоятельными: их отметки и комментарии будут перенесены в их собственные записи."
  :"";
 if(!confirm("Удалить «"+name+"» навсегда? История этой привычки, отметки и заметки будут удалены."+detail))return false;
 const snapshot=JSON.stringify(db);
 try{
  const dates=new Set([...Object.keys(db.days||{}),...Object.keys(db.habitEntries||{})]);
  for(const challenge of linked){
   const records=challengeRecords(challenge);
   for(const date of dates){
    const entry=getHabitEntry(date,id);
    if(entry.status!=="pending"||String(entry.note||"").trim()){
     records[date]={status:entry.status||"pending",note:String(entry.note||""),updatedAt:entry.updatedAt||null};
    }
   }
   challenge.linkedHabitId=null;
  }
  db.habits=(db.habits||[]).filter(item=>item.id!==id);
  for(const day of Object.values(db.days||{})){
   if(Array.isArray(day.habitDefinitions))day.habitDefinitions=day.habitDefinitions.filter(item=>item.id!==id);
   if(day.habitChecks)delete day.habitChecks[id];
  }
  for(const template of db.templates||[]){
   if(Array.isArray(template.habitDefinitions))template.habitDefinitions=template.habitDefinitions.filter(item=>item.id!==id);
  }
  if(db.template&&Array.isArray(db.template.habitDefinitions))db.template.habitDefinitions=db.template.habitDefinitions.filter(item=>item.id!==id);
  for(const date of Object.keys(db.habitEntries||{})){
   if(db.habitEntries[date])delete db.habitEntries[date][id];
   if(db.habitEntries[date]&&!Object.keys(db.habitEntries[date]).length)delete db.habitEntries[date];
  }
  if(!(db.habits||[]).some(item=>item.status!=="archived"&&item.active!==false))db.habitsEnabled=false;
  if(selectedHabitId===id)selectedHabitId=null;
  await save(true);
  sourceModal?.remove();
  if(screen==="habit")screen="day";
  render();
  return true;
 }catch(error){
  db=JSON.parse(snapshot);ensureTemplate();
  alert("Не удалось удалить привычку. Все данные восстановлены.");
  console.error(error);return false;
 }
}
function syncHabitTodaySnapshot(habit){
 const day=db.days?.[today()];if(!day)return;
 if(!Array.isArray(day.habitDefinitions))day.habitDefinitions=[];
 const index=day.habitDefinitions.findIndex(item=>item.id===habit.id);
 if(habit.status==="archived"||habit.active===false){if(index>=0)day.habitDefinitions.splice(index,1);return}
 if(index>=0)day.habitDefinitions[index]=JSON.parse(JSON.stringify(habit));else day.habitDefinitions.push(JSON.parse(JSON.stringify(habit)));
}
function editHabitProfile(id){
 const existing=habitProfile(id),habit=existing?JSON.parse(JSON.stringify(existing)):null,schedule=normaliseSchedule(habit?.schedule);
 const weekdayNames=[{id:1,name:"Пн"},{id:2,name:"Вт"},{id:3,name:"Ср"},{id:4,name:"Чт"},{id:5,name:"Пт"},{id:6,name:"Сб"},{id:7,name:"Вс"}];
 const weekdays=weekdayNames.map(day=>'<label class="weekday-option"><input type="checkbox" data-habit-weekday value="'+day.id+'" '+(schedule.weekdays.includes(day.id)?"checked":"")+'><span>'+day.name+'</span></label>').join("");
 const el=modal('<h2>'+(habit?'Настроить привычку':'Новая привычка')+'</h2><div class="field"><label for="habit-profile-name">Название</label><input id="habit-profile-name" maxlength="80" value="'+esc(habit?.name||"")+'" placeholder="Например, чтение"></div><div class="field"><label for="habit-profile-icon">Значок</label><input id="habit-profile-icon" maxlength="6" value="'+esc(habit?.icon||"•")+'"></div><div class="field"><label for="habit-profile-description">Описание</label><textarea id="habit-profile-description" rows="2" maxlength="1200">'+esc(habit?.description||"")+'</textarea></div><div class="field"><label for="habit-profile-start">Начало отслеживания</label><input id="habit-profile-start" type="date" value="'+esc(habit?.startDate||today())+'" max="'+today()+'"></div><div class="field"><label for="habit-schedule-type">Расписание</label><select id="habit-schedule-type"><option value="daily" '+(schedule.type==="daily"?"selected":"")+'>Каждый день</option><option value="weekdays" '+(schedule.type==="weekdays"?"selected":"")+'>Выбранные дни недели</option><option value="weekly" '+(schedule.type==="weekly"?"selected":"")+'>Несколько раз в неделю</option></select></div><div class="field" id="habit-weekdays-field" '+(schedule.type==="weekdays"?"":"hidden")+'><label>Дни недели</label><div class="weekday-options">'+weekdays+'</div></div><div class="field" id="habit-times-field" '+(schedule.type==="weekly"?"":"hidden")+'><label for="habit-times-per-week">Цель в неделю</label><input id="habit-times-per-week" type="number" min="1" max="7" step="1" value="'+(schedule.timesPerWeek||3)+'"></div><label class="template-primary-choice"><input id="habit-profile-active" type="checkbox" '+(habit?.status==="archived"||habit?.active===false?"":"checked")+'> Активная привычка</label><p class="form-error" id="habit-profile-error" role="alert" hidden></p><button class="primary" id="habit-profile-save">Сохранить</button>'+(habit?'<button class="danger-action" type="button" data-habit-profile-delete>Удалить навсегда</button><button class="secondary" data-habit-profile-close>Закрыть</button>':''));
 const type=el.querySelector("#habit-schedule-type"),weekdaysField=el.querySelector("#habit-weekdays-field"),timesField=el.querySelector("#habit-times-field"),error=el.querySelector("#habit-profile-error"),saveButton=el.querySelector("#habit-profile-save");
 const syncSchedule=()=>{weekdaysField.hidden=type.value!=="weekdays";timesField.hidden=type.value!=="weekly"};type.onchange=syncSchedule;
 el.querySelector("[data-habit-profile-close]")?.addEventListener("click",()=>el.remove());
 el.querySelector("[data-habit-profile-delete]")?.addEventListener("click",()=>{void deleteHabitPermanently(id,el)});
 saveButton.onclick=async()=>{
  const name=el.querySelector("#habit-profile-name").value.trim(),startDate=el.querySelector("#habit-profile-start").value,active=el.querySelector("#habit-profile-active").checked;
  if(!name){error.textContent="Введи название привычки.";error.hidden=false;el.querySelector("#habit-profile-name").focus();return}
  if(!isValidDateKey(startDate)||startDate>today()){error.textContent="Дата начала должна быть сегодняшней или прошедшей.";error.hidden=false;return}
  const selectedWeekdays=Array.from(el.querySelectorAll("[data-habit-weekday]:checked")).map(input=>Number(input.value));
  if(type.value==="weekdays"&&!selectedWeekdays.length){error.textContent="Выбери хотя бы один день недели.";error.hidden=false;return}
  const times=Number(el.querySelector("#habit-times-per-week").value);
  if(type.value==="weekly"&&(!Number.isInteger(times)||times<1||times>7)){error.textContent="Укажи цель от 1 до 7 раз в неделю.";error.hidden=false;return}
  const previousHabits=JSON.parse(JSON.stringify(db.habits||[])),todayDay=db.days?.[today()],previousDefinitions=todayDay?JSON.parse(JSON.stringify(todayDay.habitDefinitions||[])):null,previousEnabled=db.habitsEnabled;
  const idValue=habit?.id||crypto.randomUUID(),nextSchedule={type:type.value,weekdays:type.value==="weekdays"?selectedWeekdays:[],timesPerWeek:type.value==="weekly"?times:null},effectiveDate=habit?today():startDate,scheduleHistory=habit?updateScheduleHistory(habit,nextSchedule,effectiveDate):[{fromDate:startDate,schedule:normaliseSchedule(nextSchedule)}],next={...(habit||{}),id:idValue,name,icon:el.querySelector("#habit-profile-icon").value.trim()||"•",description:el.querySelector("#habit-profile-description").value.trim(),startDate,active,status:active?"active":"archived",schedule:normaliseSchedule(nextSchedule),scheduleHistory,createdAt:habit?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString(),archivedAt:active?null:(habit?.archivedAt||new Date().toISOString())};
  const index=(db.habits||[]).findIndex(item=>item.id===idValue);if(index>=0)db.habits[index]=next;else db.habits.push(next);
  if(!habit&&active)db.habitsEnabled=true;syncHabitTodaySnapshot(next);
  saveButton.disabled=true;saveButton.textContent="Сохранение…";
  try{await save(true);el.remove();render()}
  catch(saveError){db.habits=previousHabits;db.habitsEnabled=previousEnabled;if(todayDay)todayDay.habitDefinitions=previousDefinitions||[];error.textContent="Не удалось сохранить привычку. Изменения отменены.";error.hidden=false;saveButton.disabled=false;saveButton.textContent="Сохранить";console.error(saveError)}
 };
}
function openHabitDate(habit,date){
 if(!habitIsScheduled(habit,date)||date>today())return;
 const initial=getHabitEntry(date,habit.id),archived=habit.status==="archived";
 const el=modal('<div class="challenge-modal-kicker">ПРИВЫЧКА</div><h2>'+fmt(date,{weekday:"long",day:"numeric",month:"long",year:"numeric"})+'</h2><div class="field"><label for="habit-date-status">Результат</label><select id="habit-date-status"><option value="pending" '+(initial.status==="pending"?"selected":"")+'>Не отмечено</option><option value="done" '+(initial.status==="done"?"selected":"")+'>Выполнено</option><option value="missed" '+(initial.status==="missed"?"selected":"")+'>Не выполнено</option><option value="skipped" '+(initial.status==="skipped"?"selected":"")+'>Пропущено</option></select></div><div class="field"><label for="habit-date-note">Комментарий</label><textarea id="habit-date-note" rows="3" maxlength="1200" placeholder="Заметка за этот день">'+esc(initial.note||"")+'</textarea></div><p class="subtle">'+(archived?"Привычка в архиве. Историю всё ещё можно просматривать и исправлять.":"Пустая отметка не считается автоматически пропуском.")+'</p><p class="form-error" id="habit-date-error" role="alert" hidden></p><button class="primary" id="habit-date-save">Сохранить</button><button class="secondary" data-habit-date-close>Закрыть</button>');
 const button=el.querySelector("#habit-date-save"),error=el.querySelector("#habit-date-error");
 el.querySelector("[data-habit-date-close]").onclick=()=>el.remove();
 button.onclick=async()=>{
  const status=el.querySelector("#habit-date-status").value,note=el.querySelector("#habit-date-note").value.trim();
  button.disabled=true;button.textContent="Сохранение…";
  const ok=await persistHabitEntry(date,habit.id,status,note);
  if(ok){el.remove();renderHabitDetail()}else{error.textContent="Не удалось сохранить отметку. Изменения отменены.";error.hidden=false;button.disabled=false;button.textContent="Сохранить"}
 };
}
function renderHabitDetail(){
 const habit=habitProfile(selectedHabitId);
 if(!habit){screen="settings";renderSettings();return}
 const [year,month]=habitCalendarMonth.split("-").map(Number),first=new Date(year,month-1,1,12),offset=(first.getDay()+6)%7,days=new Date(year,month,0,12).getDate(),cells=[];
 for(let i=0;i<offset;i++)cells.push('<div class="habit-day rest" aria-hidden="true"></div>');
 for(let number=1;number<=days;number++){
  const date=dateKey(new Date(year,month-1,number,12)),scheduled=habitIsScheduled(habit,date);
  if(!scheduled){cells.push('<div class="habit-day rest" aria-hidden="true">'+number+'</div>');continue}
  const entry=getHabitEntry(date,habit.id),future=date>today(),status=entry.status||"pending";
  cells.push('<button class="habit-day '+status+(date===today()?" is-current":"")+(future?" is-future":"")+'" data-habit-date="'+date+'" '+(future?"disabled":"")+' aria-label="'+esc(fmt(date,{weekday:"long",day:"numeric",month:"long"})+": "+habitStatusLabel(status))+'"><span>'+number+'</span><i>'+(status==="done"?"✓":status==="missed"?"×":status==="skipped"?"–":"")+'</i>'+(entry.note?'<b aria-label="Есть комментарий">•</b>':"")+'</button>');
 }
 const monday=shift(today(),-((fromKey(today()).getDay()+6)%7)),week=habitRangeStats(habit,monday,today()),monthStats=habitRangeStats(habit,today().slice(0,7)+"-01",today()),yearStats=habitRangeStats(habit,today().slice(0,4)+"-01-01",today()),allStats=habitRangeStats(habit,habit.startDate,today());
 const statsCard=(title,stats)=>'<div class="habit-stat"><strong>'+(stats.percentage===null?"—":stats.percentage+"%")+'</strong><span>'+title+'</span><small>'+stats.done+'/'+stats.total+' выполнено</small></div>';
 app.innerHTML='<main class="shell"><div class="habit-detail-top"><button class="mini" data-habit-back>‹ Назад</button><button class="mini" data-habit-edit>Настроить</button></div>'+header(habit.icon+" "+habit.name,"ПРИВЫЧКА")+'<section class="panel"><p class="subtle">'+esc(habitScheduleText(habit.schedule))+' · с '+fmt(habit.startDate,{day:"numeric",month:"long",year:"numeric"})+'</p>'+(habit.description?'<p>'+esc(habit.description)+'</p>':"")+(habit.status==="archived"?'<p class="subtle">Привычка находится в архиве.</p>':"")+'<div class="habit-stats-grid">'+statsCard("Эта неделя",week)+statsCard("Этот месяц",monthStats)+statsCard("Этот год",yearStats)+statsCard("За всё время",allStats)+'</div><div class="stat-grid"><div><strong>'+allStats.missed+'</strong><span>не выполнено</span></div><div><strong>'+allStats.skipped+'</strong><span>пропущено</span></div><div><strong>'+allStats.pending+'</strong><span>не отмечено</span></div></div></section><section class="panel"><div class="month-nav"><button class="icon-btn" data-habit-month-prev aria-label="Предыдущий месяц">‹</button><strong>'+new Intl.DateTimeFormat("ru-RU",{month:"long",year:"numeric"}).format(first)+'</strong><button class="icon-btn" data-habit-month-next '+(habitCalendarMonth>=monthKey(today())?"disabled":"")+' aria-label="Следующий месяц">›</button></div><div class="calendar-grid weekdays">'+["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map(day=>'<span>'+day+'</span>').join("")+'</div><div class="habit-calendar-grid">'+cells.join("")+'</div><div class="calendar-legend"><span>✓ Выполнено</span><span>× Не выполнено</span><span>– Пропущено</span><span>Пусто — не отмечено</span></div></section>'+nav()+'</main>';
 app.querySelector("[data-habit-back]").onclick=()=>{screen="day";selectedDate=today();render()};
 app.querySelector("[data-habit-edit]").onclick=()=>editHabitProfile(habit.id);
 app.querySelector("[data-habit-month-prev]").onclick=()=>{const date=new Date(year,month-2,1,12);habitCalendarMonth=dateKey(date).slice(0,7);renderHabitDetail()};
 app.querySelector("[data-habit-month-next]").onclick=()=>{if(habitCalendarMonth<monthKey(today())){const date=new Date(year,month,1,12);habitCalendarMonth=dateKey(date).slice(0,7);renderHabitDetail()}};
 app.querySelectorAll("[data-habit-date]").forEach(button=>button.onclick=()=>openHabitDate(habit,button.dataset.habitDate));
 bindNav();
}
function renderCalendar(){
 const [y,m]=calendarMonth.split("-").map(Number),first=new Date(y,m-1,1,12),offset=(first.getDay()+6)%7,days=new Date(y,m,0,12).getDate(),cells=[];
 for(let i=0;i<offset;i++)cells.push('<div class="cal-cell blank" aria-hidden="true"></div>');
 for(let n=1;n<=days;n++){
  const k=dateKey(new Date(y,m-1,n,12)),d=getDay(k),p=progress(d),future=k>today();
  const label=fmt(k,{weekday:"long",day:"numeric",month:"long"})+(p!==null?", "+p+"% выполнения":d?", есть запись без оценки":", нет записи");
  const marker=p!==null?'<i class="cal-dot '+(p>=(Number(db.threshold)||70)?"good":p>=50?"mid":"low")+'" aria-hidden="true"></i>':d?'<i class="cal-dot record" aria-hidden="true"></i>':"";
  cells.push('<button class="cal-cell '+(k===selectedDate?"selected ":"")+(future?"future ":"")+(d?"has-record":"")+'" data-date="'+k+'" aria-label="'+esc(label)+'" '+(future?"disabled":"")+'><span>'+n+'</span>'+marker+'</button>');
 }
 app.innerHTML='<main class="shell">'+header("Календарь","ИСТОРИЯ")+'<section class="panel calendar-panel"><div class="month-nav"><button class="icon-btn" data-month-prev aria-label="Предыдущий месяц">‹</button><strong>'+new Intl.DateTimeFormat("ru-RU",{month:"long",year:"numeric"}).format(first)+'</strong><button class="icon-btn" data-month-next aria-label="Следующий месяц" '+(calendarMonth>=monthKey(today())?"disabled":"")+'>›</button></div><div class="calendar-grid weekdays" aria-hidden="true">'+["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map(x=>'<span>'+x+'</span>').join("")+'</div><div class="calendar-grid">'+cells.join("")+'</div><div class="calendar-legend"><span><i class="cal-dot good"></i> '+(Number(db.threshold)||70)+'% и выше</span>'+(Number(db.threshold||70)>50?'<span><i class="cal-dot mid"></i> 50–'+((Number(db.threshold)||70)-1)+'%</span>':'')+'<span><i class="cal-dot low"></i> Ниже 50%</span><span><i class="cal-dot record"></i> Есть запись</span></div></section><button class="secondary full" data-today>Вернуться к сегодняшнему дню</button>'+nav()+'</main>';
 app.querySelector("[data-month-prev]").onclick=()=>{const d=new Date(y,m-2,1,12);calendarMonth=dateKey(d).slice(0,7);render()};
 app.querySelector("[data-month-next]").onclick=()=>{if(calendarMonth<monthKey(today())){const d=new Date(y,m,1,12);calendarMonth=dateKey(d).slice(0,7);render()}};
 app.querySelectorAll("[data-date]").forEach(b=>b.onclick=()=>{selectedDate=b.dataset.date;screen="day";render()});
 app.querySelector("[data-today]").onclick=()=>{selectedDate=today();screen="day";render()};
 bindNav();
}function bindNav(){app.querySelectorAll("[data-screen]").forEach(b=>{b.classList.toggle("active",b.dataset.screen==="settings"?(screen==="settings"||screen==="plannerSettings"):b.dataset.screen===screen);b.onclick=()=>{screen=b.dataset.screen;if(screen==="day")selectedDate=today();if(screen==="challenge"){selectedChallengeId=null;challengeCalendarExpanded=false}render()}})}
function rangeStats(start,end){const keys=Object.keys(db.days||{}).filter(k=>k>=start&&k<=end&&k<=today()).sort(),scores=keys.map(k=>progress(db.days[k])).filter(x=>x!==null),average=scores.length?Math.round(scores.reduce((sum,x)=>sum+x,0)/scores.length):null;return{keys,scores,average,successful:scores.filter(x=>x>=(Number(db.threshold)||70)).length,best:keys.map(k=>({key:k,value:progress(db.days[k])})).filter(x=>x.value!==null).sort((a,b)=>b.value-a.value)[0]||null}}
function streakStats(threshold){const dates=Object.keys(db.days||{}).filter(k=>k<=today()&&progress(db.days[k])!==null).sort();let best=0,run=0,previous=null;for(const k of dates){const p=progress(db.days[k]);if(p>=threshold){run=previous&&shift(previous,1)===k?run+1:1;best=Math.max(best,run)}else run=0;previous=k}let cursor=today(),todayRecord=db.days[cursor],todayProgress=todayRecord?progress(todayRecord):null;if(!todayRecord||(!todayRecord.completedAt&&(todayProgress===null||todayProgress<threshold)))cursor=shift(cursor,-1);let current=0;for(;;){const d=db.days[cursor],p=d?progress(d):null;if(p===null||p<threshold)break;current++;cursor=shift(cursor,-1)}return{current,best}}
function analyticsChallengePanel(){
 const challenges=(db.challenges||[]).filter(challenge=>challenge.status!=="archived").sort((a,b)=>(Number(a.sortOrder)||0)-(Number(b.sortOrder)||0));
 const rows=challenges.map(challenge=>{
  const stats=challengeStats(challenge),percent=stats.percentage===null?0:stats.percentage,state=challengeStateLabel(challenge);
  return '<button type="button" class="analytics-challenge-row" data-analytics-challenge="'+esc(challenge.id)+'"><span class="analytics-challenge-copy"><strong>'+esc(challenge.name)+'</strong><small>'+esc(state)+' · '+stats.creditedDone+'/'+stats.total+' к полной цели · осталось '+stats.remaining+'</small><span class="track"><span class="fill" style="width:'+percent+'%"></span></span></span><b>'+percent+'%</b></button>';
 }).join("");
 return '<section class="panel"><div class="panel-heading"><h2>Челленджи</h2><span class="subtle">'+challenges.length+' всего</span></div>'+(rows||'<p class="subtle">Пока нет челленджей.</p>')+'</section>';
}

function renderAnalytics(){const now=fromKey(today()),monthStart=today().slice(0,7)+'-01',monday=new Date(now);monday.setDate(monday.getDate()-(monday.getDay()+6)%7);const weekStart=dateKey(monday),week=rangeStats(weekStart,today()),month=rangeStats(monthStart,today()),entries=Object.keys(db.days||{}).filter(k=>k<=today()).sort(),scores=entries.map(k=>progress(db.days[k])).filter(x=>x!==null),mean=scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length):null,threshold=Number(db.threshold)||70,streaks=streakStats(threshold);let totalTasks=0,doneTasks=0,totalHabits=0,doneHabits=0;const sectionStats={};for(const k of entries){const d=db.days[k];for(const s of d.sections||[]){if(!sectionStats[s.id])sectionStats[s.id]={name:s.name,total:0,done:0};for(const t of s.tasks||[]){if(t.status==='na')continue;const w=Number(t.weight)||1;sectionStats[s.id].total+=w;totalTasks+=w;if(t.done){sectionStats[s.id].done+=w;doneTasks+=w}}}}const recent=Array.from({length:7},(_,i)=>{const k=shift(today(),i-6),d=db.days[k],p=d?progress(d):null;return{k,p}});const bars=recent.map(x=>'<div class="analytics-day"><div class="analytics-bar-wrap"><div class="analytics-bar '+(x.p===null?'empty':x.p>=threshold?'good':'')+'" style="height:'+(x.p===null?3:x.p)+'%"></div></div><span>'+fromKey(x.k).getDate()+'</span></div>').join('');const sections=Object.values(sectionStats).map(s=>{const p=s.total?Math.round(s.done/s.total*100):0;return '<div class="analytics-section"><div class="progress-row"><span>'+esc(s.name)+'</span><strong>'+p+'%</strong></div><div class="track"><div class="fill" style="width:'+p+'%"></div></div></div>'}).join('');const monthDays=month.keys.map(k=>({k,p:progress(db.days[k])}));const monthBars=monthDays.map(x=>'<div class="month-day"><div class="month-bar '+(x.p===null?'empty':x.p>=threshold?'good':'')+'" style="height:'+Math.max(3,Math.round((x.p||0)*.62))+'%"></div><span>'+fromKey(x.k).getDate()+'</span></div>').join('');const habitTotals=(db.habits||[]).reduce((sum,habit)=>{const stats=habitRangeStats(habit,habit.startDate,today());sum.total+=stats.total;sum.done+=stats.done;return sum},{total:0,done:0});totalHabits=habitTotals.total;doneHabits=habitTotals.done;
const habitRows=(db.habits||[]).map(habit=>{
 const weekStats=habitRangeStats(habit,weekStart,today()),monthStats=habitRangeStats(habit,monthStart,today());
 const amount=stats=>stats.total?stats.done+"/"+stats.total:"—",percentage=stats=>stats.percentage===null?"—":stats.percentage+"%";
 const archived=habit.status==="archived"||habit.active===false;
 return '<button type="button" class="analytics-habit-row" data-analytics-habit="'+esc(habit.id)+'"><span class="analytics-habit-icon">'+esc(habit.icon||"•")+'</span><span class="analytics-habit-copy"><strong>'+esc(habit.name)+'</strong><small>'+esc(habitScheduleText(habit.schedule))+(archived?" · архив":"")+'</small><span class="analytics-habit-periods"><span><small>Неделя</small><b>'+amount(weekStats)+'</b><em>'+percentage(weekStats)+'</em></span><span><small>Месяц</small><b>'+amount(monthStats)+'</b><em>'+percentage(monthStats)+'</em></span></span></span><span class="analytics-habit-arrow" aria-hidden="true">›</span></button>';
}).join("");
const habitsPanel='<section class="panel"><div class="panel-heading"><h2>Ключевые привычки</h2><span class="subtle">'+(db.habits||[]).length+' всего</span></div><div class="stat-grid"><div><strong>'+doneHabits+'</strong><span>выполнено</span></div><div><strong>'+totalHabits+'</strong><span>всего плановых отметок</span></div></div>'+(habitRows||'<p class="subtle">Пока нет ключевых привычек. Добавь их в настройках.</p>')+'</section>';
app.innerHTML='<main class="shell">'+header("Аналитика","30 DAYS")+'<section class="panel"><h2>Общий обзор</h2><div class="stat-grid"><div><strong>'+entries.length+'</strong><span>дней с записями</span></div><div><strong>'+(mean===null?'—':mean+'%')+'</strong><span>среднее выполнение</span></div><div><strong>'+scores.filter(x=>x>=threshold).length+'</strong><span>успешных дней</span></div><div><strong>'+Math.round(doneTasks)+'/'+Math.round(totalTasks)+'</strong><span>баллов задач</span></div></div></section><section class="panel"><h2>Серии успешных дней</h2><div class="stat-grid"><div><strong>'+streaks.current+'</strong><span>текущая серия</span></div><div><strong>'+streaks.best+'</strong><span>лучшая серия</span></div></div></section><section class="panel"><h2>Эта неделя</h2><div class="stat-grid"><div><strong>'+(week.average===null?'—':week.average+'%')+'</strong><span>среднее выполнение</span></div><div><strong>'+week.successful+'</strong><span>успешных дней</span></div><div><strong>'+week.scores.length+'/7</strong><span>дней с оценкой</span></div><div><strong>'+(week.best?week.best.value+'%':'—')+'</strong><span>лучший день</span></div></div><p class="subtle">'+fmt(weekStart,{day:'numeric',month:'short'})+' — '+fmt(today(),{day:'numeric',month:'short'})+'</p></section><section class="panel"><h2>Последние 7 дней</h2><div class="analytics-chart">'+bars+'</div></section><section class="panel"><h2>Этот месяц</h2><div class="stat-grid"><div><strong>'+(month.average===null?'—':month.average+'%')+'</strong><span>среднее выполнение</span></div><div><strong>'+month.successful+'</strong><span>успешных дней</span></div><div><strong>'+month.scores.length+'</strong><span>дней с оценкой</span></div><div><strong>'+(month.best?month.best.value+'%':'—')+'</strong><span>лучший результат</span></div></div><p class="subtle">'+new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(now)+'</p>'+(monthBars?'<div class="month-chart">'+monthBars+'</div>':'<p class="subtle">В этом месяце пока нет оценённых дней.</p>')+'</section><section class="panel"><h2>По разделам</h2>'+(sections||'<p class="subtle">Пока недостаточно данных.</p>')+'</section>'+habitsPanel+analyticsChallengePanel()+'<button class="secondary full" data-open-calendar>Открыть календарь</button>'+nav()+'</main>';app.querySelectorAll("[data-analytics-challenge]").forEach(button=>button.onclick=()=>{selectedChallengeId=button.dataset.analyticsChallenge;challengeCalendarExpanded=false;screen="challenge";render()});app.querySelectorAll("[data-analytics-habit]").forEach(button=>button.onclick=()=>{const id=button.dataset.analyticsHabit;if(!habitProfile(id))return;selectedHabitId=id;habitCalendarMonth=monthKey(today());screen="habit";render()});app.querySelector("[data-open-calendar]").onclick=()=>{calendarMonth=monthKey(selectedDate);screen="calendar";render()};bindNav()}
async function resetPersonalData(){
 if(!confirm("Сбросить все личные данные 30 DAYS на этом устройстве? Будут удалены дни, задачи, привычки, челленджи и пользовательские шаблоны. Это действие нельзя отменить без резервной копии."))return;
 if(!confirm("Подтверди сброс. Резервная копия сохранена отдельно?"))return;
 const previous=db,controls=Array.from(app.querySelectorAll("button,input,select")),disabled=controls.map(control=>control.disabled);
 controls.forEach(control=>control.disabled=true);
 const button=app.querySelector("#data-reset");if(button)button.textContent="Сброс…";
 try{
  await saveQueue.catch(()=>{});
  const fresh=emptyDB();db=fresh;ensureTemplate();db.days[today()]=createDay(today());
  const snapshot=JSON.parse(JSON.stringify(db));
  const write=saveQueue.catch(()=>{}).then(()=>writeDB(snapshot));saveQueue=write;
  await write;
  if(idb){try{localStorage.removeItem(key)}catch(error){console.warn("Не удалось удалить устаревшую локальную копию.",error)}}
  try{localStorage.removeItem(CHALLENGE_DEMO_KEY)}catch{}
  selectedDate=today();screen="day";render();
  alert("Готово. 30 DAYS теперь настроено как при первом запуске.");
 }catch(error){
  db=previous;console.error(error);
  controls.forEach((control,index)=>{if(control.isConnected)control.disabled=disabled[index]});
  const resetButton=app.querySelector("#data-reset");if(resetButton){resetButton.disabled=false;resetButton.textContent="Сбросить мои данные"}
  alert("Не удалось завершить сброс. Прежние данные восстановлены в приложении: "+error.message);
 }
}
function wallpaperPreviewStyle(){
 const layer=backgroundSettings.mode==="image"&&backgroundObjectUrl?'url("'+backgroundObjectUrl+'")':backgroundSettings.mode==="photo"?'url("'+(PHOTO_WALLPAPERS[backgroundSettings.photo]||PHOTO_WALLPAPERS["mountain-lake"]).src+'")':backgroundSettings.mode==="preset"?(WALLPAPER_PRESETS[backgroundSettings.preset]||WALLPAPER_PRESETS.aurora):"linear-gradient(145deg,#1D242C,#111923)";
 return "background-image:linear-gradient(rgba(8,14,20,"+(backgroundSettings.dim/100)+"),rgba(8,14,20,"+(backgroundSettings.dim/100)+")),"+layer;
}
function wallpaperSettingsMarkup(){
 const presets=[["aurora","Северное сияние"],["ocean","Глубина"],["violet","Сумерки"],["ember","Тёплый свет"],["graphite","Графит"]];
 const photos=Object.entries(PHOTO_WALLPAPERS);
 return '<div class="wallpaper-settings"><div class="wallpaper-subheading"><h3>Фон приложения</h3><span class="appearance-kicker">На всех экранах</span></div><p class="subtle">Выбери художественный фон или фотографию. Настройка применяется к ежедневнику, челленджам, аналитике и настройкам.</p><div class="wallpaper-preview" id="wallpaper-preview" style="'+wallpaperPreviewStyle()+'"><span>30 DAYS</span><strong>'+(backgroundSettings.mode==="image"?"Твой фон":backgroundSettings.mode==="photo"?"Фотографический фон":backgroundSettings.mode==="preset"?"Художественный фон":"Стандартный фон")+'</strong><small>Предпросмотр оформления</small></div><div class="wallpaper-presets">'+presets.map(([value,label])=>'<button type="button" class="wallpaper-preset '+(backgroundSettings.mode==="preset"&&backgroundSettings.preset===value?"is-selected":"")+'" data-wallpaper-preset="'+value+'" aria-pressed="'+(backgroundSettings.mode==="preset"&&backgroundSettings.preset===value)+'"><span class="wallpaper-swatch swatch-'+value+'"></span><small>'+label+'</small></button>').join("")+'</div><h4 class="wallpaper-collection-title">Фотографические фоны</h4><div class="wallpaper-photo-grid">'+photos.map(([value,item])=>'<button type="button" class="wallpaper-photo-option '+(backgroundSettings.mode==="photo"&&backgroundSettings.photo===value?"is-selected":"")+'" data-wallpaper-photo="'+value+'" aria-pressed="'+(backgroundSettings.mode==="photo"&&backgroundSettings.photo===value)+'"><span class="wallpaper-photo-swatch" style="background-image:url(&quot;'+item.src+'&quot;)"></span><small>'+item.label+'</small></button>').join("")+'</div><label class="file-button wallpaper-upload" for="wallpaper-file"><span>＋</span> Загрузить фотографию</label><input id="wallpaper-file" type="file" accept="image/*" hidden><div class="wallpaper-dim-row"><label for="wallpaper-dim">Затемнение фона</label><strong id="wallpaper-dim-value">'+backgroundSettings.dim+'%</strong></div><input id="wallpaper-dim" class="wallpaper-slider" type="range" min="0" max="85" step="1" value="'+backgroundSettings.dim+'"><div class="wallpaper-dim-labels"><small>Больше изображения</small><small>Выше контраст текста</small></div><button type="button" class="secondary full" id="wallpaper-clear" '+(backgroundSettings.mode==="none"?"disabled":"")+'>Вернуть стандартный фон</button><p class="subtle settings-save-status" id="wallpaper-status" role="status" aria-live="polite">Изображение сжимается и хранится локально на этом устройстве. Оно включается в резервную копию.</p></div>';
}

function bindWallpaperSettings(){
 const status=app.querySelector("#wallpaper-status"),preview=app.querySelector("#wallpaper-preview"),fileInput=app.querySelector("#wallpaper-file"),slider=app.querySelector("#wallpaper-dim"),dimLabel=app.querySelector("#wallpaper-dim-value"),clear=app.querySelector("#wallpaper-clear");
 const show=(message,isError=false)=>{status.textContent=message;status.classList.toggle("is-error",isError)};
 const refresh=()=>{
  if(preview)preview.style.backgroundImage=wallpaperPreviewStyle().replace(/^background-image:/,"");
  if(dimLabel)dimLabel.textContent=backgroundSettings.dim+"%";
  app.querySelectorAll("[data-wallpaper-preset]").forEach(button=>{
   const selected=backgroundSettings.mode==="preset"&&backgroundSettings.preset===button.dataset.wallpaperPreset;
   button.classList.toggle("is-selected",selected);button.setAttribute("aria-pressed",String(selected));
  });
  app.querySelectorAll("[data-wallpaper-photo]").forEach(button=>{
   const selected=backgroundSettings.mode==="photo"&&backgroundSettings.photo===button.dataset.wallpaperPhoto;
   button.classList.toggle("is-selected",selected);button.setAttribute("aria-pressed",String(selected));
  });
  if(clear)clear.disabled=backgroundSettings.mode==="none";
 };
 app.querySelectorAll("[data-wallpaper-preset]").forEach(button=>button.onclick=()=>{
  backgroundSettings.mode="preset";backgroundSettings.preset=button.dataset.wallpaperPreset;
  try{saveBackgroundSettings();applyWallpaperLayer();refresh();show("Фон применён ко всему приложению.")}catch(error){show("Не удалось сохранить настройку фона.",true)}
 });
 app.querySelectorAll("[data-wallpaper-photo]").forEach(button=>button.onclick=()=>{
  backgroundSettings.mode="photo";backgroundSettings.photo=button.dataset.wallpaperPhoto;
  try{saveBackgroundSettings();applyWallpaperLayer();refresh();show("Фотографический фон применён ко всему приложению.")}catch(error){show("Не удалось сохранить настройку фона.",true)}
 });
 slider.oninput=()=>{
  const previous=backgroundSettings.dim,next=Number(slider.value);
  backgroundSettings.dim=next;
  try{saveBackgroundSettings();applyWallpaperLayer();refresh()}
  catch(error){backgroundSettings.dim=previous;slider.value=String(previous);refresh();show("Не удалось сохранить настройку затемнения.",true)}
 };
 fileInput.onchange=async()=>{
  const file=fileInput.files?.[0];if(!file)return;
  show("Подготавливаю изображение…");fileInput.disabled=true;
  try{await setBackgroundImage(file);refresh();show("Фотография сохранена на этом устройстве и применена ко всему приложению.")}
  catch(error){show(error.message||"Не удалось сохранить изображение.",true)}
  finally{fileInput.disabled=false;fileInput.value=""}
 };
 clear.onclick=async()=>{
  clear.disabled=true;show("Удаляю выбранный фон…");
  try{await removeStoredBackground();backgroundSettings.mode="none";saveBackgroundSettings();applyWallpaperLayer();refresh();show("Стандартный фон восстановлен.")}
  catch(error){show("Не удалось удалить фон. Попробуй ещё раз.",true);clear.disabled=false}
 };
 refresh();
}

function metricTypeLabel(type){return({number:"Количество",duration:"Продолжительность",interval:"Начало и конец",choice:"Выбор из вариантов",checkbox:"Отметка",scale:"Оценка 1–10",text:"Текст",reading:"Чтение",prayers:"Пять отметок"})[type]||"Количество"}
function metricDefinitionSummary(item){
 if(item.type==="reading")return item.mode==="both"?"Страницы и минуты":item.mode==="time"?"Время в минутах":"Количество страниц";
 if(item.type==="duration")return item.durationFormat==="hoursMinutes"?"Часы и минуты":"Минуты";
 return metricTypeLabel(item.type)+(item.unit?" · "+item.unit:"");
}
function metricSettingsMarkup(){
 const all=db.metricDefinitions||[],active=all.filter(item=>item.visible!==false),hidden=all.filter(item=>item.visible===false),archived=db.metricDefinitionArchive||[];
 const row=(item,index,isHidden)=>{
  const actions='<button type="button" class="mini" data-metric-move="'+(isHidden?'hidden':'active')+'" data-metric-id="'+esc(item.id)+'" data-direction="up" '+(index===0?'disabled':'')+' aria-label="Переместить вверх">↑ Выше</button><button type="button" class="mini" data-metric-move="'+(isHidden?'hidden':'active')+'" data-metric-id="'+esc(item.id)+'" data-direction="down" '+(index===(isHidden?hidden:active).length-1?'disabled':'')+' aria-label="Переместить вниз">↓ Ниже</button><button type="button" class="mini" data-metric-edit="'+esc(item.id)+'">Изменить</button><button type="button" class="mini" data-metric-toggle="'+esc(item.id)+'">'+(isHidden?'Показать':'Скрыть')+'</button>'+(!item.standard?'<button type="button" class="mini danger-mini" data-metric-archive="'+esc(item.id)+'">Убрать в архив</button>':"");
  return '<div class="metric-setting-row" data-metric-setting-row="'+esc(item.id)+'" style="--metric-accent:'+metricColorValue(item.color)+'"><span class="metric-setting-icon">'+esc(item.icon)+'</span><span class="metric-setting-copy"><strong>'+esc(item.title)+'</strong><small>'+esc(metricDefinitionSummary(item))+'</small></span><details class="metric-setting-menu"><summary aria-label="Действия с показателем">⋯</summary><div class="metric-setting-menu-content">'+actions+'</div></details></div>';
 };
 const archivedRows=archived.map(item=>'<div class="metric-setting-row metric-archived-row" data-metric-setting-row="'+esc(item.id)+'" style="--metric-accent:'+metricColorValue(item.color)+'"><span class="metric-setting-icon">'+esc(item.icon)+'</span><span class="metric-setting-copy"><strong>'+esc(item.title)+'</strong><small>'+esc(metricDefinitionSummary(item))+' · история сохранена</small></span><div class="metric-setting-actions"><button type="button" class="mini" data-metric-restore="'+esc(item.id)+'">Вернуть</button><button type="button" class="mini danger-mini" data-metric-purge="'+esc(item.id)+'">Удалить навсегда</button></div></div>').join("");
 const presets=hidden.filter(item=>item.standard),hiddenCustom=hidden.filter(item=>!item.standard);
 const presetCards=presets.map(item=>'<button type="button" class="metric-template-card" data-metric-template-add="'+esc(item.id)+'" style="--metric-accent:'+metricColorValue(item.color)+'"><span class="metric-template-icon">'+esc(item.icon)+'</span><span class="metric-template-copy"><strong>'+esc(item.title)+'</strong><small>'+esc(metricDefinitionSummary(item))+'</small></span><b aria-hidden="true">＋</b></button>').join("");
 return '<section class="panel metric-settings-panel"><div class="panel-heading"><h2>Показатели дня</h2><span class="reflection-settings-count">'+active.length+'</span></div><p class="subtle">На главном экране показываются только выбранные показатели. Готовые варианты можно добавить одним нажатием.</p><div class="metric-settings-list">'+(active.map((item,index)=>row(item,index,false)).join('')||'<p class="subtle">Показатели пока не добавлены.</p>')+'</div><div class="metric-template-section"><div class="panel-heading"><h3>Готовые показатели</h3></div><p class="subtle">Выбери нужные — они появятся на главном экране с уже настроенной карточкой.</p><div class="metric-template-grid">'+(presetCards||'<p class="subtle">Все готовые показатели уже добавлены.</p>')+'</div></div><button type="button" class="primary full" id="metric-add" '+(all.length>=60?'disabled':'')+'>＋ Создать свой показатель</button>'+(hiddenCustom.length?'<details class="metric-settings-hidden"><summary>Скрытые пользовательские · '+hiddenCustom.length+'</summary>'+hiddenCustom.map((item,index)=>row(item,index,true)).join('')+'</details>':'')+(archivedRows?'<details class="metric-settings-archive"><summary>Архив показателей · '+archived.length+'</summary>'+archivedRows+'</details>':'')+'<button type="button" class="secondary full" id="metric-defaults">Вернуть основной набор</button></section>';
}
async function persistMetricDefinitions(next,nextArchive=db.metricDefinitionArchive||[]){
 const previous=JSON.parse(JSON.stringify(db.metricDefinitions||[])),previousArchive=JSON.parse(JSON.stringify(db.metricDefinitionArchive||[]));
 db.metricDefinitions=normaliseMetricDefinitions(next);db.metricDefinitionArchive=normaliseMetricDefinitions(nextArchive);
 try{await save(true);renderPlannerSettings();return true}
 catch(error){db.metricDefinitions=previous;db.metricDefinitionArchive=previousArchive;renderPlannerSettings();alert("Не удалось сохранить показатели. Изменения отменены.");console.error(error);return false}
}
const METRIC_EDITOR_ICONS=["🌙","🌤️","🔥","🥩","👣","🏋️","🚴","🧘","⏱️","📵","🤲","📖","📚","🧠","💧","🫁","🧹","💻","✍️","🎯","⭐","🌿","🧴","🕌","☀️","💤","🍎","🧘‍♂️"];
function openMetricEditor(id=null){
 const current=id?(db.metricDefinitions||[]).find(item=>item.id===id):null;if(id&&!current)return;
 const item=current?JSON.parse(JSON.stringify(current)):{id:"metric-"+crypto.randomUUID(),title:"",icon:"✦",color:"turquoise",type:"number",layout:"compact",unit:"",mode:"pages",durationFormat:"minutes",options:[],visible:true,standard:false};
 const types=[
  ["number","Количество","123","Вводишь число: шаги, калории, граммы."],
  ["duration","Продолжительность","◷","Записываешь, сколько времени заняло занятие или действие."],
  ["interval","Начало и конец","↔","Указываешь два времени. Например, когда лёг и когда проснулся."],
  ["choice","Выбор из вариантов","☷","Создаёшь собственный список ответов и выбираешь один."],
  ["checkbox","Отметка","✓","Простое переключение: выполнено или нет."],
  ["scale","Оценка от 1 до 10","1–10","Оцениваешь показатель по шкале. Например, энергию или настроение."],
  ["text","Текст","Aa","Свободная запись своими словами."],
  ["reading","Чтение","📖","Можно учитывать страницы, время чтения или оба значения."]
 ];
 if(item.type==="prayers")types.unshift(["prayers","Пять отметок","🤲","Пять отдельных отметок — по одной для каждой молитвы."]);
 const colors=[["turquoise","Бирюзовый"],["blue","Голубой"],["violet","Фиолетовый"],["amber","Янтарный"],["coral","Коралловый"],["green","Зелёный"]];
 const colorMarkup=colors.map(([value,label])=>'<button type="button" class="metric-color-option '+(item.color===value?'is-selected':'')+'" data-metric-color="'+value+'" aria-label="'+label+'" aria-pressed="'+(item.color===value)+'"><span style="background:'+metricColorValue(value)+'"></span></button>').join("");
 const iconMarkup=METRIC_EDITOR_ICONS.map(value=>'<button type="button" class="metric-icon-option '+(item.icon===value?'is-selected':'')+'" data-metric-editor-icon="'+value+'" aria-label="Значок '+value+'">'+value+'</button>').join("");
 const typeMarkup=types.map(([value,label,icon,hint])=>'<button type="button" class="metric-type-option '+(item.type===value?'is-selected':'')+'" data-metric-type="'+value+'" aria-pressed="'+(item.type===value)+'"><span class="metric-type-symbol">'+icon+'</span><span class="metric-type-copy"><strong>'+label+'</strong><small>'+hint+'</small></span></button>').join("");
 const el=modal('<div class="metric-editor-heading"><span class="metric-editor-kicker">МОЙ ЕЖЕДНЕВНИК</span><h2>'+(current?"Настроить показатель":"Новый показатель")+'</h2></div><div class="field"><label for="metric-editor-title">Название</label><input id="metric-editor-title" maxlength="70" value="'+esc(item.title)+'" placeholder="Например, Вакуум"></div><div class="metric-editor-identity"><div><span class="metric-editor-label">Значок</span><button type="button" class="metric-icon-current" id="metric-editor-icon-open" aria-expanded="false"><span id="metric-editor-icon-current">'+esc(item.icon)+'</span><small>Выбрать</small></button></div><div><span class="metric-editor-label">Цвет</span><div class="metric-color-options">'+colorMarkup+'</div></div></div><input id="metric-editor-icon" type="hidden" value="'+esc(item.icon)+'"><input id="metric-editor-color" type="hidden" value="'+esc(item.color)+'"><div class="metric-icon-picker" id="metric-editor-icon-picker" hidden>'+iconMarkup+'</div><div class="field metric-editor-field"><label>Что будем записывать?</label><p class="metric-editor-description">Выбери подходящий способ учёта. Ниже есть короткое объяснение каждого варианта.</p><div class="metric-type-options" role="group" aria-label="Что будем записывать">'+typeMarkup+'</div></div><input id="metric-editor-type" type="hidden" value="'+esc(item.type)+'"><div class="field metric-editor-field"><label>Формат карточки</label><p class="metric-editor-description">Компактная занимает половину строки, широкая — всю строку.</p><div class="metric-layout-options" role="group" aria-label="Формат карточки"><button type="button" class="metric-layout-option '+(item.layout==="compact"?'is-selected':'')+'" data-metric-layout="compact" aria-pressed="'+(item.layout==="compact")+'"><span class="metric-layout-diagram metric-layout-diagram-compact"><i></i><i></i></span><span><strong>Компактная</strong><small>Половина строки</small></span></button><button type="button" class="metric-layout-option '+(item.layout!=="compact"?'is-selected':'')+'" data-metric-layout="wide" aria-pressed="'+(item.layout!=="compact")+'"><span class="metric-layout-diagram metric-layout-diagram-wide"><i></i><i></i></span><span><strong>Широкая</strong><small>Вся строка</small></span></button></div></div><input id="metric-editor-layout" type="hidden" value="'+(item.layout==="compact"?"compact":"wide")+'"><div class="field metric-editor-field" id="metric-editor-unit-wrap"><label id="metric-editor-unit-label" for="metric-editor-unit">В чём измеряем?</label><p class="metric-editor-description" id="metric-editor-unit-help">Например: шагов, ккал, граммов, страниц.</p><input id="metric-editor-unit" maxlength="20" value="'+esc(item.unit||'')+'" placeholder="Например, шагов"></div><div class="field metric-editor-field" id="metric-editor-duration-wrap"><label for="metric-editor-duration">Как записывать время?</label><p class="metric-editor-description">Выбери, как удобнее вводить продолжительность.</p><select id="metric-editor-duration"><option value="minutes" '+(item.durationFormat!=="hoursMinutes"?'selected':'')+'>Минуты</option><option value="hoursMinutes" '+(item.durationFormat==="hoursMinutes"?'selected':'')+'>Часы и минуты</option></select></div><div class="field metric-editor-field" id="metric-editor-mode-wrap"><label for="metric-editor-mode">Что учитывать при чтении?</label><select id="metric-editor-mode"><option value="pages" '+(item.mode==="pages"?'selected':'')+'>Только страницы</option><option value="time" '+(item.mode==="time"?'selected':'')+'>Только время</option><option value="both" '+(item.mode==="both"?'selected':'')+'>Страницы и время</option></select></div><div class="field metric-editor-field" id="metric-editor-options-wrap"><label for="metric-editor-options">Варианты ответа</label><p class="metric-editor-description">Напиши свои варианты через запятую. Например: Силовая, Кардио, Прогулка.</p><textarea id="metric-editor-options" rows="3" placeholder="Силовая, Кардио, Прогулка">'+esc((item.options||[]).join(", "))+'</textarea></div><div class="metric-editor-preview-wrap"><div class="metric-editor-preview-heading"><strong>Предпросмотр</strong><span>Так будет выглядеть карточка</span></div><div id="metric-editor-preview" aria-live="polite"></div></div><p class="metric-editor-help">Изменение типа не удаляет старые записи. Убранные показатели можно вернуть из библиотеки или архива.</p><p class="form-error" id="metric-editor-error" hidden></p><button type="button" class="primary full" id="metric-editor-save">Сохранить</button><button type="button" class="secondary full" id="metric-editor-cancel">Отмена</button>');
 const title=el.querySelector("#metric-editor-title"),icon=el.querySelector("#metric-editor-icon"),color=el.querySelector("#metric-editor-color"),type=el.querySelector("#metric-editor-type"),layout=el.querySelector("#metric-editor-layout"),unit=el.querySelector("#metric-editor-unit"),duration=el.querySelector("#metric-editor-duration"),mode=el.querySelector("#metric-editor-mode"),options=el.querySelector("#metric-editor-options"),unitWrap=el.querySelector("#metric-editor-unit-wrap"),durationWrap=el.querySelector("#metric-editor-duration-wrap"),modeWrap=el.querySelector("#metric-editor-mode-wrap"),optionsWrap=el.querySelector("#metric-editor-options-wrap"),iconPicker=el.querySelector("#metric-editor-icon-picker"),iconOpen=el.querySelector("#metric-editor-icon-open"),iconCurrent=el.querySelector("#metric-editor-icon-current"),error=el.querySelector("#metric-editor-error"),saveButton=el.querySelector("#metric-editor-save"),preview=el.querySelector("#metric-editor-preview"),unitLabel=el.querySelector("#metric-editor-unit-label"),unitHelp=el.querySelector("#metric-editor-unit-help");
 const previewContent=()=>{
  const sampleOptions=options.value.split(",").map(value=>value.trim()).filter(Boolean).slice(0,3);
  if(type.value==="number")return '<strong class="metric-preview-number">8 500</strong><small>'+esc(unit.value.trim()||"единиц")+'</small>';
  if(type.value==="duration")return '<strong class="metric-preview-number">'+(duration.value==="hoursMinutes"?"1 ч 25 мин":"45 мин")+'</strong>';
  if(type.value==="interval")return '<div class="metric-preview-times"><span>Начало <strong>23:30</strong></span><span>Конец <strong>08:00</strong></span></div>';
  if(type.value==="choice")return '<div class="metric-preview-choices">'+(sampleOptions.length?sampleOptions:["Вариант 1","Вариант 2","Вариант 3"]).map((value,index)=>'<span class="'+(index===0?"is-selected":"")+'">'+esc(value)+'</span>').join("")+'</div>';
  if(type.value==="checkbox")return '<span class="metric-preview-check">✓ <small>Выполнено</small></span>';
  if(type.value==="scale")return '<div class="metric-preview-scale"><strong>7 / 10</strong><span><i></i></span></div>';
  if(type.value==="reading"){const parts=[];if(mode.value==="pages"||mode.value==="both")parts.push('<span>120 <small>стр.</small></span>');if(mode.value==="time"||mode.value==="both")parts.push('<span>25 <small>мин</small></span>');return '<div class="metric-preview-reading">'+parts.join("")+'</div>'}
  if(type.value==="prayers")return '<div class="metric-preview-prayers"><span>Ф</span><span>З</span><span>А</span><span>М</span><span>И</span></div>';
  return '<span class="metric-preview-text">Твоя запись…</span>';
 };
 const renderPreview=()=>{
  const selectedColor=metricColorValue(color.value),selectedTitle=title.value.trim()||"Название показателя";
  const sample=previewContent();
  preview.innerHTML='<div class="metric-preview-stage"><div class="metric-preview-card metric-preview-card-'+layout.value+'" style="--metric-accent:'+selectedColor+'"><div class="metric-preview-card-heading"><span>'+esc(icon.value||"✦")+'</span><strong>'+esc(selectedTitle)+'</strong></div><div class="metric-preview-card-value">'+sample+'</div></div><span class="metric-preview-empty-slot" aria-hidden="true"></span></div>';
 };
 const sync=()=>{
  unitWrap.hidden=!["number","scale"].includes(type.value);
  durationWrap.hidden=type.value!=="duration";
  modeWrap.hidden=type.value!=="reading";
  optionsWrap.hidden=type.value!=="choice";
  unitLabel.textContent=type.value==="scale"?"Подпись шкалы":"В чём измеряем?";
  unitHelp.textContent=type.value==="scale"?"Например: /10. Можно оставить пустым.":"Например: шагов, ккал, граммов, страниц.";
  el.querySelectorAll("[data-metric-type]").forEach(button=>{const selected=button.dataset.metricType===type.value;button.classList.toggle("is-selected",selected);button.setAttribute("aria-pressed",String(selected))});
  el.querySelectorAll("[data-metric-layout]").forEach(button=>{const selected=button.dataset.metricLayout===layout.value;button.classList.toggle("is-selected",selected);button.setAttribute("aria-pressed",String(selected))});
  renderPreview();
 };
 type.onchange=sync;
 el.querySelectorAll("[data-metric-type]").forEach(button=>button.onclick=()=>{type.value=button.dataset.metricType;sync()});
 el.querySelectorAll("[data-metric-layout]").forEach(button=>button.onclick=()=>{layout.value=button.dataset.metricLayout;sync()});
 el.querySelector("#metric-editor-cancel").onclick=()=>el.remove();
 iconOpen.onclick=()=>{iconPicker.hidden=!iconPicker.hidden;iconOpen.setAttribute("aria-expanded",String(!iconPicker.hidden))};
 el.querySelectorAll("[data-metric-editor-icon]").forEach(button=>button.onclick=()=>{icon.value=button.dataset.metricEditorIcon;iconCurrent.textContent=icon.value;iconPicker.hidden=true;iconOpen.setAttribute("aria-expanded","false");el.querySelectorAll("[data-metric-editor-icon]").forEach(choice=>choice.classList.toggle("is-selected",choice===button));renderPreview()});
 el.querySelectorAll("[data-metric-color]").forEach(button=>button.onclick=()=>{color.value=button.dataset.metricColor;el.querySelectorAll("[data-metric-color]").forEach(choice=>{const selected=choice===button;choice.classList.toggle("is-selected",selected);choice.setAttribute("aria-pressed",String(selected))});renderPreview()});
 [title,unit,duration,mode,options].forEach(control=>control.addEventListener("input",renderPreview));
 [duration,mode].forEach(control=>control.addEventListener("change",renderPreview));
 sync();
 saveButton.onclick=async()=>{
  const name=title.value.trim();if(!name){error.textContent="Укажи название показателя.";error.hidden=false;title.focus();return}
  const next=JSON.parse(JSON.stringify(db.metricDefinitions||[])),updated={...item,title:name,icon:icon.value.trim()||"✦",color:normaliseMetricColor(color.value),type:type.value,layout:layout.value==="compact"?"compact":"wide",unit:["number","scale"].includes(type.value)?unit.value.trim():"",mode:mode.value,durationFormat:duration.value,options:options.value.split(",").map(value=>value.trim()).filter(Boolean).slice(0,12),visible:true};
  if(updated.type==="choice"&&!updated.options.length){error.textContent="Добавь хотя бы один вариант ответа.";error.hidden=false;options.focus();return}
  if(current){const index=next.findIndex(entry=>entry.id===id);if(index<0)return;next[index]=updated}
  else{if(next.length>=60){error.textContent="Достигнут лимит в 60 показателей.";error.hidden=false;return}next.push(updated)}
  saveButton.disabled=true;saveButton.textContent="Сохранение…";const saved=await persistMetricDefinitions(next);if(saved)el.remove();else{saveButton.disabled=false;saveButton.textContent="Сохранить"}
 };
}
async function archiveMetricDefinition(id){
 const item=(db.metricDefinitions||[]).find(entry=>entry.id===id);if(!item||item.standard)return;
 const next=(db.metricDefinitions||[]).filter(entry=>entry.id!==id),archive=(db.metricDefinitionArchive||[]).filter(entry=>entry.id!==id).concat({...item,archivedAt:new Date().toISOString()});
 await persistMetricDefinitions(next,archive);
}
async function restoreMetricDefinition(id){
 const item=(db.metricDefinitionArchive||[]).find(entry=>entry.id===id);if(!item||(db.metricDefinitions||[]).length>=60)return;
 const next=(db.metricDefinitions||[]).concat({...item,visible:true}),archive=(db.metricDefinitionArchive||[]).filter(entry=>entry.id!==id);
 await persistMetricDefinitions(next,archive);
}
async function purgeMetricDefinition(id){
 const item=(db.metricDefinitionArchive||[]).find(entry=>entry.id===id);if(!item)return;
 if(!confirm("Удалить показатель «"+item.title+"» и все его значения из истории навсегда?"))return;
 const snapshot=JSON.stringify(db);
 try{
  db.metricDefinitionArchive=(db.metricDefinitionArchive||[]).filter(entry=>entry.id!==id);
  for(const day of Object.values(db.days||{})){if(!isRecord(day.metrics))continue;delete day.metrics[id];delete day.metrics[id+"Minutes"]}
  await save(true);renderPlannerSettings();
 }catch(error){db=JSON.parse(snapshot);ensureMetricDefinitions();renderPlannerSettings();alert("Не удалось удалить показатель. История восстановлена.");console.error(error)}
}
function bindMetricSettings(){
 app.querySelector("#metric-add")?.addEventListener("click",()=>openMetricEditor());
 app.querySelectorAll("[data-metric-template-add]").forEach(button=>button.onclick=async()=>{
  const next=JSON.parse(JSON.stringify(db.metricDefinitions||[])),item=next.find(entry=>entry.id===button.dataset.metricTemplateAdd);
  if(!item||item.visible!==false)return;
  item.visible=true;
  if(item.layout==="expanded")item.layout="wide";
  await persistMetricDefinitions(next);
 });
 app.querySelectorAll("[data-metric-edit]").forEach(button=>button.onclick=()=>openMetricEditor(button.dataset.metricEdit));
 app.querySelectorAll("[data-metric-toggle]").forEach(button=>button.onclick=async()=>{const next=JSON.parse(JSON.stringify(db.metricDefinitions||[])),item=next.find(entry=>entry.id===button.dataset.metricToggle);if(!item)return;item.visible=item.visible===false;await persistMetricDefinitions(next)});
 app.querySelectorAll("[data-metric-archive]").forEach(button=>button.onclick=()=>{void archiveMetricDefinition(button.dataset.metricArchive)});
 app.querySelectorAll("[data-metric-restore]").forEach(button=>button.onclick=()=>{void restoreMetricDefinition(button.dataset.metricRestore)});
 app.querySelectorAll("[data-metric-purge]").forEach(button=>button.onclick=()=>{void purgeMetricDefinition(button.dataset.metricPurge)});
 app.querySelectorAll("[data-metric-move]").forEach(button=>button.onclick=async()=>{const next=JSON.parse(JSON.stringify(db.metricDefinitions||[])),item=next.find(entry=>entry.id===button.dataset.metricId);if(!item)return;const visible=button.dataset.metricMove==="active",group=next.filter(entry=>(entry.visible!==false)===visible),index=group.findIndex(entry=>entry.id===item.id),target=index+(button.dataset.direction==="up"?-1:1);if(target<0||target>=group.length)return;const first=next.findIndex(entry=>entry.id===group[index].id),second=next.findIndex(entry=>entry.id===group[target].id);[next[first],next[second]]=[next[second],next[first]];await persistMetricDefinitions(next)});
 app.querySelector("#metric-defaults")?.addEventListener("click",()=>{if(!confirm("Вернуть стандартный набор показателей? Дополнительные показатели будут скрыты, а записи сохранятся."))return;const custom=(db.metricDefinitions||[]).filter(item=>!item.standard).map(item=>({...item,visible:false}));void persistMetricDefinitions(defaultMetricDefinitions().concat(custom))});
}

function renderPlannerSettings(){
 ensureTemplate();ensureReflectionItems();ensureMetricDefinitions();
 app.innerHTML='<main class="shell planner-settings-page">'+header("Мой ежедневник")+'<button type="button" class="settings-back" data-back-settings><span>‹</span> Все настройки</button><section class="panel planner-settings-intro"><span class="planner-settings-mark">✦</span><div><h2>Настрой структуру ежедневника</h2><p>Здесь меняется то, что ты видишь каждый день. Ежедневные задачи остаются на главном экране.</p></div></section><section class="panel challenge-planner-setting"><div class="panel-heading"><div><h2>Челленджи в ежедневнике</h2><p class="subtle">Быстрые отметки на главном экране</p></div><label class="habit-switch"><input id="challenges-in-planner" type="checkbox" '+(db.challengeSettings?.showInPlanner!==false?'checked':'')+'><span>Показывать блок</span></label></div><p class="subtle">Отключение скрывает только компактный блок в ежедневнике. Сами челленджи, их отметки и аналитика продолжат работать.</p></section><section class="panel"><div class="panel-heading"><h2>Распорядок дня</h2></div><p class="subtle">Настрой разделы и их порядок. Новые задачи добавляй в течение дня на главном экране.</p><div id="template-editor">'+templateHTML()+'</div></section>'+metricSettingsMarkup()+reflectionSettingsMarkup()+'<section class="panel"><div class="panel-heading"><h2>Ключевые привычки</h2><label class="habit-switch"><input id="habits-enabled" type="checkbox" '+(db.habitsEnabled?'checked':'')+'><span>Показывать на главном экране</span></label></div><p class="subtle">Управление постоянными привычками и их историей.</p><div class="panel-heading"><h3>Мои привычки</h3><button class="mini" id="habit-add">＋ Новая привычка</button></div><div id="habit-manager">'+habitManagerHTML()+'</div></section><section class="panel"><h2>Оценка дня</h2><div class="field"><label for="threshold-setting">Порог успешного дня</label><select id="threshold-setting">'+[50,55,60,65,70,75,80,85,90,95,100].map(v=>'<option value="'+v+'" '+(Number(db.threshold||70)===v?'selected':'')+'>'+v+'%</option>').join('')+'</select></div><p class="subtle settings-save-status" id="planner-settings-status" role="status" aria-live="polite"></p></section>'+nav()+'</main>';
 app.querySelector("[data-back-settings]").onclick=()=>{screen="settings";render()};bindTemplate();bindHabitManager();bindReflectionSettings();bindMetricSettings();
 const status=app.querySelector("#planner-settings-status"),show=(message,isError=false)=>{status.textContent=message;status.classList.toggle("is-error",isError)};
 const challengesToggle=app.querySelector("#challenges-in-planner");challengesToggle.onchange=async event=>{const control=event.target,previous=db.challengeSettings?.showInPlanner!==false;if(!isRecord(db.challengeSettings))db.challengeSettings={showInPlanner:true};control.disabled=true;db.challengeSettings.showInPlanner=control.checked;try{await save(true);show("Настройка отображения челленджей сохранена.")}catch(error){db.challengeSettings.showInPlanner=previous;control.checked=previous;show("Не удалось сохранить настройку. Прежнее значение восстановлено.",true);console.error(error)}finally{control.disabled=false}};
 const habitsToggle=app.querySelector("#habits-enabled");habitsToggle.onchange=async event=>{const control=event.target,previous=db.habitsEnabled;control.disabled=true;db.habitsEnabled=control.checked;try{await save(true);show("Настройка сохранена.")}catch(error){db.habitsEnabled=previous;control.checked=previous;show("Не удалось сохранить настройку.",true);console.error(error)}finally{control.disabled=false}};
 const threshold=app.querySelector("#threshold-setting");threshold.onchange=async event=>{const control=event.target,previous=Number(db.threshold)||70,next=Number(control.value);if(![50,55,60,65,70,75,80,85,90,95,100].includes(next)){control.value=String(previous);return}control.disabled=true;db.threshold=next;try{await save(true);show("Порог успешного дня сохранён.")}catch(error){db.threshold=previous;control.value=String(previous);show("Не удалось сохранить. Прежний порог восстановлен.",true);console.error(error)}finally{control.disabled=false}};
 bindNav();
}
function renderSettings(){
 app.innerHTML='<main class="shell settings-home">'+header("Настройки")+'<button type="button" class="settings-destination" data-open-planner-settings><span class="settings-destination-icon">▤</span><span><strong>Мой ежедневник</strong><small>Разделы, показатели дня, итоги и привычки</small></span><b>›</b></button><section class="panel appearance-panel"><div class="panel-heading"><h2>Внешний вид</h2></div><div class="appearance-options" role="group" aria-label="Тема оформления">'+[{value:"system",label:"Система",icon:"◐"},{value:"light",label:"Светлая",icon:"☀"},{value:"dark",label:"Тёмная",icon:"☾"}].map(item=>'<button type="button" class="appearance-choice" data-appearance-theme="'+item.value+'" aria-pressed="'+(readThemePreference()===item.value)+'"><span class="appearance-icon" aria-hidden="true">'+item.icon+'</span><span>'+item.label+'</span></button>').join("")+'</div>'+wallpaperSettingsMarkup()+'</section><section class="panel"><h2>Данные и история</h2><p class="subtle">Резервные копии, восстановление и календарь.</p><button class="primary full" id="backup-export">Скачать резервную копию</button><label class="file-button" for="backup-file">Восстановить из копии</label><input id="backup-file" type="file" accept="application/json,.json" hidden><button class="secondary full" data-open-calendar>Открыть календарь</button></section><section class="panel"><h2>Дополнительно</h2><p class="subtle">Сбросить личные дни, задачи, привычки, челленджи и шаблоны на этом устройстве. Перед сбросом сохрани резервную копию.</p><button class="secondary full" id="data-reset">Сбросить мои данные</button></section><p class="subtle settings-save-status" id="settings-save-status" role="status" aria-live="polite"></p>'+nav()+'</main>';
 const status=app.querySelector("#settings-save-status"),show=(message,isError=false)=>{status.textContent=message;status.classList.toggle("is-error",isError)};
 app.querySelector("[data-open-planner-settings]").onclick=()=>{screen="plannerSettings";render()};
 app.querySelectorAll("[data-appearance-theme]").forEach(button=>button.onclick=()=>{const next=button.dataset.appearanceTheme;if(!THEME_VALUES.includes(next))return;applyTheme(next);try{localStorage.setItem(THEME_STORAGE_KEY,next);show("Оформление сохранено.")}catch(error){show("Тема применена, но выбор не удалось сохранить.",true);console.warn(error)}app.querySelectorAll("[data-appearance-theme]").forEach(choice=>choice.setAttribute("aria-pressed",String(choice.dataset.appearanceTheme===next)))});
 app.querySelector("#backup-export").onclick=exportBackup;app.querySelector("#data-reset").onclick=resetPersonalData;bindWallpaperSettings();
 app.querySelector("[data-open-calendar]").onclick=()=>{calendarMonth=monthKey(selectedDate);screen="calendar";render()};bindNav();
}

function finishDay(day){
 if(!day)return;
 if(day.completedAt){showDayReport(day);return}
 const stats=calculateDayReportStats(day),pct=stats.percentage;
 const el=modal('<div class="day-finish-kicker">30 DAYS <span>·</span> ИТОГ ДНЯ</div><h2>Завершить день?</h2><div class="day-finish-subtitle">Сегодняшний результат</div><div class="day-finish-score-wrap"><div class="day-finish-score-pill">'+(pct===null?"—":pct+"%")+'</div><small>Выполнение плана</small></div><div class="day-finish-stats"><div class="day-finish-stat is-done"><span class="day-finish-stat-icon" aria-hidden="true">✓</span><span class="day-finish-stat-copy"><strong>'+stats.doneCount+'</strong><small>Выполнено</small></span></div><div class="day-finish-stat is-missed"><span class="day-finish-stat-icon" aria-hidden="true">×</span><span class="day-finish-stat-copy"><strong>'+stats.missedCount+'</strong><small>Не выполнено</small></span></div></div>'+(stats.notRelevantCount?'<div class="day-finish-excluded"><span>−</span><strong>'+stats.notRelevantCount+'</strong> неактуально · не входит в расчёт</div>':'')+'<div class="day-finish-info"><span class="day-finish-info-icon" aria-hidden="true">i</span><p>После завершения незавершённые задачи будут отмечены как невыполненные. Ты сможешь в любое время изменить отметки и комментарии.</p></div><p class="form-error" id="day-finish-error" role="alert" hidden></p><div class="day-finish-actions"><button type="button" class="primary full" id="day-finish-confirm">Завершить день</button><button type="button" class="secondary full" id="day-finish-cancel">Вернуться к плану</button></div>');
 el.classList.add("day-finish-back");
 const panel=el.querySelector(".modal");panel?.classList.add("day-finish-modal");
 const confirmButton=el.querySelector("#day-finish-confirm"),cancelButton=el.querySelector("#day-finish-cancel"),error=el.querySelector("#day-finish-error");
 const snapshot=JSON.parse(JSON.stringify(day));
 cancelButton.onclick=()=>el.remove();
 confirmButton.onclick=async()=>{
  confirmButton.disabled=true;cancelButton.disabled=true;confirmButton.textContent="Сохраняем…";
  for(const section of day.sections||[])section.tasks=closeDayTasks(section.tasks);
  day.completedAt=new Date().toISOString();
  try{await save(true);el.remove();render();showDayReport(day)}
  catch(saveError){
   Object.keys(day).forEach(key=>delete day[key]);Object.assign(day,snapshot);
   error.textContent="Не удалось сохранить завершение дня. Все отметки восстановлены.";error.hidden=false;
   confirmButton.disabled=false;cancelButton.disabled=false;confirmButton.textContent="Завершить день";
   console.error(saveError);
  }
 };
}
function showDayReport(day){
 const stats=calculateDayReportStats(day),pct=stats.percentage,scoreText=pct===null?"—":pct+"%",dateLabel=fmt(day.date,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
 const habits=db.habitsEnabled?(day.habitDefinitions||[]).filter(habit=>habit.active!==false):[],checked=habits.filter(habit=>day.habitChecks?.[habit.id]).length;
 const visibleMetrics=(db.metricDefinitions||[]).filter(def=>def.visible!==false),metricsFilled=metricFilledCount(day),sleep=parseSleepMetric(day.metrics?.sleep),sleepText=sleep.start&&sleep.end?sleepDurationText(sleep.start,sleep.end).replace(" сна",""):"—";
 const readingDef=[...(db.metricDefinitions||[]),...(db.metricDefinitionArchive||[])].find(def=>def.id==="quran"),readingMode=readingDef?.mode||"pages",readingParts=[];
 if(readingMode==="pages"||readingMode==="both"){const pages=String(day.metrics?.quran??"").trim();if(pages)readingParts.push(pages+" стр.")}
 if(readingMode==="time"||readingMode==="both"){const minutes=parseDurationMinutes(day.metrics?.quranMinutes);if(minutes!=="")readingParts.push(minutes+" мин")}
 const readingSummary=readingParts.join(" · ")||"—";
 const activeItems=Array.isArray(db.reflectionItems)?db.reflectionItems:[],archivedItems=Array.isArray(db.reflectionItemArchive)?db.reflectionItemArchive:[],itemMap=new Map([...archivedItems,...activeItems].map(item=>[item.id,item]));
 const reflectionAnswers=Object.entries(day.reflection||{}).map(([id,value])=>({title:itemMap.get(id)?.title||"Удалённый пункт",value:String(value??"").trim()})).filter(item=>item.value),reflectionFilled=reflectionAnswers.length;
 const reflectionMarkup=reflectionAnswers.length?'<section class="day-report-extra"><h2>Личные итоги</h2>'+reflectionAnswers.map(item=>'<div class="day-report-answer"><strong>'+esc(item.title)+'</strong><p>'+esc(item.value)+'</p></div>').join("")+'</section>':'';
 const customMetricRows=visibleMetrics.filter(def=>!["sleep","calories","protein","steps","workout","screenTime","scrolling","prayers","quran","energy"].includes(def.id)).map(def=>{
  let value=String(day.metrics?.[def.id]??"").trim();
  if(def.type==="duration"&&value){const minutes=parseDurationMinutes(value);value=minutes!==""?minutes+" мин":value}
  if(def.type==="reading"){const parts=[];if(def.mode==="pages"||def.mode==="both"){const pages=String(day.metrics?.[def.id]??"").trim();if(pages)parts.push(pages+" стр.")}if(def.mode==="time"||def.mode==="both"){const minutes=parseDurationMinutes(day.metrics?.[def.id+"Minutes"]);if(minutes!=="")parts.push(minutes+" мин")}value=parts.join(" · ")}
  if(def.type==="interval"&&value){const interval=parseSleepMetric(value);value=interval.start&&interval.end?interval.start+" — "+interval.end:value}
  if(def.type==="checkbox")value=value==="1"?"Да":value?"Нет":"";
  const unit=def.type==="number"||def.type==="scale"?def.unit:"";
  return value?'<div class="day-report-answer"><strong>'+esc(def.title)+'</strong><p>'+esc(value+(unit?" "+unit:""))+'</p></div>':"";
 }).join("");
 const customMetricsMarkup=customMetricRows?'<section class="day-report-extra"><h2>Другие показатели</h2>'+customMetricRows+'</section>':'';
 const taskSections=(day.sections||[]).map((section,index)=>{
  const sectionStats=calculateDayReportStats({sections:[section]});
  const rows=(section.tasks||[]).map(task=>{
   const state=task.status==="na"?"na":(task.done||task.status==="done")?"done":"missed",mark=state==="done"?"✓":state==="missed"?"×":"−",time=task.time?'<small>'+esc(task.time)+'</small>':"";
   return '<div class="day-report-task"><span class="day-report-task-mark is-'+state+'">'+mark+'</span><span class="day-report-task-copy"><strong>'+esc(task.name)+'</strong>'+time+'</span><span class="day-report-task-weight">'+(Number(task.weight)||1)+' б.</span></div>';
  }).join("");
  return '<details class="day-report-section" '+(index===0?"open":"")+'><summary><span class="day-report-section-icon">'+esc(section.icon||"•")+'</span><span class="day-report-section-copy"><strong>'+esc(section.name)+'</strong><small>'+sectionStats.doneCount+'/'+sectionStats.eligibleCount+' выполнено</small></span><b>'+sectionStats.doneCount+'/'+sectionStats.eligibleCount+'</b><i aria-hidden="true">⌄</i></summary><div class="day-report-task-list">'+(rows||'<p class="day-report-empty">В этом разделе нет задач</p>')+'</div></details>';
 }).join("");
 const el=modal('<div class="day-report-topbar"><div class="day-report-heading"><span class="day-report-success-mark" aria-hidden="true">✓</span><div><h1>Итог дня</h1><p>День завершён · '+esc(dateLabel)+'</p></div></div><button type="button" class="day-report-close" id="close-report" aria-label="Закрыть итог">×</button></div><section class="day-report-overview"><div class="day-report-ring-wrap"><div class="day-report-ring" role="img" aria-label="'+scoreText+' выполнено" style="--day-report-progress:'+(pct===null?0:pct)+'%"><div><strong>'+scoreText+'</strong><small>Выполнено</small></div></div></div><div class="day-report-breakdown"><div class="day-report-status-row is-done"><span class="day-report-status-icon">✓</span><span>Выполнено</span><strong>'+stats.doneCount+'</strong></div><div class="day-report-status-row is-missed"><span class="day-report-status-icon">×</span><span>Не выполнено</span><strong>'+stats.missedCount+'</strong></div><div class="day-report-status-row is-na"><span class="day-report-status-icon">−</span><span>Неактуально</span><strong>'+stats.notRelevantCount+'</strong></div><div class="day-report-total"><span>Всего задач</span><strong>'+stats.totalCount+'</strong></div></div></section><div class="day-report-saved"><span aria-hidden="true">ⓘ</span><p>Результат дня сохранён. Ты можешь в любое время изменить отметки и комментарии.</p></div><div class="day-report-actions"><button type="button" class="day-report-action" data-report-action="edit"><span>✎</span><strong>Редактировать день</strong></button><button type="button" class="day-report-action" data-report-action="marks"><span>↻</span><strong>Изменить отметки</strong></button><button type="button" class="day-report-action" data-report-action="history"><span>▦</span><strong>Открыть историю</strong></button><button type="button" class="day-report-action" data-report-action="analytics"><span>▥</span><strong>Аналитика</strong></button></div><section class="day-report-tasks"><div class="day-report-section-title"><div><span>ПЛАН ДНЯ</span><h2>Задачи дня</h2></div><strong>'+stats.totalCount+' задач</strong></div>'+taskSections+'</section><section class="day-report-metrics"><div class="day-report-section-title"><div><span>ПОКАЗАТЕЛИ</span><h2>Итоги дня</h2></div><strong>'+metricsFilled+'/'+visibleMetrics.length+'</strong></div><div class="day-report-metric-grid"><div><strong>'+checked+'/'+habits.length+'</strong><small>Привычки отмечены</small></div><div><strong>'+readingSummary+'</strong><small>Чтение</small></div><div><strong>'+sleepText+'</strong><small>Сон</small></div><div><strong>'+metricsFilled+'/'+visibleMetrics.length+'</strong><small>Показатели заполнены</small></div><div><strong>'+reflectionFilled+'/'+activeItems.length+'</strong><small>Личные итоги</small></div></div></section>'+customMetricsMarkup+reflectionMarkup+'<p class="day-report-note">Результат рассчитан по важности задач. Это оценка выполнения плана, а не оценка тебя. Все отметки, показатели и личные итоги можно изменить.</p>');
 el.classList.add("day-report-back");el.querySelector(".modal")?.classList.add("day-report-modal");
 const close=()=>el.remove();el.querySelector("#close-report").onclick=close;
 el.querySelector('[data-report-action="edit"]').onclick=()=>{close();selectedDate=day.date;screen="day";render()};
 el.querySelector('[data-report-action="marks"]').onclick=()=>{close();showDayReportTaskEditor(day)};
 el.querySelector('[data-report-action="history"]').onclick=()=>{close();selectedDate=day.date;calendarMonth=monthKey(day.date);screen="calendar";render()};
 el.querySelector('[data-report-action="analytics"]').onclick=()=>{close();selectedDate=day.date;screen="analytics";render()};
}
function showDayReportTaskEditor(day){
 const sections=(day.sections||[]).map(section=>{
  const rows=(section.tasks||[]).map(task=>{
   const state=task.status==="na"?"na":(task.done||task.status==="done")?"done":"missed";
   const choice=(value,label,mark)=>'<button type="button" class="day-report-choice is-'+value+' '+(state===value?"is-selected":"")+'" data-report-status="'+value+'" data-report-section="'+esc(section.id)+'" data-report-task="'+esc(task.id)+'" aria-pressed="'+(state===value)+'"><span>'+mark+'</span><small>'+label+'</small></button>';
   return '<div class="day-report-edit-task"><div><strong>'+esc(task.name)+'</strong>'+(task.time?'<small>'+esc(task.time)+'</small>':"")+'</div><div class="day-report-choices">'+choice("done","Выполнено","✓")+choice("missed","Не выполнено","×")+choice("na","Неактуально","−")+'</div></div>';
  }).join("");
  return '<section class="day-report-edit-section"><h3>'+esc(section.icon||"•")+' '+esc(section.name)+'</h3>'+(rows||'<p class="subtle">Нет задач</p>')+'</section>';
 }).join("");
 const el=modal('<div class="day-report-edit-kicker">ИЗМЕНЕНИЕ РЕЗУЛЬТАТА</div><h2>Изменить отметки</h2><p class="subtle">Выбери статус каждой задачи. Изменения сохраняются сразу, история дня остаётся на месте.</p>'+sections+'<button type="button" class="secondary full" id="report-editor-back">Вернуться к итогу дня</button>');
 el.classList.add("day-report-edit-back");el.querySelector(".modal")?.classList.add("day-report-edit-modal");
 el.querySelector("#report-editor-back").onclick=()=>{el.remove();showDayReport(day)};
 el.querySelectorAll("[data-report-status]").forEach(button=>button.onclick=async()=>{
  const section=day.sections?.find(item=>item.id===button.dataset.reportSection),task=section?.tasks?.find(item=>item.id===button.dataset.reportTask);if(!task)return;
  const snapshot={...task},status=button.dataset.reportStatus;
  if(status==="na"){Object.assign(task,setTaskRelevance(task,false))}
  else{task.done=status==="done";task.status=status;delete task.statusBeforeNa}
  button.disabled=true;
  try{await save(true);el.remove();showDayReportTaskEditor(day)}
  catch(error){Object.keys(task).forEach(key=>delete task[key]);Object.assign(task,snapshot);button.disabled=false;console.error(error);alert("Не удалось сохранить отметку. Предыдущее состояние восстановлено.")}
 });
}
function saveDayAsTemplate(day){
 ensureTemplate();
 const rows=(day.sections||[]).map(section=>'<div class="template-pick-section"><strong>'+esc(section.icon)+' '+esc(section.name)+'</strong>'+(section.tasks||[]).map(task=>'<label class="template-pick-task"><input type="checkbox" data-template-pick="'+esc(task.id)+'" '+(task.oneOff?'':'checked')+'><span>'+esc(task.name)+(task.oneOff?' <small>разовая задача</small>':'')+'</span></label>').join('')+'</div>').join('');
 const el=modal('<h2>Сохранить как шаблон</h2><p class="subtle">Выбери задачи, которые должны повторяться в будущих днях. Разовые задачи заранее не отмечены.</p><div class="field"><label>Название шаблона</label><input id="template-name" maxlength="60" value="Мой шаблон"></div>'+rows+'<label class="template-primary-choice"><input id="template-make-primary" type="checkbox"> Использовать для новых дней</label><p class="form-error" id="template-save-error" role="alert" hidden></p><button class="primary" id="template-save-day">Сохранить шаблон</button>');
 const button=el.querySelector('#template-save-day'),error=el.querySelector('#template-save-error');
 button.onclick=async()=>{
  const name=el.querySelector('#template-name').value.trim();
  if(!name){error.textContent="Введи название шаблона.";error.hidden=false;el.querySelector('#template-name').focus();return}
  const snapshot=templateStateSnapshot(),selected=new Set(Array.from(el.querySelectorAll('[data-template-pick]:checked')).map(item=>item.dataset.templatePick));
  const template={id:crypto.randomUUID(),name,archived:false,sections:(day.sections||[]).map(section=>({id:section.id,name:section.name,icon:section.icon,tasks:(section.tasks||[]).filter(task=>selected.has(task.id)).map(task=>({id:crypto.randomUUID(),name:task.name,icon:task.icon||'',description:task.description||'',weight:Number(task.weight)||1,time:task.time||''}))})),habitDefinitions:(day.habitDefinitions||[]).map(habit=>JSON.parse(JSON.stringify(habit)))};
  db.templates.push(template);if(el.querySelector('#template-make-primary').checked)db.primaryTemplateId=template.id;db.activeTemplateId=template.id;ensureTemplate();button.disabled=true;
  try{await save(true);el.remove();alert("Шаблон сохранён. Результаты и история выбранного дня не изменены.")}
  catch(errorSaving){restoreTemplateState(snapshot);error.textContent="Не удалось сохранить шаблон. Проверь хранилище и попробуй ещё раз.";error.hidden=false;button.disabled=false}
 };
}
function habitSuggestionMarkup(){return '<details class="suggestions"><summary>Примеры привычек</summary><div class="suggestion-list">'+HABIT_RECOMMENDATIONS.map(h=>'<button type="button" class="mini suggestion" data-habit-suggestion="'+esc(h.name)+'" data-habit-icon="'+esc(h.icon)+'">'+esc(h.icon)+' '+esc(h.name)+'</button>').join('')+'</div></details>'}
function bindHabitSuggestions(el,nameSelector,iconSelector){el.querySelectorAll('[data-habit-suggestion]').forEach(b=>b.onclick=()=>{el.querySelector(nameSelector).value=b.dataset.habitSuggestion;el.querySelector(iconSelector).value=b.dataset.habitIcon})}
function syncPrimaryHabit(h,remove=false){if(selectedDate!==today())return;const primary=db.templates?.find(t=>t.id===db.primaryTemplateId&&!t.archived);if(!primary)return;primary.habitDefinitions=Array.isArray(primary.habitDefinitions)?primary.habitDefinitions:[];const i=primary.habitDefinitions.findIndex(x=>x.id===h.id);if(remove){if(i>=0)primary.habitDefinitions.splice(i,1);syncHabitMaster(h,true)}else{if(i>=0)primary.habitDefinitions[i]={...h};else primary.habitDefinitions.push({...h});syncHabitMaster(h)}if(db.primaryTemplateId===db.activeTemplateId)db.template=primary}
function editDayHabit(id){const d=getDay(),list=d.habitDefinitions||(d.habitDefinitions=[]),h=list.find(x=>x.id===id);const el=modal('<h2>'+(h?'Редактировать привычку':'Новая привычка')+'</h2><div class="field"><label>Название</label><input id="day-habit-name" maxlength="80" value="'+esc(h?.name||'')+'"></div><div class="field"><label>Значок</label><input id="day-habit-icon" maxlength="6" value="'+esc(h?.icon||'•')+'"></div><div class="field"><label>Описание</label><textarea id="day-habit-description" rows="2">'+esc(h?.description||'')+'</textarea></div>'+(h?'<label class="template-primary-choice"><input id="day-habit-active" type="checkbox" '+(h.active===false?'':'checked')+'> Показывать эту привычку</label>':habitSuggestionMarkup())+'<button class="primary" id="day-habit-save">Сохранить</button>'+(h?'<button class="secondary" id="day-habit-delete">Удалить привычку из этого дня</button>':''));if(!h)bindHabitSuggestions(el,'#day-habit-name','#day-habit-icon');el.querySelector('#day-habit-save').onclick=()=>{const name=el.querySelector('#day-habit-name').value.trim();if(!name)return;const icon=el.querySelector('#day-habit-icon').value.trim()||'•',description=el.querySelector('#day-habit-description').value.trim();if(h){h.name=name;h.icon=icon;h.description=description;if(el.querySelector('#day-habit-active'))h.active=el.querySelector('#day-habit-active').checked;syncPrimaryHabit(h)}else{const next={id:crypto.randomUUID(),name,icon,description,active:true,schedule:{type:"daily",weekdays:[],timesPerWeek:null}};d.habitDefinitions.push(next);syncPrimaryHabit(next)}save();el.remove();render()};el.querySelector('#day-habit-delete')?.addEventListener('click',()=>{if(!confirm('Удалить привычку из этого дня и будущего основного шаблона? Прошлые дни останутся без изменений.'))return;d.habitDefinitions=d.habitDefinitions.filter(x=>x.id!==id);delete d.habitChecks[id];syncPrimaryHabit(h,true);save();el.remove();render()})}
function editDaySection(id){const d=getDay(),s=d?.sections.find(x=>x.id===id);if(!s)return;const el=modal('<h2>Раздел дня</h2><div class="field"><label>Название</label><input id="esn" maxlength="60" value="'+esc(s.name)+'"></div><div class="field"><label>Значок</label><input id="esi" maxlength="6" value="'+esc(s.icon)+'"></div><button class="primary" id="ess">Сохранить</button>');el.querySelector('#ess').onclick=()=>{const name=el.querySelector('#esn').value.trim();if(!name)return;s.name=name;s.icon=el.querySelector('#esi').value.trim()||'•';el.remove();save();render()}}
function openDayTaskMenu(sid,id){
 const day=getDay(selectedDate),section=day?.sections?.find(item=>item.id===sid),task=section?.tasks?.find(item=>item.id===id);
 if(!task)return;
 document.querySelector(".task-action-popover")?.remove();
 const row=app.querySelector('[data-task-row="'+CSS.escape(sid+"|"+id)+'"]');
 const rect=row?.getBoundingClientRect();
 const menu=document.createElement("div");menu.className="task-action-popover";menu.setAttribute("role","menu");menu.setAttribute("aria-label","Действия с задачей");
 menu.innerHTML='<button type="button" role="menuitem" data-task-action-edit><span aria-hidden="true">✎</span>Изменить</button><button type="button" role="menuitem" data-task-action-na><span aria-hidden="true">−</span>'+(task.status==="na"?"Вернуть в план":"Отметить как неактуальную")+'</button><button type="button" role="menuitem" class="is-danger" data-task-action-delete><span aria-hidden="true">⌫</span>Удалить из этого дня</button>';
 document.body.append(menu);
 const width=menu.offsetWidth||190,height=menu.offsetHeight||148,gap=8;
 let left=rect?rect.right-width:window.innerWidth-width-16;
 left=Math.max(12,Math.min(window.innerWidth-width-12,left));
 let top=rect?rect.top-height-gap:window.innerHeight-height-20;
 if(top<12){const below=rect?rect.bottom+gap:window.innerHeight-height-20;top=below+height<=window.innerHeight-12?below:12}
 top=Math.max(12,Math.min(window.innerHeight-height-12,top));
 menu.style.left=left+"px";menu.style.top=top+"px";
 const close=()=>{menu.remove();document.removeEventListener("pointerdown",outside,true);document.removeEventListener("keydown",escape)};
 const outside=event=>{if(!menu.contains(event.target))close()};
 const escape=event=>{if(event.key==="Escape")close()};
 requestAnimationFrame(()=>{document.addEventListener("pointerdown",outside,true);document.addEventListener("keydown",escape)});
 menu.querySelector("[data-task-action-edit]").onclick=()=>{close();editDayTask(sid,id)};
 menu.querySelector("[data-task-action-na]").onclick=async()=>{
  const before={...task};Object.assign(task,setTaskRelevance(task,task.status!=="na"));
  try{await save(true);close();render()}
  catch(error){Object.assign(task,before);console.error(error);alert("Не удалось изменить статус задачи. Изменения отменены.")}
 };
 menu.querySelector("[data-task-action-delete]").onclick=async()=>{
  const latest=getDay(selectedDate)?.sections?.find(item=>item.id===sid),current=latest?.tasks?.find(item=>item.id===id);
  if(!latest||!current){close();return}
  const before=latest.tasks.slice();latest.tasks=latest.tasks.filter(item=>item.id!==id);
  const removeButton=menu.querySelector("[data-task-action-delete]");removeButton.disabled=true;removeButton.textContent="Удаляем…";
  try{await save(true);close();render()}
  catch(error){latest.tasks=before;removeButton.disabled=false;removeButton.textContent="Удалить";console.error(error);alert("Не удалось удалить задачу. Изменения отменены.")}
 };
}
function editDayTask(sid,id){
 const day=getDay(selectedDate),section=day?.sections?.find(item=>item.id===sid),task=section?.tasks?.find(item=>item.id===id);
 if(!task)return;
 const before=JSON.parse(JSON.stringify(task));
 const el=modal('<div class="task-studio-heading"><span class="task-studio-kicker"></span><h2>Изменить задачу</h2><p>Обнови название, значок, время или важность действия.</p></div>'+taskStudioMarkup({nameId:"edit-day-task-name",iconId:"edit-day-task-icon",timeId:"edit-day-task-time",weightId:"edit-day-task-weight",descriptionId:"edit-day-task-description",name:task.name,icon:task.icon||"",time:task.time||"",weight:task.weight||1,description:task.description||""})+'<p class="form-error" id="edit-day-task-error" role="alert" hidden></p><div class="task-studio-actions"><button type="button" class="primary" id="edit-day-task-save">Сохранить изменения</button><button type="button" class="secondary" id="edit-day-task-cancel">Отмена</button></div>');
 bindTaskStudio(el,{nameId:"edit-day-task-name",iconId:"edit-day-task-icon",timeId:"edit-day-task-time",weightId:"edit-day-task-weight"});
 const name=el.querySelector("#edit-day-task-name"),icon=el.querySelector("#edit-day-task-icon"),time=el.querySelector("#edit-day-task-time"),weight=el.querySelector("#edit-day-task-weight"),description=el.querySelector("#edit-day-task-description"),error=el.querySelector("#edit-day-task-error"),saveButton=el.querySelector("#edit-day-task-save");
 el.querySelector("#edit-day-task-cancel").onclick=()=>el.remove();
 saveButton.onclick=async()=>{
  const title=String(name.value||"").trim();
  if(!title){error.textContent="Название задачи не может быть пустым.";error.hidden=false;name.focus();return}
  Object.assign(task,{name:title,icon:icon.value.trim(),time:time.value,weight:[1,2,3].includes(Number(weight.value))?Number(weight.value):1,description:description.value.trim()});
  saveButton.disabled=true;saveButton.textContent="Сохраняем…";error.hidden=true;
  try{await save(true);el.remove();render()}
  catch(saveError){Object.assign(task,before);error.textContent="Не удалось сохранить задачу. Изменения отменены.";error.hidden=false;saveButton.disabled=false;saveButton.textContent="Сохранить изменения";console.error(saveError)}
 };
}
function openDayTaskDeleteConfirmation(sid,id){
 const day=getDay(selectedDate),section=day?.sections?.find(item=>item.id===sid),task=section?.tasks?.find(item=>item.id===id);
 if(!task)return;
 const before=section.tasks.slice();
 const el=modal('<div class="day-task-delete-mark">−</div><h2>Удалить задачу?</h2><p class="subtle">«'+esc(task.name)+'» будет удалена только из этого дня. Шаблон и уже сохранённая история других дней не изменятся.</p><p class="form-error" id="day-task-delete-error" role="alert" hidden></p><div class="task-studio-actions"><button type="button" class="danger-button" id="day-task-delete-confirm">Удалить задачу</button><button type="button" class="secondary" id="day-task-delete-cancel">Отмена</button></div>');
 const button=el.querySelector("#day-task-delete-confirm"),cancel=el.querySelector("#day-task-delete-cancel"),error=el.querySelector("#day-task-delete-error");
 cancel.onclick=()=>el.remove();
 button.onclick=async()=>{
  button.disabled=true;cancel.disabled=true;button.textContent="Удаляем…";
  section.tasks=section.tasks.filter(item=>item.id!==id);
  try{await save(true);el.remove();render()}
  catch(saveError){section.tasks=before;error.textContent="Не удалось удалить задачу. Данные восстановлены.";error.hidden=false;button.disabled=false;cancel.disabled=false;button.textContent="Удалить задачу";console.error(saveError)}
 };
}
function installLongPress(){
 let armTimer=null,editTimer=null,origin=null,armed=false,drag=null,suppressTaskClick=null,suppressTimer=null;
 const clear=()=>{if(armTimer)clearTimeout(armTimer);if(editTimer)clearTimeout(editTimer);armTimer=null;editTimer=null};
 const suppressRowClick=id=>{suppressTaskClick=id;if(suppressTimer)clearTimeout(suppressTimer);suppressTimer=setTimeout(()=>{suppressTaskClick=null;suppressTimer=null},900)};
 const finishDrag=()=>{
  if(!drag)return;
  const item=drag;drag=null;item.row.classList.remove("is-dragging");
  const [sid]=item.row.dataset.taskRow.split("|"),section=getDay().sections.find(x=>x.id===sid);
  if(section){section.tasks=Array.from(item.list.querySelectorAll(":scope > [data-task-row]")).map(row=>section.tasks.find(task=>task.id===row.dataset.taskRow.split("|")[1])).filter(Boolean);save();render();suppressRowClick(item.row.dataset.taskRow)}
 };
 document.addEventListener("pointerdown",e=>{
  if(e.pointerType==="mouse"&&e.button!==0)return;
  const task=e.target.closest("[data-edit-task]"),section=e.target.closest("[data-edit-section]");
  if(e.target.closest("button")&&!section)return;
  if(!task&&!section)return;
  clear();origin={x:e.clientX,y:e.clientY};armed=false;
  armTimer=setTimeout(()=>{armed=true;armTimer=null},260);
  editTimer=setTimeout(()=>{
   editTimer=null;if(drag)return;
   if(task){const [sid,id]=task.dataset.editTask.split("|");suppressRowClick(task.dataset.taskRow);openDayTaskMenu(sid,id)}
   else if(section)editDaySection(section.dataset.editSection);
  },520);
 });
 document.addEventListener("pointermove",e=>{
  if(!origin)return;
  const distance=Math.hypot(e.clientX-origin.x,e.clientY-origin.y);
  if(!armed&&distance>12){clear();origin=null;return}
  if(!drag&&armed&&distance>12){
   clear();const row=document.elementFromPoint(origin.x,origin.y)?.closest("[data-task-row]");
   if(!row){origin=null;return}
   drag={row,list:row.parentElement,pointerId:e.pointerId};row.classList.add("is-dragging");
   try{row.setPointerCapture(e.pointerId)}catch{}
   e.preventDefault();
  }
  if(drag&&drag.pointerId===e.pointerId){
   e.preventDefault();const target=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-task-row]");
   if(!target||target===drag.row||target.parentElement!==drag.list)return;
   const rect=target.getBoundingClientRect();drag.list.insertBefore(drag.row,e.clientY<rect.top+rect.height/2?target:target.nextSibling);
  }
 });
 const stop=e=>{clear();if(drag&&drag.pointerId===e.pointerId)finishDrag();origin=null;armed=false};
 document.addEventListener("pointerup",stop);document.addEventListener("pointercancel",stop);
 document.addEventListener("click",e=>{
  if(suppressTaskClick===null)return;
  const row=e.target.closest?.("[data-task-row]"),shouldSuppress=row?.dataset.taskRow===suppressTaskClick;
  suppressTaskClick=null;if(suppressTimer)clearTimeout(suppressTimer);suppressTimer=null;
  if(shouldSuppress){e.preventDefault();e.stopPropagation()}
 },true);
}
function templateHTML(){
 ensureTemplate();
 const activeCount=db.templates.filter(t=>!t.archived).length,archived=db.templates.filter(t=>t.archived);
 const dragHandle=label=>'<button type="button" class="drag-handle" aria-label="'+label+'" title="Переместить"><span class="drag-dots" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span></button>';
 const sections=db.template.sections.map(section=>
  '<div class="template-section" data-template-section="'+esc(section.id)+'"><div class="template-head">'+dragHandle('Переместить раздел')+'<strong>'+esc(section.icon)+' '+esc(section.name)+'</strong><button class="mini" data-sec="'+esc(section.id)+'">Изменить</button></div>'+
  section.tasks.map(task=>'<div class="template-task" data-template-task="'+esc(task.id)+'">'+dragHandle('Переместить задачу')+'<span class="template-task-main">'+(task.icon?'<span class="task-icon">'+esc(task.icon)+'</span>':'')+'<span>'+esc(task.name)+(task.time?' <small class="task-time">'+esc(task.time)+'</small>':'')+'</span></span><button class="mini" data-tt="'+esc(section.id)+'|'+esc(task.id)+'">Править</button></div>').join('')+
  '</div>'
 ).join('');
 const archivedMarkup=archived.length?archived.map(template=>'<div class="archived-template"><span>'+esc(template.name||'Без названия')+'</span><button class="mini" data-template-restore="'+esc(template.id)+'">Восстановить</button><button class="mini danger-mini" data-template-purge="'+esc(template.id)+'">Удалить</button></div>').join(''):'<p class="subtle">Архив пока пуст.</p>';
 return '<div class="template-controls"><div class="field"><label for="template-select">Активный шаблон</label><select id="template-select">'+db.templates.filter(template=>!template.archived).map(template=>'<option value="'+esc(template.id)+'" '+(template.id===db.activeTemplateId?'selected':'')+'>'+esc(template.name||'Без названия')+(template.id===db.primaryTemplateId?' · основной':'')+'</option>').join('')+'</select></div><div class="template-actions"><button class="mini" id="template-rename">Переименовать</button><button class="mini" id="template-copy">Создать копию</button><button class="mini" id="template-primary" '+(db.primaryTemplateId===db.activeTemplateId?'disabled':'')+'>Сделать основным</button><button class="mini" id="template-archive" '+(activeCount<2?'disabled':'')+'>В архив</button></div></div><p class="subtle template-primary-note">'+(db.primaryTemplateId===db.activeTemplateId?'Этот шаблон используется для новых дней.':'Основной шаблон для новых дней отмечен в списке.')+'</p>'+sections+'<button class="secondary full" data-addsec>＋ Добавить раздел</button><section class="archived-templates"><h3>Архив шаблонов</h3>'+archivedMarkup+'</section>';
}
function bindTemplate(){
 const root=app.querySelector('#template-editor');if(!root)return;
 const persist=async(mutator)=>{
  const snapshot=templateStateSnapshot();
  try{mutator();return await persistTemplateState(snapshot)}
  catch(error){restoreTemplateState(snapshot);renderSettings();alert("Не удалось сохранить шаблон. Изменения отменены.");return false}
 };
 root.querySelector('#template-select').onchange=e=>{void persist(()=>{db.activeTemplateId=e.target.value})};
 root.querySelector('#template-rename').onclick=()=>renameTemplate(db.activeTemplateId);
 root.querySelector('#template-copy').onclick=()=>{void persist(()=>{const copy=JSON.parse(JSON.stringify(db.template));copy.id=crypto.randomUUID();copy.name=(copy.name||'Шаблон')+' — копия';copy.archived=false;db.templates.push(copy);db.activeTemplateId=copy.id})};
 root.querySelector('#template-primary').onclick=()=>{void persist(()=>{db.primaryTemplateId=db.activeTemplateId})};
 root.querySelector('#template-archive').onclick=()=>{const active=db.templates.filter(t=>!t.archived),current=db.templates.find(t=>t.id===db.activeTemplateId);if(active.length<2||!current)return;if(!confirm('Переместить шаблон «'+(current.name||'Без названия')+'» в архив?'))return;void persist(()=>{current.archived=true;if(db.primaryTemplateId===current.id)db.primaryTemplateId=active.find(t=>t.id!==current.id).id;db.activeTemplateId=active.find(t=>t.id!==current.id).id})};
 root.querySelectorAll('[data-template-restore]').forEach(b=>b.onclick=()=>{const t=db.templates.find(x=>x.id===b.dataset.templateRestore);if(!t)return;void persist(()=>{t.archived=false;db.activeTemplateId=t.id})});
 root.querySelectorAll('[data-template-purge]').forEach(b=>b.onclick=()=>{const t=db.templates.find(x=>x.id===b.dataset.templatePurge);if(!t||!confirm('Удалить шаблон «'+(t.name||'Без названия')+'» навсегда?'))return;void persist(()=>{db.templates=db.templates.filter(x=>x.id!==t.id);if(db.primaryTemplateId===t.id)db.primaryTemplateId=db.templates.find(x=>!x.archived)?.id})});
 root.querySelectorAll('[data-sec]').forEach(b=>b.onclick=()=>editTemplateSection(b.dataset.sec));
 root.querySelectorAll('[data-tt]').forEach(b=>b.onclick=()=>{const [sectionId,taskId]=b.dataset.tt.split('|');editTemplateTask(sectionId,taskId)});
 root.querySelectorAll('[data-addtt]').forEach(b=>b.onclick=()=>editTemplateTask(b.dataset.addtt,null));
 root.querySelector('[data-addsec]').onclick=async()=>{const snapshot=templateStateSnapshot(),id=crypto.randomUUID();db.template.sections.push({id,name:"Новый раздел",icon:"✦",tasks:[]});if(await persistTemplateState(snapshot,"Не удалось добавить раздел. Изменения отменены."))editTemplateSection(id)};
 root.querySelectorAll('[data-hab]').forEach(b=>b.onclick=()=>editTemplateHabit(b.dataset.hab));
 root.querySelector('[data-addhab]')?.addEventListener('click',()=>editTemplateHabit(null));
 installTemplateDrag(root)
}
function installTemplateDrag(root){
 let timer=null,drag=null,ignoreClick=false;
 const clear=()=>{if(timer)clearTimeout(timer);timer=null};
 const saveOrder=d=>{
  if(d.habit){
   db.template.habitDefinitions=Array.from(d.habit.parentElement.querySelectorAll(':scope > [data-template-habit]')).map(el=>db.template.habitDefinitions.find(h=>h.id===el.dataset.templateHabit)).filter(Boolean);
   db.habits=db.template.habitDefinitions.map(h=>({...h}));
  }else if(d.task){
   const section=db.template.sections.find(item=>item.id===d.section.dataset.templateSection);
   if(section)section.tasks=Array.from(d.task.parentElement.querySelectorAll(':scope > [data-template-task]')).map(el=>section.tasks.find(task=>task.id===el.dataset.templateTask)).filter(Boolean);
  }else if(d.section){
   db.template.sections=Array.from(root.querySelectorAll(':scope > [data-template-section]')).map(el=>db.template.sections.find(section=>section.id===el.dataset.templateSection)).filter(Boolean);
  }
  templateRefresh(d.snapshot);
 };
 root.addEventListener("pointerdown",event=>{
  const handle=event.target.closest(".drag-handle");if(!handle||!root.contains(handle))return;
  const habit=handle.closest("[data-template-habit]"),task=handle.closest("[data-template-task]"),section=handle.closest("[data-template-section]");
  if(!habit&&!task&&!section)return;
  const row=habit||task||section;
  drag={section,task,habit,x:event.clientX,y:event.clientY,id:event.pointerId,active:false,snapshot:templateStateSnapshot(),row};
  timer=setTimeout(()=>{if(!drag)return;drag.active=true;row.classList.add("is-dragging");try{row.setPointerCapture(event.pointerId)}catch{}},320);
 });
 root.addEventListener("pointermove",event=>{
  if(!drag||event.pointerId!==drag.id)return;
  if(!drag.active){if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>10)clear();return}
  event.preventDefault();const target=document.elementFromPoint(event.clientX,event.clientY);
  if(drag.habit){
   const row=target?.closest("[data-template-habit]");if(!row||row.parentElement!==drag.habit.parentElement||row===drag.habit)return;
   const rect=row.getBoundingClientRect();row.parentElement.insertBefore(drag.habit,event.clientY<rect.top+rect.height/2?row:row.nextSibling);
  }else if(drag.task){
   const row=target?.closest("[data-template-task]");if(!row||row.parentElement!==drag.task.parentElement||row===drag.task)return;
   const rect=row.getBoundingClientRect();row.parentElement.insertBefore(drag.task,event.clientY<rect.top+rect.height/2?row:row.nextSibling);
  }else{
   const row=target?.closest("[data-template-section]");if(!row||row.parentElement!==drag.section.parentElement||row===drag.section)return;
   const rect=row.getBoundingClientRect();row.parentElement.insertBefore(drag.section,event.clientY<rect.top+rect.height/2?row:row.nextSibling);
  }
 });
 const finish=(event,cancelled=false)=>{
  if(!drag||event.pointerId!==drag.id)return;clear();const item=drag;drag=null;if(!item.active)return;
  item.row.classList.remove("is-dragging");
  if(cancelled){restoreTemplateState(item.snapshot);renderSettings();return}
  saveOrder(item);ignoreClick=true;
 };
 root.addEventListener("pointerup",event=>finish(event,false));
 root.addEventListener("pointercancel",event=>finish(event,true));
 root.addEventListener("click",event=>{if(ignoreClick){ignoreClick=false;event.preventDefault();event.stopPropagation()}},true);
 root.addEventListener("keydown",event=>{
  if(!["ArrowUp","ArrowDown"].includes(event.key))return;
  const handle=event.target.closest(".drag-handle");if(!handle)return;
  const habit=handle.closest("[data-template-habit]"),task=handle.closest("[data-template-task]"),section=handle.closest("[data-template-section]");
  const row=habit||task||section;if(!row)return;
  const parent=row.parentElement,selector=habit?"[data-template-habit]":task?"[data-template-task]":"[data-template-section]";
  const siblings=Array.from(parent.querySelectorAll(":scope > "+selector)),index=siblings.indexOf(row),target=siblings[index+(event.key==="ArrowUp"?-1:1)];
  if(!target)return;event.preventDefault();const snapshot=templateStateSnapshot();
  parent.insertBefore(row,event.key==="ArrowUp"?target:target.nextSibling);
  saveOrder({habit,task,section,snapshot});
 });
}
function templateRefresh(snapshot){void persistTemplateState(snapshot,"Не удалось сохранить новый порядок шаблона. Исходный порядок восстановлен.")}
function renameTemplate(id){
 const template=db.templates.find(item=>item.id===id&&!item.archived);if(!template)return;
 const el=modal('<h2>Название шаблона</h2><div class="field"><label for="template-rename-input">Название</label><input id="template-rename-input" maxlength="60" value="'+esc(template.name||'')+'"></div><p class="form-error" id="template-rename-error" role="alert" hidden></p><button class="primary" id="template-rename-save">Сохранить</button>');
 const input=el.querySelector('#template-rename-input'),error=el.querySelector('#template-rename-error'),button=el.querySelector('#template-rename-save');
 button.onclick=async()=>{const name=input.value.trim();if(!name){error.textContent="Введи название шаблона.";error.hidden=false;input.focus();return}const old=template.name;template.name=name;button.disabled=true;try{await save();el.remove();renderSettings()}catch{template.name=old;error.textContent="Не удалось сохранить название. Попробуй ещё раз.";error.hidden=false;button.disabled=false}};
 input.focus();
}
function editTemplateSection(id){
 const s=db.template.sections.find(x=>x.id===id);if(!s)return;
 const el=modal('<h2>Раздел шаблона</h2><div class="field"><label for="sn">Название</label><input id="sn" maxlength="60" value="'+esc(s.name)+'"></div><div class="field"><label for="si">Значок</label><input id="si" maxlength="6" value="'+esc(s.icon)+'"></div><p class="form-error" id="section-error" role="alert" hidden></p><button class="primary" id="ss">Сохранить</button><button class="secondary" id="sd">Удалить раздел</button>');
 const error=el.querySelector('#section-error'),saveButton=el.querySelector('#ss'),deleteButton=el.querySelector('#sd');
 saveButton.onclick=async()=>{const name=el.querySelector('#sn').value.trim();if(!name){error.textContent="Название раздела не может быть пустым.";error.hidden=false;el.querySelector('#sn').focus();return}const old={name:s.name,icon:s.icon};s.name=name;s.icon=el.querySelector('#si').value.trim()||'•';saveButton.disabled=true;deleteButton.disabled=true;try{await save();el.remove();renderSettings()}catch{s.name=old.name;s.icon=old.icon;error.textContent="Не удалось сохранить раздел. Изменения отменены.";error.hidden=false;saveButton.disabled=false;deleteButton.disabled=false}};
 deleteButton.onclick=async()=>{if(db.template.sections.length<=1){error.textContent="В шаблоне должен остаться хотя бы один раздел.";error.hidden=false;return}if(!confirm('Удалить раздел из будущих дней? Уже созданные дни не изменятся.'))return;const old=db.template.sections;db.template.sections=old.filter(x=>x.id!==id);deleteButton.disabled=true;saveButton.disabled=true;try{await save();el.remove();renderSettings()}catch{db.template.sections=old;error.textContent="Не удалось удалить раздел. Изменения отменены.";error.hidden=false;deleteButton.disabled=false;saveButton.disabled=false}}
}
function editTemplateTask(sid,id){
 const s=db.template.sections.find(x=>x.id===sid);if(!s)return;
 const t=id?s.tasks.find(x=>x.id===id):null;if(id&&!t)return;
 const el=modal('<h2>'+(t?'Задача шаблона':'Новая задача шаблона')+'</h2>'+taskNameMarkup("tn","ticon","ttime",t?.name||"",t?.icon||"",t?.time||"")+'<div class="field"><label for="td">Описание</label><textarea id="td" maxlength="1200">'+esc(t?.description||'')+'</textarea></div><div class="field"><label for="tw">Важность</label><select id="tw"><option value="1">Обычная</option><option value="2">Важная</option><option value="3">Приоритетная</option></select></div><p class="form-error" id="template-task-error" role="alert" hidden></p><button class="primary" id="ts">Сохранить</button>'+(t?'<button class="secondary" id="tx">Удалить</button>':''));
 bindTimePicker(el,"ttime");el.querySelector("#tw").value=String(t?.weight||1);
 const error=el.querySelector('#template-task-error'),saveButton=el.querySelector('#ts'),deleteButton=el.querySelector('#tx');
 saveButton.onclick=async()=>{const name=el.querySelector('#tn').value.trim();if(!name){error.textContent="Название задачи не может быть пустым.";error.hidden=false;el.querySelector('#tn').focus();return}const values={name,icon:el.querySelector('#ticon').value.trim(),time:el.querySelector('#ttime').value,description:el.querySelector('#td').value.trim(),weight:[1,2,3].includes(Number(el.querySelector('#tw').value))?Number(el.querySelector('#tw').value):1};const snapshot=JSON.stringify(s.tasks);if(t)Object.assign(t,values);else s.tasks.push({id:crypto.randomUUID(),...values});saveButton.disabled=true;if(deleteButton)deleteButton.disabled=true;try{await save();el.remove();renderSettings()}catch{s.tasks=JSON.parse(snapshot);error.textContent="Не удалось сохранить задачу шаблона. Изменения отменены.";error.hidden=false;saveButton.disabled=false;if(deleteButton)deleteButton.disabled=false}};
 if(deleteButton)deleteButton.onclick=async()=>{if(!confirm("Удалить задачу из шаблона? Уже созданные дни не изменятся."))return;const snapshot=s.tasks;s.tasks=s.tasks.filter(x=>x.id!==id);saveButton.disabled=true;deleteButton.disabled=true;try{await save();el.remove();renderSettings()}catch{s.tasks=snapshot;error.textContent="Не удалось удалить задачу. Изменения отменены.";error.hidden=false;saveButton.disabled=false;deleteButton.disabled=false}};
}
function editTemplateHabit(id){
 const h=db.template.habitDefinitions.find(x=>x.id===id);
 const el=modal('<h2>'+(h?'Редактировать привычку':'Новая привычка')+'</h2><div class="field"><label>Название</label><input id="hn" maxlength="80" value="'+esc(h?.name||'')+'"></div><div class="field"><label>Значок</label><input id="hi" maxlength="6" value="'+esc(h?.icon||'•')+'"></div><div class="field"><label>Описание</label><textarea id="hdsc" maxlength="1200" rows="2">'+esc(h?.description||'')+'</textarea></div>'+(h?'<label class="template-primary-choice"><input id="ha" type="checkbox" '+(h.active===false?'':'checked')+'> Активна в будущих днях</label>':habitSuggestionMarkup())+'<p class="form-error" id="template-habit-error" role="alert" hidden></p><button class="primary" id="hs">Сохранить</button>'+(h?'<button class="secondary" id="hdel">Удалить</button>':''));
 if(!h)bindHabitSuggestions(el,'#hn','#hi');
 const saveButton=el.querySelector('#hs'),deleteButton=el.querySelector('#hdel'),error=el.querySelector('#template-habit-error');
 saveButton.onclick=async()=>{
  const name=el.querySelector('#hn').value.trim();
  if(!name){error.textContent="Название привычки не может быть пустым.";error.hidden=false;el.querySelector('#hn').focus();return}
  const snapshot=templateStateSnapshot(),data={name,icon:el.querySelector('#hi').value.trim()||'•',description:el.querySelector('#hdsc').value.trim(),active:el.querySelector('#ha')?el.querySelector('#ha').checked:true};
  let target=h;
  if(h)Object.assign(h,data);else{target={id:crypto.randomUUID(),...data,schedule:{type:"daily",weekdays:[],timesPerWeek:null}};db.template.habitDefinitions.push(target)}
  syncHabitMaster(target);saveButton.disabled=true;if(deleteButton)deleteButton.disabled=true;el.remove();
  await persistTemplateState(snapshot,"Не удалось сохранить привычку. Изменения отменены.");
 };
 if(deleteButton)deleteButton.onclick=async()=>{
  if(!confirm('Удалить привычку из выбранного шаблона? Уже созданные дни не изменятся.'))return;
  const snapshot=templateStateSnapshot();db.template.habitDefinitions=db.template.habitDefinitions.filter(item=>item.id!==id);syncHabitMaster(h,true);
  saveButton.disabled=true;deleteButton.disabled=true;el.remove();
  await persistTemplateState(snapshot,"Не удалось удалить привычку. Изменения отменены.");
 };
}
async function hashBackupData(data){
 if(!globalThis.crypto?.subtle)throw new Error("В этом браузере недоступна проверка целостности резервной копии.");
 const bytes=new TextEncoder().encode(JSON.stringify(data)),digest=await crypto.subtle.digest("SHA-256",bytes);
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}
async function exportBackup(){
 try{
  await saveQueue;
  const data=JSON.parse(JSON.stringify(db));
  data.appearance=await getBackgroundBackupData();
  const payload={app:"30 DAYS",backupVersion:2,checksumAlgorithm:"SHA-256",checksum:await hashBackupData(data),createdAt:new Date().toISOString(),data};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),link=document.createElement("a");
  link.href=url;link.download="30-days-backup-"+today()+".json";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch(error){alert("Не удалось создать резервную копию: "+error.message)}
}
async function validateBackup(raw){
 if(!isRecord(raw))throw new Error("Файл не является резервной копией 30 DAYS.");
 if(raw.app&&raw.app!=="30 DAYS")throw new Error("Эта резервная копия создана другим приложением.");
 const version=raw.backupVersion===undefined?null:Number(raw.backupVersion);
 if(version!==null&&![1,2].includes(version))throw new Error("Версия резервной копии не поддерживается.");
 const data=raw.data===undefined?raw:raw.data;
 if(!isRecord(data)||!isRecord(data.days))throw new Error("В резервной копии отсутствует корректный список дней.");
 if(data.appearance!==undefined){
  if(!isRecord(data.appearance))throw new Error("Настройки оформления в резервной копии повреждены.");
  if(data.appearance.theme!==undefined&&!THEME_VALUES.includes(data.appearance.theme))throw new Error("В резервной копии указана неизвестная тема оформления.");
  if(data.appearance.background!==undefined&&!isRecord(data.appearance.background))throw new Error("Настройки фона в резервной копии повреждены.");
  if(data.appearance.backgroundDataUrl!==undefined&&data.appearance.backgroundDataUrl!==null&&(typeof data.appearance.backgroundDataUrl!=="string"||!/^data:image\/(jpeg|png|webp);base64,/i.test(data.appearance.backgroundDataUrl)||data.appearance.backgroundDataUrl.length>9*1024*1024))throw new Error("Изображение фона в резервной копии повреждено или слишком большое.");
 }
 if(data.reflectionItems!==undefined&&(!Array.isArray(data.reflectionItems)||data.reflectionItems.length>30||data.reflectionItems.some(item=>!isRecord(item)||typeof item.id!=="string"||typeof item.title!=="string"||!["text","number","scale","choice"].includes(item.type))))throw new Error("Шаблон итогов дня повреждён.");
 if(data.reflectionItemArchive!==undefined&&(!Array.isArray(data.reflectionItemArchive)||data.reflectionItemArchive.some(item=>!isRecord(item)||typeof item.id!=="string"||typeof item.title!=="string")))throw new Error("Архив пунктов итогов повреждён.");
if(data.metricDefinitions!==undefined&&(!Array.isArray(data.metricDefinitions)||data.metricDefinitions.length>60||data.metricDefinitions.some(item=>!isRecord(item)||typeof item.id!=="string"||typeof item.title!=="string"||!["number","duration","interval","choice","checkbox","scale","text","reading","prayers"].includes(item.type))))throw new Error("Список показателей повреждён.");
 if(data.metricDefinitionArchive!==undefined&&(!Array.isArray(data.metricDefinitionArchive)||data.metricDefinitionArchive.length>300||data.metricDefinitionArchive.some(item=>!isRecord(item)||typeof item.id!=="string"||typeof item.title!=="string"||!["number","duration","interval","choice","checkbox","scale","text","reading","prayers"].includes(item.type))))throw new Error("Архив показателей повреждён.");
 if(data.habits!==undefined&&!Array.isArray(data.habits))throw new Error("Список привычек повреждён.");
 if(data.templates!==undefined&&!Array.isArray(data.templates))throw new Error("Список шаблонов повреждён.");
 if(data.challenges!==undefined&&!Array.isArray(data.challenges))throw new Error("Список челленджей повреждён.");
 if(data.challenge!==undefined&&!isRecord(data.challenge))throw new Error("Старая запись челленджа повреждена.");
 const challengeList=data.challenges||[data.challenge].filter(Boolean);
 for(const challenge of challengeList){
  if(!isRecord(challenge))throw new Error("В списке челленджей обнаружена повреждённая запись.");
  const records=challenge.records||challenge.days;
  if(records!==undefined&&!isRecord(records))throw new Error("Журнал одного из челленджей повреждён.");
  for(const [date,entry] of Object.entries(records||{})){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!isRecord(entry))throw new Error("В журнале челленджа обнаружена некорректная запись.");
  }
 }
 if(data.habitEntries!==undefined&&!isRecord(data.habitEntries))throw new Error("Журнал привычек повреждён.");
 for(const [date,entries] of Object.entries(data.habitEntries||{})){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!isRecord(entries)||Object.values(entries).some(entry=>!isRecord(entry)))throw new Error("В журнале привычек обнаружена некорректная запись.");
 }
 const templates=data.templates||[data.template].filter(Boolean);
 for(const template of templates){
  if(!isRecord(template)||!Array.isArray(template.sections))throw new Error("Один из шаблонов повреждён.");
  for(const section of template.sections)if(!isRecord(section)||typeof section.name!=="string"||!Array.isArray(section.tasks)||section.tasks.some(task=>!isRecord(task)||typeof task.name!=="string"))throw new Error("В шаблоне обнаружена повреждённая задача или раздел.");
  if(template.habitDefinitions!==undefined&&!Array.isArray(template.habitDefinitions))throw new Error("Список привычек в шаблоне повреждён.");
 }
 if((data.habits||[]).some(habit=>!isRecord(habit)||typeof habit.name!=="string"))throw new Error("Список привычек повреждён.");
 for(const [date,day] of Object.entries(data.days)){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!isRecord(day))throw new Error("В резервной копии обнаружена некорректная дата.");
  const [year,month,dayNumber]=date.split("-").map(Number),checkDate=new Date(Date.UTC(year,month-1,dayNumber));
  if(checkDate.getUTCFullYear()!==year||checkDate.getUTCMonth()!==month-1||checkDate.getUTCDate()!==dayNumber)throw new Error("В резервной копии обнаружена несуществующая дата.");
  if(day.sections!==undefined&&!Array.isArray(day.sections))throw new Error("Повреждена структура разделов за "+date+".");
  for(const section of day.sections||[])if(!isRecord(section)||typeof section.name!=="string"||!Array.isArray(section.tasks)||section.tasks.some(task=>!isRecord(task)||typeof task.name!=="string"))throw new Error("Повреждён раздел или задача за "+date+".");
  if(day.habitDefinitions!==undefined&&!Array.isArray(day.habitDefinitions))throw new Error("Повреждён список привычек за "+date+".");
  if(day.habitChecks!==undefined&&!isRecord(day.habitChecks))throw new Error("Повреждены отметки привычек за "+date+".");
 }
 const hasChecksum=raw.checksum!==undefined&&raw.checksum!==null;
 if(version===2||hasChecksum){
  if(raw.checksumAlgorithm!=="SHA-256"||typeof raw.checksum!=="string"||!/^[a-f0-9]{64}$/i.test(raw.checksum))throw new Error("В резервной копии отсутствует корректная контрольная сумма SHA-256.");
  if(await hashBackupData(data)!==raw.checksum.toLowerCase())throw new Error("Контрольная сумма не совпадает. Файл мог быть повреждён или изменён.");
 }else if(raw.checksumAlgorithm&&raw.checksumAlgorithm!=="SHA-256")throw new Error("Неизвестный алгоритм проверки резервной копии.");
 return migrateData(data);
}

function modal(html){
 const el=document.createElement("div");el.className="modal-back";
 el.innerHTML='<section class="modal" role="dialog" aria-modal="true"><div class="modal-scroll-content">'+html+'</div></section>';
 const panel=el.querySelector(".modal"),heading=panel.querySelector("h2");
 if(heading){
  const titleRow=document.createElement("div");titleRow.className="modal-title-row";
  const close=document.createElement("button");close.type="button";close.className="modal-close";close.setAttribute("aria-label","Закрыть окно");close.textContent="×";
  heading.parentNode.insertBefore(titleRow,heading);titleRow.append(heading,close);close.onclick=()=>el.remove();
 }
 document.body.append(el);
 el.onclick=event=>{if(event.target===el)el.remove()};
 return el;
}
function timePickerMarkup(id,value=""){
 const selected=String(value||"");
 return '<div class="time-picker"><span class="time-picker-control"><button type="button" class="time-picker-trigger" data-time-open="'+id+'" aria-label="Выбрать время"><span class="time-picker-symbol" aria-hidden="true">◷</span><span data-time-label>'+esc(selected||"Время")+'</span></button><input id="'+id+'" class="time-picker-native" type="time" value="'+esc(selected)+'" aria-label="Время"></span><button type="button" class="time-clear" data-time-clear="'+id+'" '+(selected?"":"hidden")+' aria-label="Убрать время">×</button></div>';
}
function bindTimePicker(root,id){
 const input=root.querySelector("#"+id),label=root.querySelector("[data-time-label]"),clear=root.querySelector("[data-time-clear]"),trigger=root.querySelector("[data-time-open]");
 if(!input||!label||!clear||!trigger)return()=>{};
 const sync=()=>{label.textContent=input.value||"Время";trigger.setAttribute("aria-label",input.value?"Время: "+input.value:"Выбрать время");clear.hidden=!input.value};
 // Let the native input receive the user's tap directly; iOS Safari can then present its picker.
 input.addEventListener("input",sync);input.addEventListener("change",sync);
 clear.onclick=()=>{input.value="";sync()};
 sync();return sync;
}
function taskNameMarkup(nameId,iconId,timeId,name="",icon="",time=""){return '<div class="field task-name-field"><div class="task-field-head"><label for="'+nameId+'">Название</label>'+timePickerMarkup(timeId,time)+'</div><div class="task-name-row"><input id="'+iconId+'" class="task-icon-input" maxlength="6" value="'+esc(icon)+'" placeholder="✦" aria-label="Значок задачи"><input id="'+nameId+'" maxlength="120" value="'+esc(name)+'"></div></div>'}
function taskSuggestionMarkup(sid){const items=TASK_RECOMMENDATIONS[sid];if(!items)return"";return '<details class="suggestions"><summary><span class="suggestions-mark">✦</span>Примеры</summary><div class="suggestion-list">'+items.map(item=>'<button type="button" class="suggestion" data-task-suggestion="'+esc(item.name)+'" data-task-icon="'+esc(item.icon)+'"><span class="suggestion-icon">'+esc(item.icon)+'</span><span class="suggestion-name">'+esc(item.name)+'</span></button>').join('')+'</div></details>'}

function taskStudioMarkup(options={}){
 const {nameId,iconId,timeId,weightId,descriptionId,name="",icon="",time="",weight=1,description="",sectionName="Задача",descriptionOpen=false}=options;
 const groups=[
  {id:"all",label:"Все",icons:["✦","🌅","🤲","🛏️","💧","🚿","📖","📝","💪","🏃","🏋️","🚴","🧘","🥗","🍳","💻","📚","🎯","⭐","🌙","🧹","🎨","🕌","🚶","🧠","☀️","🧴","🪥"]},
  {id:"morning",label:"Утро",icons:["🌅","🤲","🛏️","💧","🚿","☀️","🧴","🪥"]},
  {id:"work",label:"Работа",icons:["📝","💻","📚","📖","🎯"]},
  {id:"activity",label:"Активность",icons:["💪","🏃","🏋️","🚴","🧘","🚶"]},
  {id:"personal",label:"Личное",icons:["🥗","🍳","🧹","🎨","🧠","🌙"]},
  {id:"spiritual",label:"Духовное",icons:["🤲","🕌","📖","⭐"]}
 ];
 const allIcons=[...new Set(groups.slice(1).flatMap(group=>group.icons))];
 const iconLabels={"✦":"избранное главное","🌅":"утро рассвет","🤲":"молитва намаз дуа","🛏️":"сон кровать отдых","💧":"вода умывание","🚿":"душ гигиена","📖":"чтение книга коран","📝":"запись заметки план","💪":"сила спорт","🏃":"бег кардио","🏋️":"тренировка зал","🚴":"велосипед езда","🧘":"медитация йога","🥗":"питание салат","🍳":"завтрак готовка","💻":"работа компьютер","📚":"учёба книги","🎯":"цель фокус","⭐":"звезда результат","🌙":"ночь вечер сон","🧹":"уборка порядок","🎨":"творчество дизайн","🕌":"мечеть религия","🚶":"ходьба прогулка","🧠":"мышление развитие","☀️":"солнце утро","🧴":"уход крем","🪥":"зубы щётка"};
 const categories=groups.map(group=>'<button type="button" class="task-icon-category '+(group.id==="all"?"is-active":"")+'" data-task-icon-category="'+group.id+'" aria-pressed="'+(group.id==="all")+'">'+group.label+'</button>').join("");
 const iconGrid=allIcons.map(value=>{
  const category=groups.slice(1).find(group=>group.icons.includes(value))?.id||"all";
  const label=iconLabels[value]||"значок";
  return '<button type="button" class="task-icon-option '+(value===icon?"is-selected":"")+'" data-task-icon-option="'+value+'" data-icon-category="'+category+'" data-icon-search="'+esc(label)+'" aria-label="'+esc(label)+': '+value+'" aria-pressed="'+(value===icon)+'">'+value+'</button>';
 }).join("");
 const priorities=[{value:1,title:"Обычная",hint:"В своём темпе"},{value:2,title:"Важная",hint:"Стоит выполнить"},{value:3,title:"Приоритет",hint:"В первую очередь"}];
 return '<div class="task-studio-context"><span class="task-studio-context-mark">✦</span><span><small>РАЗДЕЛ</small><strong>'+esc(sectionName)+'</strong></span></div>'+
 '<div class="task-studio-name field"><div class="task-field-head"><label for="'+nameId+'">Название задачи</label>'+timePickerMarkup(timeId,time)+'</div><div class="task-studio-name-row"><button type="button" class="task-icon-picker" id="'+iconId+'-open" aria-label="Выбрать значок" aria-expanded="false"><span id="'+iconId+'-current">'+esc(icon||"✦")+'</span><small>Значок</small></button><input type="text" id="'+nameId+'" maxlength="120" value="'+esc(name)+'" placeholder="Например, утренняя зарядка" autocomplete="off"></div><input type="hidden" id="'+iconId+'" value="'+esc(icon)+'"><div class="task-icon-grid-wrap" id="'+iconId+'-grid" hidden><label class="task-icon-search-wrap"><span>⌕</span><input type="search" id="'+iconId+'-search" placeholder="Найти значок" autocomplete="off"></label><div class="task-icon-categories">'+categories+'</div><div class="task-icon-grid">'+iconGrid+'</div></div></div>'+
 '<div class="task-priority-block"><div class="task-studio-label">Важность</div><div class="task-priority-options" role="group" aria-label="Важность задачи">'+priorities.map(item=>'<button type="button" class="task-priority-option '+(Number(weight)===item.value?"is-selected":"")+'" data-task-priority="'+item.value+'" aria-pressed="'+(Number(weight)===item.value)+'"><strong>'+item.title+'</strong><small>'+item.hint+'</small></button>').join("")+'</div><input type="hidden" id="'+weightId+'" value="'+(Number(weight)||1)+'"></div>'+
 '<details class="task-extra-details" '+(descriptionOpen?"open":"")+'><summary><span>Описание и заметка</span><small>Необязательно</small><b>⌄</b></summary><textarea id="'+descriptionId+'" rows="2" maxlength="1200" placeholder="Добавь детали, если это нужно…">'+esc(description)+'</textarea></details>';
}
function bindTaskStudio(root,{nameId,iconId,timeId,weightId}){
 bindTimePicker(root,timeId);
 const iconInput=root.querySelector("#"+iconId),iconCurrent=root.querySelector("#"+iconId+"-current"),iconOpen=root.querySelector("#"+iconId+"-open"),iconGrid=root.querySelector("#"+iconId+"-grid"),iconSearch=root.querySelector("#"+iconId+"-search"),weightInput=root.querySelector("#"+weightId);
 let activeCategory="all";
 const filterIcons=()=>{
  const query=String(iconSearch?.value||"").trim().toLowerCase();
  root.querySelectorAll("[data-task-icon-option]").forEach(button=>{
   const categoryMatch=activeCategory==="all"||button.dataset.iconCategory===activeCategory;
   const terms=String(button.dataset.iconSearch||"").toLowerCase();
   const queryMatch=!query||terms.includes(query)||button.dataset.taskIconOption.toLowerCase().includes(query);
   button.hidden=!(categoryMatch&&queryMatch);
  });
 };
 iconOpen?.addEventListener("click",()=>{iconGrid.hidden=!iconGrid.hidden;iconOpen.setAttribute("aria-expanded",String(!iconGrid.hidden));if(!iconGrid.hidden)iconSearch?.focus()});
 iconSearch?.addEventListener("input",filterIcons);
 root.querySelectorAll("[data-task-icon-category]").forEach(button=>button.onclick=()=>{
  activeCategory=button.dataset.taskIconCategory;
  root.querySelectorAll("[data-task-icon-category]").forEach(item=>{const selected=item===button;item.classList.toggle("is-active",selected);item.setAttribute("aria-pressed",String(selected))});
  filterIcons();
 });
 root.querySelectorAll("[data-task-icon-option]").forEach(button=>button.onclick=()=>{
  iconInput.value=button.dataset.taskIconOption;iconCurrent.textContent=button.dataset.taskIconOption;
  root.querySelectorAll("[data-task-icon-option]").forEach(item=>{const selected=item===button;item.classList.toggle("is-selected",selected);item.setAttribute("aria-pressed",String(selected))});
  iconGrid.hidden=true;iconOpen.setAttribute("aria-expanded","false");
 });
 root.querySelectorAll("[data-task-priority]").forEach(button=>button.onclick=()=>{
  weightInput.value=button.dataset.taskPriority;
  root.querySelectorAll("[data-task-priority]").forEach(item=>{const selected=item===button;item.classList.toggle("is-selected",selected);item.setAttribute("aria-pressed",String(selected))});
 });
 root.querySelectorAll("[data-task-suggestion]").forEach(button=>button.onclick=()=>{
  root.querySelector("#"+nameId).value=button.dataset.taskSuggestion;
  iconInput.value=button.dataset.taskIcon||"";iconCurrent.textContent=iconInput.value||"✦";
  root.querySelectorAll("[data-task-icon-option]").forEach(item=>item.classList.toggle("is-selected",item.dataset.taskIconOption===iconInput.value));
  iconGrid.hidden=true;iconOpen.setAttribute("aria-expanded","false");button.closest("details")?.removeAttribute("open");
 });
}

function openAdd(sid){
 const pageScrollY=window.scrollY,section=getDay(selectedDate)?.sections?.find(item=>item.id===sid);
 if(!section)return;
 const el=modal('<div class="task-studio-heading"><span class="task-studio-kicker"></span><h2>Новая задача</h2><p>Добавь действие в свой план и выбери, когда ему уделить внимание.</p></div>'+taskStudioMarkup({nameId:"new-task",iconId:"new-task-icon",timeId:"new-task-time",weightId:"weight",descriptionId:"task-description",sectionName:section.icon+" "+section.name})+taskSuggestionMarkup(sid)+'<p class="form-error" id="task-error" role="alert" hidden></p><div class="task-studio-actions"><button class="primary" id="save-task" type="button">Добавить задачу</button></div>');
 const input=el.querySelector("#new-task"),icon=el.querySelector("#new-task-icon"),weight=el.querySelector("#weight"),time=el.querySelector("#new-task-time"),description=el.querySelector("#task-description"),error=el.querySelector("#task-error"),saveButton=el.querySelector("#save-task");
 bindTaskStudio(el,{nameId:"new-task",iconId:"new-task-icon",timeId:"new-task-time",weightId:"weight"});
 let saving=false;
 const showError=message=>{error.textContent=message;error.hidden=!message};
 const restorePosition=()=>requestAnimationFrame(()=>window.scrollTo(0,pageScrollY));
 const add=async()=>{
  if(saving)return false;
  const name=String(input.value||"").trim();
  if(!name){showError("Введи название задачи.");input.focus();return false}
  const day=getDay(selectedDate),target=day?.sections?.find(item=>item.id===sid);
  if(!target){showError("Не удалось найти раздел. Закрой окно и попробуй снова.");return false}
  const task={id:crypto.randomUUID(),name,icon:icon.value.trim(),time:time.value,weight:Number(weight.value)||1,description:description.value.trim(),done:false,status:"pending",oneOff:true};
  target.tasks.push(task);saving=true;saveButton.disabled=true;saveButton.textContent="Добавляем…";showError("");
  try{await save(true);el.remove();render();restorePosition();return true}
  catch(errorSaving){target.tasks=target.tasks.filter(item=>item.id!==task.id);showError("Не удалось сохранить задачу. Изменения отменены. Попробуй ещё раз.");console.error(errorSaving);return false}
  finally{if(saveButton.isConnected){saving=false;saveButton.disabled=false;saveButton.textContent="Добавить задачу"}}
 };
 saveButton.onclick=()=>{void add()};
 input.addEventListener("input",()=>showError(""));
 input.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();void add()}});
}
function installUX(){document.addEventListener("gesturestart",e=>e.preventDefault(),{passive:false});document.addEventListener("gesturechange",e=>e.preventDefault(),{passive:false});document.addEventListener("gestureend",e=>e.preventDefault(),{passive:false});document.addEventListener("contextmenu",e=>{if(!e.target.closest("input,textarea,[contenteditable=true]"))e.preventDefault()});}
if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});installUX();installLongPress();initStorage().then(render).catch(e=>{console.error(e);app.innerHTML='<main class="shell"><section class="panel empty-day"><h2>Не удалось безопасно загрузить данные</h2><p class="subtle">Приложение остановило загрузку, чтобы не заменить сохранённую информацию устаревшей копией. Не очищай данные сайта. Попробуй перезапустить приложение и сохрани резервную копию после восстановления доступа.</p></section></main>'});
