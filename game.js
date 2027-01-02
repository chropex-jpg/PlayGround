"use strict";
const canvas=document.getElementById('c'),ctx=canvas.getContext('2d');
const W=540,H=960,MW=2400,MH=3600,TITLE=document.getElementById('title'),UP=document.getElementById('upgrade'),GO=document.getElementById('gameover');
let running=false,paused=false,last=0,t=0,shake=0,selectionCount=0,choiceT=23,secondWeapon=false,secondWeaponName='';
const MAP=document.getElementById('map'),CAMP=document.getElementById('camp');
const campaign={unlocked:1,completed:0,current:1,freeUsed:false,relic:false,repeatGold:false,levelKills:0,levelDeaths:0,brokenProps:0,shieldHp:220,shields:false,horseCharge:false,orderBanner:false,pendingBoss:null,campaigns:1,campaignIndex:1,appearance:false,bestKills:0,bestTime:0};
const settings={sound:true,music:true,vibration:false,removeAds:false};
const captainThresholds=[220,260,300,340,380];
let persistClock=0,lastAdShown=false;
const levels=[
 {name:'Field',enemy:'Farmers with forks and spear militia',target:'Kill 150 enemies (Captain appears at 220 kills)',type:'field',quota:220},
 {name:'Forest',enemy:'Militia, archers and woodland obstacles',target:'Defeat the Captain without dying',type:'forest',quota:260},
 {name:'Village',enemy:'Infantry, archers and houses',target:'Destroy 10 obstacles and defeat the Captain',type:'village',quota:300},
 {name:'Bailey',enemy:'Crossbowmen, armored infantry and walls',target:'Defeat the Captain with at least half health',type:'keep',quota:340},
 {name:'Zitadelle Castle',enemy:'Armored knights, banner bearers and General Marek the Iron',target:'Defeat General Marek the Iron and recover the Pilgrim Shield',type:'castle',quota:380}
];
const state={hp:120,maxHp:220,level:1,xp:0,xpNeed:18,gold:0,kills:0,time:0,damage:25,baseDamage:25,range:150,arc:Math.PI/3,cooldown:.8,blade:54,speed:260,damageTaken:.0,pickup:34,blessing:0,blessingTimer:24,sword:true,halberd:false,bow:false,goldBonus:0};
let knight={x:270,y:510,a:0,inv:0,slash:0,trail:[],moveScale:1,cool:0}, enemies=[],props=[],drops=[],slashes=[],effects=[],projectiles=[];
let battleActive=false,spawnClock=0,bossSpawned=false,stageDeaths=0,screen='title',halberdClock=0,bowClock=0,horseChargeTimer=0,horseChargeCooldown=0,chargeDir={x:0,y:0},chargeHit=new Set(),shieldClocks=[0,0,0];
let battlefieldEvents=[],eliteSpawnClock=12,eliteSpawnCount=0,eventClock=28,eventCount=0,eventNote='No battlefield event yet',eventUpgradeChoice=false;
let hitStop=0,feedbackT=0,audioContext=null;
const PARTICLE_LIMIT=500,PROJECTILE_LIMIT=200;
const pools={effects:[],slashes:[],projectiles:[],drops:[]};
function reuse(pool,values){const item=pools[pool].pop()||{};Object.assign(item,values);return item}
function release(pool,item,limit){if(pools[pool].length<limit)pools[pool].push(item)}
const GRID_SIZE=220,GRID_COLS=Math.ceil(MW/GRID_SIZE),GRID_ROWS=Math.ceil(MH/GRID_SIZE),enemyGrid=Array.from({length:GRID_COLS*GRID_ROWS},()=>[]),nearby=[];
let enemyGridReady=false,viewLeft=0,viewTop=0,viewRight=W,viewBottom=H;
function buildEnemyGrid(){for(const cell of enemyGrid)cell.length=0;for(const e of enemies){const col=clamp((e.x/GRID_SIZE)|0,0,GRID_COLS-1),row=clamp((e.y/GRID_SIZE)|0,0,GRID_ROWS-1);enemyGrid[row*GRID_COLS+col].push(e)}enemyGridReady=true}
function collectNearbyEnemies(x,y,radius){nearby.length=0;if(!enemyGridReady)return nearby;const minCol=clamp(Math.floor((x-radius)/GRID_SIZE),0,GRID_COLS-1),maxCol=clamp(Math.floor((x+radius)/GRID_SIZE),0,GRID_COLS-1),minRow=clamp(Math.floor((y-radius)/GRID_SIZE),0,GRID_ROWS-1),maxRow=clamp(Math.floor((y+radius)/GRID_SIZE),0,GRID_ROWS-1);for(let row=minRow;row<=maxRow;row++)for(let col=minCol;col<=maxCol;col++){const cell=enemyGrid[row*GRID_COLS+col];for(let i=0;i<cell.length;i++)nearby.push(cell[i])}return nearby}
function isOnScreen(x,y,pad=0){return x>=viewLeft-pad&&x<=viewRight+pad&&y>=viewTop-pad&&y<=viewBottom+pad}
function feedVibrate(pattern){try{if(settings.vibration&&typeof navigator!=='undefined'&&typeof navigator.vibrate==='function')navigator.vibrate(pattern)}catch(err){}}
function feedSound(freq=180,duration=.04,volume=.025,type='square'){if(!settings.sound)return;try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;audioContext=audioContext||new AC();if(audioContext.state==='suspended')audioContext.resume();const o=audioContext.createOscillator(),g=audioContext.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(volume,audioContext.currentTime);g.gain.exponentialRampToValueAtTime(.0001,audioContext.currentTime+duration);o.connect(g);g.connect(audioContext.destination);o.start();o.stop(audioContext.currentTime+duration)}catch(err){}}
function addFeedback(kind,x,y,amount=0){const values={kind,x,y,life:.5,max:.5,amount:Math.round(amount),vx:0,vy:-22,a:0};if(effects.length<PARTICLE_LIMIT)effects.push(reuse('effects',values));else Object.assign(effects[0],values)}
function addSlash(x,y,a,life){if(slashes.length<PROJECTILE_LIMIT)slashes.push(reuse('slashes',{x,y,a,life}));else Object.assign(slashes[0],{x,y,a,life})}
function addDrop(values){if(drops.length<PROJECTILE_LIMIT)drops.push(reuse('drops',values))}
function addProjectile(values){if(projectiles.length<PROJECTILE_LIMIT)projectiles.push(reuse('projectiles',values))}
function removeDeadProps(){let write=0;for(let i=0;i<props.length;i++)if(!props[i].dead)props[write++]=props[i];props.length=write}
function removeReleased(items,pool,limit,keep){let write=0;for(let i=0;i<items.length;i++){const item=items[i];if(keep(item))items[write++]=item;else release(pool,item,limit)}items.length=write}
function addDust(x,y,count=5){for(let i=0;i<count&&effects.length<PARTICLE_LIMIT;i++){const a=rand(0,Math.PI*2),speed=rand(10,34);effects.push(reuse('effects',{kind:'dust',x:x+rand(-8,8),y:y+rand(-3,4),life:rand(.25,.48),max:.48,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed-8,a:rand(0,7)}))}}
function addDamageText(x,y,damage){addFeedback('damage',x,y,clamp(damage,1,999));}
function addRewardText(kind,x,y,amount){addFeedback(kind,x,y,amount);}
function drawFeedback(fx){const alpha=clamp(fx.life/fx.max,0,1),rise=(1-alpha)*24;ctx.save();ctx.globalAlpha=alpha;if(fx.kind==='dust'){ctx.fillStyle='#c9b88a';ctx.fillRect(fx.x-2,fx.y-2,4,4)}else if(fx.kind==='shine'){ctx.translate(fx.x,fx.y);ctx.rotate(feedbackT*5);ctx.strokeStyle='#fff0a8';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-9,0);ctx.lineTo(9,0);ctx.moveTo(0,-9);ctx.lineTo(0,9);ctx.stroke()}else{const colors={damage:'#fff1d2',gold:'#f4d36f',heal:'#9de0a0',hurt:'#ff9384',upgrade:'#ffe58a'};ctx.fillStyle=colors[fx.kind]||'#fff1d2';ctx.font=fx.kind==='upgrade'?'bold 16px Georgia':'bold 13px Georgia';ctx.textAlign='center';ctx.strokeStyle='rgba(25,20,16,.9)';ctx.lineWidth=3;const text=fx.kind==='damage'?String(fx.amount):fx.kind==='gold'?'+'+fx.amount+' gold':fx.kind==='heal'?'+'+fx.amount+' HP':fx.kind==='hurt'?'-'+Math.ceil(fx.amount)+' HP':'UPGRADE!';ctx.strokeText(text,fx.x,fx.y-rise);ctx.fillText(text,fx.x,fx.y-rise)}ctx.restore()}
const keys={};
let joy={active:false,x:0,y:0,dx:0,dy:0,id:null,flick:false,flickArmed:true};
let chargeRequested=false;

const SYNERGY_INFO={
 shieldVortex:{name:'Shield Vortex',effect:'Orbiting shields hit every 0.28 s instead of 0.35 s; sword hits pull enemies 18 units toward the knight.'},
 blessedWave:{name:'Blessed Wave',effect:'Blessing wave radius 260 units and knockback 145 units; halberd hits knock enemies back 96 units.'},
 bannerVolley:{name:'Banner Volley',effect:'While the Order Banner bonus is active, Bow fires one extra arrow at the nearest enemy.'},
 ironRam:{name:'Iron Ram',effect:'Charge damage 3×, knockback 150 units, and 50% less damage while charging.'},
 dawnBlade:{name:'Dawn Blade',effect:'Sword arc 20% larger and cut cooldown 15% lower, with a bright gold sword arc.'}
};
function resolveSynergies(){
 const dawnBladeMax=(counts.sword||0)>=5||(counts.speedatk||0)>=4;
 return {
  shieldVortex:!!state.sword&&!!campaign.shields,
  blessedWave:state.blessing>0&&!!state.halberd,
  bannerVolley:!!state.bow&&!!campaign.orderBanner,
  ironRam:!!campaign.horseCharge&&(counts.armor||0)>0,
  dawnBlade:!!state.sword&&dawnBladeMax
 };
}
function activeSynergies(){const active=resolveSynergies();return Object.keys(SYNERGY_INFO).filter(key=>active[key]).map(key=>SYNERGY_INFO[key])}
function synergyForUpgrade(id){
 const current=resolveSynergies(),next={...counts};next[id]=(next[id]||0)+1;
 const nextBlessing=state.blessing+(id==='chapel'?1:0);
 const nextBow=state.bow||id==='bow',nextHalberd=state.halberd||id==='halberd';
 const nextShields=campaign.shields||id==='shields',nextBanner=campaign.orderBanner||id==='banner',nextHorse=campaign.horseCharge||id==='horse';
 const possible={
  shieldVortex:!!state.sword&&!!nextShields,
  blessedWave:nextBlessing>0&&nextHalberd,
  bannerVolley:nextBow&&!!nextBanner,
  ironRam:!!nextHorse&&(next.armor||0)>0,
  dawnBlade:!!state.sword&&(next.sword>=5||next.speedatk>=4)
 };
 return Object.keys(possible).filter(key=>possible[key]&&!current[key]).map(key=>SYNERGY_INFO[key]);
}
function synergyText(items){return items.length?items.map(s=>`${s.name}: ${s.effect}`).join(' · '):'None active';}
function synergyStatus(){return synergyText(activeSynergies())}
 function swordArc(){return state.arc*(resolveSynergies().dawnBlade?1.2:1)}
 function swordCooldown(){return state.cooldown*(resolveSynergies().dawnBlade?.85:1)}

