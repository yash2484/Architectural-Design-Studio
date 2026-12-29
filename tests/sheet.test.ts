import assert from 'node:assert/strict';
import {afterEach,test} from 'node:test';
import {banyanPlan} from '../fixtures/banyan.ts';
import {willowPlan} from '../fixtures/willow.ts';
import {analyze} from '../packages/plan/engine.ts';
import {chains} from '../packages/plan/measures.ts';
import type {Plan,Wall} from '../packages/plan/model.ts';
import {PAPERS,type PaperId,sheet,type SheetOptions} from '../studio/export/sheet.ts';
import {plain,type Units,useUnits} from '../studio/units.ts';

afterEach(()=>useUnits('metric'));
const wall=(id:string,x:number,y:number,u:number,v:number,thickness=100):Wall=>({id,start:{x,y},end:{x:u,y:v},thickness});
/** The same home, seen with left and top changed over. It is taller than wide then. */
const turned=(plan:Plan):Plan=>({...plan,items:[],walls:plan.walls.map(w=>({...w,start:{x:w.start.y,y:w.start.x},end:{x:w.end.y,y:w.end.x}})),rooms:plan.rooms.map(r=>({...r,anchor:{x:r.anchor.y,y:r.anchor.x}}))});
/** A row of rooms of this width, each with a name. */
function terrace(count:number,wide:number,deep:number):Plan{
  const end=count*wide;
  return {revision:0,level:willowPlan.level,openings:[],items:[],walls:[wall('a',0,0,end,0),wall('b',end,0,end,deep),wall('c',end,deep,0,deep),wall('d',0,deep,0,0),...Array.from({length:count-1},(_,i)=>wall(`i${i}`,(i+1)*wide,0,(i+1)*wide,deep))],
    rooms:Array.from({length:count},(_,i)=>({id:`r${i}`,name:`Room ${i+1}`,anchor:{x:Math.round((i+.5)*wide),y:deep/2}}))};
}
const make=(plan:Plan,options:Partial<SheetOptions>={})=>{const made=sheet(plan,analyze(plan),{paper:'a4',furniture:true,measures:true,name:'Home',date:'1 January 2027',...options});assert.ok(made);return made;};
interface Text {readonly text:string;readonly x:number;readonly y:number;readonly half:number;readonly size:number;readonly turn:boolean;readonly from:number;readonly to:number}
/** Every text with the room that it takes along its line. Segoe UI needs less than .56 of its size for a letter on average. */
function texts(svg:string):Text[]{
  return [...svg.matchAll(/<text (?:transform="translate\((\S+) (\S+)\) rotate\(-90\)"|x="(\S+)" y="(\S+)") font-size="(\S+?)"(?: text-anchor="(\w+)")?[^>]*>([^<]*)</g)].map(([,a,b,c,d,font,anchor,text=''])=>{
    const turn=a!==undefined,x=Number(a??c),y=Number(b??d),size=Number(font),long=text.replaceAll('&quot;','"').replaceAll('&amp;','&').replaceAll('&lt;','<').length*size*.56,along=turn?y:x;
    const from=anchor==='middle'?along-long/2:anchor==='end'?along-long:along;
    return {text,x,y,half:long/2,size,turn,from,to:from+long};
  });
}

for(const units of ['metric','feet'] as const satisfies readonly Units[])for(const paper of Object.keys(PAPERS) as PaperId[])test(`everything stays on ${PAPERS[paper].name} and apart, in ${units}`,()=>{
  useUnits(units);
  for(const [name,plan] of Object.entries({willow:willowPlan,banyan:banyanPlan,tall:turned(willowPlan),'tall banyan':turned(banyanPlan),terrace:terrace(40,1500,4000),tower:turned(terrace(40,1500,4000)),closet:terrace(1,900,900)})){
    const {svg,width,height}=make(plan,{paper,name:'A name that is as long as a name of a plan can ever be, really'}),all=texts(svg);
    assert.ok(all.length>8);assert.ok(!/NaN|Infinity|undefined/.test(svg),name);
    for(const {text,x,y,turn,from,to,size} of all){
      const [w,h]=turn?[height,width]:[width,height],across=turn?x:y;
      assert.ok(from>=0&&to<=w&&across-size>=0&&across<=h,`${name}: "${text}" is on the paper, ${from.toFixed(1)} to ${to.toFixed(1)} of ${w}`);
    }
    for(const [i,a] of all.entries())for(const b of all.slice(i+1)){
      if(a.turn!==b.turn||a.to<=b.from+.01||b.to<=a.from+.01)continue;
      const [p,q]=a.turn?[a.x,b.x]:[a.y,b.y],top=Math.max(p-a.size*.74,q-b.size*.74);
      assert.ok(Math.min(p,q)-top<.25,`${name}: "${a.text}" and "${b.text}" are apart`);
    }
  }
});

