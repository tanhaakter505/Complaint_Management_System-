/* ResolveDesk: four role-specific static dashboard experiences.
   Demo only: data is stored in this browser, not in a secure database. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const escapeHTML = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ACCOUNTS = {
    admin: {email:'admin@resolvedesk.com',password:'Admin123',name:'Alex Morgan',role:'admin',label:'Administrator'},
    manager: {email:'manager@resolvedesk.com',password:'Manager123',name:'Jordan Lee',role:'manager',label:'Department Manager'},
    staff: {email:'staff@resolvedesk.com',password:'Staff123',name:'Taylor Reed',role:'staff',label:'Support Staff'},
    user: {email:'user@resolvedesk.com',password:'User123',name:'Demo User',role:'user',label:'User'}
  };
  const SEED = [
    {id:'RD-1024',title:'Internet connectivity issue in Lab 3',category:'Technical',date:'08 Dec 2026',priority:'High',status:'In Progress',owner:'Taylor Reed',submittedBy:'Tanvir Ahmed'},
    {id:'RD-1023',title:'Classroom projector not working',category:'Facilities',date:'06 Dec 2026',priority:'Medium',status:'Resolved',owner:'Taylor Reed',submittedBy:'Sadia Islam'},
    {id:'RD-1022',title:'Library access request',category:'Service',date:'04 Dec 2026',priority:'Low',status:'Pending',owner:'Unassigned',submittedBy:'Fahim Rahman'},
    {id:'RD-1021',title:'Student portal login issue',category:'Technical',date:'03 Dec 2026',priority:'High',status:'In Progress',owner:'Taylor Reed',submittedBy:'Mousumi Akter'},
    {id:'RD-1020',title:'Request for classroom maintenance',category:'Facilities',date:'02 Dec 2026',priority:'Medium',status:'Pending',owner:'Unassigned',submittedBy:'Rafiq Hasan'},
    {id:'RD-1019',title:'Request for additional lab hours',category:'Academic',date:'01 Dec 2026',priority:'Low',status:'Resolved',owner:'Fahim Rahman',submittedBy:'Nabila Akter'}
  ];
  const read = (key, fallback) => { try { const v=JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } };
  const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const getSession = () => { try { return JSON.parse(sessionStorage.getItem('rd_demo_session') || 'null'); } catch { return null; } };
  const getRows = () => [...SEED, ...read('rd_demo_complaints', [])];
  const statusClass = s => s==='Resolved'?'green':s==='In Progress'?'blue':s==='Rejected'?'red':'amber';
  const badge = s => `<span class="rd-badge ${statusClass(s)}">${escapeHTML(s)}</span>`;

  // Existing login page uses these IDs. The same demo accounts continue to work.
  const loginForm = $('#roleLoginForm');
  if (loginForm) loginForm.addEventListener('submit', e => {
    e.preventDefault(); const role=$('#role').value, email=$('#email').value.trim().toLowerCase(), pass=$('#password').value, account=ACCOUNTS[role];
    if (!account || account.email!==email || account.password!==pass) { $('#loginError')?.classList.add('show'); return; }
    sessionStorage.setItem('rd_demo_session', JSON.stringify({...account})); location.href='dashboard.html';
  });
  $('#role')?.addEventListener('change', () => $('#loginError')?.classList.remove('show'));

  // Registration remains a front-end demo and creates a regular user session.
  $('[data-demo-register]')?.addEventListener('submit', e => {
    e.preventDefault(); const f=new FormData(e.currentTarget); const user={name:f.get('name'),email:f.get('email'),role:'user',label:'User'};
    sessionStorage.setItem('rd_demo_session',JSON.stringify(user)); location.href='dashboard.html';
  });

  // Save a newly submitted complaint in this browser only.
  $('[data-complaint-form]')?.addEventListener('submit', e => {
    e.preventDefault(); const f=new FormData(e.currentTarget), rows=read('rd_demo_complaints',[]);
    rows.unshift({id:'RD-'+Date.now().toString().slice(-6),title:f.get('title'),category:f.get('category'),priority:f.get('priority')||'Medium',description:f.get('description'),date:new Date().toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}),status:'Pending',owner:'Unassigned',submittedBy:getSession()?.name||'Demo User'});
    save('rd_demo_complaints',rows); alert('Your demo complaint has been saved in this browser.'); location.href='dashboard.html';
  });

  const root=$('#dashboardRoot'), nav=$('#sideNav');
  if (!root || !nav) return;
  const session=getSession(); if(!session){location.replace('login.html');return;}
  const role=ACCOUNTS[session.role]?session.role:'user';
  const user={...ACCOUNTS[role],...session};
  const photoKey = `rd_profile_photo_${role}`;
  let profilePhoto = localStorage.getItem(photoKey) || '';
  const cropKey = `rd_profile_crop_${role}`;
  let photoCrop = read(cropKey, {x:50,y:50,zoom:100});
  const cropStyle = () => `object-position:${photoCrop.x}% ${photoCrop.y}%;transform:scale(${photoCrop.zoom/100});transform-origin:center`;
  const avatarMarkup = (name, photo, extra='') => photo ? `<img class="rd-avatar-image ${extra}" src="${photo}" alt="Profile photo" style="${cropStyle()}">` : escapeHTML((name||'U').charAt(0).toUpperCase());
  const staff=[{name:'Taylor Reed',dept:'IT Support',assigned:8,active:5,rate:62},{name:'Sadia Islam',dept:'Facilities',assigned:6,active:4,rate:67},{name:'Fahim Rahman',dept:'Service',assigned:4,active:3,rate:75},{name:'Mousumi Akter',dept:'Academic',assigned:3,active:2,rate:66}];
  const configs={
    admin:{badge:'ADMINISTRATOR',title:'Admin Control Center',welcome:`Welcome back, ${user.name}!`,desc:'Manage complaints, people, assignments and overall service performance.',nav:[['▦','Overview','overview'],['▤','All complaints','complaints'],['♟','User management','users'],['▣','Staff assignments','assignments'],['▥','Reports & analytics','reports'],['⚙','System settings','settings'],['♙','My profile','profile']]},
    manager:{badge:'DEPARTMENT MANAGER',title:'Manager Workspace',welcome:`Good to see you, ${user.name}.`,desc:'Review incoming issues, balance team workloads and keep resolutions moving.',nav:[['▦','Overview','overview'],['▤','Review complaints','complaints'],['▣','Staff assignments','assignments'],['▥','Team workload','workload'],['✓','Completed work','completed'],['♙','My profile','profile']]},
    staff:{badge:'SUPPORT STAFF',title:'My Workbench',welcome:`Ready to help, ${user.name}?`,desc:'Work through your assigned requests, update progress and close completed tasks.',nav:[['▦','Overview','overview'],['▤','Assigned complaints','complaints'],['◷','In progress','progress'],['✓','Completed work','completed'],['♙','My profile','profile']]},
    user:{badge:'USER WORKSPACE',title:'My Dashboard',welcome:`Welcome to ResolveDesk, ${user.name}.`,desc:'Submit a concern, follow its progress and keep track of every response.',nav:[['▦','Overview','overview'],['＋','New complaint','new'],['▤','My complaints','complaints'],['⌕','Track a complaint','track'],['♙','My profile','profile']]}
  };
  const config=configs[role];
  $('#sideName').textContent=user.name; $('#sideRole').textContent=user.label; $('#sideAvatar').innerHTML=avatarMarkup(user.name,profilePhoto);
  $('#todayDate').textContent=new Date().toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}); $('#roleBadge').textContent=user.label+' ▾';
  nav.innerHTML=config.nav.map((n,i)=>`<a href="#${n[2]}" data-view="${n[2]}" class="${i===0?'active':''}"><span>${n[0]}</span>${n[1]}</a>`).join('');

  function stats(items){return `<div class="rd-stats">${items.map(x=>`<article class="rd-stat"><span class="rd-stat-icon ${x[3]}">${x[0]}</span><div><strong>${x[1]}</strong><small>${x[2]}</small></div></article>`).join('')}</div>`;}
  function complaintRows(items, withOwner=false){
    return `<tbody>${items.length ? items.map(x=>`<tr><td><strong>${escapeHTML(x.title)}</strong><span class="rd-subtle">#${escapeHTML(x.id)}</span></td><td>${escapeHTML(x.category)}</td>${withOwner?`<td>${escapeHTML(x.submittedBy||'Demo User')}</td><td>${escapeHTML(x.owner||'Unassigned')}</td>`:`<td>${escapeHTML(x.date)}</td>`}<td>${badge(x.priority)}</td><td>${badge(x.status)}</td><td><button type="button" class="rd-btn rd-btn-light" data-action="view" data-id="${escapeHTML(x.id)}">View</button></td></tr>`).join('') : '<tr><td class="rd-empty" colspan="7">No complaints match your filters.</td></tr>'}</tbody>`;
  }
  function table(items, withOwner=false){return `<div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>COMPLAINT</th><th>CATEGORY</th>${withOwner?'<th>SUBMITTED BY</th><th>ASSIGNED TO</th>':'<th>DATE</th>'}<th>PRIORITY</th><th>STATUS</th><th>ACTION</th></tr></thead>${complaintRows(items,withOwner)}</table></div>`;}
  function pageHead(title,desc,action=''){return `<div class="rd-page-head"><div><h2>${title}</h2><p>${desc}</p></div>${action}</div>`;}
  function hero(){return `<section class="rd-hero"><div><span class="rd-eyebrow">${config.badge}</span><h1>${config.welcome}</h1><p>${config.desc}</p></div><div class="rd-hero-mark">✓</div></section>`;}
  function chartCard(){return `<section class="rd-card"><h3>Complaint activity · Last 7 days</h3><div class="rd-chart">${[35,52,45,72,58,83,66,92,74,86,61,78].map((v,i)=>`<div class="rd-bar" style="height:${v}%"><small>${['M','T','W','T','F','S','S','M','T','W','T','F'][i]}</small></div>`).join('')}</div></section>`;}
  function actionsCard(items){return `<section class="rd-card"><h3>Quick actions</h3><div class="rd-actions">${items.map(a=>`<a href="#${a[2]}" class="rd-action" data-view="${a[2]}"><span>${a[0]}</span>${a[1]}</a>`).join('')}</div></section>`;}
  function baseOverview(){const all=getRows();let visible=all;
    if(role==='user')visible=all.filter(x=>x.submittedBy===user.name || x.submittedBy==='Demo User').slice(0,5);
    if(role==='staff')visible=all.filter(x=>x.owner===user.name || x.owner==='Taylor Reed');
    const counts={total:visible.length,progress:visible.filter(x=>x.status==='In Progress').length,resolved:visible.filter(x=>x.status==='Resolved').length,pending:visible.filter(x=>x.status==='Pending').length};
    let cards,quick;
    if(role==='admin'){cards=[['▤',counts.total,'Total complaints','violet'],['◷',counts.progress,'In progress','blue'],['✓',counts.resolved,'Resolved','green'],['●',counts.pending,'Pending review','amber']];quick=[['＋','Create complaint','complaints'],['♟','Manage users','users'],['▣','Assign staff','assignments'],['▥','View reports','reports']];}
    else if(role==='manager'){cards=[['▤',counts.total,'Team complaints','violet'],['◷',counts.progress,'In progress','blue'],['✓',counts.resolved,'Resolved','green'],['●',counts.pending,'Awaiting assignment','amber']];quick=[['▤','Review queue','complaints'],['▣','Assign staff','assignments'],['▥','Team workload','workload'],['✓','Completed work','completed']];}
    else if(role==='staff'){cards=[['▤',visible.length,'Assigned to me','violet'],['◷',counts.progress,'In progress','blue'],['✓',counts.resolved,'Completed','green'],['●',counts.pending,'Waiting','amber']];quick=[['▤','My assigned tasks','complaints'],['◷','In progress','progress'],['✓','Completed work','completed']];}
    else {cards=[['▤',visible.length,'My complaints','violet'],['◷',counts.progress,'In progress','blue'],['✓',counts.resolved,'Resolved','green'],['●',counts.pending,'Pending','amber']];quick=[['＋','Submit complaint','new'],['▤','My complaints','complaints'],['⌕','Track a complaint','track']];}
    return hero()+pageHead(config.title,config.desc)+stats(cards)+`<div class="rd-grid">${chartCard()}${actionsCard(quick)}</div><section class="rd-table-card"><div class="rd-table-head"><h3>${role==='user'?'My recent complaints':role==='staff'?'My assigned tasks':role==='manager'?'Team complaint queue':'Recent complaints'}</h3><a class="rd-btn rd-btn-light" href="#complaints" data-view="complaints">View all →</a></div>${table(visible.slice(0,5),role==='admin'||role==='manager')}</section><div class="rd-note">Static prototype: sample records and changes are saved only in this browser. This is not connected to a shared database.</div>`;
  }
  let activeComplaintMode='';
  function complaintPage(mode=''){activeComplaintMode=mode;let items=getRows();if(role==='user')items=items.filter(x=>x.submittedBy===user.name||x.submittedBy==='Demo User');if(role==='staff')items=items.filter(x=>x.owner===user.name||x.owner==='Taylor Reed');if(mode==='progress')items=items.filter(x=>x.status==='In Progress');if(mode==='completed')items=items.filter(x=>x.status==='Resolved');
    const title=role==='user'?'My Complaints':role==='staff'?'Assigned Complaints':role==='manager'?'Review Complaints':'All Complaints';
    return pageHead(title,'Search and review complaint records across your workspace.',role==='user'?'<a class="rd-btn rd-btn-primary" href="submit-complaint.html">＋ New complaint</a>':'')+`<div class="rd-table-card"><div class="rd-toolbar"><input id="tableSearch" type="search" placeholder="Search by ID, title, category..."><select id="statusFilter"><option value="">All statuses</option><option>Pending</option><option>In Progress</option><option>Resolved</option></select><select id="priorityFilter"><option value="">All priorities</option><option>High</option><option>Medium</option><option>Low</option></select></div><div id="complaintTable">${table(items,role==='admin'||role==='manager')}</div></div>`;
  }
  function usersPage(){const people=[['Alex Morgan','admin@resolvedesk.com','Administrator','Active'],['Jordan Lee','manager@resolvedesk.com','Manager','Active'],['Taylor Reed','staff@resolvedesk.com','Staff','Active'],['Demo User','user@resolvedesk.com','User','Active'],['Sadia Islam','sadia@example.com','User','Pending']];return pageHead('User Management','Manage platform accounts and role access.')+stats([['♟','5','Total accounts','violet'],['♛','1','Administrator','blue'],['▣','1','Manager','amber'],['♙','2','Staff & users','green']])+`<section class="rd-table-card"><div class="rd-toolbar"><input id="peopleSearch" placeholder="Search users..."><select id="peopleRoleFilter"><option value="">All roles</option><option>Administrator</option><option>Manager</option><option>Staff</option><option>User</option></select></div><div class="rd-table-scroll"><table class="rd-table people-table"><thead><tr><th>NAME</th><th>EMAIL</th><th>ROLE</th><th>STATUS</th></tr></thead><tbody>${people.map(p=>`<tr><td><strong>${p[0]}</strong></td><td>${p[1]}</td><td>${p[2]}</td><td>${badge(p[3]==='Active'?'Resolved':'Pending')}</td></tr>`).join('')}</tbody></table></div></section>`;}
  function assignmentsPage(){return pageHead('Staff Assignments','Review team capacity and complaint ownership.')+stats([['♟',staff.length,'Team members','violet'],['▤','21','Assigned complaints','blue'],['◷','14','Active tasks','amber'],['✓','7','Completed','green']])+`<section class="rd-table-card"><div class="rd-toolbar"><input id="staffSearch" type="search" placeholder="Search staff by name or department..."></div><div class="rd-table-head"><h3>Team workload</h3><span class="rd-badge violet">Demo data</span></div><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>STAFF MEMBER</th><th>DEPARTMENT</th><th>ASSIGNED</th><th>ACTIVE</th><th>COMPLETION</th></tr></thead><tbody>${staff.map(s=>`<tr><td><strong>${s.name}</strong></td><td>${s.dept}</td><td>${s.assigned}</td><td>${s.active}</td><td><b>${s.rate}%</b><div class="rd-progress"><i style="width:${s.rate}%"></i></div></td></tr>`).join('')}</tbody></table></div></section>`;}
  function workloadPage(){return pageHead('Team Workload','Monitor active work and balance assignments.')+`<div class="rd-grid">${staff.slice(0,2).map(s=>`<section class="rd-card"><h3>${s.name}</h3><p class="rd-subtle">${s.dept}</p><h2>${s.assigned} assigned tasks</h2><div class="rd-progress" style="width:100%"><i style="width:${s.rate}%"></i></div><p class="rd-subtle">${s.rate}% completion rate · ${s.active} active</p></section>`).join('')}</div>`+assignmentsPage().replace(/^.*?(?=<section class="rd-table-card")/s,'');}
  function reportsPage(){const all=getRows();return pageHead('Reports & Analytics','A snapshot of complaint volume and resolution performance.')+stats([['▤',all.length,'Total records','violet'],['✓',all.filter(x=>x.status==='Resolved').length,'Resolved','green'],['◷',all.filter(x=>x.status==='In Progress').length,'In progress','blue'],['●',all.filter(x=>x.status==='Pending').length,'Pending','amber']])+`<div class="rd-grid">${chartCard()}<section class="rd-card"><h3>Complaints by category</h3>${['Technical','Facilities','Service','Academic'].map((c,i)=>`<p style="font-size:11px;display:flex;justify-content:space-between"><b>${c}</b><span>${[38,27,21,14][i]}%</span></p><div class="rd-progress" style="width:100%;height:9px"><i style="width:${[38,27,21,14][i]}%"></i></div>`).join('')}</section></div>`;}
  function settingsPage(){return pageHead('System Settings','Demo preferences for this browser workspace.')+`<section class="rd-card"><h3>Workspace preferences</h3><p class="rd-subtle">These controls are visual demo settings only; they do not configure a server.</p><label style="display:flex;gap:10px;margin:18px 0;font-size:12px"><input type="checkbox" checked> Enable in-app notifications</label><label style="display:flex;gap:10px;margin:18px 0;font-size:12px"><input type="checkbox" checked> Show dashboard summaries</label><label style="display:flex;gap:10px;margin:18px 0;font-size:12px"><input type="checkbox"> Compact table view</label></section>`;}
  function trackPage(){return pageHead('Track a Complaint','Enter your complaint reference to check its latest status.')+`<section class="rd-card"><form id="trackForm" class="rd-toolbar"><input id="trackId" placeholder="Example: RD-1024" required><button class="rd-btn rd-btn-primary">Track complaint</button></form><div id="trackResult" class="rd-note">Your complaint status will appear here.</div></section>`;}
  function profilePage(){return pageHead('My Profile','Manage the details shown on your ResolveDesk account.')+`<section class="rd-card"><div style="display:flex;align-items:center;gap:16px"><span class="rd-avatar">${avatarMarkup(user.name,profilePhoto)}</span><div><h3 style="margin:0 0 5px">${escapeHTML(user.name)}</h3><p class="rd-subtle">${escapeHTML(user.email)}</p><span class="rd-badge violet">${escapeHTML(user.label)}</span></div></div><button class="rd-btn rd-btn-primary" style="margin-top:20px" id="profilePageEdit">Edit profile</button></section>`;}
  const views={overview:baseOverview,complaints:complaintPage,users:usersPage,assignments:assignmentsPage,workload:workloadPage,completed:()=>complaintPage('completed'),progress:()=>complaintPage('progress'),reports:reportsPage,settings:settingsPage,track:trackPage,profile:profilePage};
  function render(view='overview'){
    if(view==='new'){location.href='submit-complaint.html';return;}
    if(!config.nav.some(n=>n[2]===view) && view!=='overview')view='overview';
    nav.querySelectorAll('a').forEach(a=>a.classList.toggle('active',a.dataset.view===view));
    root.innerHTML=(views[view]||baseOverview)(); root.dataset.view=view;
    bindPage(view);
    bindPhotoPreview(root);
  }
  function bindPage(view){
    // Bind controls directly after every render. This avoids stale/delegated
    // handlers when GitHub Pages replaces the dashboard section.
    $('#trackForm')?.addEventListener('submit',e=>{e.preventDefault();const id=$('#trackId').value.trim().toUpperCase();const item=getRows().find(x=>String(x.id).toUpperCase()===id);$('#trackResult').innerHTML=item?`<b>${escapeHTML(item.title)}</b><p>${badge(item.status)} &nbsp; ${escapeHTML(item.date)}</p><span class="rd-subtle">Assigned to: ${escapeHTML(item.owner||'Not assigned')}</span>`:'No complaint found with that reference. Please check the ID.';});
    $('#profilePageEdit')?.addEventListener('click',openProfile);

    const search = $('#tableSearch', root);
    const status = $('#statusFilter', root);
    const priority = $('#priorityFilter', root);
    search?.addEventListener('input', e => { e.stopPropagation(); filterComplaintTable(); });
    status?.addEventListener('change', e => { e.stopPropagation(); filterComplaintTable(); });
    priority?.addEventListener('change', e => { e.stopPropagation(); filterComplaintTable(); });
    $('#peopleSearch', root)?.addEventListener('input', e => { e.stopPropagation(); filterPeople(); });
    $('#peopleRoleFilter', root)?.addEventListener('change', e => { e.stopPropagation(); filterPeople(); });
    $('#staffSearch', root)?.addEventListener('input', e => {
      e.stopPropagation();
      const q=e.target.value.trim().toLowerCase();
      root.querySelectorAll('.rd-table tbody tr').forEach(row => { row.hidden=!row.textContent.toLowerCase().includes(q); });
    });
  }
  function filterPeople(){
    const q=($('#peopleSearch')?.value||'').trim().toLowerCase(), r=$('#peopleRoleFilter')?.value||'';
    document.querySelectorAll('.people-table tbody tr').forEach(row=>{const text=row.textContent.toLowerCase();const roleCell=row.children[2]?.textContent.trim()||'';row.hidden=!(text.includes(q)&&(!r||roleCell===r));});
  }
  function getComplaintViewRows(){
    let items=getRows();
    if(role==='user') items=items.filter(x=>x.submittedBy===user.name||x.submittedBy==='Demo User');
    if(role==='staff') items=items.filter(x=>x.owner===user.name||x.owner==='Taylor Reed');
    if(activeComplaintMode==='progress') items=items.filter(x=>x.status==='In Progress');
    if(activeComplaintMode==='completed') items=items.filter(x=>x.status==='Resolved');
    const q=($('#tableSearch')?.value||'').trim().toLowerCase(), st=$('#statusFilter')?.value||'', pr=$('#priorityFilter')?.value||'';
    return items.filter(x=>{
      const haystack=[x.id,x.title,x.category,x.submittedBy,x.owner,x.status,x.priority,x.date,x.description].map(v=>String(v||'')).join(' ').toLowerCase();
      return (!q||haystack.includes(q))&&(!st||x.status===st)&&(!pr||x.priority===pr);
    });
  }
  function filterComplaintTable(){
    const host = $('#complaintTable', root);
    if (!host) return;

    // Replace the TBODY inside the actual TABLE. The previous code appended
    // a TBODY to the wrapper DIV, so the visible table never changed.
    const tableEl = host.querySelector('table.rd-table');
    if (!tableEl) return;

    const newBody = complaintRows(
      getComplaintViewRows(),
      role === 'admin' || role === 'manager'
    );
    const oldBody = tableEl.querySelector('tbody');
    if (oldBody) {
      oldBody.outerHTML = newBody;
    } else {
      tableEl.insertAdjacentHTML('beforeend', newBody);
    }
  }
  nav.addEventListener('click',e=>{const a=e.target.closest('[data-view]');if(!a)return;e.preventDefault();render(a.dataset.view);});
  root.addEventListener('input',e=>{
    if(e.target.matches('#tableSearch')) filterComplaintTable();
    else if(e.target.matches('#peopleSearch')) filterPeople();
    else if(e.target.matches('#staffSearch')) {const q=e.target.value.trim().toLowerCase();root.querySelectorAll('.rd-table tbody tr').forEach(row=>{row.hidden=!row.textContent.toLowerCase().includes(q);});}
  });
  root.addEventListener('change',e=>{
    if(e.target.matches('#statusFilter,#priorityFilter')) filterComplaintTable();
    else if(e.target.matches('#peopleRoleFilter')) filterPeople();
  });
  root.addEventListener('click', e => {
    const viewButton = e.target.closest('button[data-action="view"]');
    if (viewButton && root.contains(viewButton)) {
      e.preventDefault();
      e.stopPropagation();
      const complaintId = viewButton.getAttribute('data-id');
      const item = getRows().find(x => String(x.id) === String(complaintId));
      if (item) openComplaint(item);
      return;
    }

    const viewLink = e.target.closest('[data-view]');
    if (viewLink && root.contains(viewLink)) {
      e.preventDefault();
      render(viewLink.getAttribute('data-view'));
    }
  });
  const modal=$('#profileModal');
  const complaintModal=$('#complaintModal');
  const photoLightbox=$('#photoLightbox');
  function openPhotoLightbox(){
    if(!profilePhoto || !photoLightbox)return;
    const image=$('#photoLightboxImage');
    image.src=profilePhoto;
    image.style.objectPosition=`${photoCrop.x}% ${photoCrop.y}%`;
    image.style.transform=`scale(${photoCrop.zoom/100})`;
    photoLightbox.classList.add('open');
    photoLightbox.setAttribute('aria-hidden','false');
  }
  function closePhotoLightbox(){
    photoLightbox?.classList.remove('open');
    photoLightbox?.setAttribute('aria-hidden','true');
  }
  function bindPhotoPreview(scope=document){
    scope.querySelectorAll('.rd-avatar-image, #profilePhotoPreview img').forEach(img=>{
      if(img.dataset.previewBound)return;
      img.dataset.previewBound='true';
      img.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();openPhotoLightbox();});
    });
  }
  $('#closePhotoLightbox')?.addEventListener('click',closePhotoLightbox);
  photoLightbox?.addEventListener('click',e=>{if(e.target===photoLightbox)closePhotoLightbox();});
  function updateCropPreview(){
    ['X','Y','Zoom'].forEach(k=>{const el=$(`#crop${k}`);if(el){const key=k.toLowerCase();el.value=photoCrop[key];$(`#crop${k}Value`).textContent=k==='Zoom'?`${photoCrop[key]}%`:`${photoCrop[key]}%`;}});
    const img=$('#profilePhotoPreview img');if(img)img.style.cssText=`object-fit:cover;object-position:${photoCrop.x}% ${photoCrop.y}%;transform:scale(${photoCrop.zoom/100});transform-origin:center`;
  }
  function openProfile(){ $('#profileName').value=user.name;$('#profileEmail').value=user.email;$('#profileRole').value=user.label;$('#profilePhotoInput').value='';$('#profilePhotoPreview').innerHTML=avatarMarkup(user.name,profilePhoto);updateCropPreview();bindPhotoPreview(modal);modal.classList.add('open');modal.setAttribute('aria-hidden','false');}
  function closeProfile(){modal.classList.remove('open');modal.setAttribute('aria-hidden','true');}
  function openComplaint(item){
    const fields=[['Complaint ID',item.id],['Category',item.category],['Submitted',item.date],['Priority',item.priority||'Medium'],['Status',item.status],['Submitted by',item.submittedBy||'Demo User'],['Assigned staff',item.owner||'Unassigned']];
    $('#complaintModalTitle').textContent=item.title||'Complaint details';
    $('#complaintDetails').innerHTML=`<div class="rd-detail-description"><b>Description</b><p>${escapeHTML(item.description||'No additional description was provided for this sample complaint.')}</p></div>${fields.map(([k,v])=>`<div class="rd-detail-item"><small>${escapeHTML(k)}</small><b>${escapeHTML(v)}</b></div>`).join('')}`;
    complaintModal.classList.add('open');complaintModal.setAttribute('aria-hidden','false');
  }
  function closeComplaint(){complaintModal.classList.remove('open');complaintModal.setAttribute('aria-hidden','true');}
  $('#profilePhotoInput')?.addEventListener('change',e=>{
    const file=e.target.files?.[0];if(!file)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){alert('Please choose a JPG, PNG or WEBP image.');e.target.value='';return;}
    if(file.size>2*1024*1024){alert('Image must be 2 MB or smaller.');e.target.value='';return;}
    const reader=new FileReader();reader.onload=()=>{profilePhoto=String(reader.result);photoCrop={x:50,y:50,zoom:100};$('#profilePhotoPreview').innerHTML=avatarMarkup(user.name,profilePhoto);updateCropPreview();bindPhotoPreview(modal);};reader.readAsDataURL(file);
  });
  ['X','Y','Zoom'].forEach(k=>$('#crop'+k)?.addEventListener('input',e=>{photoCrop[k.toLowerCase()]=Number(e.target.value);updateCropPreview();}));
  $('#resetPhotoCrop')?.addEventListener('click',()=>{photoCrop={x:50,y:50,zoom:100};updateCropPreview();});
  $('#editProfileBtn')?.addEventListener('click',openProfile);$('#closeProfile')?.addEventListener('click',closeProfile);$('#cancelProfile')?.addEventListener('click',closeProfile);modal?.addEventListener('click',e=>{if(e.target===modal)closeProfile();});
  $('#closeComplaint')?.addEventListener('click',closeComplaint);$('#closeComplaintButton')?.addEventListener('click',closeComplaint);complaintModal?.addEventListener('click',e=>{if(e.target===complaintModal)closeComplaint();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeProfile();closeComplaint();closePhotoLightbox();}});
  $('#profileForm')?.addEventListener('submit',e=>{e.preventDefault();user.name=$('#profileName').value.trim();user.email=$('#profileEmail').value.trim();localStorage.setItem(photoKey,profilePhoto);save(cropKey,photoCrop);sessionStorage.setItem('rd_demo_session',JSON.stringify(user));$('#sideName').textContent=user.name;$('#sideAvatar').innerHTML=avatarMarkup(user.name,profilePhoto);modal.classList.remove('open');modal.setAttribute('aria-hidden','true');render(root.dataset.view||'overview');});
  $('#logoutBtn')?.addEventListener('click',e=>{e.preventDefault();sessionStorage.removeItem('rd_demo_session');location.href='login.html';});
  bindPhotoPreview(document.querySelector('.rd-sidebar'));
  render('overview');
})();
