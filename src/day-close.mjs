export function closeDayTasks(tasks){
 const source=Array.isArray(tasks)?tasks:[];
 return source.map(task=>{
  if(!task||typeof task!=="object")return task;
  if(task.status==="na")return{...task,done:false,status:"na"};
  const done=task.done===true||task.status==="done";
  return{...task,done,status:done?"done":"missed"};
 });
}
export function setTaskRelevance(task,relevant){
 if(!task||typeof task!=="object")return task;
 if(!relevant){
  if(task.status==="na")return{...task};
  const previous=task.status==="done"||task.done===true?"done":task.status==="missed"?"missed":"pending";
  return{...task,done:false,status:"na",statusBeforeNa:previous};
 }
 const previous=["done","missed","pending"].includes(task.statusBeforeNa)?task.statusBeforeNa:"pending";
 const{statusBeforeNa,...rest}=task;
 return{...rest,done:previous==="done",status:previous};
}
