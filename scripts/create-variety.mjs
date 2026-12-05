import {readFileSync,writeFileSync} from 'node:fs';
import {readModel,inspect,buildGuide} from '../src/model.js';

const sea='#5A91AA', cream='#F5EDCF', coral='#E87560', navy='#31435D', gold='#EAB84F', mint='#73C8B1',
  leaf='#607E50', grass='#8BAC62', earth='#87654E', stone='#7A8789', violet='#8578BD', ice='#BBDDEB';
const ellipse = (x,y,cx,cy,rx,ry) => ((x-cx)/rx)**2+((y-cy)/ry)**2 <= 1;
const rect = (x,y,cx,cy,rx,ry) => Math.abs(x-cx)<=rx && Math.abs(y-cy)<=ry;
const diamond = (x,y,cx,cy,rx,ry) => Math.abs(x-cx)/rx+Math.abs(y-cy)/ry<=1;

// Each work describes a different silhouette across its horizontal cross-sections.
const works = [
  ['ember-owl','琥珀のフクロウ','丸い羽根と金色の目', 'creatures',100,
    (x,y,z)=> ellipse(x,y,0,0,6-z*.18,4.6-z*.1) && z<8 ? (z>4&&(Math.abs(x)>3||z<7)?gold:earth) : z<9&&z>6&&Math.abs(x)>3&&Math.abs(x)<5&&Math.abs(y)<2?coral:null],
  ['reef-crab','赤珊瑚のカニ','大きなハサミが二つ', 'creatures',200,
    (x,y,z)=>z<6&&ellipse(x,y,0,0,7-z*.45,5-z*.18)?(z>3?coral:earth):z<3&&diamond(Math.abs(x),y,8,-3,4,3)?coral:z<2&&Math.abs(x)<11&&Math.abs(x)>5&&[0,3,5].some(v=>Math.abs(v-y)<.7)?gold:null],
  ['chameleon','虹尾のカメレオン','巻いた尾と木の枝', 'creatures',300,
    (x,y,z)=>z<2&&ellipse(x,y,0,0,12,4)?earth:z<7&&ellipse(x,y,-3,0,6,3.6)?(z>4?grass:leaf):z<9&&ellipse(x,y,-7,0,3,3)?(z>6?gold:mint):z<4&&ellipse(x,y,5,0,5,4)&&!ellipse(x,y,5,0,2,1.4)?violet:null],
  ['rose-manta','夕映えマンタ','海底の砂の上に広い翼', 'creatures',500,
    (x,y,z)=>z<3&&ellipse(x,y,0,0,12,9)?(z===0?stone:sea):z<7&&diamond(x,y,0,0,13-z*.35,7-z*.35)?(Math.abs(x)>6?coral:z>4?navy:violet):z<5&&rect(x,y,0,7,1,6)?navy:null],
  ['snow-sled','郵便スノーモービル','雪原から便りを届ける', 'machines',100,
    (x,y,z)=>z<2&&rect(x,Math.abs(y),0,3,7,1)?navy:z<4&&rect(x,y,0,0,6,3)?coral:z<7&&ellipse(x,y,-2,0,3,2.4)?(z<5?gold:ice):null],
  ['moon-drill','月面ドリル車','金色のボディと探査ドリル','machines',200,
    (x,y,z)=>z<3&&rect(x,Math.abs(y),0,3.5,7,1.2)?navy:z<6&&rect(x,y,1,0,5.5,3)?gold:z<9&&rect(x,y,2,0,3,2)?ice:z<6&&diamond(x,y,-7,0,4,3)?stone:null],
  ['red-tram','夕焼けの路面電車','車窓が並ぶレトロな電車','machines',300,
    (x,y,z)=>z<2&&rect(x,y,0,0,12,4)?stone:z<4&&rect(x,y,0,0,10,3)?navy:z<9&&rect(x,y,0,0,10,3)?(z>=6&&z<8&&Math.abs(x%4)>1?ice:coral):z<11&&ellipse(x,y,0,0,10,3)?cream:null],
  ['wind-glider','入道雲の双胴飛行艇','二つの船体と群青の翼','machines',500,
    (x,y,z)=>z<2&&ellipse(x,y,0,0,11,10)?ice:z<6&&ellipse(x,Math.abs(y),0,4,11-z*.4,2.4)?(z>3?cream:navy):z<8&&diamond(x,y,0,0,6,12)?sea:z<11&&ellipse(x,y,-3,0,4,2)?gold:null],
  ['tea-stall','山道のお茶屋','深緑の屋根と赤いのれん','buildings',100,
    (x,y,z)=>z<2&&rect(x,y,0,0,6,5)?earth:z<6&&rect(x,y,0,0,4,3)?(y<0&&Math.abs(x)<2?coral:cream):z<10&&rect(x,y,0,0,6-(z-6),4-(z-6)*.6)?leaf:null],
  ['clock-gate','街角の時計門','門を飾る大きな文字盤','buildings',200,
    (x,y,z)=>z<2&&rect(x,y,0,0,9,5)?stone:z<9&&rect(Math.abs(x),y,5,0,2,2.8)?earth:z<12&&rect(x,y,0,0,7,2.5)&&z>7?(Math.abs(x)<2?gold:cream):z<15&&diamond(x,y,0,0,5-(z-12),3)&&z>=12?navy:null],
  ['glass-library','雨のガラス書庫','青い窓を囲む階段状の屋根','buildings',300,
    (x,y,z)=>z<2&&rect(x,y,0,0,10,7)?stone:z<8&&rect(x,y,0,0,8,5)?(Math.abs(x%4)<1?cream:ice):z<11&&rect(x,y,0,0,9-(z-8)*1.4,6-(z-8)*.8)?sea:null],
  ['harbor-castle','潮待ちの海上城','四隅の塔に灯がともる','buildings',500,
    (x,y,z)=>z<2&&ellipse(x,y,0,0,13,11)?sea:z<5&&rect(x,y,0,0,10,7)?stone:z<10&&rect(Math.abs(x),Math.abs(y),8,5,2,2)?cream:z>=10&&z<15&&diamond(Math.abs(x),Math.abs(y),8,5,4-(z-10)*.7,4-(z-10)*.7)?coral:z<10&&rect(x,y,0,0,4,3)?(z<9?earth:gold):null],
  ['dune-oasis','砂丘のオアシス','砂に囲まれた小さな泉','nature',100,
    (x,y,z)=>z<3&&ellipse(x,y,0,0,7-z,6-z)?(ellipse(x,y,0,0,3,2)?sea:gold):z<8&&rect(x,y,3,1,.8,.8)?earth:z<9&&z>=7&&diamond(x,y,3,1,3,3)?grass:null],
  ['crystal-cave','青い水晶の洞','三つの水晶が折り重なる','nature',200,
    (x,y,z)=>z<3&&ellipse(x,y,0,0,9,7)?stone:[[-4,0,8],[1,2,12],[4,-3,7]].some(([a,b,h])=>z<h&&diamond(x,y,a,b,Math.max(1,4-z*.24),Math.max(1,3-z*.19)))?(z<5?sea:z<8?violet:ice):null],
  ['maple-falls','紅葉谷の滝','岩肌を流れる青い水筋','nature',300,
    (x,y,z)=>z<3&&ellipse(x,y,0,0,10,7)?(y<1?sea:earth):z<9&&ellipse(x,y,0,3,8-z*.3,5-z*.2)?(Math.abs(x)<1.5?ice:stone):z<11&&Math.abs(x)>3&&ellipse(Math.abs(x),y,5,4,3,3)?(z>7?coral:leaf):null],
  ['aurora-range','極光の氷山群','凍った湾と三つの峰','nature',500,
    (x,y,z)=>z<3&&ellipse(x,y,0,0,14,11)?(y<0?sea:ice):[[-6,1,11],[1,3,17],[7,1,12]].some(([a,b,h])=>z<h&&diamond(x,y,a,b,Math.max(.8,7-z*7/h),Math.max(.8,6-z*6/h)))?(z<6?navy:z<10?ice:cream):null],
];

