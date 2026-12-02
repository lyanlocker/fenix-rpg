import {catalogElement} from "./catalog-elements";
import raw from './data/book-catalog.json';
import options from './data/character-options.json';
import type {Agent,Item} from './rules';
import {normalize} from './catalog';
import {jianghuGifts} from './jianghu-gifts';
export type CharacterOption=Item & {subtype:'Origem'|'Trilha';skillsText?:string;grantName?:string;grantNotes?:string};
export const bookCatalog=[...(raw as Item[]).map(i => {const element = catalogElement(i); return element && !i.element ? {...i,element} : i;}), ...jianghuGifts];
export const characterOptions=options as CharacterOption[];
export const bookNames:Record<string,string>={'02':'EaF — Guia das Marcas 0.6.7','01':'Livro de Regras v1.3','07':'Sobrevivendo ao Horror','03':'EaF — Biblioteca Ritualística 0.7.5','05':'EaF — Arsenal dos Agentes 0.91','04':'Arquivos Secretos #7 v1.1','06':'Arquivos Secretos #6 v1.0','jianghu':'O Último Pecado · Jianghu'};
export function selectedOption(a:Agent,type:'Origem'|'Trilha') {
 const id=type==='Origem'?a.originId:a.trackId,name=type==='Origem'?a.origin:a.track;
 if (id) return characterOptions.find(o=>o.id===id && o.subtype===type && (!o.className || o.className===a.className));
 const matches=characterOptions.filter(o=>o.subtype===type && o.name===name && (!o.className || o.className===a.className));
 return matches.find(o=>o.className===a.className) || matches[0];
}
const trackLists = new Map<string,Item[]>();
export function trailPowers(o:CharacterOption) {
 const cached = trackLists.get(o.id);
 if(cached) return cached;
 const result = bookCatalog.filter(i=>i.subtype==='Habilidade de trilha'&&i.bookId===o.bookId&&i.track===o.name&&(!i.className||i.className===o.className)).sort((a,b)=>(a.nex||a.stage||0)-(b.nex||b.stage||0));
 trackLists.set(o.id,result);
 return result;
}
export function originSkillsFor(a:Agent):string[] {const text=selectedOption(a,'Origem')?.skillsText||'';return /\bou\b|escolha|quaisquer/i.test(text)?[]:text.split(/\s+e\s+|,\s*/).map(s=>s.trim()).filter(Boolean);}
export function benefitsFor(a:Agent):Item[] {
 const origin=selectedOption(a,'Origem'),trail=selectedOption(a,'Trilha'),list:Item[]=[];
 if(origin)list.push({...origin,id:origin.id+'-power',name:origin.grantName||'Origem: '+origin.name,subtype:'Poder de origem',notes:origin.grantNotes||origin.notes});
 const base=a.className==='Combatente'?['Ataque Especial']:a.className==='Especialista'?['Eclético','Perito']:a.className==='Ocultista'?['Escolhido pelo Outro Lado']:[];
 list.push(...bookCatalog.filter(i=>i.bookId==='01'&&i.className===a.className&&base.includes(i.name)));
 if(trail)list.push(...trailPowers(trail).filter(i=>a.className==='Sobrevivente'?(i.stage||2)<=a.stage:(i.nex||10)<=a.nex));
 return list;
}

function samePower(item:Item, grant: Item) {
 return item.kind==="Poder" && (item.catalogId===grant.id || item.id===grant.id ||
   (!item.catalogId && normalize(item.name)===normalize(grant.name) && (!item.source || item.source===grant.source)));
}
function grantedItem(a:Agent, grant:Item):Item {
 return {...grant,catalogId:grant.id,id:"beneficio:"+a.id+":"+grant.id};
}
function selectedGrants(a:Agent) {
 const origin=selectedOption(a,"Origem"),track=selectedOption(a,"Trilha");
 const grants:Item[]=[];
 if(origin) grants.push({...origin,id:origin.id+"-power",name:origin.grantName || "Origem: "+origin.name,subtype:"Poder de origem",notes:origin.grantNotes || origin.notes});
 if(track) grants.push(...trailPowers(track).filter(i=>(i.nex || 0)<=a.nex && (a.className!=="Sobrevivente" || (i.stage || 1)<=a.stage)));
 return grants;
}
// Project missing grants for legacy sheets without writing back to the campaign.
export function sheetInventory(a:Agent):Item[] {
 if(!a.origin && !a.originId && !a.track && !a.trackId) return a.inventory;
 const grants=selectedGrants(a);
 const missing=grants.filter(g=>!a.inventory.some(i=>samePower(i,g)));
 return missing.length ? [...a.inventory,...missing.map(g=>grantedItem(a,g))] : a.inventory;
}
export function addBenefits(a:Agent):Agent {
 const grants=benefitsFor(a);
 return {...a,inventory:[...a.inventory,...grants.filter(g=>!a.inventory.some(i=>samePower(i,g))).map(g=>grantedItem(a,g))]};
}
export function selectCharacterOption(a:Agent, type:"Trilha"|"Origem", option?:CharacterOption) {
 const next=type==="Origem" ? {...a,origin:option?.name || "",originId:option?.id} : {...a,track:option?.name || "",trackId:option?.id};
 const keep=new Set(benefitsFor(next).map(i=>i.id));
 next.inventory=a.inventory.filter(i=>!i.id.startsWith("beneficio:"+a.id+":") || !i.catalogId || keep.has(i.catalogId));
 return {...next,inventory:sheetInventory(next)};
}
