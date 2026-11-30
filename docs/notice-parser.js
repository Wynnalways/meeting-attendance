// Parse common meeting notices locally. Never save or transmit the pasted text.
(function(root){
'use strict';
const labels={
 subject:'Meeting Subject|Subject|Title|Topic|会议主题|培训主题|会议名称|会议标题|主题|标题',
 meeting_id:'Teams Meeting ID|Meeting ID|会议\\s*ID|会议号码|会议编号',
 date:'Date and Time|Date & Time|Meeting Date & Time|Date / Time|Date|When|Time|会议日期与时间|会议日期和时间|会议日期|会议时间|培训时间|日期与时间|日期和时间|日期|时间',
 start:'Start Time|开始时间',end:'End Time|结束时间',
 location:'Meeting Location|Location|Venue|会议地点|培训地点|地点',
 organizer:'Organizer|Organiser|Organizing Department|Organizing Team|组织部门|主办部门|组织者|召集人|发起人|主办方',
 chair:'Meeting Chair|Chairperson|Chair|会议主持人|主持人',
 contents:'Meeting Contents|Contents|Agenda|Topics|议程|会议内容|培训内容|会议议程',
 invited:'Invited Attendees|Invited Participants|Participants|Attendees|参会人数|参加人数|应到人数|邀请人数|预计人数',
 remarks:'Remarks|Notes|备注|说明',trainer:'Trainer|Speaker|Presenter|主讲人|讲师|培训讲师',
 other:'Passcode|Password|Meeting Link|Join Link|会议密码|会议链接|Actual Attendance|实到人数'
};
const all=Object.values(labels).join('|');
const marker=new RegExp('(^|[\\n;；。，,]|\\s)(('+all+')(?:\\s*[/／]\\s*(?:'+all+'))?)\\s*[:：]\\s*','gim');
const labelsFor=key=>new RegExp('^(?:'+labels[key]+')$','i');
const unique=a=>[...new Set(a)];
function dateValue(y,m,d){y=Number(y);m=Number(m);d=Number(d);const dt=new Date(Date.UTC(y,m-1,d));return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d?`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`:null;}
function findDate(text,today,warnings){
 const values=[];let dateSeen=false;
 const add=(y,m,d)=>{dateSeen=true;const value=dateValue(y,m,d);if(value)values.push(value);else warnings.push('The meeting date is invalid. Please enter it manually.');};
 for(const m of text.matchAll(/\b(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?/g))add(m[1],m[2],m[3]);
 const months='January February March April May June July August September October November December'.split(' ');
 const monthPattern=months.map(m=>m.slice(0,3)+'(?:'+m.slice(3)+')?').join('|');
 for(const m of text.matchAll(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+('+monthPattern+')[.,]?\\s+(20\\d{2})\\b','gi')))add(m[3],months.findIndex(x=>x.slice(0,3).toLowerCase()===m[2].slice(0,3).toLowerCase())+1,m[1]);
 for(const m of text.matchAll(new RegExp('\\b('+monthPattern+')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?[,]?\\s+(20\\d{2})\\b','gi')))add(m[3],months.findIndex(x=>x.slice(0,3).toLowerCase()===m[1].slice(0,3).toLowerCase())+1,m[2]);
 for(const m of text.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/g)){
  if(Number(m[1])<=12&&Number(m[2])<=12&&m[1]!==m[2]){dateSeen=true;warnings.push('Numeric day/month order is ambiguous. Enter the meeting date manually.');}
  else if(Number(m[1])>12)add(m[3],m[2],m[1]);else add(m[3],m[1],m[2]);
 }
 if(!dateSeen){
  const partial=text.match(/(?:^|[^\d年])(\d{1,2})月(\d{1,2})日?/);
  if(partial){add(today.slice(0,4),partial[1],partial[2]);warnings.push('The year was omitted; the current year was used. Confirm the date.');}
  else{const rel=text.match(/后天|明天|明日|今天|今日|\btomorrow\b|\btoday\b/i);if(rel){const days=/后天/.test(rel[0])?2:/明天|明日|tomorrow/i.test(rel[0])?1:0;const d=new Date(today+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);values.push(d.toISOString().slice(0,10));warnings.push('A relative date was resolved using today in UTC+08:00. Confirm it.');}}
 }
 const dates=unique(values);if(dates.length===1)return dates[0];if(dates.length>1)warnings.push('More than one meeting date was found. Choose the correct date manually.');
 return null;
}
const clock='(?:(上午|早上|下午|晚上|中午)\\s*)?(\\d{1,2})(?:(?:[:：](\\d{2}))|(?:点(?:(\\d{1,2})分?)?))?\\s*(AM|PM|上午|下午|晚上|中午)?';
function parseClock(m,otherPeriod){let h=Number(m[1]),minute=Number(m[2]||m[3]||0),period=m[0]||m[4]||otherPeriod||'';if(minute>59||h>23)return null;if(period){if(h<1||h>12)return null;const pm=/PM|下午|晚上|中午/i.test(period);h=h%12+(pm?12:0);}return String(h).padStart(2,'0')+':'+String(minute).padStart(2,'0');}
function times(text,warnings){
 const zones=[...text.matchAll(/(?:UTC|GMT)\s*([+\-−])\s*(\d{1,2})(?::?(\d{2}))?/gi)];
 if(zones.some(m=>m[1]!=='+'||Number(m[2])!==8||Number(m[3]||0)!==0)){warnings.push('This notice uses another time zone. Convert the meeting time to UTC+08:00 manually.');return {};}
 if(/\bCST\b/.test(text)&&!zones.length)warnings.push('CST can refer to different time zones. Confirm that the time is UTC+08:00.');
 const ranges=[];
 for(const m of text.matchAll(new RegExp('(?<![\\d:+-])'+clock+'\\s*(?:[-–—~～至到]|\\bto\\b)\\s*'+clock+'(?![\\d:])','gi'))){
  if(!/[:：点]|AM|PM|上午|下午|晚上|中午/i.test(m[0]))continue;
  const a=m.slice(1,6),b=m.slice(6,11);const start=parseClock(a,b[0]||b[4]),end=parseClock(b,a[0]||a[4]);
  if(start&&end)ranges.push([start,end]);
 }
 const distinct=unique(ranges.map(x=>x.join('|')));if(distinct.length>1){warnings.push('Multiple time ranges were found. Enter the intended start and end times manually.');return {};}
 if(!distinct.length)return {};
 const [start,end]=distinct[0].split('|');if(end<=start){warnings.push('The end time is not later than the start time. Check for an overnight meeting.');return {start};}
 return {start,end};
}
function singleTime(text){const m=text.match(new RegExp(clock,'i'));return m&&/[:：点]|AM|PM|上午|下午/i.test(m[0])?parseClock(m.slice(1,6)):null;}
function parseMeetingNotice(raw,options={}){
 const warnings=[],fields={},text=String(raw||'').normalize('NFKC').slice(0,20000).replace(/\r/g,'').replace(/[\u200b\ufeff]/g,'').replace(/\*\*|__/g,'').replace(/^[ \t]*[-•][ \t]+/gm,'').trim();
 const today=options.today||new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const matches=[...text.matchAll(marker)],sections={};
 matches.forEach((m,i)=>{const label=m[3];const key=Object.keys(labels).find(k=>labelsFor(k).test(label));if(!key)return;const value=text.slice(m.index+m[0].length,matches[i+1]?.index??text.length).trim();(sections[key]??=[]).push(value);});
 const firstLine=value=>String(value||'').split('\n')[0].trim().replace(/[。;；]+$/,'');
 const pick=key=>{const values=unique((sections[key]||[]).map(firstLine).filter(Boolean));if(values.length>1){warnings.push('Conflicting '+key.replace('_',' ')+' values were found; this field was left unchanged.');return null;}return values[0];};
 for(const key of ['subject','meeting_id','location','organizer','chair']){const value=pick(key);if(value)fields[key]=value.slice(0,200);}
 if(!fields.subject){const candidate=text.split('\n').map(x=>x.trim()).find(x=>x&&!/[:：]|https?:\/\//i.test(x)&&!/^([\d. ]+)?(?:Meeting Overview|Meeting Notice|会议通知|会议概况|Dear\b|各位|大家好)/i.test(x));if(candidate&&!/^(?:Date|Time|Location|Organizer|Trainer)\b/i.test(candidate)&&!/^[\d\s/年月日:.-]+$/.test(candidate))fields.subject=candidate.replace(/^Subject\s*/i,'').slice(0,200);}
 const dateText=sections.date?.length?sections.date.join('\n'):text;
 const date=findDate(dateText,today,warnings);if(date)fields.date=date;
 const foreignZone=[...text.matchAll(/(?:UTC|GMT)\s*([+\-−])\s*(\d{1,2})(?::?(\d{2}))?/gi)].some(m=>m[1]!=='+'||Number(m[2])!==8||Number(m[3]||0)!==0);
 if(foreignZone)warnings.push('This notice uses another time zone. Convert the meeting time to UTC+08:00 manually.');
 else{
  Object.assign(fields,times(dateText,warnings));
  for(const key of ['start','end']){const value=pick(key);if(value){const parsed=singleTime(value);if(parsed)fields[key]=parsed;}}
 }
 if(fields.start&&fields.end&&fields.end<=fields.start){delete fields.end;warnings.push('Confirm the end time; overnight meetings are not supported by the current form.');}
 const invited=pick('invited');if(invited){const n=invited.match(/^\s*(\d{1,6})\b/);if(n&&Number(n[1])<=100000)fields.invited=n[1];}
 if(sections.contents?.length)fields.contents=sections.contents[0].trim().slice(0,4000);
 const notes=[];if(sections.remarks?.length)notes.push(sections.remarks[0].trim());if(sections.trainer?.length)notes.push('Trainer: '+firstLine(sections.trainer[0]));if(notes.length)fields.remarks=notes.join('\n').slice(0,4000);
 return {fields,warnings:unique(warnings)};
}
root.MeetingNoticeParser={parseMeetingNotice};
})(typeof window==='undefined'?globalThis:window);