const SAVE_KEY='iron-cross-stage4-v1';
function saveGame(){
 try{
  const data={campaign,state:{gold:state.gold,hp:state.hp,maxHp:state.maxHp,level:state.level,xp:state.xp,xpNeed:state.xpNeed,kills:state.kills,time:state.time,damage:state.damage,baseDamage:state.baseDamage,range:state.range,arc:state.arc,cooldown:state.cooldown,blade:state.blade,speed:state.speed,damageTaken:state.damageTaken,pickup:state.pickup,blessing:state.blessing,blessingTimer:state.blessingTimer,sword:state.sword,halberd:state.halberd,bow:state.bow,goldBonus:state.goldBonus},settings,counts,selectionCount,secondWeapon,secondWeaponName};
  localStorage.setItem(SAVE_KEY,JSON.stringify(data));
 }catch(err){console.warn('Unable to save campaign',err)}
}
function loadGame(){
 try{
  const raw=localStorage.getItem(SAVE_KEY);if(!raw)return;
  const data=JSON.parse(raw);if(!data||typeof data!=='object')return;
  for(const k of Object.keys(campaign))if(k in (data.campaign||{}))campaign[k]=data.campaign[k];
  for(const k of Object.keys(state))if(k in (data.state||{})&&typeof data.state[k]==='number')state[k]=data.state[k];else if(k in (data.state||{})&&typeof data.state[k]==='boolean')state[k]=data.state[k];
  for(const k of Object.keys(settings))if(typeof data.settings?.[k]==='boolean')settings[k]=data.settings[k];
  for(const u of U)counts[u.id]=Math.max(0,Math.min(u.max,Number(data.counts?.[u.id])||0));
  selectionCount=Math.max(0,Number(data.selectionCount)||0);secondWeapon=!!data.secondWeapon||state.halberd||state.bow;secondWeaponName=String(data.secondWeaponName|| (state.halberd?'Halberd':state.bow?'Bow':''));
  state.hp=clamp(state.hp,0,state.maxHp);state.speed=Math.max(260,state.speed);campaign.unlocked=clamp(campaign.unlocked,1,5);campaign.completed=clamp(campaign.completed,0,5);campaign.current=clamp(campaign.current,1,5);campaign.levelKills=clamp(Math.floor(Number(campaign.levelKills)||0),0,10000);campaign.levelDeaths=Math.max(0,Math.floor(Number(campaign.levelDeaths)||0));campaign.brokenProps=Math.max(0,Math.floor(Number(campaign.brokenProps)||0));campaign.pendingBoss=campaign.pendingBoss&&typeof campaign.pendingBoss==='object'?campaign.pendingBoss:null;state.gold=Math.max(0,Math.floor(state.gold));
 }catch(err){console.warn('Unable to load campaign save',err)}
}

