"use strict";
const canvas=document.getElementById('c'),ctx=canvas.getContext('2d');
const W=540,H=960,TITLE=document.getElementById('title'),UP=document.getElementById('upgrade'),GO=document.getElementById('gameover');
let running=false,paused=false,last=0,t=0,shake=0,selectionCount=0,choiceT=23,secondWeapon=false,secondWeaponName='';
const MAP=document.getElementById('map'),CAMP=document.getElementById('camp');
const campaign={unlocked:1,completed:0,current:1,freeUsed:false,relic:false,repeatGold:false,levelKills:0,levelDeaths:0,brokenProps:0,shieldHp:220,shields:false,pendingBoss:null};
const levels=[
 {name:'Field',enemy:'Farmers with forks and spear militia',target:'Kill 150 enemies',type:'field',quota:150},
 {name:'Forest',enemy:'Militia, archers and woodland obstacles',target:'Finish the level without death',type:'forest',quota:165},
 {name:'Village',enemy:'Infantry, archers and houses',target:'Destroy 10 obstacles',type:'village',quota:180},
 {name:'Bailey',enemy:'Crossbowmen, armored infantry and walls',target:'Defeat the Captain with at least half health',type:'keep',quota:195},
 {name:'Zitadelle Castle',enemy:'Armored knights, banner bearers and General Marek the Iron',target:'Defeat General Marek the Iron and recover the Pilgrim Shield',type:'castle',quota:210}
];
const state={hp:120,maxHp:220,level:1,xp:0,xpNeed:18,gold:0,kills:0,time:0,damage:20,baseDamage:20,range:92,arc:1.15,cooldown:.48,blade:54,speed:145,damageTaken:.0,pickup:34,blessing:0,blessingTimer:30,halberd:false,bow:false,goldBonus:0};
let knight={x:270,y:510,a:0,inv:0,slash:0,trail:[],moveScale:1,cool:0}, enemies=[],props=[],drops=[],slashes=[];
let battleActive=false,spawnClock=0,bossSpawned=false,stageDeaths=0,screen='title';
const keys={};
let joy={active:false,x:0,y:0,dx:0,dy:0,id:null};
const rand=(a,b)=>a+Math.random()*(b-a),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function reset(){
 state.hp=state.maxHp;
 knight={x:270,y:510,a:0,inv:0,slash:0,trail:[],moveScale:1,cool:0};
 enemies=[];props=[];drops=[];slashes=[];
 choiceT=23;state.time=0;shake=0;joy.active=false;joy.dx=0;joy.dy=0;
 makeProps();
 running=true;paused=false;
 TITLE.classList.add('hidden');GO.classList.add('hidden');UP.classList.add('hidden');
 last=performance.now();requestAnimationFrame(loop)
}
function spawnFirst(){for(let i=0;i<8;i++){const a=rand(0,Math.PI*2),d=rand(70,125);spawnEnemy(0,270+Math.cos(a)*d,510+Math.sin(a)*d)}}
function makeProps(){
 const spots=[[70,270,'wagon'],[430,310,'fence'],[130,690,'stone'],[390,735,'mud'],[270,280,'fence'],[480,540,'stone'],[70,500,'mud'],[245,820,'wagon'],[420,170,'mud'],[130,890,'fence'],[310,630,'stone'],[55,760,'wagon']];
 props=[];spots.forEach(p=>{let [x,y,type]=p,solid=type==='wagon'||type==='fence'||type==='stone';props.push({x,y,type,solid,hp:solid?35:999,w:type==='wagon'?72:type==='fence'?58:type==='stone'?42:64,hit:0})})
}
function propRadius(p){return p.type==='wagon'?36:p.type==='fence'?30:24}
function resolvePlayerProps(){
 for(const p of props){
  if(!p.solid)continue;
  let dx=knight.x-p.x,dy=knight.y-p.y,d=Math.hypot(dx,dy)||1,r=propRadius(p)+12;
  if(d<r){knight.x+=dx/d*(r-d);knight.y+=dy/d*(r-d)}
 }
}
function resolveEnemyProps(e,dx,dy,dt){
 let scale=1;
 for(const p of props){
  if(p.type==='mud'&&Math.hypot(e.x-p.x,e.y-p.y)<34)scale=.58;
  if(!p.solid)continue;
  let px=e.x-p.x,py=e.y-p.y,pd=Math.hypot(px,py)||1,r=propRadius(p)+10;
  if(pd<r){e.x+=px/pd*(r-pd);e.y+=py/pd*(r-pd)}
 }
 return scale;
}
function spawnEnemy(delay,x,y){enemies.push({x:x??rand(20,520),y:y??(Math.random()<.5?-rand(10,120):rand(970,1080)),type:Math.random()<.42?'spear':'fork',hp:typeHp(),maxHp:30,speed:rand(34,48),a:0,hit:0,seed:rand(0,6),gold:1})}
function typeHp(){return rand(23,31)}
function loop(now){if(!running)return;let dt=Math.min(.033,(now-last)/1000);last=now;if(!paused){update(dt);draw()}else draw();requestAnimationFrame(loop)}
function update(dt){t+=dt;state.time+=dt;choiceT-=dt;knight.inv=Math.max(0,knight.inv-dt);knight.slash=Math.max(0,knight.slash-dt); 
 let vx=0,vy=0;if(keys.ArrowLeft||keys.KeyA)vx--;if(keys.ArrowRight||keys.KeyD)vx++;if(keys.ArrowUp||keys.KeyW)vy--;if(keys.ArrowDown||keys.KeyS)vy++;if(joy.active){vx+=joy.dx;vy+=joy.dy}let l=Math.hypot(vx,vy);if(l>1){vx/=l;vy/=l}
 knight.moveScale=1;
 for(const p of props){if(p.type==='mud'&&Math.hypot(knight.x-p.x,knight.y-p.y)<38)knight.moveScale=.58}
 knight.x=clamp(knight.x+vx*state.speed*knight.moveScale*dt,18,W-18);
 knight.y=clamp(knight.y+vy*state.speed*knight.moveScale*dt,85,H-28);
 resolvePlayerProps();
 if(l>.08)knight.a=Math.atan2(vy,vx); // move joystick, sword overrides aim in dense target logic
 let target=null,best=9999;for(const e of enemies){let d=Math.hypot(e.x-knight.x,e.y-knight.y);if(d<state.range*1.15&&d<best){best=d;target=e}}if(target){knight.a=Math.atan2(target.y-knight.y,target.x-knight.x)}
 if(!knight.cool){knight.cool=0}knight.cool-=dt;if(knight.cool<=0){knight.cool=state.cooldown;slash();}
 // enemy separation and movement with solid obstacle avoidance

 for(const e of enemies){e.hit=Math.max(0,e.hit-dt);let dx=knight.x-e.x,dy=knight.y-e.y,d=Math.hypot(dx,dy)||1;let mx=dx/d,my=dy/d;
  for(const p of props){let px=e.x-p.x,py=e.y-p.y,pd=Math.hypot(px,py)||1;if(p.solid&&pd<p.w*.85){mx+=px/pd*2.4;my+=py/pd*2.4}}
  for(const o of enemies){if(o===e)continue;let ox=e.x-o.x,oy=e.y-o.y,od=Math.hypot(ox,oy);if(od<12&&od>0){mx+=ox/od*1.8;my+=oy/od*1.8}}
  let ml=Math.hypot(mx,my)||1,step=resolveEnemyProps(e,mx,my,dt)*e.speed*dt;
  e.x=clamp(e.x+(mx/ml)*step,12,W-12);e.y=clamp(e.y+(my/ml)*step,78,H-10);
  resolveEnemyProps(e,mx,my,dt);e.a=Math.atan2(knight.y-e.y,knight.x-e.x);
  if(d<22&&knight.inv<=0){hurt(9*(1-state.damageTaken));knight.inv=.62}}
 state.blessingTimer-=dt;if(state.blessing>0&&state.blessingTimer<=0){state.blessingTimer=30;for(const e of enemies){let d=Math.hypot(e.x-knight.x,e.y-knight.y);if(d<170){let a=Math.atan2(e.y-knight.y,e.x-knight.x);e.x+=Math.cos(a)*85;e.y+=Math.sin(a)*85}}}
 // collision props and player, sword prop damage handled by slash
 for(const p of props)p.hit=Math.max(0,p.hit-dt);
 resolvePlayerProps();
 for(const s of slashes)s.life-=dt;slashes=slashes.filter(s=>s.life>0);for(const dr of drops){dr.life-=dt;let d=Math.hypot(knight.x-dr.x,knight.y-dr.y);if(d<state.pickup){if(dr.kind==='heal')state.hp=clamp(state.hp+16,0,state.maxHp);else state.gold+=dr.value??Math.round((rand(2,5)|0)*(1+state.goldBonus));dr.take=true}}drops=drops.filter(d=>d.life>0&&!d.take);
 // level and intentional reward loop
 if(state.xp>=state.xpNeed){state.level++;state.xp-=state.xpNeed;state.xpNeed=Math.round(state.xpNeed*1.45)}
 if(choiceT<=0){choiceT=rand(20,30);openUpgrades()}
 updateCampaignBattle(dt);
 if(state.hp<=0){running=false;paused=true;stageDeaths++;showSummary('Knight fell — repeat this level')}

 shake*=.86}
