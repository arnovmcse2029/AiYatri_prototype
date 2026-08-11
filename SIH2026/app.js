/* ============ AI YATRI — APP LOGIC ============ */
const STATE = {
  screen: 'home',
  tab: 'itinerary',
  persona: { interests: [], pace: null, group: null, activity: null },
  chat: [], // {role:'assistant'|'user', text}
  chatDone: false,
  trip: { destKey: null, fromCity: 'Delhi', budget: 25000, days: 3, travelers: 2, startDate: '' },
  itineraryDays: null, // generated
  itineraryMode: null, // 'ai' | 'fallback'
  transportSelected: null,
  staySelected: null,
  offline: { downloaded: false, progress: 0, simulating: false, downloadingKey: null },
  aiAvailable: true,
  introSeen: false,
};

const INTEREST_OPTIONS = [
  {key:'adventure', label:'Adventure & hiking', emoji:'\ud83e\udd7e'},
  {key:'heritage', label:'Culture & heritage', emoji:'\ud83c\udfdb\ufe0f'},
  {key:'food', label:'Food', emoji:'\ud83c\udf5b'},
  {key:'wildlife', label:'Wildlife', emoji:'\ud83d\udc06'},
  {key:'spiritual', label:'Spiritual', emoji:'\ud83d\udd4f'},
  {key:'nightlife', label:'Nightlife', emoji:'\ud83c\udf19'},
  {key:'relaxation', label:'Relaxation', emoji:'\ud83c\udf3f'},
];