const rand=(a,b)=>a+Math.random()*(b-a),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function reset(){
 state.hp=state.maxHp;halberdClock=0;bowClock=0;
 campaign.levelKills=0;
 campaign.pendingBoss=null;
 bossSpawned=false;
 battlefieldEvents=[];eliteSpawnClock=12;eliteSpawnCount=0;eventClock=28;eventCount=0;eventNote='No battlefield event yet';eventUpgradeChoice=false;
 knight={x:MW/2,y:MH/2,a:0,inv:0,slash:0,trail:[],moveScale:1,cool:0};
 for(const item of effects)release('effects',item,PARTICLE_LIMIT);for(const item of slashes)release('slashes',item,PROJECTILE_LIMIT);for(const item of projectiles)release('projectiles',item,PROJECTILE_LIMIT);for(const item of drops)release('drops',item,PROJECTILE_LIMIT);
 enemies=[];props=[];drops.length=0;slashes.length=0;projectiles.length=0;effects.length=0;enemyGridReady=false;
 choiceT=23;state.time=0;shake=0;joy.active=false;joy.dx=0;joy.dy=0;
 makeProps();
 running=true;paused=false;document.getElementById('pauseButton').classList.remove('hidden');
 TITLE.classList.add('hidden');GO.classList.add('hidden');UP.classList.add('hidden');
 last=performance.now();requestAnimationFrame(loop)
}
function spawnPosition(){
 const min=560,max=720,halfW=W/2,halfH=H/2;
 for(let tries=0;tries<64;tries++){
  const a=rand(0,Math.PI*2),d=rand(min,max),x=knight.x+Math.cos(a)*d,y=knight.y+Math.sin(a)*d;
  if(x<24||x>MW-24||y<90||y>MH-24)continue;
  if(Math.abs(x-knight.x)<=halfW&&Math.abs(y-knight.y)<=halfH)continue;
  return{x,y};
 }
 // At map edges, choose a legal point on a ring after checking all directions.
 for(let a=rand(0,Math.PI*2),i=0;i<72;i++,a+=Math.PI/36){
  const d=640,x=knight.x+Math.cos(a)*d,y=knight.y+Math.sin(a)*d;
  if(x>=24&&x<=MW-24&&y>=90&&y<=MH-24&&(Math.abs(x-knight.x)>halfW||Math.abs(y-knight.y)>halfH))return{x,y};
 }
 return{x:clamp(knight.x<MW/2?knight.x+640:knight.x-640,24,MW-24),y:clamp(knight.y<MH/2?knight.y+640:knight.y-640,90,MH-24)};
}
function spawnFirst(){
 for(let i=0;i<8;i++){
  const a=rand(0,Math.PI*2),d=rand(70,125);
  const x=clamp(knight.x+Math.cos(a)*d,24,MW-24),y=clamp(knight.y+Math.sin(a)*d,90,MH-24);
  spawnEnemy(0,x,y);
 }
}
function makeProps(){
 const themes={
  1:['wagon','fence','stone','mud'],
  2:['tree','tree','tree','mud','fence'],
  3:['house','stall','well','fence','wagon'],
  4:['gate','wall','wall','stall','stone'],
  5:['gate','wall','wall','banner','stone']
 };
 const theme=themes[campaign.current]||themes[1],spots=[];
 // Sparse staggered cover keeps passages wide and the knight's spawn center clear.
 // Approximate occupied area is 8–12% of the usable map area.
 for(let row=0;row<13;row++)for(let col=0;col<9;col++){
  const x=145+col*263+(row%2?12:0),y=175+row*270;
  if(Math.hypot(x-MW/2,y-MH/2)<285)continue;
  if((row*7+col*3+campaign.current)%6===0)continue;
  const type=theme[(row*7+col*3+campaign.current)%theme.length];
  spots.push([x,y,type]);
 }
 if(campaign.current===5)spots.push([MW/2+300,MH/2,'relic']);
 props=spots.map(([x,y,type])=>{
  const solid=type!=='mud'&&type!=='relic';
  return{x,y,type,solid,hp:solid?35:999,w:['wagon','house','gate','wall','well'].includes(type)?76:type==='fence'?58:type==='tree'?48:type==='banner'?44:64,hit:0};
 });
}
function propRadius(p){return ({wagon:37,fence:30,stone:22,tree:25,house:40,well:32,wall:40,gate:40,stall:34,banner:18,relic:26})[p.type]||24}
function knockback(e,push){return push*(e.kind==='armored'||e.kind==='knight'||e.kind==='captain'||e.kind==='general'?0.5:1)}
function hasNearbyBanner(e){if(!enemyGridReady)return false;const radius=190,minCol=clamp(Math.floor((e.x-radius)/GRID_SIZE),0,GRID_COLS-1),maxCol=clamp(Math.floor((e.x+radius)/GRID_SIZE),0,GRID_COLS-1),minRow=clamp(Math.floor((e.y-radius)/GRID_SIZE),0,GRID_ROWS-1),maxRow=clamp(Math.floor((e.y+radius)/GRID_SIZE),0,GRID_ROWS-1);for(let row=minRow;row<=maxRow;row++)for(let col=minCol;col<=maxCol;col++){const cell=enemyGrid[row*GRID_COLS+col];for(let i=0;i<cell.length;i++){const b=cell[i];if(b!==e&&b.kind==='banner'&&!b.dead&&Math.hypot(e.x-b.x,e.y-b.y)<190)return true}}return false}
 function enemyDamageBuff(e){return hasNearbyBanner(e)?1.25:1}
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
  if(p.type==='mud'&&Math.hypot(e.x-p.x,e.y-p.y)<34)scale=.75;
  if(!p.solid)continue;
  let px=e.x-p.x,py=e.y-p.y,pd=Math.hypot(px,py)||1,r=propRadius(p)+10;
  if(pd<r){e.x+=px/pd*(r-pd);e.y+=py/pd*(r-pd)}
 }
 return scale;
}
function spawnEnemy(delay,x,y){const kind=Math.random()<.42?'spear':'fork',a=rand(0,Math.PI*2),d=rand(560,720);enemies.push({x:x??clamp(knight.x+Math.cos(a)*d,24,MW-24),y:y??clamp(knight.y+Math.sin(a)*d,90,MH-24),type:kind,hp:typeHp(),maxHp:30,speed:rand(34,48),a:0,hit:0,seed:rand(0,6),gold:0,kind,telegraph:0})}
function spawnElite(){const p=spawnPosition();spawnType('elite',p.x,p.y);const elite=enemies[enemies.length-1];if(!elite)return null;elite.hp=elite.maxHp=68;elite.speed=31;elite.elite=true;elite.gold=12;elite.xp=3;addFeedback('upgrade',elite.x,elite.y-42);addDust(elite.x,elite.y,10);return elite}
function spawnBattlefieldEvent(){
 const a=rand(0,Math.PI*2),d=rand(230,320),x=clamp(knight.x+Math.cos(a)*d,80,MW-80),y=clamp(knight.y+Math.sin(a)*d,130,MH-80);
 const reward=['gold','heal','upgrade'][Math.floor(Math.random()*3)],label=reward==='gold'?'Gold Cache':reward==='heal'?'Field Medic':'Blessed Choice';
 battlefieldEvents.push({x,y,reward,label});eventCount++;eventNote=label+' · marked beacon';addFeedback('shine',x,y);feedSound(520,.09,.025,'sine');
}
function collectBattlefieldEvents(){
 for(let i=battlefieldEvents.length-1;i>=0;i--){const event=battlefieldEvents[i];if(Math.hypot(knight.x-event.x,knight.y-event.y)>34)continue;
  battlefieldEvents.splice(i,1);
  if(event.reward==='gold'){const base=Math.round(35*(1+state.goldBonus)),amount=campaign.repeatGold?repeatGoldValue(base):base;state.gold+=amount;eventNote=event.label+' collected · +'+amount+' gold';addRewardText('gold',knight.x,knight.y-30,amount);feedSound(760,.08,.03,'triangle')}
  else if(event.reward==='heal'){const amount=Math.min(55,state.maxHp-state.hp);state.hp=clamp(state.hp+55,0,state.maxHp);eventNote=event.label+' collected · +'+amount+' HP';if(amount)addRewardText('heal',knight.x,knight.y-30,amount);feedSound(620,.08,.03,'sine')}
  else{eventUpgradeChoice=true;eventNote=event.label+' collected · choose one upgrade';feedSound(520,.1,.03,'sine');openUpgrades()}
  addFeedback('shine',knight.x,knight.y);addDust(knight.x,knight.y,8);feedVibrate(18);
 }
}
function typeHp(){return rand(18,22)}
function loop(now){if(!running)return;let dt=Math.min(.033,(now-last)/1000);last=now;if(hitStop>0){hitStop=Math.max(0,hitStop-dt);draw()}else if(!paused){update(dt);draw()}else draw();requestAnimationFrame(loop)}
function update(dt){dt=Math.min(.033,Math.max(0,dt));viewLeft=clamp(knight.x-W/2,0,MW-W);viewTop=clamp(knight.y-H/2,72,MH-H);viewRight=viewLeft+W;viewBottom=viewTop+H;buildEnemyGrid();t+=dt;state.time+=dt;persistClock+=dt;feedbackT+=dt;eliteSpawnClock-=dt;eventClock-=dt;if(eliteSpawnClock<=0){spawnElite();eliteSpawnClock=rand(18,24)}if(eventClock<=0){spawnBattlefieldEvent();eventClock=rand(24,32)}collectBattlefieldEvents();for(let i=effects.length-1;i>=0;i--){const fx=effects[i];fx.life-=dt;fx.x+=(fx.vx||0)*dt;fx.y+=(fx.vy||0)*dt;if(fx.kind==='dust')fx.vy+=35*dt;if(fx.life<=0){effects[i]=effects[effects.length-1];effects.pop();release('effects',fx,PARTICLE_LIMIT)}}if(persistClock>=5){persistClock=0;saveGame()}choiceT-=dt;knight.inv=Math.max(0,knight.inv-dt);knight.slash=Math.max(0,knight.slash-dt);halberdClock-=dt;bowClock-=dt;
 let vx=0,vy=0;if(keys.ArrowLeft||keys.KeyA)vx--;if(keys.ArrowRight||keys.KeyD)vx++;if(keys.ArrowUp||keys.KeyW)vy--;if(keys.ArrowDown||keys.KeyS)vy++;if(joy.active){vx+=joy.dx;vy+=joy.dy}let l=Math.hypot(vx,vy);if(l>1){vx/=l;vy/=l}
 if((keys.Space||chargeRequested)&&campaign.horseCharge&&horseChargeCooldown<=0&&l>.08){chargeDir={x:vx,y:vy};horseChargeTimer=.55;horseChargeCooldown=3.5;chargeHit=new Set();addFeedback('shine',knight.x,knight.y);addDust(knight.x,knight.y,6);feedSound(110,.07,.035,'sawtooth');feedVibrate(18)}
  chargeRequested=false;
 horseChargeCooldown=Math.max(0,horseChargeCooldown-dt);horseChargeTimer=Math.max(0,horseChargeTimer-dt);
 if(horseChargeTimer>0){vx=chargeDir.x;vy=chargeDir.y;l=Math.max(.08,Math.hypot(vx,vy));vx/=l;vy/=l}
 knight.moveScale=1;
 for(const p of props){if(p.type==='mud'&&Math.hypot(knight.x-p.x,knight.y-p.y)<38)knight.moveScale=.75}
 const chargeScale=horseChargeTimer>0?2.8:1;
 knight.x=clamp(knight.x+vx*state.speed*knight.moveScale*chargeScale*dt,18,MW-18);
 knight.y=clamp(knight.y+vy*state.speed*knight.moveScale*chargeScale*dt,85,MH-28);
 if(horseChargeTimer>0){for(const e of enemies){const d=Math.hypot(e.x-knight.x,e.y-knight.y);if(d<42&&!chargeHit.has(e)){chargeHit.add(e);const ironRam=resolveSynergies().ironRam,damage=state.damage*(ironRam?3:2);e.hp-=damage;e.hit=.18;addDamageText(e.x,e.y-18,damage);addDust(e.x,e.y,5);if(e.hp<=0)e.dead=true;const a=Math.atan2(e.y-knight.y,e.x-knight.x),push=knockback(e,ironRam?150:85);e.x=clamp(e.x+Math.cos(a)*push,12,MW-12);e.y=clamp(e.y+Math.sin(a)*push,78,MH-10)}}creditDeadEnemies()}
 const centrePull=Math.hypot(knight.x-MW/2,knight.y-MH/2);if(centrePull>900){const pull=Math.min(24,(centrePull-900)*.08)*dt;knight.x+=(MW/2-knight.x)/centrePull*pull;knight.y+=(MH/2-knight.y)/centrePull*pull;}
 resolvePlayerProps();
 if(l>.08)knight.a=Math.atan2(vy,vx); // move joystick, sword overrides aim in dense target logic
 let target=null,best=9999;for(const e of enemies){let d=Math.hypot(e.x-knight.x,e.y-knight.y);if(d<state.range*1.15&&d<best){best=d;target=e}}if(target){let sx=0,sy=0;for(const e of enemies){if(Math.hypot(e.x-knight.x,e.y-knight.y)<=state.range*1.15){sx+=Math.cos(Math.atan2(e.y-knight.y,e.x-knight.x));sy+=Math.sin(Math.atan2(e.y-knight.y,e.x-knight.x))}}knight.a=Math.atan2(sy,sx)}
 if(!knight.cool){knight.cool=0}knight.cool-=dt;if(knight.cool<=0){knight.cool=swordCooldown();slash();}
  if(state.halberd&&halberdClock<=0){halberdClock=1.6;halberdAttack()}
  if(state.bow&&bowClock<=0){bowClock=(counts.bow||0)>=3?.75:1.1;bowAttack()}
  if(campaign.shields&&enemies.length){campaign.shieldHp-=dt*1.1;if(campaign.shieldHp<=0)campaign.shieldHp=220
   for(let i=0;i<3;i++){shieldClocks[i]=Math.max(0,shieldClocks[i]-dt);const a=t*1.8+i*Math.PI*2/3,r=62;const sx=knight.x+Math.cos(a)*r,sy=knight.y+Math.sin(a)*r;
    for(const e of enemies){if(Math.hypot(e.x-sx,e.y-sy)<27&&shieldClocks[i]<=0){shieldClocks[i]=resolveSynergies().shieldVortex?.28:.35;const damage=state.damage*.65;e.hp-=damage;e.hit=.12;addDamageText(e.x,e.y-18,damage);addFeedback('shine',sx,sy);feedSound(260,.025,.018,'sine');if(e.hp<=0)e.dead=true}}
   }creditDeadEnemies()
  }
 // enemy separation and movement with solid obstacle avoidance

 for(const e of enemies){e.hit=Math.max(0,e.hit-dt);e.contactCd=Math.max(0,(e.contactCd||0)-dt);let dx=knight.x-e.x,dy=knight.y-e.y,d=Math.hypot(dx,dy)||1;let mx=dx/d,my=dy/d;
   if(e.kind==='spear'||e.kind==='archer'||e.kind==='crossbow'){const preferred=e.kind==='spear'?76:e.kind==='archer'?250:300,dead=e.kind==='spear'?34:180;if(d<dead){mx=-mx;my=-my}else if(d<preferred-22){mx=-mx*.7;my=-my*.7}else if(d<preferred+22){mx=0;my=0}}
   if(e.recover>0){e.recover=Math.max(0,e.recover-dt);mx*=e.boss?0:.15;my*=e.boss?0:.15}if(e.boss&&(e.sigTimer>0||e.recover>0)){mx=0;my=0}
  for(const p of props){let px=e.x-p.x,py=e.y-p.y,pd=Math.hypot(px,py)||1;if(p.solid&&pd<p.w*.85){mx+=px/pd*2.4;my+=py/pd*2.4}}
  const neighbors=collectNearbyEnemies(e.x,e.y,190);for(let i=0;i<neighbors.length;i++){const o=neighbors[i];if(o===e)continue;let ox=e.x-o.x,oy=e.y-o.y,od=Math.hypot(ox,oy);if(od<12&&od>0){mx+=ox/od*1.8;my+=oy/od*1.8}}
  let ml=Math.hypot(mx,my)||1;const buff=hasNearbyBanner(e)?1.22:1,step=resolveEnemyProps(e,mx,my,dt)*e.speed*buff*(e.kind==='armored'?.82:1)*dt;
  e.x=clamp(e.x+(mx/ml)*step,12,MW-12);e.y=clamp(e.y+(my/ml)*step,78,MH-10);
  resolveEnemyProps(e,mx,my,dt);e.a=Math.atan2(knight.y-e.y,knight.x-e.x);
  if(d<24&&knight.inv<=0&&e.contactCd<=0&&!e.ranged&&!(e.boss&&e.recover>0)){hurt((e.boss?8:e.kind==='fork'?3:e.kind==='armored'?8:4)*enemyDamageBuff(e)*(1-state.damageTaken));knight.inv=.48;e.contactCd=.8}}
 state.blessingTimer-=dt;if(state.blessing>0&&state.blessingTimer<=0){state.blessingTimer=24;for(const e of enemies){let d=Math.hypot(e.x-knight.x,e.y-knight.y);if(d<(resolveSynergies().blessedWave?260:170)){let a=Math.atan2(e.y-knight.y,e.x-knight.x),push=knockback(e,resolveSynergies().blessedWave?145:85);e.x+=Math.cos(a)*push;e.y+=Math.sin(a)*push}}}
 // collision props and player, sword prop damage handled by slash
 for(const p of props)p.hit=Math.max(0,p.hit-dt);
 resolvePlayerProps();
 for(let i=slashes.length-1;i>=0;i--){slashes[i].life-=dt;if(slashes[i].life<=0){release('slashes',slashes[i],PROJECTILE_LIMIT);slashes[i]=slashes[slashes.length-1];slashes.pop()}}
 for(const p of projectiles){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.life>0&&knight.inv<=0&&Math.hypot(p.x-knight.x,p.y-knight.y)<18){hurt(p.damage*(1-state.damageTaken));knight.inv=.42;p.life=0}}
 removeReleased(projectiles,'projectiles',PROJECTILE_LIMIT,p=>p.life>0&&p.x>0&&p.x<MW&&p.y>72&&p.y<MH);
 for(const dr of drops){dr.life-=dt;let d=Math.hypot(knight.x-dr.x,knight.y-dr.y);if(d<state.pickup){if(dr.kind==='heal'){state.hp=clamp(state.hp+28,0,state.maxHp);addRewardText('heal',knight.x,knight.y-26,28);feedSound(620,.06,.025,'sine')}else{const amount=dr.value??Math.round((rand(2,5)|0)*(1+state.goldBonus));state.gold+=amount;addRewardText('gold',knight.x,knight.y-26,amount);feedSound(760,.045,.02,'triangle')}addFeedback('shine',dr.x,dr.y);dr.take=true}}removeReleased(drops,'drops',PROJECTILE_LIMIT,d=>d.life>0&&!d.take);
 // level and intentional reward loop
 if(state.xp>=state.xpNeed){state.level++;state.xp-=state.xpNeed;state.xpNeed=Math.round(state.xpNeed*1.45)}
 if(choiceT<=0){choiceT=rand(20,30);openUpgrades()}
 updateCampaignBattle(dt);
 if(state.hp<=0){running=false;paused=true;stageDeaths++;updateBestResult();saveGame();showSummary('Knight fell — repeat this level')}

 effects.length=Math.min(effects.length,PARTICLE_LIMIT);slashes.length=Math.min(slashes.length,PROJECTILE_LIMIT);projectiles.length=Math.min(projectiles.length,PROJECTILE_LIMIT);
 shake*=.86}