function make(name,target,paint) {
  let closest;
  for (let i=4;i<=21;i++) {
    const scale=i/10;
    const levels = new Map();
    for(let y=-Math.ceil(14*scale); y<=Math.ceil(14*scale); y++){
      for(let x=-Math.ceil(15*scale); x<=Math.ceil(15*scale); x++){
        let previous = -1;
        for(let z=0; z<Math.ceil(17*scale); z++){
          const color=paint(x/scale,y/scale,z/scale);
          if (!color) continue;
          for(let level=previous+1;level<=z;level++){
            if(!levels.has(level)) levels.set(level,new Map());
            levels.get(level).set(x+','+y,level===z?color:stone);
          }
          previous=z;
        }
      }
    }
    for (const length of [2,3,4,5,6]) {
      const raw=[];
      for (const [z,layer] of [...levels.entries()].sort((a,b)=>a[0]-b[0])) {
        const pending = new Map(layer);
        for (const [key,color] of pending){
          const [x,y]=key.split(',').map(Number);
          let span=1;
          while(span<length && pending.get((x+span)+','+y)===color){
            pending.delete((x+span)+','+y);
            span++;
          }
          raw.push({id:'p'+(raw.length+1),type:'brick_1x'+span,color,position:[x,y,z],rotation:span===1?0:90});
        }
      }
      const score=Math.abs(raw.length-target);
      if (!closest || score<closest.score) closest={score,raw};
    }
  }
  const blocks=closest.raw;
  const model=readModel({version:'1.0',name,blocks,buildOrder:blocks.map(block=>block.id)});
  const checks=inspect(blocks);
  if (checks.floatingCount || checks.overlapCount || buildGuide(model).reordered) throw Error(name+' failed checks');
  return model;
}

const source = new URL('../src/gallery-data.json',import.meta.url);
const catalog = JSON.parse(readFileSync(source));
for(const [id,name,description,category,target,paint] of works){
  const model=make(name,target,paint);
  catalog.records=catalog.records.filter(entry=>entry.id!==id);
  catalog.records.push({id,name,description,category,keywords:name+' '+description,pieces:model.blocks.length,curated:true});
  writeFileSync(new URL('../public/samples/'+id+'.json',import.meta.url),JSON.stringify(model)+'\n');
  console.log(category,target,model.blocks.length,name);
}
writeFileSync(source,JSON.stringify(catalog,null,2)+'\n');
