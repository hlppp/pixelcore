// A scene supplies a stable feature name and a per-frame map of visible matches.
// Only a confirmed feature rule belongs in the saved recipe.
export function featureBrush(initialRule=null){
 let applied=initialRule,pending=null,preview=false;
 const past=[],future=[];
 function commit(next){
  if(JSON.stringify(applied)!==JSON.stringify(next)){
   past.push(applied);if(past.length>50)past.shift();future.length=0;applied=next;
  }
  pending=null;preview=false;
 }
 return {
  get applied(){return applied;},get pending(){return pending;},get preview(){return preview;},
  get displayed(){return preview?pending:applied;},
  get canUndo(){return past.length>0;},get canRedo(){return future.length>0;},
  sample(rule){pending={...rule};preview=false;},
  revise(changes){if(pending)pending={...pending,...changes};},
  setPreview(value){if(pending)preview=value;},
  apply(){if(preview&&pending)commit(pending);},
  discard(){pending=null;preview=false;},
  remove(){commit(null);},
  undo(){if(!pending&&past.length){future.push(applied);applied=past.pop();}},
  redo(){if(!pending&&future.length){past.push(applied);applied=future.pop();}}
 };
}
