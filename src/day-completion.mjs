export function finaliseDayTasks(tasks){
 return (Array.isArray(tasks)?tasks:[]).map(task=>{
  if(!task||typeof task!=="object")return task;
  if(task.status==="na")return {...task,done:false,status:"na"};
  if(task.done||task.status==="done")return {...task,done:true,status:"done"};
  return {...task,done:false,status:"missed"};
 });
}
