export function calculateDayReportStats(day){
 const tasks=(day?.sections||[]).flatMap(section=>Array.isArray(section?.tasks)?section.tasks:[]);
 const eligible=tasks.filter(task=>task?.status!=="na");
 const done=eligible.filter(task=>task?.done===true||task?.status==="done");
 const missed=eligible.filter(task=>!done.includes(task));
 const totalWeight=eligible.reduce((sum,task)=>sum+(Number(task.weight)||1),0);
 const doneWeight=done.reduce((sum,task)=>sum+(Number(task.weight)||1),0);
 return{totalCount:tasks.length,eligibleCount:eligible.length,doneCount:done.length,missedCount:missed.length,notRelevantCount:tasks.length-eligible.length,percentage:totalWeight?Math.round(doneWeight/totalWeight*100):null};
}
