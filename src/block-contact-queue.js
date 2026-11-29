// Geometry calculation is triggered by result creation/opening, never sorting.
export async function completeBlockContacts(blocks,{calculate,cancelled=()=>false,progress=()=>{},yieldUI=()=>new Promise(r=>setTimeout(r,0))}={}){
 const known=new Set(blocks.filter(b=>b.mechanicalContact));let completed=known.size;progress(completed,blocks.length,null);
 for(const block of blocks){if(cancelled())return false;if(block.mechanicalContact){if(!known.has(block)){known.add(block);progress(++completed,blocks.length,block);}continue;}await yieldUI();if(cancelled())return false;if(!block.mechanicalContact)await calculate(block);known.add(block);completed++;progress(completed,blocks.length,block);}
 return !cancelled();
}