function showSummary(reason){
 GO.classList.remove('hidden');
 let minutes=Math.floor(state.time/60),seconds=Math.floor(state.time%60);
 let upgrades=[];for(const u of U){let n=counts[u.id]||0;if(n)upgrades.push(`${u.name} ${n}/${u.max}`)}
 document.getElementById('summary').innerHTML=`${reason}<br>Objective: ${levels[campaign.current-1].target}<br>Time: ${minutes}:${String(seconds).padStart(2,'0')}<br>Kills: ${state.kills}<br>Gold: ${state.gold}<br>Knight Level: ${state.level}<br>Weapons: Sword${secondWeaponName?' + '+secondWeaponName:''}<br>Upgrades: ${upgrades.length?upgrades.join(', '):'none'}`
}
function hurt(n){state.hp-=n;shake=7;if(state.heal>0&&Math.random()<.05)state.hp=clamp(state.hp+state.heal,0,state.maxHp)}
function slash(){knight.slash=.16;knight.trail.unshift(knight.a);knight.trail=knight.trail.slice(0,5);let hitCount=0;for(const e of enemies){let d=Math.hypot(e.x-knight.x,e.y-knight.y),b=Math.atan2(e.y-knight.y,e.x-knight.x);let diff=Math.atan2(Math.sin(b-knight.a),Math.cos(b-knight.a));if(d<=state.range+state.blade*.25&&Math.abs(diff)<=state.arc){e.hp-=state.damage*(.75+Math.random()*0.5);hitCount++;e.hit=.12;if(e.hp<=0)e.dead=true}}for(const p of props){if(p.hit>0)continue;let d=Math.hypot(p.x-knight.x,p.y-knight.y),b=Math.atan2(p.y-knight.y,p.x-knight.x);let diff=Math.atan2(Math.sin(b-knight.a),Math.cos(b-knight.a));if(d<=state.range&&Math.abs(diff)<=state.arc){p.hp-=state.damage*.75;p.hit=.18;if(p.hp<=0){p.dead=true;campaign.brokenProps++;goldDrop(p.x,p.y)}}}
 props=props.filter(p=>!p.dead);if(state.halberd){for(const e of enemies){let d=Math.hypot(e.x-knight.x,e.y-knight.y);if(d<state.range+30){let a=Math.atan2(e.y-knight.y,e.x-knight.x);e.x+=Math.cos(a)*18;e.y+=Math.sin(a)*18}}}if(state.bow){let target=null,best=999;for(const e of enemies){let d=Math.hypot(e.x-knight.x,e.y-knight.y);if(d<260&&d<best){best=d;target=e}}if(target){target.hp-=10;if(target.hp<=0)target.dead=true}}slashes.push({x:knight.x,y:knight.y,a:knight.a,life:.18});if(hitCount>2)shake=2;
 // sword and bow kills share the same XP, kills, gold and removal flow
 creditDeadEnemies();
}

