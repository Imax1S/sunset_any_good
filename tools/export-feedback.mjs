// Выгружает sunsetFeedback из Firestore в feedback.csv (только чтение).
// Запуск: node export-feedback.mjs <projectId>
// Нужен gcloud, залогиненный аккаунтом с доступом к проекту (IAM обходит firestore.rules).
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';

const project=process.argv[2];
if(!project){console.error('Usage: node export-feedback.mjs <projectId>');process.exit(1);}
const token=execFileSync('gcloud',['auth','print-access-token'],{encoding:'utf8'}).trim();

const decode=v=>'mapValue' in v?fields(v.mapValue.fields)
 :'integerValue' in v?Number(v.integerValue)
 :Object.values(v)[0];
const fields=f=>Object.fromEntries(Object.entries(f||{}).map(([k,v])=>[k,decode(v)]));

const docs=[];
let pageToken='';
do{
 const url=new URL(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/(default)/documents/sunsetFeedback`);
 url.searchParams.set('pageSize','300');
 if(pageToken)url.searchParams.set('pageToken',pageToken);
 const res=await fetch(url,{headers:{Authorization:`Bearer ${token}`,'x-goog-user-project':project}});
 if(!res.ok){console.error(res.status,await res.text());process.exit(1);}
 const body=await res.json();
 docs.push(...(body.documents||[]).map(d=>fields(d.fields)));
 pageToken=body.nextPageToken||'';
}while(pageToken);

// Вместо Firebase UID — порядковый номер голосующего.
const voters=new Map();
const voter=uid=>voters.get(uid)??voters.set(uid,voters.size+1).get(uid);

const columns=['date','latitude','longitude','voter','modelVersion','score','verdict','outcome','agrees',
 'minutesAfterSunset','predictionTiming','high','mid','low','corridorClear','haze','visibilityKm','hazeSource'];
const rows=docs.sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))).map(d=>({
 ...d,...d.weather,
 date:d.forecastDate,latitude:d.location?.latitude,longitude:d.location?.longitude,voter:voter(d.uid),
 minutesAfterSunset:Math.round((Date.parse(d.createdAt)-Date.parse(d.sunsetAt))/60000),
}));
writeFileSync('feedback.csv',[columns.join(','),...rows.map(r=>columns.map(c=>r[c]??'').join(','))].join('\n')+'\n');
console.log(`${rows.length} голосов → feedback.csv`);
