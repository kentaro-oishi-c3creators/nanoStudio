// A family of original sky whales. X runs from the nose to the tail.
import { writeFileSync, readFileSync } from 'node:fs';
import { buildGuide, inspect, readModel } from '../src/model.js';

const ink = '#243B58', blue = '#4387A6', teal = '#52B5AF', gold = '#F2BF58';
const ivory = '#F5EDD4', mist = '#C5E4DC', ruby = '#D76A57', dark = '#39476F';

function whale(radius, stage, name) {
  const columns = new Map();
  const key = (x,y) => x + ',' + y;
  function put(x,y,z,color) {
    const id = key(x,y);
    if (!columns.has(id)) columns.set(id, new Map());
    columns.get(id).set(z,color);
  }
  const height = Math.round(radius * .45), halfWidth = radius * .55;
  const top = (x,y) => Math.max(...(columns.get(key(x,y))?.keys() || [-1]));
  for (let x = -radius; x <= radius; x++) {
    for (let y = -Math.ceil(halfWidth); y <= halfWidth; y++) {
      const section = 1 - (x/radius)**2 - (y/halfWidth)**2;
      if (section < 0) continue;
      const span = Math.sqrt(section) * height;
      for (let z = Math.ceil(height-span); z <= Math.floor(height+span); z++) {
        const flank = Math.abs(y) >= Math.floor(halfWidth * Math.sqrt(Math.max(0,1-(x/radius)**2))) - 1;
        let color = z <= height-1 ? ivory : z === height ? teal : blue;
        if (z === height && flank && x < -radius*.45) color = ink;
        if (flank && x === -Math.round(radius*.53) && z === height+1) color = ink;
        if (flank && x === -Math.round(radius*.53)+1 && z === height+1) color = gold;
        put(x,y,z,color);
      }
    }
  }
  // Swept flippers and a forked tail.
  for (const side of [-1,1]) {
    for (let i=0; i<=Math.ceil(radius*.45); i++) {
      const y=side*(Math.floor(halfWidth*.63)+i);
      const x=-Math.floor(radius*.32)+Math.floor(i*.6);
      for (let j=0;j<Math.max(1,4-Math.floor(i/2));j++) put(x+j,y,height-1, i%4===3?gold:teal);
    }
    for (let i=0;i<=Math.round(radius*.58);i++) {
      const x=radius-2+Math.floor(i*.66);
      for(let j=0;j<3;j++) put(x+j,i*side,height+Math.floor(i/4),j===2?teal:blue);
    }
  }
  // Brass-ringed observatories grow on the whale's back.
  function tower(cx,cy,r,levels) {
    const floor = top(cx,cy)+1;
    for(let x=-r;x<=r;x++) for(let y=-r;y<=r;y++) {
      if (Math.abs(x)+Math.abs(y)>r*1.6) continue;
      const foot=top(cx+x,cy+y)+1;
      for(let z=foot;z<=floor+levels;z++) {
        const band=z-floor;
        const color=band<=0?gold:band===levels?dark:band===levels-1?teal:ivory;
        put(cx+x,cy+y,z,color);
      }
    }
    for(let tier=0;tier<=r;tier++) for(let x=tier-r;x<=r-tier;x++) for(let y=tier-r;y<=r-tier;y++) {
      if(Math.abs(x)+Math.abs(y)<=Math.ceil((r-tier)*1.5)) put(cx+x,cy+y,floor+levels+1+tier,ruby);
    }
    put(cx,cy,top(cx,cy)+1,gold);
  }
  tower(0,0,stage,stage+1);
  if(stage>=2) tower(Math.round(radius*.53),0,1,3);
  if(stage===3) for(const side of [-1,1]) tower(-Math.round(radius*.26),side*Math.floor(halfWidth*.44),1,3);
  const blocks=[];
  const occupied=new Set();
  const add=(x,y,z,length,color,profile='brick')=>{
    blocks.push({id:'p'+(blocks.length+1),type:profile+'_1x'+length,color,position:[x,y,z],rotation:length===1?0:90});
    for(let i=0;i<length;i++) occupied.add([x+i,y,z].join());
  };
  const maxZ=Math.max(...[...columns.values()].map(c=>Math.max(...c.keys())));
  for(let z=0;z<=maxZ;z++) for(let y=-radius;y<=radius;y++) for(let x=-radius;x<=2*radius;) {
    const color=columns.get(key(x,y))?.get(z);
    if(!color){x++;continue;}
    let length=1;
    while(length<4 && columns.get(key(x+length,y))?.get(z)===color) length++;
    // Place a sea-foam pedestal under each otherwise unsupported span.
    if(z && !Array.from({length},(_,i)=>occupied.has([x+i,y,z-1].join())).some(Boolean)){
      let low=z-1;
      while(low>=0 && !occupied.has([x,y,low].join())) low--;
      for(let h=low+1;h<z;h++)add(x,y,h,1,mist,'round');
    }
    const profile=length===1 && color===gold?'round':'brick';
    add(x,y,z,length,color,profile);
    x+=length;
  }
  // Delineate individual hull plates, keeping each segment independently supported.
  const plateBudget = [245, 800, 2000][stage - 1];
  for (const block of [...blocks].reverse()) {
    if (blocks.length >= plateBudget) break;
    const length = Number(block.type.split('x')[1]);
    if (length < 2) continue;
    const [x,y,z] = block.position;
    if (z && (!occupied.has([x,y,z-1].join()) || !Array.from({length:length-1},(_,i)=>occupied.has([x+i+1,y,z-1].join())).some(Boolean))) continue;
    block.type = 'brick_1x1';
    block.rotation = 0;
    blocks.push({id:'p'+(blocks.length+1), type:'brick_1x'+(length-1), position:[x+1,y,z], rotation:90,
      color:block.color===blue?'#4A91AD':block.color});
  }
  blocks.sort((a,b)=>a.position[2]-b.position[2]);
  const model=readModel({version:'1.0',name,blocks,buildOrder:blocks.map(b=>b.id)});
  const issues=inspect(blocks);
  if(issues.overlapCount||issues.floatingCount||buildGuide(model).reordered)throw Error(name+' invalid');
  return model;
}

const catalogFile=new URL('../src/gallery-data.json',import.meta.url);
const catalog=JSON.parse(readFileSync(catalogFile));
const entries=[['whale-calf','星渡りクジラ・旅立ち',7],['whale-voyager','星渡りクジラ・天文航海士',11],['whale-aurora','星渡りクジラ・星都の守り手',15]];
for(const [index,[id,name,r]] of entries.entries()){
  const model=whale(r,index+1,name);
  const record={id,name,description:['背中に小さな赤い観測塔','星をたどる双塔の航海士','星の街を運ぶ空の巨鯨'][index],category:'creatures',keywords:'くじら 鯨 進化 星 空 whale 大作',pieces:model.blocks.length};
  catalog.records=catalog.records.filter(item=>item.id!==id);
  catalog.records.push(record);
  writeFileSync(new URL('../public/samples/'+id+'.json',import.meta.url),JSON.stringify(model)+'\n');
  console.log(name,model.blocks.length);
}
writeFileSync(catalogFile,JSON.stringify(catalog,null,2)+'\n');