function creditDeadEnemies(){
  for(const e of enemies){
   if(!e.dead||e.credited)continue;
   e.credited=true;
   state.xp+=1;state.kills++;campaign.levelKills++;
   if(e.boss)campaign.pendingBoss={kind:e.kind,general:!!e.general,captain:!!e.captain};
   if(!e.boss){
    const base=Math.round(rand(2,5)*(1+state.goldBonus));
    const amount=campaign.repeatGold?Math.round(base*.25):base;
    drops.push({x:e.x,y:e.y,kind:'gold',life:9,take:false,value:amount});
   }
  }
  enemies=enemies.filter(e=>!e.dead);
}
function goldDrop(x,y){for(let i=0;i<1;i++){const base=Math.round(rand(3,7)*(1+state.goldBonus));const value=campaign.repeatGold?Math.round(base*.25):base;drops.push({x:x+rand(-8,8),y:y+rand(-8,8),kind:Math.random()<.25?'heal':'gold',life:10,take:false,value})}}
function draw(){ctx.save();ctx.clearRect(0,0,W,H);if(shake)ctx.translate(rand(-shake,shake),rand(-shake,shake));drawGround();for(const p of props)drawProp(p);for(const dr of drops)drawDrop(dr);for(const e of enemies){drawBossTelegraph(e);drawEnemy(e);drawBossHealth(e)}for(const s of slashes)drawSlash(s);drawKnight();drawHUD();ctx.restore()}
function drawGround(){
 ctx.fillStyle='#7b8060';ctx.fillRect(0,72,W,H-72);
 // pixel grass and earth texture
 for(let y=82;y<H;y+=18)for(let x=(y*7)%24;x<W;x+=24){let n=(x*3+y*5)%11;ctx.fillStyle=n<3?'#687453':n<5?'#8a8061':'#777b58';ctx.fillRect(x,y,5,3);if(n===7){ctx.fillStyle='#9b9467';ctx.fillRect(x+9,y+7,2,6)}}
 // beaten central road
 ctx.fillStyle='#aaa078';ctx.beginPath();ctx.moveTo(205,72);ctx.bezierCurveTo(240,280,170,520,220,960);ctx.lineTo(330,960);ctx.bezierCurveTo(280,630,350,360,305,72);ctx.closePath();ctx.fill();
 ctx.fillStyle='#958963';for(let y=110;y<H;y+=52){ctx.fillRect(238+(y%4)*8,y,18,3);ctx.fillRect(284+(y%7)*5,y+19,14,3)}
 // wheel ruts
 ctx.strokeStyle='#81734f';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(238,72);ctx.bezierCurveTo(250,360,205,610,245,960);ctx.stroke();ctx.beginPath();ctx.moveTo(302,72);ctx.bezierCurveTo(318,360,270,610,310,960);ctx.stroke();
 // camp banners
 ctx.fillStyle='#3b3024';ctx.fillRect(0,72,W,9);ctx.fillStyle='#b9a765';ctx.fillRect(0,81,W,3);
 ctx.fillStyle='#28251d';ctx.fillRect(0,0,W,72);for(let i=0;i<6;i++){let x=i*96+18;ctx.fillStyle='#4a3a27';ctx.fillRect(x,14,5,58);ctx.fillStyle='#8f3028';ctx.fillRect(x+5,18,62,24);ctx.fillStyle='#d1b36d';ctx.fillRect(x+18,23,28,3);ctx.fillRect(x+29,18,4,14)}}