function $(sel, root=document){ return root.querySelector(sel); }
function $all(sel, root=document){ return [...root.querySelectorAll(sel)]; }
function el(html){ const t=document.createElement('template'); t.innerHTML=html.trim(); return t.content.firstElementChild; }
function fmtINR(n){ return '\u20b9' + Math.round(n).toLocaleString('en-IN'); }
function escapeHtml(s){ return (s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* ---------------- NAVIGATION ---------------- */
function goScreen(name, tab){
  STATE.screen = name;
  if (tab) STATE.tab = tab;
  render();
  const main = document.getElementById('main-scroll');
  if (main) main.scrollTop = 0;
}
function goTab(tab){ STATE.tab = tab; render(); }

/* ---------------- PERSONA / CHAT (AI + fallback) ---------------- */
const SCRIPTED_STEPS = [
  { field:'interests', prompt:"Namaste! I'm your AI Yatri planner. First \u2014 what draws you on a trip? Pick everything that fits.", multi:true, options: INTEREST_OPTIONS.map(o=>o.label) },
  { field:'pace', prompt:"Got it. Do you like a fast-paced trip that packs in a lot, or a relaxed one with room to breathe?", multi:false, options:['Fast-paced \u2014 pack it in','Relaxed \u2014 leave room to breathe'] },
  { field:'group', prompt:"Who's travelling with you?", multi:false, options:['Solo','Couple','Family','Friends'] },
  { field:'activity', prompt:"Last one \u2014 how comfortable are you with physical activity like hiking or long treks?", multi:false, options:['Low \u2014 prefer easy walking','Moderate \u2014 a few hours is fine','High \u2014 bring on the trek'] },
];

function personaComplete(){
  const p = STATE.persona;
  return p.interests.length>0 && p.pace && p.group && p.activity;
}

function initChatIfNeeded(){
  if (STATE.chat.length===0){
    STATE.chat.push({role:'assistant', text: SCRIPTED_STEPS[0].prompt, options: SCRIPTED_STEPS[0].options, multi:true, field:'interests'});
  }
}

function currentScriptedStep(){
  const p = STATE.persona;
  if (p.interests.length===0) return SCRIPTED_STEPS[0];
  if (!p.pace) return SCRIPTED_STEPS[1];
  if (!p.group) return SCRIPTED_STEPS[2];
  if (!p.activity) return SCRIPTED_STEPS[3];
  return null;
}

async function submitChatChoice(values){
  const step = currentScriptedStep();
  if (!step) return;
  // record the user's message
  STATE.chat.push({role:'user', text: values.join(', ')});
  applyPersonaField(step.field, values);

  const next = currentScriptedStep();
  if (next){
    STATE.chat.push({role:'assistant', text: next.prompt, options: next.options, multi: next.multi, field: next.field});
  } else {
    STATE.chatDone = true;
    STATE.chat.push({role:'assistant', text: buildPersonaSummaryLine() + " I've saved that to your traveller profile \u2014 head to Home to pick a destination, or tell me more any time and I'll refine it."});
  }
  render();
  await tryAIEnrich();
}

function applyPersonaField(field, values){
  const p = STATE.persona;
  if (field==='interests'){
    p.interests = values.map(v => (INTEREST_OPTIONS.find(o=>o.label===v)||{key:v.toLowerCase()}).key);
  } else if (field==='pace'){
    p.pace = values[0].startsWith('Fast') ? 'fast' : 'relaxed';
  } else if (field==='group'){
    p.group = values[0].toLowerCase();
  } else if (field==='activity'){
    p.activity = values[0].startsWith('Low') ? 'low' : values[0].startsWith('Moderate') ? 'moderate' : 'high';
  }
}

function buildPersonaSummaryLine(){
  const p = STATE.persona;
  const interestLabels = p.interests.map(k => (INTEREST_OPTIONS.find(o=>o.key===k)||{label:k}).label).join(', ');
  return `Nice \u2014 so you're after ${interestLabels.toLowerCase()}, at a ${p.pace} pace, travelling as ${p.group}, with ${p.activity} activity comfort.`;
}

// Free-text chat input -> try real Claude API; merge any persona fields it extracts; else nudge back to chips.
async function submitFreeText(text){
  STATE.chat.push({role:'user', text});
  render();
  const reply = await tryAIFreeText(text);
  if (reply){
    STATE.chat.push({role:'assistant', text: reply});
  } else {
    const step = currentScriptedStep();
    if (step){
      STATE.chat.push({role:'assistant', text: "Thanks! Tap an option below so I capture that clearly in your profile.", options: step.options, multi: step.multi, field: step.field});
    } else {
      STATE.chat.push({role:'assistant', text: "Got it \u2014 noted. You can always adjust your traveller profile from the Profile tab."});
    }
  }
  render();
}

async function tryAIFreeText(userText){
  if (!STATE.aiAvailable) return null;
  try {
    const system = `You are the onboarding assistant inside "AI Yatri", an India domestic-travel planning app. The traveller profile so far: ${JSON.stringify(STATE.persona)}. Reply ONLY with strict JSON, no markdown fences, matching exactly: {"reply": "<one short warm sentence, max 30 words>", "interests_add": [<zero or more of: adventure, heritage, food, wildlife, spiritual, nightlife, relaxation>], "pace": "<fast|relaxed|null>", "group": "<solo|couple|family|friends|null>", "activity": "<low|moderate|high|null>"}. Only set fields you can confidently infer from the user's message; otherwise use null / empty array. Never include anything outside the JSON object.`;
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ model:'claude-sonnet-4-6', max_tokens:300, system, messages:[{role:'user', content:userText}] })
    });
    if (!res.ok) throw new Error('bad status');
    const data = await res.json();
    const textBlock = (data.content||[]).find(b=>b.type==='text');
    if (!textBlock) throw new Error('no text');
    const clean = textBlock.text.replace(/```json|```/g,'').trim();
    const parsed = JSON.parse(clean);
    const p = STATE.persona;
    if (Array.isArray(parsed.interests_add)){
      parsed.interests_add.forEach(k=>{ if(k && !p.interests.includes(k)) p.interests.push(k); });
    }
    if (parsed.pace && ['fast','relaxed'].includes(parsed.pace)) p.pace = parsed.pace;
    if (parsed.group && ['solo','couple','family','friends'].includes(parsed.group)) p.group = parsed.group;
    if (parsed.activity && ['low','moderate','high'].includes(parsed.activity)) p.activity = parsed.activity;
    return parsed.reply || null;
  } catch(e){
    STATE.aiAvailable = STATE.aiAvailable; // keep trying next time; per-call failure only
    return null;
  }
}

async function tryAIEnrich(){ /* placeholder hook for future proactive enrichment */ }

/* ---------------- ITINERARY GENERATION ---------------- */
async function generateItinerary(){
  const dest = DESTINATIONS[STATE.trip.destKey];
  if (!dest) return;
  STATE.itineraryDays = null;
  render();
  let days = null;
  if (STATE.aiAvailable){
    days = await tryAIItinerary(dest);
  }
  if (!days){
    days = fallbackItinerary(dest);
    STATE.itineraryMode = 'fallback';
  } else {
    STATE.itineraryMode = 'ai';
  }
  STATE.itineraryDays = days;
  render();
}

