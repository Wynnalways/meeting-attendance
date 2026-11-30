import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {templateRecord} from './template-export';
import ExcelJS from 'exceljs';
const headers=['No.','Name','Company','Department','Attendance Source'];
const fields=(m:any)=>[['Meeting Subject',m.subject],['Meeting ID',m.meeting_id||''],['Meeting Date & Time',`${m.date} ${m.start} - ${m.end} (UTC+08:00)`],['Meeting Location',m.location],['Organizer',m.organizer],['Meeting Chair',m.chair||'-'],...(m.meeting_type==='training'?[['Trainer',m.trainer||'']]:[]),['Meeting Contents',m.contents||'-']];
const file=(m:any,ext:string)=>`Meeting Attendance Record_${m.subject.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)}(${m.date.replaceAll('-','')}).${ext}`;
const safe=(s:any)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function recordPreview(m:any,rows:any[]){const path='/api/admin/meetings/'+m.id;return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Meeting Attendance Record</title><style>body{font:14px/1.5 Arial;color:#111;margin:0;background:#f3f3f3}nav{padding:16px;background:#fff;display:flex;gap:20px;position:sticky;top:0;border-bottom:1px solid #ddd}a{color:inherit}article{max-width:780px;background:white;margin:24px auto;padding:45px}h1{font-size:23px}p{white-space:pre-wrap;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #ccc;padding:8px;text-align:left}th{background:#eee}tr{break-inside:avoid}@media(max-width:600px){article{padding:20px}}@media print{nav{display:none}article{margin:0;padding:0}body{background:white}thead{display:table-header-group}}</style></head><body><nav><a href="/">Back to Meetings</a><a href="${path}/docx">Download Approved Word Template</a><span>Use Word Save as PDF for an identical PDF.</span></nav><article><h1>MEETING ATTENDANCE RECORD</h1>${fields(m).map(([k,v])=>`<p><b>${k}:</b> ${safe(v)}</p>`).join('')}<h3>Attendance List</h3><table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map((r,i)=>'<tr>'+[i+1,r.name,r.company,r.department,r.source].map(v=>`<td>${safe(v)}</td>`).join('')+'</tr>').join('')||'<tr><td colspan="5">No attendance recorded.</td></tr>'}</tbody></table><p><b>Invited Attendees:</b> ${m.invited}</p><p><b>Actual Attendance:</b> ${rows.length}</p><p><b>Remarks:</b> ${safe(m.remarks||'-')}</p></article></body></html>`}
export async function exportsFor(kind:string,m:any,rows:any[]){
 if(kind==='xlsx'){
  const wb=new ExcelJS.Workbook(),s=wb.addWorksheet('Attendance');s.addRow(['No.','Name','Company','Department','Attendance Source','Check-in Time','First Name','Last Name']);
  rows.forEach((r,i)=>s.addRow([i+1,r.name,r.company,r.department,r.source,new Date(r.checked_at).toLocaleString('en-GB',{timeZone:'Asia/Shanghai',hour12:false}),r.first_name,r.last_name]));
  s.getRow(1).font={bold:true};s.views=[{state:'frozen',ySplit:1}];[8,26,18,38,22,26,22,22].forEach((w,i)=>s.getColumn(i+1).width=w);s.autoFilter={from:'A1',to:'H'+(rows.length+1)};
  const details=wb.addWorksheet('Meeting');for(const [k,v]of [...fields(m),['Invited Attendees',m.invited],['Actual Attendance',rows.length],['Remarks',m.remarks]])details.addRow([k,v]);details.getColumn(1).width=26;details.getColumn(2).width=85;details.getColumn(2).alignment={wrapText:true,vertical:'top'};
  return {bytes:await wb.xlsx.writeBuffer(),mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',filename:file(m,'xlsx')};
 }
 if(kind==='docx')return {bytes:await templateRecord(m,rows),mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',filename:file(m,'docx')};
 if(kind==='pdf')throw Object.assign(new Error('Download the template-based Word record, then use Word Save as PDF to preserve the approved template exactly.'),{status:409});
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);let page=pdf.addPage([612,792]),y=744;
 const latin=(v:any)=>String(v??'-').replace(/[–—‑]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"');
 function wrap(value:any,width:number,size=9){const output:string[]=[];for(const line of latin(value).split('\n')){let current='';for(const word of line.split(/\s+/)){const next=current?current+' '+word:word;if(font.widthOfTextAtSize(next,size)>width&&current){output.push(current);current=word}else current=next}output.push(current||' ')}return output}
 const next=()=>{page=pdf.addPage([612,792]);y=744};
 function line(value:any,size=9,weight=false){for(const s of wrap(value,522,size)){if(y<50)next();page.drawText(s,{x:45,y,size,font:weight?bold:font});y-=size+5}y-=3}
 try{
  const title='MEETING ATTENDANCE RECORD';page.drawText(title,{x:(612-bold.widthOfTextAtSize(title,16))/2,y,size:16,font:bold});y-=35;for(const [k,v]of fields(m)){line(k+':',9.5,true);line(v,9.5)}y-=5;line('Attendance List',10,true);
  const widths=[47,99,94,99,183];
  function row(cells:string[],header=false){const lines=cells.map((x,i)=>wrap(x,widths[i]-12,8.5)),height=Math.max(...lines.map(x=>x.length))*12+10;
   if(y-height<50){next();if(!header)row(headers,true)}
   let x=45;for(let i=0;i<5;i++){page.drawRectangle({x,y:y-height,width:widths[i],height,borderWidth:.5,borderColor:rgb(0,0,0),color:header?rgb(.93,.93,.93):rgb(1,1,1)});lines[i].forEach((t,j)=>page.drawText(t,{x:header||i===0?x+(widths[i]-(header?bold:font).widthOfTextAtSize(t,8.5))/2:x+6,y:y-14-j*12,size:8.5,font:header?bold:font}));x+=widths[i]}y-=height;
  }
  row(headers,true);rows.forEach((r,i)=>row([String(i+1),r.name,r.company,r.department,r.source]));if(!rows.length)row(['-','-','-','-','-']);
  for(const text of ['Invited Attendees: '+m.invited,'Actual Attendance: '+rows.length,'Remarks: '+(m.remarks||'-')]){const ls=wrap(text,510,9),h=ls.length*14+12;if(y-h<50){next();row(headers,true)}page.drawRectangle({x:45,y:y-h,width:522,height:h,borderWidth:.5,borderColor:rgb(0,0,0)});ls.forEach((s,i)=>page.drawText(s,{x:51,y:y-16-i*14,size:9,font}));y-=h}
  const pages=pdf.getPages();pages.forEach((p,i)=>{const t=(i+1)+' / '+pages.length;p.drawText(t,{x:567-font.widthOfTextAtSize(t,8),y:25,size:8,font})});
 }catch(e:any){throw Object.assign(new Error('PDF export requires Latin text. Download Word to preserve all characters.'),{status:400})}
 return {bytes:await pdf.save(),mime:'application/pdf',filename:file(m,'pdf')};
}