function px(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),w,h)}
function drawKnight(){let x=knight.x,y=knight.y,a=knight.a;ctx.save();ctx.translate(x,y);ctx.rotate(a);
 // broad mailed legs and red tabard
 px(-13,-5,26,18,'#4a3d2d');px(-10,10,8,16,'#777151');px(3,10,8,16,'#777151');px(-16,-17,32,31,'#747c78');px(-12,-22,24,38,'#d4d0b2');px(-9,-19,18,31,'#7d3028');
 // chest, pauldrons and gorget
 px(-18,-13,36,8,'#9d9b83');px(-14,-24,28,12,'#b9b8a2');px(-5,-31,10,11,'#c5c09d');px(-4,-29,8,5,'#ddc89a');px(-17,-21,7,12,'#aaa991');px(10,-21,7,12,'#aaa991');
 // shield and sword
 px(-24,-12,10,25,'#6f765f');px(-23,-9,8,16,'#a79258');px(-19,-17,5,27,'#4a2d20');ctx.fillStyle='#c7b978';ctx.fillRect(-22,-4,4,13);ctx.fillStyle='#302b22';ctx.fillRect(-20,-2,3,5);
 ctx.fillStyle='#d8d09e';ctx.beginPath();ctx.moveTo(12,-7);ctx.lineTo(12+state.blade,-2);ctx.lineTo(12+state.blade,2);ctx.lineTo(12,7);ctx.fill();px(12+state.blade,-2,5,4,'#bda76c');
 // small crusader pennant
 px(-2,-39,4,22,'#4c3925');px(2,-39,22,8,'#9e342b');px(18,-36,6,4,'#d1bd82');ctx.restore();
 if(knight.inv>0&&Math.floor(knight.inv*10)%2)ctx.globalAlpha=.65;ctx.globalAlpha=1}