function nextUnlock(){
 const meta=[];
 if(campaign.campaigns<2)meta.push({name:'Second Campaign',cost:250,need:Math.max(0,250-state.gold)});
 if(!campaign.appearance)meta.push({name:'Knight Appearance',cost:80,need:Math.max(0,80-state.gold)});
 const shop=[['Horse Charge',campaign.horseCharge,180],['Flying Shields',campaign.shields,120],['Order Banner',campaign.orderBanner,60],['Chapel Blessing',state.blessing>0,35],['Blacksmith',false,40],['Medic / Bandage',false,15]];
 for(const item of shop){if(!item[1])meta.push({name:item[0],cost:item[2],need:Math.max(0,item[2]-state.gold)})}
 meta.sort((a,b)=>a.need-b.need);
 return meta[0]||{name:'All unlocked',cost:0,need:0};
}
function rewardStatus(){
 if(campaign.relic)return 'Pilgrim Shield relic obtained';
 if(campaign.completed>=5)return 'Zitadelle cleared';
 return 'Progress retained'+(campaign.repeatGold?' · repeat level gold 25%':'');
}
function nextBattleStatus(){
 if(campaign.completed>=5)return 'No next battle — Zitadelle complete';
 const lv=Math.min(campaign.completed+1,5);
 return 'Next Battle: '+lv+' · '+levels[lv-1].name+' — '+levels[lv-1].target+' · Captain threshold '+captainThresholds[lv-1];
}
function objectiveStatus(){
 const lv=levels[campaign.current-1];
 let result='Not reached';
 if(campaign.completed>=campaign.current)result='Completed';
 else if(campaign.levelDeaths>0||stageDeaths>0)result='Progress retained — retry available';
 return lv.target+' · '+result;
}
function showSummary(reason){document.getElementById('pauseButton').classList.add('hidden');
 GO.classList.remove('hidden');
 let minutes=Math.floor(state.time/60),seconds=Math.floor(state.time%60);
 let upgrades=[];for(const u of U){let n=counts[u.id]||0;if(n)upgrades.push(`${u.name} ${n}/${u.max}`)}
 const unlock=nextUnlock();
 document.getElementById('again').textContent='REPEAT LEVEL · 1 TAP'+(campaign.repeatGold?' · 25% Gold Retained':' · Gold Progress Retained');
 document.getElementById('summary').innerHTML=`${reason}<br>Reward: ${rewardStatus()}<br>Objective: ${objectiveStatus()}<br>Time: ${minutes}:${String(seconds).padStart(2,'0')}<br>Kills: ${state.kills} · Level Kills: ${campaign.levelKills}<br>Gold: ${state.gold} · Gold retained${campaign.repeatGold?' at 25% repeat rate':''}<br>Knight Level: ${state.level}<br>Weapons: Sword${secondWeaponName?' + '+secondWeaponName:''}<br>Upgrades: ${upgrades.length?upgrades.join(', '):'none'}<br>Synergies: ${synergyText(activeSynergies())}<br>${nextBattleStatus()}<br>Side Objective: ${eventNote}<br>Next Unlock: ${unlock.name} · ${unlock.need>0?'Missing '+unlock.need+' gold':unlock.cost+' gold ready'}`
}
function hurt(n){let mitigated=n;if(resolveSynergies().ironRam&&horseChargeTimer>0)mitigated*=.5;if(campaign.shields){const hitShield=shieldClocks.findIndex(v=>v<=0);if(hitShield>=0){shieldClocks[hitShield]=.18;mitigated*=.50;addFeedback('shine',knight.x,knight.y);feedSound(95,.07,.03,'triangle')}else mitigated*=.75}state.hp-=mitigated;shake=7;addRewardText('hurt',knight.x,knight.y-30,mitigated);hitStop=Math.max(hitStop,.045);feedVibrate(28)}
function slash(){knight.slash=.16;knight.trail.unshift(knight.a);knight.trail=knight.trail.slice(0,5);let hitCount=0,kills=0;for(const e of enemies){let d=Math.hypot(e.x-knight.x,e.y-knight.y),b=Math.atan2(e.y-knight.y,e.x-knight.x);let diff=Math.atan2(Math.sin(b-knight.a),Math.cos(b-knight.a));if(d<=state.range&&Math.abs(diff)<=swordArc()){const damage=state.damage*(.75+Math.random()*0.5);e.hp-=damage;hitCount++;e.hit=.12;addDamageText(e.x,e.y-20,damage);if(e.hp<=0&&!e.dead){e.dead=true;kills++;addDust(e.x,e.y,7)}else{const push=knockback(e,18),a=Math.atan2(e.y-knight.y,e.x-knight.x);e.x=clamp(e.x+Math.cos(a)*push,12,MW-12);e.y=clamp(e.y+Math.sin(a)*push,78,MH-10)}if(resolveSynergies().shieldVortex&&d<110){const pull=Math.min(18,d),a=Math.atan2(e.y-knight.y,e.x-knight.x);e.x-=Math.cos(a)*pull;e.y-=Math.sin(a)*pull}}}for(const p of props){if(p.hit>0)continue;let d=Math.hypot(p.x-knight.x,p.y-knight.y),b=Math.atan2(p.y-knight.y,p.x-knight.x);let diff=Math.atan2(Math.sin(b-knight.a),Math.cos(b-knight.a));if(d<=state.range&&Math.abs(diff)<=swordArc()){p.hp-=state.damage*.75;p.hit=.18;addDust(p.x,p.y,2);if(p.hp<=0){p.dead=true;campaign.brokenProps++;goldDrop(p.x,p.y)}}}
 removeDeadProps();addSlash(knight.x,knight.y,knight.a,.18);if(hitCount>2){shake=2;hitStop=Math.max(hitStop,.035);feedSound(110,.035,.018,'triangle')}
 // sword and bow kills share the same XP, kills, gold and removal flow
 creditDeadEnemies();
}

function halberdAttack(){
 let hit=false;const tier=counts.halberd||0;
 for(const e of enemies){
  const d=Math.hypot(e.x-knight.x,e.y-knight.y);
  if(d<=190){e.hp-=state.damage*(tier>=2?1.15:.9);e.hit=.16;if(e.hp<=0)e.dead=true;hit=true;
   const base=tier>=3?110:55;
   const a=Math.atan2(e.y-knight.y,e.x-knight.x),push=knockback(e,resolveSynergies().blessedWave?96:base);
   e.x=clamp(e.x+Math.cos(a)*push,12,MW-12);e.y=clamp(e.y+Math.sin(a)*push,78,MH-10);
  }
 }
 if(hit){shake=2;feedSound(145,.045,.025,'triangle');addSlash(knight.x,knight.y,knight.a,.16)}
 creditDeadEnemies();
}
function bowAttack(){
 let targets=[];
 for(const e of enemies){const d=Math.hypot(e.x-knight.x,e.y-knight.y);if(d<=520)targets.push({e,d})}
 targets.sort((a,b)=>a.d-b.d);
 if(!targets.length)return;
 const tier=counts.bow||0;
 const count=(tier>=2||resolveSynergies().bannerVolley)?2:1;
 const damage=state.damage*(tier>=3?.35:.7);
 for(const target of targets.slice(0,count)){
  target.e.hp-=damage;target.e.hit=.10;if(target.e.hp<=0)target.e.dead=true;
  addSlash(target.e.x,target.e.y,Math.atan2(target.e.y-knight.y,target.e.x-knight.x),.12);addDamageText(target.e.x,target.e.y-18,damage);
 }
 creditDeadEnemies();
}
function creditDeadEnemies(){
  for(const e of enemies){
   if(!e.dead||e.credited)continue;
   e.credited=true;
   state.xp+=e.elite?(e.xp||3):1;state.kills++;campaign.levelKills++;
   if(e.boss)campaign.pendingBoss={kind:e.kind,general:!!e.general,captain:!!e.captain};
   if(!e.boss){
    let value=0;
    if(e.elite||e.kind==='elite')value=e.gold||12;
    else if(e.captain||e.kind==='captain')value=40;
    else if(e.kind==='general'||e.kind==='armored'||e.kind==='knight'||e.kind==='banner')value=5;
    else if(Math.random()<.20)value=1;
    if(value>0){
     const base=Math.round(value*(1+state.goldBonus));
     const amount=campaign.repeatGold?repeatGoldValue(base):base;
     addDrop({x:e.x,y:e.y,kind:'gold',life:9,take:false,value:amount});
    }
   }
  }
  let write=0;for(let i=0;i<enemies.length;i++)if(!enemies[i].dead)enemies[write++]=enemies[i];enemies.length=write;enemyGridReady=false;
}
function repeatGoldValue(base){const quarter=base*.25,whole=Math.floor(quarter);return whole+(Math.random()<quarter-whole?1:0)}
function goldDrop(x,y){
 const kind=Math.random()<.25?'heal':'gold';
 if(kind==='heal')addDrop({x:x+rand(-8,8),y:y+rand(-8,8),kind,life:10,take:false,value:0});
 else{
  const base=Math.round(rand(2,5)*(1+state.goldBonus));
  const value=campaign.repeatGold?repeatGoldValue(base):base;
  addDrop({x:x+rand(-8,8),y:y+rand(-8,8),kind,life:10,take:false,value});
 }
}
function draw(){ctx.save();ctx.clearRect(0,0,W,H);if(shake)ctx.translate(rand(-shake,shake),rand(-shake,shake));drawGround();ctx.save();ctx.translate(W/2-knight.x,H/2-knight.y);for(const p of props)if(isOnScreen(p.x,p.y,90))drawProp(p);for(const dr of drops)if(isOnScreen(dr.x,dr.y,30))drawDrop(dr);for(const e of enemies){if(!isOnScreen(e.x,e.y,90))continue;drawBossTelegraph(e);drawEnemy(e);drawBossHealth(e)}for(const p of projectiles){if(!isOnScreen(p.x,p.y,30))continue;ctx.save();ctx.translate(p.x,p.y);ctx.fillStyle=p.crossbow?'#e44b35':'#d8bf72';ctx.rotate(Math.atan2(p.vy,p.vx));ctx.fillRect(-7,-2,14,4);ctx.restore()}for(const s of slashes)if(isOnScreen(s.x,s.y,100))drawSlash(s);for(const fx of effects)if(isOnScreen(fx.x,fx.y,30))drawFeedback(fx);drawKnight();ctx.restore();drawHUD();ctx.restore()}
function drawGround(){
 const lv=campaign.current||1;
 const palettes=[null,['#7b8060','#687453','#aaa078','#958963'],['#596c47','#41583a','#6f6a50','#5f6045'],['#9a9a72','#7b805c','#9a8f69','#b8a778'],['#7f7b69','#666653','#8d8770','#5f5d50'],['#777466','#56594d','#696a62','#4b4d45']];
 const p=palettes[lv];ctx.fillStyle=p[0];ctx.fillRect(0,72,W,H-72);
 for(let y=82;y<H;y+=18)for(let x=(y*7)%24;x<W;x+=24){let n=(x*3+y*5)%11;ctx.fillStyle=n<3?p[1]:n<5?p[2]:p[0];ctx.fillRect(x,y,lv===2?7:5,lv===2?2:3);if(n===7){ctx.fillStyle=lv===2?'#9b925d':'#b7ad78';ctx.fillRect(x+9,y+7,2,6)}}
 if(lv===2){ctx.fillStyle='#384e31';for(let i=0;i<18;i++){let x=(i*73)%W,y=100+(i*137)%820;ctx.fillRect(x,y,3,18);ctx.fillRect(x-4,y+4,11,3)}}
 if(lv===3){ctx.fillStyle='#c7b58a';ctx.fillRect(0,380,W,150);ctx.fillStyle='#9d8d68';for(let y=390;y<520;y+=24)ctx.fillRect(0,y,W,3)}
 if(lv===4||lv===5){ctx.fillStyle='#777a70';ctx.fillRect(0,72,W,45);ctx.fillRect(0,H-70,W,70);ctx.fillStyle='#9d9b83';ctx.fillRect(0,74,W,4);ctx.fillRect(0,H-76,W,4);ctx.fillStyle='#4d514a';for(let x=20;x<W;x+=54)ctx.fillRect(x,74,32,42)}
 ctx.fillStyle=p[2];ctx.beginPath();ctx.moveTo(205,72);ctx.bezierCurveTo(240,280,170,520,220,960);ctx.lineTo(330,960);ctx.bezierCurveTo(280,630,350,360,305,72);ctx.closePath();ctx.fill();
 ctx.fillStyle=p[3];for(let y=110;y<H;y+=52){ctx.fillRect(238+(y%4)*8,y,18,3);ctx.fillRect(284+(y%7)*5,y+19,14,3)}
 ctx.strokeStyle=lv===2?'#5d543c':'#81734f';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(238,72);ctx.bezierCurveTo(250,360,205,610,245,960);ctx.stroke();ctx.beginPath();ctx.moveTo(302,72);ctx.bezierCurveTo(318,360,270,610,310,960);ctx.stroke();
 ctx.fillStyle='#28251d';ctx.fillRect(0,0,W,72);for(let i=0;i<6;i++){let x=i*96+18;ctx.fillStyle='#4a3a27';ctx.fillRect(x,14,5,58);ctx.fillStyle=lv===5?'#5f6d73':lv===4?'#8f3028':'#a34a31';ctx.fillRect(x+5,18,62,24);ctx.fillStyle='#d1b36d';ctx.fillRect(x+18,23,28,3);ctx.fillRect(x+29,18,4,14)}}
