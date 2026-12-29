import {nicknameCuts} from './direction.mjs';
import {filmCues} from '../../src/lib/academy/filmStudy.mjs';

// Separate the caption clock from the camera. Wrapping a sentence must
// never advance a deal, reveal an option, or light a different seat.
export function captionPages(text) {
  const pages=[];
  let remaining=text.trim();
  while(remaining.length>150){
    const goal=Math.ceil(remaining.length/Math.ceil(remaining.length/132));
    const cuts=Array.from(remaining.matchAll(/\s+/g),m=>m.index).filter(i=>i>0&&i<=145);
    if(!cuts.length)break;
    const score=i=>Math.abs(i-goal)-(/[,.:;!?]/.test(remaining[i-1])?15:0);
    const cut=cuts.sort((a,b)=>score(a)-score(b))[0];
    pages.push(remaining.slice(0,cut));
    remaining=remaining.slice(cut).trimStart();
  }
  return [...pages,remaining];
}

export function prepareCaptions(beats,item,duration) {
  const {page,topic,index,lang,url,timings}=item;
  if(item.beats)return false;
  const position=topic==='comfortable-table'&&index===6;
  const teaching=page.kind==='teaching';
  const original=beats.map(b=>b.text);
  let cues;
  let changed=false;
  for(const [i,beat] of beats.entries()){
    let text=beat.text;
    // A target range can cover an entire paragraph when pronunciation
    // expands notation. Use its timed transcript in that case.
    if((position&&i>=4)||(teaching&&text.length>150&&(original[i-1]===text||original[i+1]===text))){
      cues??=filmCues(page,lang,url,duration,timings);
      if(cues.length!==beats.length)throw Error('Missing caption cues: '+topic+'/'+index);
      text=cues[i].text;
    }
    if(teaching&&/^\d+\.$/.test(text)&&original[i+1]&&/:$/.test(original[i+1])){
      text+=' '+original[i+1];
    }
    let pages=captionPages(text);
    if(topic==='read-a-hand-name'&&index===7&&i===2){
      const names=lang==='es'?['los ases','los reyes','las reinas','as-rey','7-2']:['pocket aces','pocket kings','pocket queens','ace-king','7-2'];
      const starts=names.map(name=>text.indexOf(name));
      if(starts[0]!==0||starts.some((at,j)=>j&&at<=starts[j-1]))throw Error('Check nickname script');
      pages=starts.map((at,j)=>text.slice(at,starts[j+1]??text.length).trim());
      beat.captionCuts=nicknameCuts;
    }
    if(pages.length>1||text!==beat.text){
      changed=true;
      beat.captionPages=pages;
    }
  }
  return changed;
}