function fallbackItinerary(dest){
  const p = STATE.persona;
  const interests = p.interests.length ? p.interests : ['heritage','nature','food'];
  const scored = dest.spots.map(s => ({...s, score: s.tags.filter(t=>interests.includes(t)).length}));
  scored.sort((a,b)=> b.score - a.score);
  const perDay = p.pace==='fast' ? 3 : 2;
  const totalDays = STATE.trip.days;
  const days = [];
  let idx = 0;
  for (let d=1; d<=totalDays; d++){
    const items = [];
    for (let i=0;i<perDay && idx<scored.length;i++){ items.push(scored[idx]); idx++; }
    if (items.length===0){ // wrap around if ran out
      for (let i=0;i<perDay;i++){ items.push(scored[i % scored.length]); }
    }
    days.push({ day:d, label: d===1 ? `Day 1 \u2014 Arrival & first taste of ${dest.name}` : (d===totalDays ? `Day ${d} \u2014 Last looks & departure` : `Day ${d} \u2014 Deeper into ${dest.name}`), items });
  }
  return days;
}

async function tryAIItinerary(dest){
  try {
    const system = `You are the itinerary engine inside "AI Yatri", an India domestic-travel app. You must build a day-by-day plan using ONLY places from the provided candidate list (do not invent new places). Traveller profile: ${JSON.stringify(STATE.persona)}. Trip: ${STATE.trip.days} days, starting from ${STATE.trip.fromCity}, budget \u20b9${STATE.trip.budget}, ${STATE.trip.travelers} traveller(s). Candidate places (JSON): ${JSON.stringify(dest.spots.map(s=>({id:s.id,name:s.name,tags:s.tags,desc:s.desc,bestTime:s.bestTime,reason:s.reason,duration:s.duration,fee:s.fee})))}. Prioritize places matching the traveller's interests; respect pace (fast-paced = more items/day, relaxed = fewer). Reply ONLY with strict JSON, no markdown fences: {"days":[{"day":1,"label":"short day title","items":["<place id>", "..."]}]}. Use each place id at most once across the whole trip. Include ${STATE.persona.pace==='fast'?'3':'2'} to ${STATE.persona.pace==='fast'?'4':'3'} items per day where possible.`;
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ model:'claude-sonnet-4-6', max_tokens:1200, system, messages:[{role:'user', content:'Generate the itinerary now.'}] })
    });
    if (!res.ok) throw new Error('bad status');
    const data = await res.json();
    const textBlock = (data.content||[]).find(b=>b.type==='text');
    if (!textBlock) throw new Error('no text');
    const clean = textBlock.text.replace(/```json|```/g,'').trim();
    const parsed = JSON.parse(clean);
    if (!parsed.days || !Array.isArray(parsed.days)) throw new Error('bad shape');
    const byId = {}; dest.spots.forEach(s=>byId[s.id]=s);
    const days = parsed.days.map(d => ({
      day: d.day, label: d.label || `Day ${d.day}`,
      items: (d.items||[]).map(id=>byId[id]).filter(Boolean)
    })).filter(d=>d.items.length>0);
    if (days.length===0) throw new Error('empty');
    return days;
  } catch(e){
    return null;
  }
}

/* ---------------- BUDGET HELPERS ---------------- */
function transportCost(){
  if (!STATE.transportSelected) return 0;
  return STATE.transportSelected.price * STATE.trip.travelers;
}
function stayCost(nights){
  if (!STATE.staySelected) return 0;
  return STATE.staySelected.price * (nights||STATE.trip.days);
}
function remainingBudget(){
  return STATE.trip.budget - transportCost();
}

/* ---------------- OFFLINE PACK SIMULATION ---------------- */
function startOfflineDownload(){
  if (!STATE.trip.destKey) return;
  STATE.offline.downloadingKey = STATE.trip.destKey;
  STATE.offline.progress = 0;
  STATE.offline.downloaded = false;
  render();
  const timer = setInterval(()=>{
    STATE.offline.progress += 14 + Math.random()*10;
    if (STATE.offline.progress >= 100){
      STATE.offline.progress = 100;
      STATE.offline.downloaded = true;
      STATE.offline.downloadingKey = null;
      clearInterval(timer);
    }
    render();
  }, 260);
}