function px(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),w,h)}
function drawKnight(){let x=knight.x,y=knight.y,a=knight.a;ctx.save();ctx.translate(x,y);ctx.rotate(a);
 if(horseChargeTimer>0){ctx.save();ctx.rotate(-a);ctx.globalAlpha=.38;ctx.fillStyle='#d9c56f';ctx.beginPath();ctx.ellipse(-18,0,28,12,0,0,Math.PI*2);ctx.fill();ctx.restore()}
 if(campaign.shields){for(let i=0;i<3;i++){const angle=t*1.8+i*Math.PI*2/3,r=62,sx=Math.cos(angle)*r,sy=Math.sin(angle)*r;ctx.save();ctx.rotate(-a);ctx.translate(sx,sy);ctx.fillStyle='rgba(224,209,139,.42)';ctx.strokeStyle='#eadbaf';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,15,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore()}}
 ctx.fillStyle='rgba(20,18,12,.38)';ctx.beginPath();ctx.ellipse(0,13,22,9,0,0,Math.PI*2);ctx.fill();
 // crisp helm, bright mail, red cross tabard
 px(-14,-5,28,23,'#343b38');px(-11,12,9,17,'#686d61');px(3,12,9,17,'#686d61');px(-16,-17,32,31,'#aeb2a6');px(-12,-22,24,38,'#f0e7c5');px(-9,-19,18,31,'#9e382d');px(-4,-18,8,31,'#e8d99d');px(-2,-14,4,23,'#f2ecd1');
 px(-18,-13,36,8,'#4f5c57');px(-14,-25,28,13,'#cfd1bd');px(-6,-33,12,13,'#6f7d76');px(-5,-31,10,5,'#e6cda0');px(-16,-21,7,13,'#9ba69d');px(9,-21,7,13,'#9ba69d');
 px(-24,-13,11,27,'#2f2a21');px(-23,-10,9,19,'#d0b76f');px(-19,-17,5,29,'#4d3425');ctx.fillStyle='#f1d98a';ctx.fillRect(-21,-5,5,14);ctx.fillStyle='#3b3023';ctx.fillRect(-20,-2,3,6);
 ctx.fillStyle='#fff7cf';ctx.beginPath();ctx.moveTo(12,-7);ctx.lineTo(12+state.blade,-2);ctx.lineTo(12+state.blade,2);ctx.lineTo(12,7);ctx.fill();ctx.strokeStyle='#8f9c98';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(14,-4);ctx.lineTo(12+state.blade,-1);ctx.stroke();px(12+state.blade,-2,5,4,'#c7ac69');
 px(-2,-42,4,25,'#4c3925');px(2,-42,22,9,'#a23b30');px(18,-39,7,5,'#e1ca85');ctx.restore();
 if(knight.inv>0&&Math.floor(knight.inv*10)%2)ctx.globalAlpha=.65;ctx.globalAlpha=1}
