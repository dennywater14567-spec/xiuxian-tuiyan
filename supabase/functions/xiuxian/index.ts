// 修仙推演後端 — Supabase Edge Function
const SUPA_URL = Deno.env.get("SUPABASE_URL")!;
const SUPA_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
async function sha256(s: string){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
const rand=(n:number)=>[...crypto.getRandomValues(new Uint8Array(n))].map(x=>x.toString(16).padStart(2,"0")).join("");
async function loadDb(){
 const r=await fetch(`${SUPA_URL}/rest/v1/xiuxian_store?id=eq.main&select=data`,{headers:{apikey:SUPA_KEY,Authorization:`Bearer ${SUPA_KEY}`}});
 const rows=await r.json();const db=rows[0]?.data??{users:{},sessions:{},chat:[],world:[]};
 db.users??={};db.sessions??={};db.chat??=[];db.world??=[];return db;
}
async function saveDb(db:any){
 await fetch(`${SUPA_URL}/rest/v1/xiuxian_store`,{method:"POST",
  headers:{apikey:SUPA_KEY,Authorization:`Bearer ${SUPA_KEY}`,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates"},
  body:JSON.stringify({id:"main",data:db,updated_at:new Date().toISOString()})});
}
const REALMS=[["凡人",0],["煉氣期",100],["築基期",500],["結丹期",2000],["元嬰期",8000],["化神期",30000],["煉虛期",100000],["合體期",400000],["大乘期",1500000],["渡劫飛昇",5000000]];
function realmOf(u:any){let r=REALMS[0];for(const x of REALMS)if(u.xiuwei>=x[1])r=x;return r[0]}
function pub(u:any){return{username:u.username,name:u.name,sect:u.sect,guest:!!u.guest,xiuwei:u.xiuwei,lingshi:u.lingshi,
 shengwang:u.shengwang,shouyuan:u.shouyuan,realm:realmOf(u),turns:u.turns,story:u.story.slice(-30),
 choices:u.choices,pending:u.pending,dead:u.dead,allies:u.allies}}
function send(code:number,obj:any){return new Response(JSON.stringify(obj),{status:code,headers:{...CORS,"Content-Type":"application/json"}})}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:CORS});
 const url=new URL(req.url);const path=url.pathname.replace(/^.*\/xiuxian/,"")||"/api/state";
 const db=await loadDb();let body:any={};
 if(req.method==="POST"){try{body=await req.json()}catch{}}
 const token=(req.headers.get("authorization")||"").replace("Bearer ","");
 const me=token?db.users[db.sessions[await sha256(token)]]:null;
 async function newSession(u:any){const t=rand(24);db.sessions[await sha256(t)]=u.username;return t}
 function makeUser(username:string,name:string,sect:string,guest:boolean){
  const u:any={username,name:String(name).slice(0,10),sect:String(sect||"散修").slice(0,10),guest:!!guest,
   xiuwei:0,lingshi:100,shengwang:0,shouyuan:80,turns:0,story:[],choices:[],pending:[],allies:[],dead:false,created:Date.now()};
  db.users[username]=u;
  db.world.push({text:`🌟 ${u.name}（${u.sect}）踏入修仙界！`,at:Date.now()});
  return u;
 }
 try{
  if(path==="/api/state"){
   return send(200,{me:me?pub(me):null,chat:db.chat.slice(-60),world:db.world.slice(-30).reverse(),
    players:Object.values(db.users).map((u:any)=>({name:u.name,sect:u.sect,realm:realmOf(u),xiuwei:u.xiuwei,shengwang:u.shengwang,dead:u.dead,guest:!!u.guest}))
     .sort((a:any,b:any)=>b.xiuwei-a.xiuwei)});
  }
  if(path==="/api/guest"){
   if(!body.name)return send(400,{error:"先填道號"});
   const u=makeUser("guest_"+rand(4),body.name,body.sect,true);
   const t=await newSession(u);await saveDb(db);return send(200,{token:t,me:pub(u)});
  }
  if(path==="/api/register"){
   const un=String(body.username||"").toLowerCase();
   if(!/^[a-z0-9_]{3,20}$/.test(un))return send(400,{error:"帳號要 3–20 個英文小寫/數字/底線"});
   if(String(body.password||"").length<6)return send(400,{error:"密碼至少 6 碼"});
   if(db.users[un])return send(400,{error:"帳號已被使用"});
   const u=makeUser(un,body.name,body.sect,false);
   u.salt=rand(8);u.pass=await sha256(u.salt+body.password);
   const t=await newSession(u);await saveDb(db);return send(200,{token:t,me:pub(u)});
  }
  if(path==="/api/login"){
   const u=db.users[String(body.username||"").toLowerCase()];
   if(!u||!u.pass||(await sha256(u.salt+String(body.password||"")))!==u.pass)return send(401,{error:"帳號或密碼錯誤"});
   const t=await newSession(u);await saveDb(db);return send(200,{token:t,me:pub(u)});
  }
  if(!me)return send(401,{error:"先創建角色"});
  if(path==="/api/claim"){
   const un=String(body.username||"").toLowerCase();
   if(!/^[a-z0-9_]{3,20}$/.test(un))return send(400,{error:"帳號要 3–20 個英文小寫/數字/底線"});
   if(String(body.password||"").length<6)return send(400,{error:"密碼至少 6 碼"});
   if(db.users[un])return send(400,{error:"帳號已被使用"});
   const old=me.username;delete db.users[old];me.username=un;me.guest=false;
   me.salt=rand(8);me.pass=await sha256(me.salt+body.password);db.users[un]=me;
   for(const k in db.sessions)if(db.sessions[k]===old)db.sessions[k]=un;
   await saveDb(db);return send(200,{me:pub(me)});
  }
  if(path==="/api/turn"){
   if(me.dead)return send(400,{error:"你已坐化，請重開新角色"});
   const clamp=(v:any,min:number,max:number)=>Math.max(min,Math.min(max,Math.round(+v||0)));
   const before=realmOf(me);
   me.xiuwei=Math.max(0,me.xiuwei+clamp(body.effects?.xiuwei,-50,300));
   me.lingshi=Math.max(0,me.lingshi+clamp(body.effects?.lingshi,-200,500));
   me.shengwang+=clamp(body.effects?.shengwang,-20,50);
   me.shouyuan+=clamp(body.effects?.shouyuan,-3,5)-1;
   me.turns++;
   const story=String(body.story||"").slice(0,600);
   me.story.push({action:String(body.action||"").slice(0,100),text:story,at:Date.now()});
   me.story=me.story.slice(-50);
   me.choices=(body.choices||[]).slice(0,4).map((c:any)=>String(c).slice(0,40));
   me.pending=[];
   const after=realmOf(me);
   if(after!==before)db.world.push({text:`⚡ ${me.name} 突破至${after}，天象異變！`,at:Date.now()});
   if(me.shouyuan<=0){me.dead=true;db.world.push({text:`🕯️ ${me.name} 壽元耗盡，坐化歸塵（${after}，修煉 ${me.turns} 回合）`,at:Date.now()})}
   db.world=db.world.slice(-100);
   await saveDb(db);return send(200,{me:pub(me),realmUp:after!==before?after:null});
  }
  if(path==="/api/interact"){
   const target:any=Object.values(db.users).find((u:any)=>u.name===body.name);
   if(!target||target===me)return send(400,{error:"找不到這位道友"});
   if(target.dead)return send(400,{error:"對方已坐化"});
   const kind=String(body.kind||"visit");
   if(kind==="ally"){
    if(!me.allies.includes(target.name))me.allies.push(target.name);
    if(!target.allies.includes(me.name))target.allies.push(me.name);
    target.pending.push(`${me.name} 與你結為盟友，約定守望相助。`);
    db.world.push({text:`🤝 ${me.name} 與 ${target.name} 結盟！`,at:Date.now()});
    await saveDb(db);return send(200,{me:pub(me),msg:`與 ${target.name} 結盟成功`});
   }
   if(kind==="challenge"){
    const myPower=me.xiuwei+Math.random()*200,opPower=target.xiuwei+Math.random()*200;
    const win=myPower>=opPower;const loot=Math.min(target.lingshi,Math.round(50+Math.random()*150));
    if(win){me.lingshi+=loot;me.shengwang+=10;target.lingshi-=loot;target.shengwang-=5;
     target.pending.push(`${me.name} 向你挑戰並獲勝，奪走你 ${loot} 靈石，你顏面掃地。`);
     db.world.push({text:`⚔️ ${me.name} 挑戰 ${target.name} 獲勝，奪走 ${loot} 靈石！`,at:Date.now()});
    }else{me.shengwang-=5;target.shengwang+=10;
     target.pending.push(`${me.name} 向你挑戰，被你擊退，你聲望大漲。`);
     db.world.push({text:`⚔️ ${me.name} 挑戰 ${target.name} 落敗而逃！`,at:Date.now()});
    }
    await saveDb(db);return send(200,{me:pub(me),msg:win?`挑戰獲勝，奪得 ${loot} 靈石！`:"挑戰落敗，聲望受損"});
   }
   target.pending.push(`${me.name} 前來拜訪，與你論道一番。`);
   me.xiuwei+=10;target.xiuwei+=10;
   await saveDb(db);return send(200,{me:pub(me),msg:`拜訪 ${target.name}，論道有得，修為+10`});
  }
  if(path==="/api/chat"){
   const text=String(body.text||"").trim().slice(0,200);
   if(!text)return send(400,{error:"訊息不能空"});
   db.chat.push({who:me.name,emoji:"🧙",text,at:Date.now()});db.chat=db.chat.slice(-200);
   await saveDb(db);return send(200,{ok:true});
  }
  if(path==="/api/reborn"){
   me.xiuwei=0;me.lingshi=100;me.shengwang=0;me.shouyuan=80;me.turns=0;me.story=[];me.choices=[];me.pending=[];me.dead=false;
   if(body.name)me.name=String(body.name).slice(0,10);
   if(body.sect)me.sect=String(body.sect).slice(0,10);
   db.world.push({text:`🌟 ${me.name}（${me.sect}）轉世重修，踏入修仙界！`,at:Date.now()});
   await saveDb(db);return send(200,{me:pub(me)});
  }
  return send(404,{error:"unknown"});
 }catch(e){return send(500,{error:"伺服器錯誤"})}
});
