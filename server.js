// server.js - abdometaai - www.web.abdometaai.com - كامل
const http = require('http');
const fs = require('fs');
const path = require('path');
const BASE = __dirname;
const USERS = path.join(BASE, 'users');
if (!fs.existsSync(USERS)) fs.mkdirSync(USERS);
function clean(n){ return (n||"").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,20) || "user"; }
function userDir(n){ const d = path.join(USERS, clean(n)); fs.mkdirSync(path.join(d,"media"),{recursive:true}); fs.mkdirSync(path.join(d,"chats"),{recursive:true}); fs.mkdirSync(path.join(d,"groups"),{recursive:true}); return d; }
function load(p,def){ try{ return JSON.parse(fs.readFileSync(p,'utf8')); }catch(e){ return def; } }
function save(p,d){ try{ fs.writeFileSync(p, JSON.stringify(d,null,2)); }catch(e){ console.log("Save error", e.message); } }
function convFile(me,other){ return path.join(userDir(me),"chats",[clean(me),clean(other)].sort().join("__")+".json"); }
let typing = {};
let statuses = [];
let signals = {};
let groups = {};
function loadGroups(){
  try{
    let all = {};
    fs.readdirSync(USERS).forEach(u=>{
      let gdir = path.join(USERS,u,"groups");
      if(fs.existsSync(gdir)) fs.readdirSync(gdir).forEach(f=>{
        try{ let g = JSON.parse(fs.readFileSync(path.join(gdir,f),'utf8')); all[g.id]=g; }catch(e){}
      });
    });
    groups = all;
  }catch(e){}
}
loadGroups();
function saveGroup(g){
  g.members.forEach(m=>{
    let d = userDir(m); save(path.join(d,"groups",clean(g.id)+".json"), g);
    let cp = path.join(d,"contacts.json"); let s = load(cp,{});
    s[clean(g.id)] = {name:"Group: "+g.name, number:clean(g.id), isGroup:true, groupId:clean(g.id)};
    save(cp,s);
  });
}
const server = http.createServer((req,res)=>{
  const url = new URL(req.url,'http://www.web.abdometaai.com');
  const q = url.searchParams;
  const get = (k)=>(q.get(k)||"").slice(0,100);
  const send = (o,code=200,type="application/json")=>{
    const b = typeof o==="string"?o:JSON.stringify(o);
    res.writeHead(code,{"Content-Type":type+"; charset=utf-8","Content-Length":Buffer.byteLength(b),"Access-Control-Allow-Origin":"*"});
    res.end(b);
  };
  if(req.method==="OPTIONS"){ res.writeHead(200,{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST,GET,OPTIONS","Access-Control-Allow-Headers":"Content-Type"}); return res.end(); }
  if(url.pathname==="/" || url.pathname==="/index.html"){ try{ return send(fs.readFileSync(path.join(BASE,"index.html"),"utf8"),200,"text/html"); }catch(e){ return send({ok:false,error:"index.html missing"},404); } }
  if(url.pathname.startsWith("/media/")){
    const parts = url.pathname.split("/");
    const f = path.join(USERS, clean(parts[2]), "media", path.basename(parts[3]||""));
    if(!fs.existsSync(f)) return send({ok:false},404);
    const ext = path.extname(f).toLowerCase();
    const types = {".jpg":"image/jpeg",".png":"image/png",".webp":"image/webp",".mp4":"video/mp4",".webm":"audio/webm",".mp3":"audio/mpeg"};
    res.writeHead(200,{"Content-Type":types[ext]||"application/octet-stream"});
    fs.createReadStream(f).pipe(res);
    return;
  }
  if(url.pathname==="/api/login"){
    const me = get("me"), name = (q.get("name")||me).slice(0,30);
    if(!me) return send({ok:false},400);
    userDir(me);
    let pr = load(path.join(userDir(me),"profile.json"),{});
    pr = {...pr, name, number:me, bio: pr.bio||"متصل الآن", theme: pr.theme||"dark", notif: pr.notif!==false, privacy: pr.privacy||"everyone"};
    save(path.join(userDir(me),"profile.json"), pr);
    return send({ok:true, me, name});
  }
  if(url.pathname==="/api/profile") return send(load(path.join(userDir(get("me")),"profile.json"),{name:get("me"),number:get("me")}));
  if(url.pathname==="/api/contact-profile"){
    const other = get("with");
    let pr = load(path.join(userDir(other),"profile.json"),{name:other,number:other,bio:"متصل الآن"});
    return send({name:pr.name||other, number:pr.number||other, bio:pr.bio||"", photo:pr.photo||""});
  }
  if(url.pathname==="/api/profile-save"){
    const me=get("me"); let pr=load(path.join(userDir(me),"profile.json"),{});
    pr.name=(q.get("name")||pr.name).slice(0,30); pr.bio=(q.get("bio")||pr.bio||"").slice(0,120);
    if(q.get("theme")) pr.theme=q.get("theme");
    if(q.get("notif")) pr.notif = q.get("notif")==="1";
    if(q.get("privacy")) pr.privacy=q.get("privacy");
    save(path.join(userDir(me),"profile.json"),pr); return send({ok:true});
  }
  if(url.pathname==="/api/settings"){
    const me=get("me");
    if(q.get("theme")||q.get("notif")||q.get("privacy")){
      let pr=load(path.join(userDir(me),"profile.json"),{});
      if(q.get("theme")) pr.theme=q.get("theme");
      if(q.get("notif")) pr.notif=q.get("notif")==="1";
      if(q.get("privacy")) pr.privacy=q.get("privacy");
      save(path.join(userDir(me),"profile.json"),pr);
      return send({ok:true, profile:pr});
    }
    return send(load(path.join(userDir(me),"profile.json"),{}));
  }
  if(url.pathname==="/api/contacts"){
    const me=get("me"), d=userDir(me), cd=path.join(d,"chats");
    const files=fs.existsSync(cd)?fs.readdirSync(cd):[];
    const saved=load(path.join(d,"contacts.json"),{}); let contacts={};
    files.forEach(fn=>{
      const parts=fn.replace(".json","").split("__");
      const other=parts.find(x=>x!==clean(me)); if(!other) return;
      const msgs=load(path.join(cd,fn),[]);
      contacts[other]={last:msgs.length?(msgs[msgs.length-1].preview||"رسالة مشفرة"):"",unread:msgs.filter(m=>m.from!==me && !m.read).length,displayName:saved[other]?.name||other, isGroup: !!saved[other]?.isGroup, groupId: saved[other]?.groupId||""};
    });
    Object.keys(saved).forEach(o=>{ if(!contacts[o]) contacts[o]={last:"",unread:0,displayName:saved[o].name||o, isGroup: !!saved[o].isGroup, groupId: saved[o].groupId||""}; });
    return send(contacts);
  }
  if(url.pathname==="/api/messages"){
    let list = load(convFile(get("me"),get("with")),[]);
    if(get("with").startsWith("group_")){
      let g = groups[clean(get("with"))];
      if(g){
        let all = [];
        g.members.forEach(m=>{
          let f = path.join(userDir(m),"chats","group_"+clean(g.id)+".json");
          if(fs.existsSync(f)) all = all.concat(load(f,[]));
        });
        all.sort((a,b)=>a.time-b.time);
        list = all;
      }
    }
    return send(list);
  }
  if(url.pathname==="/api/send"){
    const me=get("me"), other=get("with"), text=(q.get("text")||"").slice(0,5000), preview=(q.get("preview")||"رسالة مشفرة").slice(0,80);
    if(!text) return send({ok:false});
    if(other.startsWith("group_")){
      let g = groups[clean(other)];
      if(g){
        let msg = {from:me,msg:text,preview,read:false,type:"text",time:Date.now(), groupId:clean(other)};
        g.members.forEach(m=>{ let p = path.join(userDir(m),"chats","group_"+clean(other)+".json"); let arr = load(p,[]); arr.push(msg); save(p,arr); });
        return send({ok:true});
      }
    }
    [[me,other],[other,me]].forEach(([a,b])=>{ const p=convFile(a,b); const m=load(p,[]); m.push({from:me,msg:text,preview,read:false,type:"text",time:Date.now()}); save(p,m); });
    return send({ok:true});
  }
  if(url.pathname==="/api/read"){
    const me=get("me"), other=get("with");
    if(other.startsWith("group_")) return send({ok:true});
    [me,other].forEach(a=>{ const p=convFile(a,a===me?other:me); const m=load(p,[]); m.forEach(x=>{ if(x.from!==me) x.read=true; }); save(p,m); });
    return send({ok:true});
  }
  if(url.pathname==="/api/add-contact"){
    const me=get("me"), other=get("with"), name=(q.get("name")||other).slice(0,30);
    const d=userDir(me), p=path.join(d,"contacts.json"), s=load(p,{});
    s[clean(other)]={name,number:clean(other)}; save(p,s);
    const d2=userDir(other), p2=path.join(d2,"contacts.json"), s2=load(p2,{});
    if(!s2[clean(me)]){ const my=load(path.join(d,"profile.json"),{}); s2[clean(me)]={name:my.name||me,number:clean(me)}; save(p2,s2); }
    return send({ok:true});
  }
  if(url.pathname==="/api/typing"){ typing[get("with")]={from:get("me"),time:Date.now()}; return send({ok:true}); }
  if(url.pathname==="/api/typing-get"){ const t=typing[get("me")]; if(t && Date.now()-t.time<3000) return send({typing:true,from:t.from}); return send({typing:false}); }
  if(url.pathname==="/api/status"){
    const me=get("me"), text=(q.get("text")||"").slice(0,200);
    if(text) statuses.unshift({from:me,name:q.get("name")||me,text,type:"text",url:"",time:Date.now()});
    statuses=statuses.filter(s=>Date.now()-s.time<24*3600*1000);
    return send(statuses);
  }
  if(url.pathname==="/api/status-media" && req.method==="POST"){
    let body=""; req.on("data",c=>{ body+=c; if(body.length>25*1024*1024) req.destroy(); });
    req.on("end",()=>{
      try{
        const j=JSON.parse(body), me=clean(j.me);
        let urlToSave = "";
        if(j.data){
          const ext=(j.filename||"file").split(".").pop().toLowerCase().slice(0,5);
          const fname="status_"+Date.now()+"_"+Math.random().toString(36).slice(2,6)+"."+ext;
          const buf=Buffer.from(j.data.split(",").pop(),"base64");
          fs.writeFileSync(path.join(userDir(me),"media",fname), buf);
          urlToSave = "/media/"+me+"/"+fname;
        }
        statuses.unshift({from:me,name:j.name||me,text:j.text||"",type:j.type||"text",url:urlToSave,time:Date.now()});
        statuses=statuses.filter(s=>Date.now()-s.time<24*3600*1000);
        send({ok:true});
      }catch(e){ send({ok:false},400); }
    });
    return;
  }
  if(url.pathname==="/api/group"){
    const me=get("me"), name=(q.get("name")||"مجموعة").slice(0,30), members=(q.get("members")||"").split(",").filter(Boolean);
    let gid="group_"+Date.now();
    let g = {id:gid, name, members:[me, ...members.map(m=>clean(m))].filter((v,i,a)=>a.indexOf(v)===i), admin:clean(me), created:Date.now()};
    groups[gid]=g; saveGroup(g);
    return send({ok:true,gid, group:g});
  }
  if(url.pathname==="/api/group-get"){ let g = groups[clean(get("gid"))]; if(!g) return send({ok:false}); return send(g); }
  if(url.pathname==="/api/group-update"){
    let g = groups[clean(get("gid"))]; if(!g) return send({ok:false});
    if(q.get("name")) g.name = q.get("name").slice(0,30);
    if(q.get("add")){ let add = clean(q.get("add")); if(add && !g.members.includes(add)) g.members.push(add); }
    if(q.get("remove")){ g.members = g.members.filter(m=>m!==clean(q.get("remove"))); }
    if(q.get("leave")){ g.members = g.members.filter(m=>m!==clean(get("me"))); }
    groups[g.id]=g; saveGroup(g);
    g.members.forEach(m=>{ let p = path.join(userDir(m),"contacts.json"); let s = load(p,{}); if(s[clean(g.id)]){ s[clean(g.id)].name = "Group: "+g.name; save(p,s); } });
    return send({ok:true, group:g});
  }
  if(url.pathname==="/api/call-signal" && req.method==="POST"){
    let body=""; req.on("data",c=>{ body+=c; });
    req.on("end",()=>{
      try{
        const j=JSON.parse(body);
        let to = clean(j.to);
        if(!signals[to]) signals[to]=[];
        signals[to].push({from:clean(j.from), type:j.type, data:j.data, callType:j.callType||"audio", time:Date.now()});
        signals[to]=signals[to].filter(s=>Date.now()-s.time<60000);
        send({ok:true});
      }catch(e){ send({ok:false},400); }
    });
    return;
  }
  if(url.pathname==="/api/call-signal-get"){
    let me = clean(get("me"));
    let list = signals[me]||[];
    signals[me]=[];
    return send(list);
  }
  if(url.pathname==="/api/call") return send({ok:true});
  if(url.pathname==="/api/profile-photo" && req.method==="POST"){
    let body=""; req.on("data",c=>{ body+=c; if(body.length>10*1024*1024) req.destroy(); });
    req.on("end",()=>{
      try{
        const j=JSON.parse(body), me=clean(j.me);
        const ext=(j.filename||"avatar.png").split(".").pop().toLowerCase().slice(0,5);
        const fname="avatar_"+Date.now()+"."+ext;
        const buf=Buffer.from(j.data.split(",").pop(),"base64");
        fs.writeFileSync(path.join(userDir(me),"media",fname), buf);
        let pr=load(path.join(userDir(me),"profile.json"),{});
        pr.photo="/media/"+me+"/"+fname; save(path.join(userDir(me),"profile.json"),pr);
        send({ok:true,photo:pr.photo});
      }catch(e){ send({ok:false},400); }
    });
    return;
  }
  if(url.pathname==="/api/media" && req.method==="POST"){
    let body=""; req.on("data",c=>{ body+=c; if(body.length>25*1024*1024) req.destroy(); });
    req.on("end",()=>{
      try{
        const j=JSON.parse(body), me=clean(j.me), other=clean(j.with);
        const ext=(j.filename||"file").split(".").pop().toLowerCase().slice(0,5);
        const fname=Date.now()+"_"+Math.random().toString(36).slice(2,6)+"."+ext;
        const buf=Buffer.from(j.data.split(",").pop(),"base64");
        [me,other].forEach(a=>{ try{ fs.writeFileSync(path.join(userDir(a),"media",fname), buf); }catch(e){} });
        const msg={from:me,msg:j.type==="voice"?"رسالة صوتية":"ميديا",preview:"ميديا",read:false,type:j.type,url:"/media/"+me+"/"+fname,filename:fname,duration:j.duration||0,time:Date.now()};
        if(other.startsWith("group_")){
          let g = groups[clean(other)];
          if(g) g.members.forEach(m=>{ let p = path.join(userDir(m),"chats","group_"+clean(other)+".json"); let arr = load(p,[]); arr.push(msg); save(p,arr); });
        } else {
          [[me,other],[other,me]].forEach(([a,b])=>{ const p=convFile(a,b); const m=load(p,[]); m.push(msg); save(p,m); });
        }
        send({ok:true,url:msg.url});
      }catch(e){ send({ok:false},400); }
    });
    return;
  }
  return send({ok:false, error:"not found"},404);
});
// جديد - خدام فالبيسي و فالانترنت بجوج:
const PORT = process.env.PORT || 8000;
server.listen(PORT,'0.0.0.0',()=>{ console.log('abdometaai خدام على Port '+PORT); });
server.on('error', (e)=>{ console.log("Server error:", e.message); });
process.on('uncaughtException', (e)=>{ console.log("Uncaught:", e.message); });