function drawEnemy(e){ctx.save();ctx.translate(e.x,e.y);ctx.rotate(e.a+Math.PI/2);
 ctx.fillStyle='rgba(18,17,12,.38)';ctx.beginPath();ctx.ellipse(0,10,17,7,0,0,7);ctx.fill();
 const k=e.kind;
 if(k==='spear'||k==='fork'||k==='archer'||k==='crossbow'||k==='banner'||k==='knight'||k==='armored'||e.boss){
  const armored=k==='armored'||k==='knight'||k==='captain'||k==='general';
  const ranged=k==='archer'||k==='crossbow';
  px(-11,-11,22,24,armored?'#7d8580':'#5d6758');px(-8,-19,16,11,e.boss?'#e4d09b':'#c39e78');px(-9,-23,18,6,armored?'#5f6d69':'#806c48');
  px(-13,-5,6,19,armored?'#b0b5a8':'#6d704a');px(7,-5,6,19,armored?'#b0b5a8':'#6d704a');px(-12,-2,24,6,k==='crossbow'?'#4f5f6b':k==='banner'?'#a9a14d':'#8d342b');
  if(ranged){px(13,-18,3,38,'#684b31');px(16,-21,3,22,'#d2c58f');ctx.strokeStyle='#c7b978';ctx.lineWidth=2;ctx.beginPath();ctx.arc(21,-10,13,.7,5.4);ctx.stroke();}
  else if(k==='banner'){px(13,-42,4,55,'#503b28');px(16,-40,24,18,'#8f3028');px(35,-36,6,5,'#dabd70')}
  else if(k==='fork'||k==='spear'){px(12,-20,3,43,'#75613e');px(9,-35,8,13,k==='fork'?'#bfb27c':'#d1c78e');if(k==='fork'){px(7,-38,4,18,'#d6cda0');px(15,-38,4,18,'#d6cda0')}}
  else if(k==='knight'||k==='captain'||k==='general'){px(-15,-14,30,12,'#adb4ac');px(-5,-33,10,13,'#64716c');px(-7,-31,14,5,'#c5cdbf');px(-20,-8,7,18,'#5f685f');px(13,-8,7,18,'#5f685f')}
 }
 if(e.boss){const c=e.general?'#718289':e.captain?'#8a3a31':'#bda55e';px(-20,-17,40,34,c);px(-16,-24,32,13,'#ccd1c1');px(-8,-31,16,11,'#5d6c68');px(-6,-29,12,4,'#e8d99d');px(-25,-10,9,26,'#8d9a91');px(16,-10,9,26,'#8d9a91')}
 if(e.hit>0){px(-13,-24,26,48,'#f1dfb0')}
 if(e.telegraph>0&&(e.kind==='spear'||e.kind==='archer'||e.kind==='crossbow')){const duration=e.kind==='crossbow'?1.05:e.kind==='spear'?0.62:.45,remaining=clamp(e.telegraph/duration,0,1);ctx.save();ctx.rotate(-e.a-Math.PI/2);ctx.strokeStyle=e.kind==='crossbow'?'#e44b35':'#f2bd67';ctx.lineWidth=3;ctx.setLineDash([6,5]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(Math.cos(e.aimA||0)*remaining*(e.kind==='spear'?90:260),Math.sin(e.aimA||0)*remaining*(e.kind==='spear'?90:260));ctx.stroke();ctx.restore()}
 ctx.restore()
}
function drawBossHealth(e){
 if(!e.boss)return;
 const width=72,name=e.general?'General Marek the Iron':'Captain';ctx.fillStyle='rgba(25,20,16,.9)';ctx.fillRect(e.x-width/2,e.y-50,width,6);ctx.fillStyle=e.general?'#aa6478':'#c44c37';ctx.fillRect(e.x-width/2,e.y-50,width*clamp(e.hp/e.maxHp,0,1),6);ctx.fillStyle='#f1d8a1';ctx.font='bold 11px Georgia';ctx.textAlign='center';ctx.fillText(name,e.x,e.y-56);
}
function drawBossTelegraph(e){
 if(!e.boss||!(e.sigTimer>0)||!e.attackShape)return;
 const ox=e.sigOriginX,oy=e.sigOriginY,a=e.sigAimA;ctx.save();ctx.globalAlpha=.38;ctx.strokeStyle='#e34b32';ctx.fillStyle='rgba(227,75,50,.12)';ctx.lineWidth=3;ctx.setLineDash([8,6]);ctx.beginPath();
 if(e.attackShape==='field-lane'||e.attackShape==='iron-lane'||e.attackShape==='bailey-barrage'){const len=e.attackShape==='iron-lane'?620:e.attackShape==='bailey-barrage'?680:520,w=e.attackShape==='bailey-barrage'?24:e.attackShape==='iron-lane'?38:32;ctx.moveTo(ox+Math.cos(a+Math.PI/2)*w,oy+Math.sin(a+Math.PI/2)*w);ctx.lineTo(ox+Math.cos(a+Math.PI/2)*w+Math.cos(a)*len,oy+Math.sin(a+Math.PI/2)*w+Math.sin(a)*len);ctx.lineTo(ox-Math.cos(a+Math.PI/2)*w+Math.cos(a)*len,oy-Math.sin(a+Math.PI/2)*w+Math.sin(a)*len);ctx.lineTo(ox-Math.cos(a+Math.PI/2)*w,oy-Math.sin(a+Math.PI/2)*w);ctx.closePath();ctx.fill();ctx.stroke()}
 else {const rings=e.attackShape==='forest-volley'?[130,205,280]:[e.sigRadius];for(const r of rings){ctx.beginPath();ctx.arc(ox,oy,r,0,Math.PI*2);ctx.stroke()}}
 ctx.setLineDash([]);ctx.globalAlpha=1;ctx.fillStyle='#ffb08a';ctx.font='bold 12px Georgia';ctx.textAlign='center';ctx.fillText(e.attackShape.toUpperCase().replaceAll('-',' ')+' · '+e.sigTimer.toFixed(1),ox,oy-90);ctx.restore();
}
function drawProp(p){ctx.save();ctx.translate(p.x,p.y);
 ctx.fillStyle='rgba(18,17,12,.28)';ctx.beginPath();ctx.ellipse(2,14,p.w||34,9,0,0,7);ctx.fill();
 if(p.type==='wagon'){px(-36,-10,72,22,'#604323');px(-32,-14,64,8,'#92703a');px(-34,-19,68,6,'#513620');px(-29,-28,58,10,'#795631');for(let w of [-27,27]){ctx.fillStyle='#30271d';ctx.beginPath();ctx.arc(w,10,12,0,7);ctx.fill();ctx.fillStyle='#c29b54';ctx.beginPath();ctx.arc(w,10,5,0,7);ctx.fill();ctx.fillStyle='#544027';ctx.fillRect(w-1,5,2,10)}px(-38,-3,76,4,'#a27c42')}
 else if(p.type==='fence'||p.type==='wall'||p.type==='gate'){const stone=p.type==='wall'||p.type==='gate';px(-38,-16,76,32,stone?'#777b70':'#806139');if(stone){for(let x=-34;x<36;x+=24){px(x,-12,20,10,(x/24)%2?'#969789':'#85877a');px(x,-2,20,10,'#696c62')}px(-38,-20,76,5,'#a8a792')}else{px(-30,-12,60,8,'#806139');px(-26,8,52,8,'#65492b');px(-23,-20,7,36,'#9b7441');px(16,-20,7,36,'#9b7441');px(-30,-5,60,6,'#5f492b')}}
 else if(p.type==='stone'||p.type==='well'||p.type==='relic'){const relic=p.type==='relic';px(-24,-10,48,20,relic?'#a9b7b2':'#77715f');px(-18,-18,36,32,relic?'#d9c56f':'#9a9275');px(-8,-22,18,38,relic?'#f0df9a':'#85816c');px(-28,-6,10,14,'#686958');px(18,-5,9,13,'#686958');if(p.type==='well'){px(-30,-12,60,5,'#bbb59a');px(-26,-25,7,15,'#6b4a2d');px(19,-25,7,15,'#6b4a2d');ctx.fillStyle='#bd3c32';ctx.fillRect(-26,-31,52,6)}}
 else if(p.type==='tree'){px(-6,-6,12,34,'#553a25');ctx.fillStyle='#31472d';ctx.beginPath();ctx.arc(-10,-24,18,0,7);ctx.arc(10,-20,16,0,7);ctx.fill();ctx.fillStyle='#536d40';ctx.beginPath();ctx.arc(-2,-32,15,0,7);ctx.fill();px(-14,-10,28,5,'#6d8149')}
 else if(p.type==='house'||p.type==='stall'){const house=p.type==='house';px(-38,-20,76,40,house?'#8e7a58':'#6f5838');px(-34,-42,68,24,house?'#8a3d30':'#9e6b3b');px(-38,-20,76,5,'#bfaa72');px(-30,-8,18,28,'#4e3d2b');px(16,-8,14,16,'#c2a76a')}
 else if(p.type==='banner'){px(-2,-42,4,70,'#58422b');px(2,-38,34,22,'#7f2f29');px(30,-34,7,7,'#d4bd79')}
 else{ctx.fillStyle='#544f37';ctx.beginPath();ctx.ellipse(0,0,38,24,0,0,7);ctx.fill();ctx.fillStyle='#5d6239';ctx.beginPath();ctx.ellipse(-5,-2,25,12,.2,0,7);ctx.fill();px(-18,-4,36,5,'#454636')}
 ctx.restore()}
function drawDrop(d){ctx.save();ctx.translate(d.x,d.y);ctx.rotate(t*2);if(d.kind==='gold'){px(-5,-5,10,10,'#d2ad57');px(-2,-7,4,14,'#eed17d')}else{px(-5,-8,10,16,'#7d3b2e');px(-7,-4,14,8,'#a84d3e');px(-2,-11,4,22,'#dfc89a')}ctx.restore()}
function drawSlash(s){ctx.save();ctx.translate(s.x,s.y);ctx.rotate(s.a);ctx.globalAlpha=s.life/.18;ctx.strokeStyle=resolveSynergies().dawnBlade?'#ffd84f':'#eadbaf';ctx.lineWidth=resolveSynergies().dawnBlade?10:7;ctx.beginPath();ctx.arc(0,0,state.range,-swordArc(),swordArc());ctx.stroke();ctx.globalAlpha=1;ctx.restore()}
function drawHUD(){
 ctx.fillStyle='rgba(36,32,24,.94)';ctx.fillRect(0,0,W,72);ctx.fillStyle='#bda966';ctx.fillRect(12,12,516,3);
 ctx.fillStyle='#493e29';ctx.fillRect(12,17,150,28);ctx.fillStyle='#8f3127';ctx.fillRect(12,17,150*(state.hp/state.maxHp),28);ctx.strokeStyle='#c5a86a';ctx.strokeRect(12,17,150,28);ctx.fillStyle='#f1dba7';ctx.font='bold 15px Georgia';ctx.fillText('Health '+Math.ceil(state.hp)+' / '+Math.ceil(state.maxHp),20,38);
 ctx.fillStyle='#3a3325';ctx.fillRect(171,18,210,20);ctx.fillStyle='#a88f4f';ctx.fillRect(171,18,210*(state.xp/state.xpNeed),20);ctx.strokeStyle='#b69a5d';ctx.strokeRect(171,18,210,20);ctx.textAlign='center';ctx.fillStyle='#eedba9';ctx.font='bold 11px Georgia';ctx.fillText('Knight Level '+state.level,276,54);
 ctx.textAlign='right';ctx.fillText('◈ Gold '+state.gold,528,36);ctx.textAlign='left';
 ctx.fillStyle='#514732';ctx.fillRect(390,17,138,23);ctx.fillStyle='#c39c50';ctx.fillRect(390,17,138*(1-Math.max(0,choiceT)/30),23);ctx.strokeStyle='#d1b774';ctx.strokeRect(390,17,138,23);ctx.fillStyle='#f2deb0';ctx.font='bold 11px Georgia';ctx.fillText(choiceT>0?'CHOICE TIMER':'◉ READY',404,33);ctx.textAlign='left';ctx.fillStyle='#dfc98f';ctx.font='bold 10px Georgia';ctx.fillText('Side Objective: '+eventNote,18,67);
 drawMiniCaptain()}
function lvThreshold(){return captainThresholds[campaign.current-1]||captainThresholds[0]}
function drawMiniCaptain(){ctx.fillStyle='rgba(45,40,29,.95)';ctx.fillRect(18,76,118,28);ctx.strokeStyle='#9d8958';ctx.strokeRect(18,76,118,28);px(26,82,11,14,'#6d2d28');ctx.fillStyle='#dfc88e';ctx.font='bold 10px Georgia';ctx.fillText('Captain '+Math.min(campaign.levelKills,lvThreshold())+' / '+lvThreshold(),44,95)}
const U=[
{id:'sword',icon:'⚔',name:'Sharper Sword',effect:'Sword damage +20% (max 5)',apply:s=>{s.baseDamage*=1.20;s.damage=s.baseDamage},max:5},
{id:'speedatk',icon:'⌁',name:'Faster Cut',effect:'Time between cuts -12% (max 4)',apply:s=>s.cooldown*=.88,max:4},
{id:'arc',icon:'◜',name:'Wider Arc',effect:'Sword cutting arc +25% (max 3)',apply:s=>s.arc*=1.25,max:3},
{id:'blade',icon:'┃',name:'Longer Blade',effect:'Sword range +18% (max 3)',apply:s=>{s.range*=1.18;s.blade*=1.18},max:3},
{id:'halberd',icon:'†',name:'Halberd',effect:'Tier 1: unlock and knock enemies back 55 units (T2 +25 damage, T3 every hit knocks 110 units)',apply:s=>{s.halberd=true;secondWeapon=true;secondWeaponName='Halberd'},weapon:true,max:3},
{id:'bow',icon:'➳',name:'Bow',effect:'Tier 1: fires every 1.1 s (T2 double shots, T3 35% damage and faster 0.75 s)',apply:s=>{s.bow=true;secondWeapon=true;secondWeaponName='Bow'},weapon:true,max:3},
{id:'heart',icon:'♥',name:'Iron Heart',effect:'Max Health +25 and instant healing +25 (max 4)',apply:s=>{s.maxHp+=25;s.hp=clamp(s.hp+25,0,s.maxHp)},max:4},
{id:'feet',icon:'»',name:'Swift Feet',effect:'Movement speed +10% (max 3)',apply:s=>s.speed*=1.10,max:3},
{id:'armor',icon:'⬟',name:'Heavy Mail',effect:'Damage taken -12% (max 3)',apply:s=>s.damageTaken=Math.min(.36,s.damageTaken+.12),max:3},
{id:'chapel',icon:'✟',name:'Chapel Blessing',effect:'Every 30 s nearby enemies are pushed back (max 2)',apply:s=>{s.blessing++;s.blessingTimer=30},max:2},
{id:'squire',icon:'♞',name:'Squire',effect:'Loot and experience pickup range +60% (max 2)',apply:s=>s.pickup*=1.60,max:2},
{id:'purse',icon:'◈',name:'Mercenary Purse',effect:'Gold from enemies +25% (max 2)',apply:s=>s.goldBonus+=.25,max:2}
];const counts={};
function openUpgrades(){paused=true;UP.classList.remove('hidden');let pool=U.filter(u=>{counts[u.id]=(counts[u.id]||0);if(u.max===1&&counts[u.id]>=1)return false;return counts[u.id]<u.max});if(selectionCount>=2&&!secondWeapon){pool=pool.filter(u=>u.weapon);if(!pool.length)pool=[U.find(u=>u.id==='halberd')]};if(selectionCount===2&&!secondWeapon)pool=pool.filter(u=>u.id==='halberd'||u.weapon);pool.sort(()=>Math.random()-.5);let choices=pool.slice(0,3);const cards=document.getElementById('cards');cards.innerHTML='';choices.forEach(u=>{let b=document.createElement('button');b.className='card '+(u.weapon?'weapon':'');b.innerHTML=`<div class="card-icon">${u.icon}</div><div><div class="card-name">${u.name}</div><div class="card-effect">${u.effect}</div><div class="card-count">OWNED ${counts[u.id]||0} / ${u.max}</div></div>`;b.onclick=()=>{counts[u.id]=(counts[u.id]||0)+1;u.apply(state);addFeedback('upgrade',knight.x,knight.y-38);addDust(knight.x,knight.y,8);feedSound(u.weapon?520:430,.09,.035,u.weapon?'sine':'triangle');feedVibrate(u.weapon?[20,30,20]:12);if(u.weapon){secondWeapon=true;if(u.id==='halberd')secondWeaponName='Halberd';if(u.id==='bow')secondWeaponName='Bow'}selectionCount++;saveGame();UP.classList.add('hidden');paused=false;choiceT=23+rand(0,7);last=performance.now()};const preview=synergyForUpgrade(u.id);if(preview.length)b.querySelector('.card-effect').textContent+=' · Activates '+preview.map(s=>s.name+': '+s.effect).join(' · ');cards.appendChild(b)})}
function showInfo(title,text){document.getElementById('infoTitle').textContent=title;document.getElementById('infoText').textContent=text;document.getElementById('infoPanel').classList.remove('hidden')}
function updateBestResult(){campaign.bestKills=Math.max(campaign.bestKills,state.kills);campaign.bestTime=campaign.bestTime?Math.min(campaign.bestTime,state.time):state.time}
function syncSettings(){document.getElementById('soundToggle').textContent='Sound: '+(settings.sound?'On':'Off');document.getElementById('musicToggle').textContent='Music: '+(settings.music?'On':'Off');document.getElementById('vibrationToggle').textContent='Vibration: '+(settings.vibration?'On':'Off')}
document.getElementById('play').onclick=()=>showMap();
document.getElementById('again').onclick=()=>repeatLevel();
document.getElementById('summaryMap').onclick=()=>showMap();
document.getElementById('dailyBattle').onclick=()=>showInfo('Daily Battle','Daily battle placeholder. There is no login streak or absence penalty in this build.');
document.getElementById('openSettings').onclick=()=>{syncSettings();showInfo('Settings','Settings are available during battle from the pause menu.')};
document.getElementById('privacyInfo').onclick=()=>showInfo('Privacy & Store Info','Privacy and store information placeholder. This build collects no account or payment details.');
document.getElementById('infoClose').onclick=()=>document.getElementById('infoPanel').classList.add('hidden');
document.getElementById('pauseButton').onclick=()=>{if(!running)return;paused=true;document.getElementById('pauseMenu').classList.remove('hidden');syncSettings()};
document.getElementById('resume').onclick=()=>{document.getElementById('pauseMenu').classList.add('hidden');paused=false;last=performance.now()};
document.getElementById('restartLevel').onclick=()=>{document.getElementById('pauseMenu').classList.add('hidden');startLevel(true)};
document.getElementById('returnMap').onclick=()=>{document.getElementById('pauseMenu').classList.add('hidden');saveGame();showMap()};
document.getElementById('soundToggle').onclick=()=>{settings.sound=!settings.sound;syncSettings();saveGame()};
document.getElementById('musicToggle').onclick=()=>{settings.music=!settings.music;syncSettings();saveGame()};
document.getElementById('vibrationToggle').onclick=()=>{settings.vibration=!settings.vibration;syncSettings();saveGame()};
addEventListener('keydown',e=>{keys[e.code]=true;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault()});addEventListener('keyup',e=>keys[e.code]=false);
canvas.addEventListener('pointerdown',e=>{if(!running||paused)return;let r=canvas.getBoundingRect?canvas.getBoundingRect():canvas.getBoundingClientRect();let x=(e.clientX-r.left)/r.width*W,y=(e.clientY-r.top)/r.height*H;if(y>H*.42){joy.active=true;joy.id=e.pointerId;joy.x=x;joy.y=y;canvas.setPointerCapture(e.pointerId)}});canvas.addEventListener('pointermove',e=>{if(joy.active&&e.pointerId===joy.id){let r=canvas.getBoundingRect?canvas.getBoundingRect():canvas.getBoundingClientRect();let x=(e.clientX-r.left)/r.width*W,y=(e.clientY-r.top)/r.height*H;let dx=x-joy.x,dy=y-joy.y,l=Math.hypot(dx,dy);let max=52;if(l>max){dx=dx/l*max;dy=dy/l*max}joy.dx=dx/max;joy.dy=dy/max}});canvas.addEventListener('pointerup',e=>{if(e.pointerId===joy.id){joy.active=false;joy.dx=0;joy.dy=0}});canvas.addEventListener('pointercancel',()=>{joy.active=false;joy.dx=0;joy.dy=0});
const chargeButton=document.getElementById('chargeButton');
chargeButton.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();if(running&&!paused&&campaign.horseCharge)chargeRequested=true});
function showMap(){
 screen='map';running=false;paused=true;document.getElementById('pauseButton').classList.add('hidden');TITLE.classList.add('hidden');GO.classList.add('hidden');CAMP.classList.add('hidden');UP.classList.add('hidden');MAP.classList.remove('hidden');
 const nodes=document.getElementById('mapNodes');nodes.innerHTML='';
 levels.forEach((lv,i)=>{const level=i+1;const status=level<=campaign.completed?'COMPLETED':level===campaign.unlocked?'CURRENT':level>campaign.unlocked?'LOCKED':'ROAD';const n=document.createElement('button');n.className='level-node'+(level<=campaign.completed?' done':'')+(level===campaign.unlocked?' current':'')+(level>campaign.unlocked?' locked':'');n.style.left=(i%2?'48%':'4%');n.style.top=(i*14+3)+'%';n.disabled=level>campaign.unlocked;n.innerHTML='<strong>'+level+' · '+lv.name+'</strong><span>'+status+' · '+lv.enemy+'</span>';n.onclick=()=>{campaign.current=level;showMapTarget();};nodes.appendChild(n)});
 showMapTarget();
}
function showMapTarget(){const target=levels[campaign.current-1],unlock=nextUnlock();document.getElementById('campaignTarget').textContent='Road to Zitadelle · '+target.target+' · Future campaigns: '+(campaign.campaigns>=2?'Second Campaign unlocked':'Second Campaign locked (250 gold)')+' · Relic goal: '+(campaign.relic?'Pilgrim Shield obtained':'Defeat General Marek the Iron')+' · Next unlock: '+unlock.name+(unlock.need>0?' — missing '+unlock.need+' gold':' — ready');document.getElementById('enterLevel').textContent='ENTER '+target.name.toUpperCase()}
document.getElementById('enterLevel').onclick=()=>startLevel(false);
function startLevel(repeat){
 MAP.classList.add('hidden');CAMP.classList.add('hidden');screen='battle';campaign.repeatGold=repeat;chargeButton.classList.toggle('charge-ready',campaign.horseCharge);
 if(repeat)campaign.levelDeaths++;
 campaign.brokenProps=0;
 spawnClock=0;stageDeaths=0;battleActive=true;enemies=[];drops=[];slashes=[];
 reset();battleActive=true;paused=false;makeProps();spawnFirst();
}
function repeatLevel(){GO.classList.add('hidden');campaign.repeatGold=true;startLevel(true)}
function showCamp(){
 screen='camp';running=false;paused=true;document.getElementById('pauseButton').classList.add('hidden');MAP.classList.add('hidden');GO.classList.add('hidden');UP.classList.add('hidden');CAMP.classList.remove('hidden');
 document.getElementById('campGold').textContent='Gold: '+state.gold+(campaign.repeatGold?' · repeat gold 25%':'');
  document.getElementById('campSynergies').textContent='Active Synergies: '+synergyStatus()+' · Side Objective: '+eventNote;
 const complete=campaign.completed>=5,next=Math.min(campaign.completed+1,5),lv=levels[next-1],unlock=nextUnlock();document.getElementById('campTarget').textContent=(complete?'Zitadelle: campaign complete':nextBattleStatus())+' · Objective: '+lv.target+' · Relic goal: '+(campaign.relic?'Pilgrim Shield obtained':'Defeat General Marek the Iron')+' · Next unlock: '+unlock.name+(unlock.need>0?' · Missing '+unlock.need+' gold':' · '+unlock.cost+' gold ready')+' · Free Reward: '+(campaign.freeUsed?'chosen':'available')+' · Paid supplies available';
 document.getElementById('freeReward').disabled=campaign.freeUsed;document.getElementById('freeReward').textContent=campaign.freeUsed?'Reward Chosen':'Claim Free Reward';
 document.getElementById('nextBattle').textContent=complete?'View Zitadelle Map':('NEXT BATTLE · '+lv.name+' → '+lv.target+' (Captain '+captainThresholds[next-1]+')');
}
document.getElementById('freeReward').onclick=()=>{if(campaign.freeUsed)return;campaign.freeUsed=true;state.hp=clamp(state.hp+30,0,state.maxHp);saveGame();showCamp()};
document.getElementById('campMap').onclick=()=>showMap();
document.querySelectorAll('[data-camp]').forEach(b=>b.onclick=()=>{
 const c=b.dataset.camp;
 const offers={
  sharpen:{name:'Blacksmith',cost:40,effect:'Sword damage +10%'},
  shields:{name:'Flying Shields',cost:120,effect:'Unlock orbiting shields that damage enemies'},
  heal:{name:'Medic',cost:20,effect:'Restore health to maximum'},
  bandage:{name:'Medic',cost:15,effect:'Restore 50 Health'},
  blessing:{name:'Chapel',cost:35,effect:'Add one Chapel blessing'},
  banner:{name:'Order Banner',cost:60,effect:'Enemy gold +25% for this campaign'},
  supply:{name:'Merchant',cost:25,effect:'Pickup range +20%'},
  horse:{name:'Horse Charge',cost:180,effect:'Unlock directional charge (3.5-second cooldown)'}
 };
 const offer=offers[c],before=state.gold,message=document.getElementById('campMessage');
 if(!offer)return;
 if(before<offer.cost){message.textContent='Not enough gold. Gold before: '+before+' · cost: '+offer.cost+' · Gold after: '+before;return}
 if(c==='sharpen'){state.baseDamage*=1.10;state.damage=state.baseDamage}
 if(c==='shields'){campaign.shields=true;campaign.shieldHp=220}
 if(c==='heal')state.hp=state.maxHp;
 if(c==='bandage')state.hp=clamp(state.hp+50,0,state.maxHp);
 if(c==='blessing'){state.blessing++;state.blessingTimer=30}
 if(c==='banner'){state.goldBonus+=.25;campaign.orderBanner=true}
 if(c==='supply')state.pickup*=1.20;
 if(c==='horse')campaign.horseCharge=true
 state.gold-=offer.cost;
 addRewardText('gold',knight.x,knight.y-28,-offer.cost);addFeedback('shine',knight.x,knight.y);addDust(knight.x,knight.y,6);feedSound(610,.065,.025,'triangle');feedVibrate(14);
 saveGame();showCamp();
 message.textContent=offer.name+' · '+offer.effect+' · Gold before: '+before+' · cost: '+offer.cost+' · Gold after: '+state.gold;
});
document.getElementById('nextBattle').onclick=()=>{campaign.freeUsed=false;if(campaign.completed>=5){showMap();return}campaign.current=Math.min(campaign.completed+1,5);saveGame();startLevel(false)};
 document.querySelectorAll('[data-meta]').forEach(b=>b.onclick=()=>{
  const kind=b.dataset.meta,cost=kind==='campaign'?250:80,before=state.gold,msg=document.getElementById('campMessage');
  if(kind==='campaign'&&campaign.campaigns>=2){msg.textContent='Second Campaign already unlocked.';return}
  if(kind==='appearance'&&campaign.appearance){msg.textContent='Knight Appearance already unlocked.';return}
  if(before<cost){msg.textContent='Not enough gold. Gold before: '+before+' · cost: '+cost+' · Gold after: '+before;return}
  state.gold-=cost;if(kind==='campaign'){campaign.campaigns=2;campaign.campaignIndex=2}else campaign.appearance=true;
  saveGame();showCamp();msg.textContent=(kind==='campaign'?'Second Campaign unlocked':'Knight Appearance unlocked')+' · Gold before: '+before+' · cost: '+cost+' · Gold after: '+state.gold;
 });
 document.getElementById('removeAds').onclick=()=>{settings.removeAds=true;saveGame();showInfo('Remove Ads','Remove Ads purchase placeholder. No payment is processed in this build.')};
 document.getElementById('rewardAd').onclick=()=>showInfo('Reward Ad','Rewarded ad placeholder. No ad is shown and no reward is granted in this build.');
