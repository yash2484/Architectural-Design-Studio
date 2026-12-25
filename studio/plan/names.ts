import {furnitureKind} from '../../packages/plan/furniture.ts';
import type {Item,Plan} from '../../packages/plan/model.ts';
import {furnitureName} from '../furnishings.ts';

/** A kind as a title, such as in a list. */
export function kindTitle(item:Item){
  const name=furnitureName(furnitureKind(item))??'Furniture';
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/** What a piece of furniture is called everywhere, with a number where the plan has more of its kind. */
export function itemName(plan:Plan,item:Item){
  const alike=plan.items.filter(other=>furnitureKind(other)===furnitureKind(item));
  return `${kindTitle(item)}${alike.length>1?` ${alike.indexOf(item)+1}`:''}`;
}

/** What overlaps, starting with the selected piece. Each pair is told once. */
export function overlapWarnings(plan:Plan,selected:string,overlaps:readonly {readonly item:Item;readonly wall:boolean;readonly others:readonly Item[]}[]){
  const told=new Set<Item>();
  return overlaps.toSorted((a,b)=>Number(b.item.id===selected)-Number(a.item.id===selected)).flatMap(({item,wall,others})=>{
    const names=[...(wall?['a wall']:[]),...others.filter(other=>!told.has(other)).map(other=>itemName(plan,other))];
    told.add(item);
    return names.length?[`${itemName(plan,item)} overlaps ${names.join(', ').replace(/, ([^,]*)$/,' and $1')}.`]:[];
  });
}