function drawEnemy(e){ctx.save();ctx.translate(e.x,e.y);ctx.rotate(e.a+Math.PI/2);
 if(e.type==='spear'){
  px(-10,-10,20,21,'#626e65');px(-7,-18,14,10,'#bca88a');px(-8,-21,16,5,'#7c6d50');px(-10,-3,5,18,'#4a5149');px(5,-3,5,18,'#4a5149');px(-11,-1,22,5,'#7f2e27');
  px(12,-19,3,44,'#8b7448');px(10,-35,7,14,'#c2b889');px(14,-38,3,20,'#d9cfa3');
 }else{
  px(-9,-10,18,21,'#7a5b3d');px(-6,-18,12,10,'#c0a27c');px(-7,-21,14,5,'#a28d5a');px(-12,-2,6,16,'#6d704a');px(6,-2,6,16,'#6d704a');px(-10,-2,20,5,'#8a7a43');
  px(10,-15,3,30,'#60472e');px(10,-21,5,12,'#d3c58e');px(13,-18,12,3,'#d3c58e');px(19,-14,3,14,'#d3c58e');
 }
 if(e.hit>0){px(-12,-22,24,44,'#ecd8a4')}ctx.restore()
}
function drawBossHealth(e){
 if(!e.boss)return;
 const width=72,name=e.general?'General Marek the Iron':'Captain';ctx.fillStyle='rgba(25,20,16,.9)';ctx.fillRect(e.x-width/2,e.y-50,width,6);ctx.fillStyle=e.general?'#aa6478':'#c44c37';ctx.fillRect(e.x-width/2,e.y-50,width*clamp(e.hp/e.maxHp,0,1),6);ctx.fillStyle='#f1d8a1';ctx.font='bold 11px Georgia';ctx.textAlign='center';ctx.fillText(name,e.x,e.y-56);
}
function drawBossTelegraph(e){
 if(!e.boss||e.telegraph<=1.1)return;
 const warning=clamp((e.telegraph-1.1)/1.1,0,1),radius=e.captain?150:190;
 ctx.save();ctx.globalAlpha=.18+warning*.22;ctx.strokeStyle='#e34b32';ctx.lineWidth=3+warning*3;ctx.beginPath();ctx.arc(e.x,e.y,radius,0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;ctx.fillStyle='#ffb08a';ctx.font='bold 12px Georgia';ctx.textAlign='center';ctx.fillText('ATTACK IN '+Math.max(0,2.2-e.telegraph).toFixed(1),e.x,e.y-radius-8);ctx.restore();
}
function drawProp(p){ctx.save();ctx.translate(p.x,p.y);
 if(p.type==='wagon'){px(-36,-10,72,22,'#604323');px(-32,-14,64,8,'#92703a');px(-34,-19,68,6,'#513620');px(-29,-28,58,10,'#795631');for(let w of [-27,27]){ctx.fillStyle='#3a2c20';ctx.beginPath();ctx.arc(w,10,12,0,7);ctx.fill();ctx.fillStyle='#b08a50';ctx.beginPath();ctx.arc(w,10,6,0,7);ctx.fill()}px(-38,-3,76,4,'#a27c42')}
 else if(p.type==='fence'){px(-30,-12,60,8,'#806139');px(-26,8,52,8,'#65492b');px(-23,-20,7,36,'#9b7441');px(16,-20,7,36,'#9b7441');px(-30,-5,60,6,'#5f492b')}
 else if(p.type==='stone'){px(-24,-10,48,20,'#77715f');px(-18,-18,36,32,'#9a9275');px(-8,-22,18,38,'#85816c');px(-28,-6,10,14,'#686958');px(18,-5,9,13,'#686958')}
 else{ctx.fillStyle='#544f37';ctx.beginPath();ctx.ellipse(0,0,38,24,0,0,7);ctx.fill();ctx.fillStyle='#6f7153';ctx.beginPath();ctx.ellipse(-5,-2,25,12,.2,0,7);ctx.fill();px(-18,-4,36,5,'#454636')}
 ctx.restore()}
function drawDrop(d){ctx.save();ctx.translate(d.x,d.y);ctx.rotate(t*2);if(d.kind==='gold'){px(-5,-5,10,10,'#d2ad57');px(-2,-7,4,14,'#eed17d')}else{px(-5,-8,10,16,'#7d3b2e');px(-7,-4,14,8,'#a84d3e');px(-2,-11,4,22,'#dfc89a')}ctx.restore()}
function drawSlash(s){ctx.save();ctx.translate(s.x,s.y);ctx.rotate(s.a);ctx.globalAlpha=s.life/.18;ctx.strokeStyle='#eadbaf';ctx.lineWidth=7;ctx.beginPath();ctx.arc(0,0,state.range,-.9,.9);ctx.stroke();ctx.globalAlpha=1;ctx.restore()}
function drawHUD(){
 ctx.fillStyle='rgba(36,32,24,.94)';ctx.fillRect(0,0,W,72);ctx.fillStyle='#bda966';ctx.fillRect(12,12,516,3);
 ctx.fillStyle='#493e29';ctx.fillRect(12,17,150,28);ctx.fillStyle='#8f3127';ctx.fillRect(12,17,150*(state.hp/state.maxHp),28);ctx.strokeStyle='#c5a86a';ctx.strokeRect(12,17,150,28);ctx.fillStyle='#f1dba7';ctx.font='bold 15px Georgia';ctx.fillText('Health '+Math.ceil(state.hp)+' / '+Math.ceil(state.maxHp),20,38);
 ctx.fillStyle='#3a3325';ctx.fillRect(171,18,210,20);ctx.fillStyle='#a88f4f';ctx.fillRect(171,18,210*(state.xp/state.xpNeed),20);ctx.strokeStyle='#b69a5d';ctx.strokeRect(171,18,210,20);ctx.textAlign='center';ctx.fillStyle='#eedba9';ctx.font='bold 11px Georgia';ctx.fillText('Knight Level '+state.level,276,54);
 ctx.textAlign='right';ctx.fillText('◈ Gold '+state.gold,528,36);ctx.textAlign='left';
 ctx.fillStyle='#514732';ctx.fillRect(390,17,138,23);ctx.fillStyle='#c39c50';ctx.fillRect(390,17,138*(1-Math.max(0,choiceT)/30),23);ctx.strokeStyle='#d1b774';ctx.strokeRect(390,17,138,23);ctx.fillStyle='#f2deb0';ctx.font='bold 11px Georgia';ctx.fillText(choiceT>0?'CHOICE TIMER':'◉ READY',404,33);
 drawMiniCaptain()}
function lvThreshold(){const lv=levels[campaign.current-1];return lv?lv.quota:150}
function drawMiniCaptain(){ctx.fillStyle='rgba(45,40,29,.95)';ctx.fillRect(18,76,118,28);ctx.strokeStyle='#9d8958';ctx.strokeRect(18,76,118,28);px(26,82,11,14,'#6d2d28');ctx.fillStyle='#dfc88e';ctx.font='bold 10px Georgia';ctx.fillText('Captain '+Math.min(campaign.levelKills,lvThreshold())+' / '+lvThreshold(),44,95)}
const U=[
{id:'sword',icon:'⚔',name:'Sharper Sword',effect:'Sword damage +20% (max 5)',apply:s=>{s.baseDamage*=1.20;s.damage=s.baseDamage},max:5},
{id:'speedatk',icon:'⌁',name:'Faster Cut',effect:'Time between cuts -12% (max 4)',apply:s=>s.cooldown*=.88,max:4},
{id:'arc',icon:'◜',name:'Wider Arc',effect:'Sword cutting arc +25% (max 3)',apply:s=>s.arc*=1.25,max:3},
{id:'blade',icon:'┃',name:'Longer Blade',effect:'Sword range +18% (max 3)',apply:s=>{s.range*=1.18;s.blade*=1.18},max:3},
{id:'halberd',icon:'†',name:'Halberd',effect:'Second weapon: knocks back the horde after a hit',apply:s=>{s.halberd=true;secondWeapon=true;secondWeaponName='Halberd'},weapon:true,max:1},
{id:'bow',icon:'➳',name:'Bow',effect:'Second weapon: fires at nearby enemies',apply:s=>{s.bow=true;secondWeapon=true;secondWeaponName='Bow'},weapon:true,max:1},
{id:'heart',icon:'♥',name:'Iron Heart',effect:'Max Health +25 and instant healing +25 (max 4)',apply:s=>{s.maxHp+=25;s.hp=clamp(s.hp+25,0,s.maxHp)},max:4},
{id:'feet',icon:'»',name:'Swift Feet',effect:'Movement speed +10% (max 3)',apply:s=>s.speed*=1.10,max:3},
{id:'armor',icon:'⬟',name:'Heavy Mail',effect:'Damage taken -12% (max 3)',apply:s=>s.damageTaken=Math.min(.36,s.damageTaken+.12),max:3},
{id:'chapel',icon:'✟',name:'Chapel Blessing',effect:'Every 30 s nearby enemies are pushed back (max 2)',apply:s=>{s.blessing++;s.blessingTimer=30},max:2},
{id:'squire',icon:'♞',name:'Squire',effect:'Loot and experience pickup range +60% (max 2)',apply:s=>s.pickup*=1.60,max:2},
{id:'purse',icon:'◈',name:'Mercenary Purse',effect:'Gold from enemies +25% (max 2)',apply:s=>s.goldBonus+=.25,max:2}
];const counts={};
function openUpgrades(){paused=true;UP.classList.remove('hidden');let pool=U.filter(u=>{counts[u.id]=(counts[u.id]||0);if(u.max===1&&counts[u.id]>=1)return false;return counts[u.id]<u.max});if(selectionCount>=2&&!secondWeapon){pool=pool.filter(u=>u.weapon);if(!pool.length)pool=[U.find(u=>u.id==='halberd')]};if(selectionCount===2&&!secondWeapon)pool=pool.filter(u=>u.id==='halberd'||u.weapon);pool.sort(()=>Math.random()-.5);let choices=pool.slice(0,3);const cards=document.getElementById('cards');cards.innerHTML='';choices.forEach(u=>{let b=document.createElement('button');b.className='card '+(u.weapon?'weapon':'');b.innerHTML=`<div class="card-icon">${u.icon}</div><div><div class="card-name">${u.name}</div><div class="card-effect">${u.effect}</div><div class="card-count">OWNED ${counts[u.id]||0} / ${u.max}</div></div>`;b.onclick=()=>{counts[u.id]=(counts[u.id]||0)+1;u.apply(state);if(u.weapon){secondWeapon=true;if(u.id==='halberd')secondWeaponName='Halberd'}selectionCount++;UP.classList.add('hidden');paused=false;choiceT=23+rand(0,7);last=performance.now()};cards.appendChild(b)})}
document.getElementById('play').onclick=()=>showMap();
document.getElementById('again').onclick=()=>repeatLevel();
addEventListener('keydown',e=>{keys[e.code]=true;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault()});addEventListener('keyup',e=>keys[e.code]=false);
canvas.addEventListener('pointerdown',e=>{if(!running||paused)return;let r=canvas.getBoundingRect?canvas.getBoundingRect():canvas.getBoundingClientRect();let x=(e.clientX-r.left)/r.width*W,y=(e.clientY-r.top)/r.height*H;if(y>H*.42){joy.active=true;joy.id=e.pointerId;joy.x=x;joy.y=y;canvas.setPointerCapture(e.pointerId)}});canvas.addEventListener('pointermove',e=>{if(joy.active&&e.pointerId===joy.id){let r=canvas.getBoundingRect?canvas.getBoundingRect():canvas.getBoundingClientRect();let x=(e.clientX-r.left)/r.width*W,y=(e.clientY-r.top)/r.height*H;let dx=x-joy.x,dy=y-joy.y,l=Math.hypot(dx,dy);let max=52;if(l>max){dx=dx/l*max;dy=dy/l*max}joy.dx=dx/max;joy.dy=dy/max}});canvas.addEventListener('pointerup',e=>{if(e.pointerId===joy.id){joy.active=false;joy.dx=0;joy.dy=0}});canvas.addEventListener('pointercancel',()=>{joy.active=false;joy.dx=0;joy.dy=0});
function showMap(){
 screen='map';running=false;paused=true;TITLE.classList.add('hidden');GO.classList.add('hidden');CAMP.classList.add('hidden');UP.classList.add('hidden');MAP.classList.remove('hidden');
 const nodes=document.getElementById('mapNodes');nodes.innerHTML='';
 levels.forEach((lv,i)=>{const n=document.createElement('button');n.className='level-node'+(i+1<=campaign.completed?' done':'')+(i+1===campaign.unlocked?' current':'')+(i+1>campaign.unlocked?' locked':'');n.style.left=(i%2?'48%':'4%');n.style.top=(i*14+3)+'%';n.disabled=i+1>campaign.unlocked;n.innerHTML='<strong>'+lv.name+'</strong>'+lv.enemy;n.onclick=()=>{campaign.current=i+1;showMapTarget();};nodes.appendChild(n)});
 document.getElementById('campaignTarget').textContent=levels[campaign.current-1].target;
 document.getElementById('enterLevel').textContent='ENTER '+levels[campaign.current-1].name.toUpperCase();
}
function showMapTarget(){document.getElementById('campaignTarget').textContent=levels[campaign.current-1].target;document.getElementById('enterLevel').textContent='ENTER '+levels[campaign.current-1].name.toUpperCase()}
document.getElementById('enterLevel').onclick=()=>startLevel(false);
function startLevel(repeat){
 MAP.classList.add('hidden');CAMP.classList.add('hidden');screen='battle';campaign.repeatGold=repeat;
 if(repeat)campaign.levelDeaths++;else campaign.levelKills=0;
 bossSpawned=false;spawnClock=0;stageDeaths=0;battleActive=true;enemies=[];drops=[];slashes=[];
 reset();battleActive=true;paused=false;makeProps();spawnFirst();
}
function repeatLevel(){GO.classList.add('hidden');campaign.repeatGold=true;startLevel(true)}
function showCamp(){
 screen='camp';running=false;paused=true;MAP.classList.add('hidden');GO.classList.add('hidden');UP.classList.add('hidden');CAMP.classList.remove('hidden');
 document.getElementById('campGold').textContent='Gold: '+state.gold+(campaign.repeatGold?' · repeat gold 25%':'');
 const next=Math.min(campaign.current+1,5);document.getElementById('campTarget').textContent='Objective: '+levels[next-1].target;
 document.getElementById('freeReward').disabled=campaign.freeUsed;document.getElementById('freeReward').textContent=campaign.freeUsed?'Reward Chosen':'Free Reward';
}
document.getElementById('freeReward').onclick=()=>{if(campaign.freeUsed)return;campaign.freeUsed=true;state.hp=clamp(state.hp+30,0,state.maxHp);showCamp()};
document.getElementById('campMap').onclick=()=>showMap();
document.querySelectorAll('[data-camp]').forEach(b=>b.onclick=()=>{
 const c=b.dataset.camp;
 const offers={
  forge:{name:'Blacksmith',cost:12,effect:'Sword damage +10%'},
  heal:{name:'Medic',cost:10,effect:'Restore up to 50 Health'},
  blessing:{name:'Chapel',cost:14,effect:'Add one Chapel blessing'},
  supply:{name:'Merchant',cost:8,effect:'Pickup range +20%'}
 };
 const offer=offers[c],before=state.gold;
 const message=document.getElementById('campMessage');
 if(before<offer.cost){message.textContent='Not enough gold. Gold before: '+before+' · cost: '+offer.cost+' · Gold after: '+before;return}
 if(c==='forge')state.baseDamage*=1.10;
 if(c==='heal')state.hp=clamp(state.hp+50,0,state.maxHp);
 if(c==='blessing')state.blessing++;
 if(c==='supply')state.pickup*=1.20;
 state.gold-=offer.cost;
 message.textContent=offer.name+' · '+offer.effect+' · Gold before: '+before+' · cost: '+offer.cost+' · Gold after: '+state.gold;
 showCamp();
 message.textContent=offer.name+' · '+offer.effect+' · Gold before: '+before+' · cost: '+offer.cost+' · Gold after: '+state.gold;
});
document.getElementById('nextBattle').onclick=()=>{campaign.freeUsed=false;if(campaign.completed>=5){showMap();return}campaign.current=Math.min(campaign.completed+1,5);startLevel(false)};
function spawnType(type,x,y){
 const m={fork:{hp:30,speed:44,gold:1},spear:{hp:34,speed:38,gold:1},archer:{hp:26,speed:46,gold:1,ranged:true},crossbow:{hp:38,speed:32,gold:1,ranged:true},armored:{hp:62,speed:34,gold:2},knight:{hp:72,speed:37,gold:2},banner:{hp:55,speed:35,gold:2},captain:{hp:260,speed:30,gold:10,boss:true,captain:true},general:{hp:460,speed:34,gold:20,boss:true,general:true}};
 const q=m[type]||m.fork;enemies.push({x:x??rand(20,520),y:y??rand(100,920),type:type==='archer'||type==='crossbow'?'spear':'fork',hp:q.hp,maxHp:q.hp,speed:q.speed,a:0,hit:0,seed:rand(0,6),gold:q.gold,kind:type,boss:q.boss,captain:q.captain,general:q.general,ranged:q.ranged,telegraph:0,attackCd:2.5,shootCd:1.7+rand(0,1.4)});
}
function updateCampaignBattle(dt){
 if(!battleActive||!running)return;
 spawnClock-=dt;const lv=levels[campaign.current-1];const progress=Math.min(1,state.time/90);const targetCount=Math.round(40+(lv.quota-40)*progress);
 if(spawnClock<=0&&enemies.filter(e=>!e.boss).length<targetCount){spawnClock=campaign.current>=4?.18:.28;
  const roll=Math.random();let kind='fork';
  if(campaign.current===1)kind=roll<.58?'fork':'spear';
  if(campaign.current===2)kind=roll<.45?'spear':roll<.75?'fork':'archer';
  if(campaign.current===3)kind=roll<.5?'fork':roll<.82?'archer':'armored';
  if(campaign.current===4)kind=roll<.42?'crossbow':roll<.78?'armored':'fork';
  if(campaign.current===5)kind=roll<.42?'knight':roll<.68?'banner':roll<.88?'armored':'crossbow';
  spawnType(kind);
 }
 if(campaign.levelKills>=lv.quota&&!bossSpawned){bossSpawned=true;spawnType(campaign.current===5?'general':'captain')}
 for(const e of enemies){
   if(e.boss){e.telegraph+=dt;if(e.telegraph>=2.2){e.telegraph=0;const d=Math.hypot(e.x-knight.x,e.y-knight.y);if(d<(e.captain?150:190))hurt(e.general?18:12)}}
   if(e.ranged){e.shootCd-=dt;if(e.shootCd<=0){e.shootCd=2.2+rand(0,.8);const d=Math.hypot(e.x-knight.x,e.y-knight.y);if(d<300)hurt(e.kind==='crossbow'?7:5)}}
 }
 creditDeadEnemies();
 const defeated=campaign.pendingBoss;
 if(defeated){running=false;paused=true;battleActive=false;campaign.pendingBoss=null;
   if(defeated.general){campaign.relic=true;campaign.completed=5;campaign.unlocked=5;showSummary('General Marek the Iron defeated — Pilgrim Shield obtained')}
   else{campaign.completed=Math.max(campaign.completed,campaign.current);campaign.unlocked=Math.min(5,campaign.completed+1);showCamp()}
 }
}
makeProps();draw();