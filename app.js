// Shkurtesë për të gjetur elemente HTML sipas selector-it CSS.
const $ = selector => document.querySelector(selector);
let currentUser = null;
let tasks = [];
let weekOffset = 0;
let focusMode = 'focus';
let focusRemaining = 25 * 60;
let focusTimer = null;
let focusSessions = Number(localStorage.getItem('ditari_focus_sessions') || 0);
let recommendedTaskId = '';
const taskForm = $('#task-form');
const taskList = $('#task-list');

// Dërgon kërkesa te serveri dhe kthen JSON-in; trajton edhe gabimet e sesionit.
async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    credentials: 'same-origin'
  });
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Serveri i aplikacionit nuk po përgjigjet. Ndale Live Server-in, hape folderin e projektit dhe nise me npm start. Pastaj hape http://localhost:3000.');
  }
  const result = response.status === 204 ? {} : await response.json();
  if (!response.ok) {
    if (response.status === 401) window.location.replace('auth.html');
    throw new Error(result.error || 'Kërkesa nuk u krye. Provo përsëri.');
  }
  return result;
}
function showMessage(message = '') {
  const banner = $('#app-message');
  banner.textContent = message;
  banner.hidden = !message;
}
function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
// Filtron, rendit dhe paraqet detyrat; përditëson statistikat dhe panelet.
function renderTasks() {
  const query = $('#search-input').value.trim().toLocaleLowerCase('sq');
  const status = $('#filter-status').value;
  const category = $('#filter-category').value;
  const sort = $('#sort-by').value;
  const priorityRank = { high: 0, medium: 1, low: 2 };
  const today = new Date().toISOString().slice(0, 10);
  const visible = tasks.filter(task => {
    const matches = `${task.title} ${task.desc} ${task.category}`.toLocaleLowerCase('sq').includes(query);
    const statusMatch = status === 'all' || (status === 'active' && !task.completed) || (status === 'completed' && task.completed) || (status === 'overdue' && !task.completed && task.dueDate < today);
    return matches && statusMatch && (category === 'all' || task.category === category);
  }).sort((a, b) => sort === 'priority'
    ? priorityRank[a.priority] - priorityRank[b.priority] || a.dueDate.localeCompare(b.dueDate)
    : sort === 'created' ? b.createdAt.localeCompare(a.createdAt) : a.dueDate.localeCompare(b.dueDate));

  const completed = tasks.filter(task => task.completed).length;
  const overdueCount = tasks.filter(task => !task.completed && task.dueDate < today).length;
  $('#stat-active').textContent = tasks.length - completed;
  $('#stat-overdue').textContent = overdueCount;
  $('#stat-completed').textContent = completed;
  renderMotivation();
  const percent = tasks.length ? Math.round(completed / tasks.length * 100) : 0;
  $('#progress-text').textContent = `${completed} / ${tasks.length} të përfunduara (${percent}%)`;
  $('#progress-fill').style.width = `${percent}%`;
  $('#task-count').textContent = `${tasks.length} ${tasks.length === 1 ? 'detyrë' : 'detyra'}`;
  $('#empty-state').hidden = visible.length > 0;
  $('#empty-state').querySelector('strong').textContent = tasks.length ? 'Nuk u gjet asnjë detyrë' : 'Lista jote është bosh';
  $('#empty-state').querySelector('span').textContent = tasks.length ? 'Provo një kërkim ose filtër tjetër.' : 'Shto detyrën e parë dhe nis ditën me qartësi.';

  taskList.innerHTML = visible.map(task => {
    const overdue = !task.completed && task.dueDate < new Date().toISOString().slice(0, 10);
    const dateLabel = new Date(`${task.dueDate}T12:00:00`).toLocaleDateString('sq-AL', { day: 'numeric', month: 'short', year: 'numeric' });
    const priorityLabel = { high: 'I lartë', medium: 'Mesatar', low: 'I ulët' }[task.priority] || 'Mesatar';
    return `<article class="task-item${task.completed ? ' completed' : ''}${overdue ? ' overdue' : ''}${task.id===recommendedTaskId?' recommended':''}" data-id="${escapeHtml(task.id)}">
      <label class="task-check"><input type="checkbox" data-action="toggle" aria-label="Shëno ${escapeHtml(task.title)} si të përfunduar" ${task.completed ? 'checked' : ''}><span class="checkmark"></span></label>
      <div class="task-content"><h3 class="task-title">${escapeHtml(task.title)}</h3>
        ${task.desc ? `<p class="task-desc">${escapeHtml(task.desc)}</p>` : ''}
        <div class="task-meta"><span class="meta-date${overdue ? ' is-overdue' : ''}">${overdue ? 'Afati kaloi · ' : 'Afati · '}${dateLabel} · ${escapeHtml(task.dueTime || '09:00')}</span><span>${escapeHtml(task.category)}</span><span class="badge prio-${escapeHtml(task.priority)}">${priorityLabel}</span>${task.dependsOn ? `<span class="dependency-note">Pas: ${escapeHtml(tasks.find(item => item.id === task.dependsOn)?.title || 'detyrës tjetër')}</span>` : ''}</div>
      </div>
      <div class="task-actions"><button class="icon-btn" data-action="edit" aria-label="Ndrysho detyrën" title="Ndrysho">✎</button><button class="icon-btn delete-btn" data-action="delete" aria-label="Fshi detyrën" title="Fshi">×</button></div>
    </article>`;
  }).join('');
  renderPlanner();
}
// Përditëson ekranin, numëruesin dhe unazën vizuale të Pomodoro-s.
function paintFocus() {
  const minutes=String(Math.floor(focusRemaining/60)).padStart(2,'0');
  const seconds=String(focusRemaining%60).padStart(2,'0');
  $('#focus-time').textContent=`${minutes}:${seconds}`;
  $('#focus-mode').textContent=focusMode==='focus'?'FOKUS':'PUSHIM';
  $('#focus-title').textContent=focusMode==='focus'?'Një hap, gjithë vëmendja.':'Pushim i vogël, energji e re.';
  $('#focus-subtitle').textContent=focusMode==='focus'?'Largo shpërqendrimet dhe përqendrohu te detyra e radhës.':'Merr frymë, shtrihu pak dhe përgatitu për raundin tjetër.';
  $('#focus-status').textContent=focusTimer?'Seanca është duke punuar':'Gati kur të jesh';
  $('#focus-start').textContent=focusTimer?'Pauzo':'Vazhdo';
  $('#focus-sessions').textContent=focusSessions;
  $('#focus-ring').style.strokeDashoffset=490.1*(1-focusRemaining/(focusMode==='focus'?1500:300));
  document.title=`${minutes}:${seconds} · Ditari`;
}
// Nis ose pauzon kohëmatësin; fokusi 25 minuta pasohet nga pushimi 5 minuta.
function startFocus(){
  if(focusTimer){clearInterval(focusTimer);focusTimer=null;paintFocus();return;}
  focusTimer=setInterval(()=>{
    focusRemaining--;
    if(focusRemaining<=0){clearInterval(focusTimer);focusTimer=null;if(focusMode==='focus'){focusSessions++;localStorage.setItem('ditari_focus_sessions',focusSessions);focusMode='break';focusRemaining=300;}else{focusMode='focus';focusRemaining=1500;}paintFocus();}
    else paintFocus();
  },1000);paintFocus();
}
// Ndalon intervalin dhe rikthen seancën në gjendjen fillestare 25:00.
function resetFocus(){clearInterval(focusTimer);focusTimer=null;focusMode='focus';focusRemaining=1500;paintFocus();}
// Llogarit sfidën javore, ditët aktive dhe zinxhirin e përfundimeve.
function renderMotivation() {
  const now=new Date(); now.setHours(0,0,0,0);
  const monday=new Date(now); monday.setDate(now.getDate()-((now.getDay()+6)%7));
  const nextMonday=new Date(monday); nextMonday.setDate(monday.getDate()+7);
  const dayKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const weekStart=dayKey(monday),weekEnd=dayKey(nextMonday);
  const completedTasks=tasks.filter(task=>task.completed);
  const completedDays=completedTasks.map(task=>dayKey(new Date(task.completedAt||task.createdAt||Date.now())));
  // Count completed tasks without a timestamp too, for items completed by older app versions.
  const weekly=completedTasks.filter(task=>!task.completedAt||(()=>{const day=dayKey(new Date(task.completedAt));return day>=weekStart&&day<weekEnd;})()).length;
  const goal=5,percent=Math.min(100,Math.round(weekly/goal*100));
  $('#challenge-fill').style.width=`${percent}%`; $('#challenge-count').textContent=`${Math.min(weekly,goal)} nga ${goal} detyra`; $('#challenge-percent').textContent=`${percent}%`;
  const doneDays=new Set(completedDays);
  let streak=0; const cursor=new Date(now);
  if(!doneDays.has(dayKey(cursor)))cursor.setDate(cursor.getDate()-1);
  while(doneDays.has(dayKey(cursor))&&streak<365){streak++;cursor.setDate(cursor.getDate()-1);}
  $('#streak-count').textContent=streak;
  const labels=['H','M','M','E','P','S','D'];
  $('#streak-days').innerHTML=labels.map((label,index)=>{const day=new Date(monday);day.setDate(monday.getDate()+index);return `<span class="${doneDays.has(dayKey(day))?'active':''}">${label}</span>`;}).join('');
}
// Ndërton kalendarin javor, tri afatet e ardhshme dhe grafikun e ngarkesës.
function renderPlanner() {
  const today = new Date(); today.setHours(0,0,0,0);
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7) + weekOffset * 7);
  const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);
  $('#week-label').textContent = `${monday.toLocaleDateString('sq-AL',{day:'numeric',month:'short'})} – ${sunday.toLocaleDateString('sq-AL',{day:'numeric',month:'long',year:'numeric'})}`;
  const weekDays = ['Hën','Mar','Mër','Enj','Pre','Sht','Die'];
  $('#week-grid').innerHTML = weekDays.map((name,index) => {
    const date = new Date(monday); date.setDate(monday.getDate()+index);
    const iso = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
    const events = tasks.filter(task=>task.dueDate===iso).sort((a,b)=>(a.dueTime||'09:00').localeCompare(b.dueTime||'09:00'));
    return `<div class="week-day${date.getTime()===today.getTime()?' is-today':''}" data-date="${iso}"><span class="day-name">${name}</span><span class="day-number">${date.getDate()}</span><div class="day-events">${events.slice(0,3).map(task=>`<div class="day-event cat-${task.category==='Shkollë'?'school':task.category==='Personale'?'personal':'work'}${task.priority==='high'?' high':''}" title="${escapeHtml(task.title)}">${escapeHtml(task.dueTime||'09:00')} · ${escapeHtml(task.title)}</div>`).join('')}${events.length>3?`<small>+${events.length-3} tjera</small>`:''}</div></div>`;
  }).join('');
  const now=new Date();
  const todayIso=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  const nowTime=`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
  const upcoming=tasks.filter(task=>!task.completed&&(task.dueDate>todayIso||(task.dueDate===todayIso&&(task.dueTime||'09:00')>=nowTime))).sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||(a.dueTime||'09:00').localeCompare(b.dueTime||'09:00')).slice(0,3);
  $('#upcoming-list').innerHTML=upcoming.length?upcoming.map(task=>`<div class="upcoming-event"><div class="upcoming-date">${new Date(`${task.dueDate}T12:00:00`).toLocaleDateString('sq-AL',{day:'2-digit',month:'short'})}<br>${escapeHtml(task.dueTime||'09:00')}</div><div class="upcoming-details"><strong>${escapeHtml(task.title)}</strong><span>${escapeHtml(task.category)} · ${task.priority==='high'?'Prioritet i lartë':'Afati i detyrës'}</span></div></div>`).join(''):'<div class="empty-upcoming">S’ka afate aktive. Shijo pak qetësi 🌿</div>';
  $('#week-total').textContent=`${tasks.filter(task=>task.dueDate>=isoDate(monday)&&task.dueDate<=isoDate(sunday)).length} detyra`;
  const weekDaysNames=['Hën','Mar','Mër','Enj','Pre','Sht','Die'];
  const counts=weekDaysNames.map((_,index)=>{const d=new Date(monday);d.setDate(monday.getDate()+index);const key=isoDate(d);const dayTasks=tasks.filter(task=>task.dueDate===key);return {key,count:dayTasks.length,done:dayTasks.filter(task=>task.completed).length};});
  const max=Math.max(1,...counts.map(day=>day.count));
  $('#week-bars').innerHTML=counts.map((day,index)=>`<div class="week-bar-col" title="${day.done} nga ${day.count} detyra të përfunduara"><div class="week-bar-track"><span class="week-bar-done" style="height:${day.count?Math.max(8,day.done/max*100):0}%"></span><span class="week-bar-active" style="height:${day.count?Math.max(8,(day.count-day.done)/max*100):0}%"></span></div><small>${weekDaysNames[index]}</small><b>${day.count||'·'}</b></div>`).join('');
  refreshDependencies();
}
function isoDate(date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;}
function refreshDependencies(editingId='') {
  const select=$('#task-dependency'); if(!select)return;
  const selected=select.value;
  select.innerHTML='<option value="">Pa varësi</option>'+tasks.filter(task=>task.id!==editingId&&!task.completed).map(task=>`<option value="${escapeHtml(task.id)}">${escapeHtml(task.title)}</option>`).join('');
  if(tasks.some(task=>task.id===selected))select.value=selected;
}
// Merr detyrat e llogarisë nga API-ja dhe rifreskon ndërfaqen.
async function loadTasks() {
  const result = await api('/api/tasks');
  tasks = result.tasks;
  renderTasks();
}

// Formulari krijon detyrë të re ose dërgon ndryshimet e detyrës ekzistuese.
taskForm.addEventListener('submit', async event => {
  event.preventDefault();
  showMessage();
  const editId = $('#edit-id').value;
  const task = {
    title: $('#task-title').value.trim(), desc: $('#task-desc').value.trim(),
    dueDate: $('#task-date').value, dueTime: $('#task-time').value, dependsOn: $('#task-dependency').value || null, category: $('#task-category').value,
    priority: $('#task-priority').value
  };
  if (!task.title || !task.dueDate) return;
  try {
    if (editId) await api(`/api/tasks/${encodeURIComponent(editId)}`, { method: 'PUT', body: JSON.stringify(task) });
    else await api('/api/tasks', { method: 'POST', body: JSON.stringify(task) });
    taskForm.reset();
    $('#edit-id').value = '';
    $('#task-date').value = new Date().toISOString().slice(0, 10);
    $('#task-time').value='09:00'; $('#task-dependency').value='';
    $('#submit-btn').textContent = '+ Shto detyrën';
    $('#cancel-edit').hidden = true;
    await loadTasks();
  } catch (error) { showMessage(error.message); }
});

// Trajton ndryshimin, përfundimin dhe fshirjen nga lista e detyrave.
taskList.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const article = button.closest('[data-id]');
  const task = tasks.find(item => item.id === article.dataset.id);
  if (!task) return;
  showMessage();
  if (button.dataset.action === 'edit') {
    $('#edit-id').value = task.id;
    $('#task-title').value = task.title;
    $('#task-desc').value = task.desc;
    $('#task-date').value = task.dueDate;
    $('#task-time').value = task.dueTime || '09:00'; refreshDependencies(task.id); $('#task-dependency').value=task.dependsOn||'';
    $('#task-category').value = task.category;
    $('#task-priority').value = task.priority;
    $('#submit-btn').textContent = 'Ruaj ndryshimet';
    $('#cancel-edit').hidden = false;
    $('#task-title').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  try {
    if (button.dataset.action === 'toggle') {
      await api(`/api/tasks/${encodeURIComponent(task.id)}`, {
        method: 'PUT', body: JSON.stringify({ completed: button.checked, completedAt: button.checked ? new Date().toISOString() : null })
      });
    } else if (button.dataset.action === 'delete') {
      await api(`/api/tasks/${encodeURIComponent(task.id)}`, { method: 'DELETE' });
    }
    await loadTasks();
  } catch (error) { showMessage(error.message); }
});

$('#cancel-edit').addEventListener('click', () => {
  taskForm.reset();
  $('#edit-id').value = '';
  $('#task-date').value = new Date().toISOString().slice(0, 10);
  $('#submit-btn').textContent = '+ Shto detyrën';
  $('#cancel-edit').hidden = true;
  showMessage();
});
$('#search-input').addEventListener('input', renderTasks);
$('#filter-status').addEventListener('change', renderTasks);
$('#filter-category').addEventListener('change', renderTasks);
$('#sort-by').addEventListener('change', renderTasks);
$('#week-prev').addEventListener('click',()=>{weekOffset--;renderPlanner();});
// Sugjeron një detyrë aktive duke peshuar afatin dhe prioritetin.
$('#choose-task-btn').addEventListener('click',()=>{
  const active=tasks.filter(task=>!task.completed);
  const message=$('#pick-message');
  if(!active.length){message.textContent='Lista është bosh — shto një detyrë të re që ta zgjedh për ty.';message.hidden=false;return;}
  const today=new Date();today.setHours(0,0,0,0);
  const ranked=active.map(task=>{
    const due=new Date(`${task.dueDate}T${task.dueTime||'09:00'}:00`);
    const days=Math.ceil((due-today)/86400000);
    const urgency=days<0?Math.max(-14,days)*-1+8:Math.max(0,14-days);
    const priority={high:30,medium:14,low:0}[task.priority]||0;
    const overdue=days<0?22:0;
    return {task,score:priority+urgency+overdue+Math.random()*5};
  }).sort((a,b)=>b.score-a.score);
  const chosen=ranked[0].task;
  recommendedTaskId=chosen.id;
  $('#filter-status').value='active';$('#filter-category').value='all';$('#search-input').value='';
  message.innerHTML=`Provoje këtë tani: <strong>${escapeHtml(chosen.title)}</strong> · ${escapeHtml(chosen.category)} · afati ${escapeHtml(chosen.dueDate)} në ${escapeHtml(chosen.dueTime||'09:00')}`;
  message.hidden=false;renderTasks();
  requestAnimationFrame(()=>{const card=taskList.querySelector(`[data-id="${CSS.escape(chosen.id)}"]`);card?.scrollIntoView({behavior:'smooth',block:'center'});});
});
$('#week-next').addEventListener('click',()=>{weekOffset++;renderPlanner();});
$('#week-today').addEventListener('click',()=>{weekOffset=0;renderPlanner();});
$('#focus-start').addEventListener('click',startFocus);
$('#focus-reset').addEventListener('click',resetFocus);
$('#week-grid').addEventListener('click',event=>{const day=event.target.closest('[data-date]');if(day){$('#task-date').value=day.dataset.date;$('#task-title').focus();document.querySelector('.task-form').scrollIntoView({behavior:'smooth',block:'center'});}});
$('#logout-btn').addEventListener('click', async () => {
  try { await api('/api/logout', { method: 'POST' }); } finally { window.location.replace('auth.html'); }
});
$('#task-date').value = new Date().toISOString().slice(0, 10);
paintFocus();

(async () => {
  try {
    const result = await api('/api/me');
    currentUser = result.user;
    $('#welcome-user').textContent = `Përshëndetje, ${currentUser.name}`;
    $('#user-avatar').textContent = Array.from(currentUser.name)[0]?.toLocaleUpperCase('sq') || 'P';
    await loadTasks();
  } catch (error) {
    if (error.message !== 'Sesioni skadoi. Kyçu përsëri.') showMessage(error.message);
  }
})();