function spawnType(type,x,y){
  const m={fork:{hp:22,speed:46},spear:{hp:32,speed:38},archer:{hp:25,speed:34,ranged:true},crossbow:{hp:42,speed:27,ranged:true},armored:{hp:76,speed:25},knight:{hp:78,speed:34},banner:{hp:58,speed:32},captain:{hp:280,speed:29,boss:true,captain:true},general:{hp:500,speed:32,boss:true,general:true}};
  const q=m[type]||m.fork,p=x===undefined||y===undefined?spawnPosition():{x,y};
  enemies.push({x:p.x,y:p.y,type:type==='archer'||type==='crossbow'?'spear':'fork',hp:q.hp,maxHp:q.hp,speed:q.speed,a:0,hit:0,seed:rand(0,6),gold:0,kind:type,boss:q.boss,captain:q.captain,general:q.general,ranged:q.ranged,telegraph:0,attackCd:1.8+rand(0,.8),shootCd:1.4+rand(0,1.2),recover:0,phase:1,phaseSummoned:false,contactCd:0,aimX:p.x,aimY:p.y,aimA:0,attackShape:''});
  return;
}
function pointSegmentDistance(px,py,x1,y1,x2,y2){const dx=x2-x1,dy=y2-y1,l2=dx*dx+dy*dy||1,u=clamp(((px-x1)*dx+(py-y1)*dy)/l2,0,1);return Math.hypot(px-(x1+u*dx),py-(y1+u*dy))}
function startBossSignature(e){
 const signature=e.general?'iron-lane':['field-lane','forest-volley','village-ring','bailey-barrage'][campaign.current-1]||'field-lane';
 e.attackShape=signature;e.sigTimer=e.general?.72:1.15;e.sigOriginX=e.x;e.sigOriginY=e.y;e.sigAimX=knight.x;e.sigAimY=knight.y;e.sigAimA=Math.atan2(knight.y-e.y,knight.x-e.x);e.sigRadius=signature==='village-ring'?Math.min(280,Math.hypot(knight.x-e.x,knight.y-e.y)):260;
}
function bossSignatureHit(e){
 const px=knight.x,py=knight.y,ox=e.sigOriginX,oy=e.sigOriginY,a=e.sigAimA;let hit=false;
 if(e.attackShape==='field-lane'||e.attackShape==='iron-lane'){const len=e.attackShape==='iron-lane'?620:520;hit=pointSegmentDistance(px,py,ox,oy,ox+Math.cos(a)*len,oy+Math.sin(a)*len)<(e.attackShape==='iron-lane'?38:32)}
 else if(e.attackShape==='bailey-barrage'){hit=pointSegmentDistance(px,py,ox,oy,ox+Math.cos(a)*680,oy+Math.sin(a)*680)<24}
 else if(e.attackShape==='forest-volley'){const d=Math.hypot(px-ox,py-oy);hit=[130,205,280].some(r=>Math.abs(d-r)<20)}
 else if(e.attackShape==='village-ring'){const d=Math.hypot(px-ox,py-oy);hit=Math.abs(d-e.sigRadius)<42}
 if(hit&&knight.inv<=0){hurt((e.general?17:12)*enemyDamageBuff(e)*(1-state.damageTaken));knight.inv=.48}
 e.recover=e.general?.95:1.25;e.attackShape='';
}
function updateBossSignature(e,dt){
 if(e.phase===1&&e.general&&e.hp<e.maxHp*.5){e.phase=2;if(!e.phaseSummoned){e.phaseSummoned=true;spawnType('banner',clamp(e.x-52,24,MW-24),clamp(e.y,90,MH-24));spawnType('banner',clamp(e.x+52,24,MW-24),clamp(e.y,90,MH-24));addFeedback('upgrade',e.x,e.y-45);addDust(e.x,e.y,12);feedSound(85,.18,.05,'sawtooth');feedVibrate([35,25,35])}}
 if(e.sigTimer>0){e.sigTimer-=dt;if(e.sigTimer<=0)bossSignatureHit(e);return}
 if(e.recover>0)return;
 e.attackCd-=dt;if(e.attackCd<=0){startBossSignature(e);e.attackCd=e.general?(e.phase===2?2.45:3.2):4.1+rand(0,.35)}
}
function updateCampaignBattle(dt){
 if(!battleActive||!running)return;
 spawnClock-=dt;const lv=levels[campaign.current-1];const threshold=lvThreshold();const progress=Math.min(1,campaign.levelKills/threshold);const targetCount=Math.round(40+(100-40)*progress);
 if(spawnClock<=0){let nonBossCount=0;for(let i=0;i<enemies.length;i++)if(!enemies[i].boss)nonBossCount++;if(nonBossCount<targetCount){spawnClock=campaign.current>=4?.18:.28;
  const roll=Math.random();let kind='fork';
  if(campaign.current===1)kind=roll<.58?'fork':'spear';
  if(campaign.current===2)kind=roll<.45?'spear':roll<.75?'fork':'archer';
  if(campaign.current===3)kind=roll<.5?'fork':roll<.82?'archer':'armored';
  if(campaign.current===4)kind=roll<.42?'crossbow':roll<.78?'armored':'fork';
  if(campaign.current===5)kind=roll<.42?'knight':roll<.68?'banner':roll<.88?'armored':'crossbow';
  spawnType(kind);
 }}
 if(campaign.levelKills>=lvThreshold()&&!bossSpawned){bossSpawned=true;spawnType(campaign.current===5?'general':'captain')}
 for(const e of enemies){
   if(e.boss)updateBossSignature(e,dt)
   if(e.kind==='archer'||e.kind==='crossbow'){e.shootCd-=dt;if(e.shootCd<=0){e.shootCd=e.kind==='crossbow'?2.8+rand(0,.6):1.8+rand(0,.8);e.telegraph=e.kind==='crossbow'?1.05:.45;e.aimA=Math.atan2(knight.y-e.y,knight.x-e.x)}if(e.telegraph>0){e.telegraph-=dt;if(e.telegraph<=0){const a=e.aimA||0,speed=e.kind==='crossbow'?390:300;addProjectile({x:e.x,y:e.y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,life:e.kind==='crossbow'?1.8:2.2,damage:(e.kind==='crossbow'?7:5)*enemyDamageBuff(e),crossbow:e.kind==='crossbow'})}}}
   if(e.kind==='spear'){e.attackCd-=dt;const d=Math.hypot(e.x-knight.x,e.y-knight.y);if(e.attackCd<=0&&d<105){e.attackCd=1.8+rand(0,.5);e.telegraph=.62;e.aimA=Math.atan2(knight.y-e.y,knight.x-e.x)}if(e.telegraph>0){e.telegraph-=dt;if(e.telegraph<=0&&d<112)hurt(4*enemyDamageBuff(e)*(1-state.damageTaken))}}
 }
 creditDeadEnemies();
 const defeated=campaign.pendingBoss;
 if(defeated){running=false;paused=true;battleActive=false;campaign.pendingBoss=null;
   let objectiveMet=true,objectiveReason='Objective completed';
   if(campaign.current===1)objectiveMet=campaign.levelKills>=150;
   if(campaign.current===2)objectiveMet=stageDeaths===0;
   if(campaign.current===3)objectiveMet=campaign.brokenProps>=10;
   if(campaign.current===4)objectiveMet=state.hp>=state.maxHp*.5;
   if(campaign.current===5)objectiveMet=!!defeated.general;
   if(!objectiveMet){objectiveReason='Objective failed — required objective incomplete';updateBestResult();saveGame();showSummary(objectiveReason);return}
   if(defeated.general){campaign.relic=true;campaign.completed=5;campaign.unlocked=5;updateBestResult();saveGame();showSummary('General Marek the Iron defeated — Pilgrim Shield obtained')}
   else{campaign.completed=Math.max(campaign.completed,campaign.current);campaign.unlocked=Math.min(5,campaign.completed+1);state.hp=clamp(state.hp,0,state.maxHp);saveGame();showCamp()}
 }
}
window.__stage51={state,campaign,get enemies(){return enemies},get drops(){return drops},get battlefieldEvents(){return battlefieldEvents},get eliteSpawnClock(){return eliteSpawnClock},get eliteSpawnCount(){return eliteSpawnCount},get eventClock(){return eventClock},get eventCount(){return eventCount},get eventNote(){return eventNote},get eventUpgradeChoice(){return eventUpgradeChoice},spawnElite,spawnBattlefieldEvent,collectBattlefieldEvents,get knight(){return knight},get joy(){return joy},counts,levels,captainThresholds,update,updateCampaignBattle,spawnFirst,slash,openUpgrades,reset,startLevel,showCamp,saveGame,loadGame,get running(){return running},get paused(){return paused},get screen(){return screen},get bossSpawned(){return bossSpawned},get choiceT(){return choiceT},get secondWeapon(){return secondWeapon},get deaths(){return stageDeaths},keys};loadGame();makeProps();draw();