test('the drawing has the scale that is written on it, and the bar has the length that it says',()=>{
  for(const [units,name,scale] of [['metric','1:75',75],['feet',`1/8" = 1' 0"`,96]] as const){
    useUnits(units);
    const made=make(willowPlan,{paper:units==='feet'?'letter':'a4'});
    assert.equal(made.scaleName,name);assert.equal(made.scale,scale);
    assert.match(made.svg,new RegExp(`Scale ${name.replaceAll('"','&quot;')} on `));
    assert.equal(Number(/data-home="" transform="translate\([^)]*\) scale\((\S+?)\)/.exec(made.svg)?.[1]),1/scale);
    const bar=/<g data-bar="(\S+)">(.*?)<\/g>/.exec(made.svg),blocks=[...(bar?.[2]??'').matchAll(/width="(\S+)" height/g)].reduce((sum,[,part])=>sum+Number(part),0);
    assert.ok(Math.abs(blocks-Number(bar?.[1])/scale)<.01);
    // The page is exactly the paper, so that 100 % means 100 %.
    assert.match(made.svg,new RegExp(`width="${made.width}mm" height="${made.height}mm" viewBox="0 0 ${made.width} ${made.height}"`));
  }
});

test('every measurement around the home is told, and walls once in words',()=>{
  const view=analyze(banyanPlan),{svg}=make(banyanPlan),wanted=chains(banyanPlan,view);
  for(const {side,kind,stretches} of wanted){
    const row=new RegExp(`<g data-row="${side} ${kind}">(.*?)</g>`).exec(svg)?.[1];assert.ok(row,`${side} ${kind}`);
    assert.deepEqual(texts(row).map(({text})=>text),stretches.filter(({wall:thick})=>!thick).map(({from,to})=>plain(to-from)));
  }
  assert.match(svg,/Walls 100 to 200/);
  assert.doesNotMatch(make(banyanPlan,{measures:false}).svg,/data-row|Around the home/);
});

test('a room that is too small for its name gets a number, and the list says which room that is',()=>{
  const {svg}=make(banyanPlan),all=texts(svg).map(({text})=>text);
  for(const {name} of banyanPlan.rooms)assert.ok(all.some(text=>text===name||new RegExp(`^\\d+ {2}${name.replace(/[()]/g,'\\$&')}$`).test(text)),name);
  for(const text of all.filter(one=>/^\d+ {2}/.test(one)))assert.ok(all.includes(text.split(' ')[0] as string),`the plan shows ${text}`);
  // The list has no room for 60 rooms. Every number on the plan is in it nevertheless, and each number is there once.
  for(const plan of [terrace(60,1500,4000),turned(terrace(60,1500,4000))]){
    const {svg:many}=make({...plan,rooms:plan.rooms.map((room,i)=>({...room,name:i%9?`A long name for room ${i}`:'R'}))});assert.match(many,/and \d+ more rooms/);
    const marks=[...many.matchAll(/stroke="#fff"[^>]*>(\d+)<\/text>/g)].map(([,mark])=>mark).filter(mark=>Number(mark)<=60),listed=texts(many).flatMap(({text})=>/^(\d+) {2}/.exec(text)?.[1]??[]);
    assert.ok(marks.length>5);assert.deepEqual(marks.toSorted(),listed.toSorted());
  }
});

test('what a name holds stays text, and the picture needs nothing from the page',()=>{
  const {svg}=make({...willowPlan,rooms:willowPlan.rooms.map((room,i)=>i?room:{...room,name:'<b>A & "B"\u0007'})},{name:'</svg><script>x</script>'});
  assert.match(svg,/&lt;b>A &amp; &quot;B&quot; </);assert.doesNotMatch(svg,/<script|<b>/);assert.ok(!svg.includes("\u0007"));
  // A browser takes seconds to print the patterns of the plan on screen, so materials are plain here. White would be one that is not known.
  assert.doesNotMatch(svg,/url\(|<pattern|var\(|href|<image/);
  for(const [name,colour] of [['linen','#f3eee5'],['grain','#efe6d6'],['grain-v','#efe6d6'],['weave-sage','#d9e0d3']])assert.ok(svg.includes(`fill="${colour}"`),name);
});

/** Chinese letters are as wide as they are high, and capitals are wider than small letters. */
const roomy=(text:string,size:number)=>[...text].reduce((sum,letter)=>sum+(letter==='\u200d'?0:letter>='\u2e80'?1:/[MW]/.test(letter)?.93:/[A-Z]/.test(letter)?.7:.5),0)*size;

test('names in wide letters stay within the page, on two lines at most',()=>{
  const names=['我们在上海的新家平面图第二版','我们在上海的新家平面图第二版的第二个版本的设计方案比较','MR AND MRS WILLIAMSON, HOME ON MAIN STREET','W'.repeat(60),'👨‍👩‍👧‍👦'.repeat(20)];
  for(const name of names)for(const plan of [willowPlan,turned(banyanPlan)]){
    const {svg,width}=make({...plan,rooms:plan.rooms.map(room=>({...room,name}))},{name}),title=texts(svg).filter(({size})=>size===5);
    assert.ok(title.length<=2&&title.length>0);
    for(const {text,x,size} of title){assert.ok(x+roomy(text,size)<=width-9.9,`"${text}" ends on the paper`);assert.ok(!/^\u200d|\u200d(?:…|$)/u.test(text),'a joined sign stays whole');}
    const list=texts(svg).filter(({size,text})=>size===2.5&&text.endsWith('…')||size===2.5&&names.some(one=>text.endsWith(one)));
    for(const {text,x} of list)assert.ok(x+roomy(text,2.5)<=width-10-roomy('12.92 m²',2.5)+1,`"${text}" leaves room for the floor area`);
  }
  assert.deepEqual(texts(make(willowPlan,{name:names[0] as string}).svg).filter(({size})=>size===5).map(({text})=>text).join(''),names[0],'a name with 14 letters is whole');
  const mixed=texts(make(willowPlan,{name:`Flat ${names[0]}`}).svg).filter(({size})=>size===5).map(({text})=>text);assert.ok((mixed[0]?.length??0)>8,`the first line is used: ${mixed}`);
});

test('a plan without walls has no sheet',()=>{
  const blank:Plan={...willowPlan,walls:[],openings:[],rooms:[],items:[]};
  assert.equal(sheet(blank,analyze(blank),{paper:'a4',furniture:true,measures:true,name:'',date:''}),undefined);
});
