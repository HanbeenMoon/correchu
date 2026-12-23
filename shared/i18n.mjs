// Words on the screen. The Korean sentence is the key, so the code stays readable and a missing
// translation shows Korean instead of a code name.
//   t`시작`            plain
//   t`${n}분`          values become {0}, {1} … in the key: '{0}분'
//   t(exercise.name)   a sentence that lives in data
let dict=null,lang='ko';

export const LANGS=Object.freeze(['ko','en']);
export function setLang(next,words){lang=LANGS.includes(next)?next:'ko';dict=lang==='ko'?null:(words||null);}
export const getLang=()=>lang;
/** Changes the language and loads its words. An unknown one changes nothing. */
export async function speakIn(next){if(LANGS.includes(next)&&next!==lang) setLang(next,next==='ko'?null:(await import('./en.mjs')).default);}

export function t(parts,...values){
  if(parts===null||parts===undefined) return '';
  if(!Array.isArray(parts)) return fill(look(String(parts)),values);
  return fill(look(keyOf(parts)),values);
}

export const keyOf=(parts)=>parts.reduce((s,p,i)=>s+(i?`{${i-1}}`:'')+p,'');
const look=(key)=>dict?.[key]??key;
const fill=(text,values)=>{
  if(!values.length) return text;
  const said=text.replace(/\{(\d)\}/g,(m,i)=>i<values.length?String(values[i]):m);
  return lang==='en'?said.replace(ONE,(m,before,word)=>`${before}1 ${word}`):said;
};
/** Korean counts without plurals, so the English is written for many and set right for one: "1 reps" becomes "1 rep". */
const ONE=/(^|[^\d.,])1 (rep|move|movement|time|set|day|night|week|month|minute|second|hour|step|visit|record|photo|video|phone|breath|place|side|point|answer|word)s\b/g;

/** The language to start with: the person's choice, else the system's, else Korean. */
export const pickLang=(chosen,system='')=>LANGS.includes(chosen)?chosen:(String(system).toLowerCase().startsWith('ko')||!system?'ko':'en');
