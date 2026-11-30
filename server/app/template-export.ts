import JSZip from 'jszip';
import {recordTemplateBase64} from './record-template.ts';
const clean=(value:any)=>String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
const xml=(value:any)=>clean(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const textXML=(value:any)=>xml(value).replace(/\r?\n/g,'</w:t><w:br/><w:t xml:space="preserve">');

// Patch a placeholder even where Word split it across multiple styled runs.
function slot(p:string,value:any){
 const nodes=[...p.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)];
 const combined=nodes.map(n=>n[1]).join(''),start=combined.indexOf('[System generated]');
 if(start<0)return p;
 const end=start+18;let offset=0,inserted=false;
 return p.replace(/(<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/g,(_,a,t,b)=>{
  const lo=offset,hi=offset+t.length;offset=hi;if(hi<=start||lo>=end)return a+t+b;
  const prefix=t.slice(0,Math.max(0,start-lo)),suffix=t.slice(Math.max(0,end-lo));
  const content=prefix+(inserted?'':textXML(value))+suffix;inserted=true;return a+content+b;
 });
}
function fillCell(cell:string,value:any){
 let filled=false;
 if(/<w:t\b/.test(cell))return cell.replace(/(<w:t\b[^>]*>)[\s\S]*?(<\/w:t>)/g,(_,a,b)=>{const text=filled?'':textXML(value);filled=true;return a+text+b});
 return cell.replace(/(<w:p\b[^>]*>)([\s\S]*?)(<\/w:p>)/,(_,a,body,b)=>{
  const props=body.match(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/)?.[0]||'';
  const runProps=props.match(/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/)?.[0]||'';
  return a+body+'<w:r>'+runProps+'<w:t xml:space="preserve">'+textXML(value)+'</w:t></w:r>'+b;
 });
}
export async function templateRecord(m:any,rows:any[]){
 const zip=await JSZip.loadAsync(recordTemplateBase64,{base64:true});
 let document=await zip.file('word/document.xml')!.async('string');
 const values=[m.subject,m.meeting_id||'',`${m.date} ${m.start} - ${m.end} (UTC+08:00)`,m.location,m.organizer,m.chair||'',String(m.invited),String(rows.length),m.remarks||''];
 let count=0;
 document=document.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g,p=>{
  const text=[...p.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map(x=>x[1]).join('');
  if(!text.includes('[System generated]'))return p;
  const filled=slot(p,values[count++]);
  if(count!==6||m.meeting_type!=='training')return filled;
  const trainer=slot(p.replace('Meeting Chair','Trainer'),m.trainer||'')
   .replace(/w14:paraId="[A-Fa-f0-9]+"/g,'w14:paraId="7F000001"');
  return filled+trainer;
 });
 if(count!==values.length)throw new Error('Record template slots no longer match the approved template.');
 const topics=clean(m.contents).split(/\r?\n/).map(t=>t.trim().replace(/^\d+[.)]\s+/, '')).filter(Boolean);
 const agenda=[...document.matchAll(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)].map(x=>x[0]).filter(p=>/<w:numId w:val="10"\/>/.test(p));
 if(agenda.length!==2)throw new Error('Record template agenda slots have changed.');
 const agendaText=Array.from({length:Math.max(1,topics.length)},(_,i)=>{
  let p=fillCell(agenda[Math.min(i,agenda.length-1)],topics[i]||'');
  if(!topics[i])p=p.replace(/<w:numPr>[\s\S]*?<\/w:numPr>/,'');
  return p.replace(/w14:paraId="[A-Fa-f0-9]+"/g,`w14:paraId="${(3000000+i).toString(16).toUpperCase().padStart(8,'0')}"`);
 }).join('');
 document=document.replace(agenda.join(''),agendaText);
 document=document.replace(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/,table=>{
  const original=[...table.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)].map(x=>x[0]);
  if(original.length!==4)throw new Error('Record template table has changed.');
  let pIndex=0;
  const data=Array.from({length:Math.max(1,rows.length)},(_,i)=>{
   const r=rows[i],values=r?[String(i+1),r.name,r.company,r.department,r.source]:['','','','',''];
   const prototype=original[i===Math.max(1,rows.length)-1?2:1];let column=0;
   return prototype.replace(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g,cell=>fillCell(cell,values[column++]))
    .replace(/(<w:(?:tag|alias) w:val="(?:Company|AttendanceSource))_\d+("\/?>)/g,`$1_${i+1}$2`)
    .replace(/(<w:id w:val=")-?\d+("\/?>)/g,()=>`<w:id w:val="${1000000+i*10+(pIndex++%10)}"/>`)
    .replace(/w14:paraId="[A-Fa-f0-9]+"/g,()=>`w14:paraId="${(2000000+pIndex++).toString(16).toUpperCase().padStart(8,'0')}"`);
  }).join('');
  return table.replace(original.slice(1,-1).join(''),data);
 });
 zip.file('word/document.xml',document);
 let settings=await zip.file('word/settings.xml')!.async('string');
 settings=/<w:updateFields\b/.test(settings)?settings.replace(/<w:updateFields\b[^>]*\/>/,'<w:updateFields w:val="true"/>'):settings.replace('</w:settings>','<w:updateFields w:val="true"/></w:settings>');
 zip.file('word/settings.xml',settings);
 return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});
}

