/** Display coordinates only; input values are already normalized by dashboard-model. */
export function sparklineGeometry(points: readonly {coordinate:number|null}[]) {
  const positions=points.map((p,i)=>({x:points.length<2?50:5+90*i/(points.length-1),y:p.coordinate===null?null:10+80*(1-p.coordinate/1000)}));
  const path=positions.reduce((acc,p,i)=>p.y===null?acc:`${acc}${i>0&&positions[i-1].y!==null?"L":"M"}${p.x} ${p.y} `,"").trim();
  return {positions,path};
}
