/* ResolveDesk production application: Supabase Auth + role-aware database workflows. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labels = {admin:'Administrator', manager:'Manager', staff:'Support Staff', user:'User'};
  const configUrl = window.RESOLVEDESK_SUPABASE_URL || window.SUPABASE_URL;
  const configKey = window.RESOLVEDESK_SUPABASE_ANON_KEY || window.SUPABASE_ANON_KEY;
  if (!window.supabase || !configUrl || !configKey) {
    console.error('ResolveDesk: Supabase library/configuration is missing.');
    const e = $('#loginError') || $('#registerMessage') || $('#dashboardRoot');
    if (e) { e.textContent = 'Supabase could not be initialized. Check the project URL, publishable key and internet connection.'; e.style.display = 'block'; }
    return;
  }
  const client = window.supabase.createClient(configUrl, configKey);
  const show = (el, text, error=false) => { if (!el) return; el.textContent = text || ''; el.style.display = text ? 'block' : 'none'; el.classList.toggle('is-error', !!error); el.classList.toggle('is-success', !!text && !error); };
  const profileFor = async user => {
    const {data,error} = await client.from('profiles').select('id,full_name,email,role,avatar_url').eq('id',user.id).single();
    if (error || !data) throw new Error('Your profile is missing. Run the latest SUPABASE_SETUP.sql, then sign in again.');
    return data;
  };

  // Login
  const loginForm = $('#roleLoginForm');
  if (loginForm) loginForm.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = loginForm.querySelector('[type="submit"]'), err = $('#loginError');
    show(err, '');
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      const email = $('#email').value.trim().toLowerCase();
      const password = $('#password').value;
      const role = $('#role').value;
      const {data,error} = await client.auth.signInWithPassword({email,password});
      if (error) throw error;
      const profile = await profileFor(data.user);
      if (profile.role !== role) {
        await client.auth.signOut();
        throw new Error(`This account is registered as ${labels[profile.role] || profile.role}. Select the matching role.`);
      }
      location.replace('dashboard.html');
    } catch (ex) {
      show(err, ex.message || 'Unable to sign in. Check your email and password.', true);
      btn.disabled = false; btn.textContent = 'Continue to workspace →';
    }
  });

  // Registration (new public accounts receive the safe "user" role via SQL trigger)
  const registerForm = $('#registerForm');
  if (registerForm) registerForm.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = registerForm.querySelector('[type="submit"]');
    const err = $('#registerMessage'), info = $('#registerInfo');
    show(err,''); show(info,'');
    btn.disabled = true; btn.textContent = 'Creating account…';
    try {
      const f = new FormData(registerForm);
      const full_name = String(f.get('name') || '').trim();
      const email = String(f.get('email') || '').trim().toLowerCase();
      const password = String(f.get('password') || '');
      const confirm = $('#confirmPassword')?.value;
      if (password.length < 8) throw new Error('Password must contain at least 8 characters.');
      if (confirm !== undefined && password !== confirm) throw new Error('Passwords do not match.');
      const {data,error} = await client.auth.signUp({email,password,options:{data:{full_name}}});
      if (error) throw error;
      registerForm.reset();
      show(err, data.session ? 'Account created. You can now sign in.' : 'Account created. Check your email to confirm it before signing in.');
      err?.classList.add('is-success');
    } catch (ex) { show(err, ex.message || 'Registration failed.', true); }
    finally { btn.disabled = false; btn.textContent = 'Create Account'; }
  });

  // Standalone complaint form
  const publicComplaintForm = $('[data-complaint-form]');
  if (publicComplaintForm) publicComplaintForm.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = publicComplaintForm.querySelector('[type="submit"]');
    btn.disabled = true; btn.textContent = 'Submitting…';
    try {
      const {data:{user},error:authError} = await client.auth.getUser();
      if (authError || !user) throw new Error('Please sign in before submitting a complaint.');
      const f = new FormData(publicComplaintForm);
      const row = {user_id:user.id,title:String(f.get('title')||'').trim(),category:String(f.get('category')||'Other'),priority:String(f.get('priority')||'Medium'),description:String(f.get('description')||'').trim(),status:'Pending'};
      const {error} = await client.from('resolvedesk_complaints').insert(row);
      if (error) throw error;
      alert('Complaint submitted successfully.');
      location.href = 'dashboard.html';
    } catch (ex) { alert(ex.message || 'Could not submit complaint.'); }
    finally { btn.disabled = false; btn.textContent = 'Submit complaint'; }
  });

  // Role-based workspace
  const root = $('#dashboardRoot'), nav = $('#sideNav');
  if (!root || !nav) return;
  (async () => {
    let user, profile, role, rows = [];
    try {
      const {data,error} = await client.auth.getUser();
      if (error || !data.user) { location.replace('login.html'); return; }
      user = data.user;
      profile = await profileFor(user);
      role = profile.role;
      if (!labels[role]) throw new Error('Your account has an unsupported role. Contact an administrator.');
      let displayName = profile.full_name || profile.email || 'User';
      $('#sideName').textContent = displayName;
      $('#sideRole').textContent = labels[role];
      $('#todayDate').textContent = new Date().toLocaleDateString(undefined,{day:'2-digit',month:'short',year:'numeric'});
      $('#roleBadge').textContent = labels[role];

      const renderAvatar = (url, name) => {
        const el = $('#sideAvatar'); if (!el) return;
        el.innerHTML = url ? `<img class="rd-avatar-image" src="${esc(url)}" alt="Profile picture">` : esc((name || 'U').charAt(0).toUpperCase());
        const preview = $('#profilePhotoPreview'); if (preview) preview.innerHTML = url ? `<img class="rd-avatar-image" src="${esc(url)}" alt="Profile picture preview">` : esc((name || 'U').charAt(0).toUpperCase());
      };
      renderAvatar(profile.avatar_url, displayName);
      const notificationModal = $('#notificationsModal');
      const notificationList = $('#notificationsList');
      const loadNotifications = async () => {
        const {data,error} = await client.from('resolvedesk_notifications').select('id,title,message,created_at,is_read').order('created_at',{ascending:false}).limit(30);
        if (error) throw error;
        notificationList.innerHTML = (data||[]).length ? data.map(n=>`<article class="rd-notification-item ${n.is_read?'':'unread'}"><b>${esc(n.title)}</b><p>${esc(n.message)}</p><small>${new Date(n.created_at).toLocaleString()}</small></article>`).join('') : '<p class="rd-empty">You are all caught up. No notifications yet.</p>';
        const unread=(data||[]).filter(n=>!n.is_read).length; const dot=$('.rd-icon-btn i'); if(dot)dot.style.display=unread?'block':'none';
      };
      const openNotifications = async () => { notificationModal?.classList.add('open'); notificationModal?.setAttribute('aria-hidden','false'); notificationList.textContent='Loading notifications…'; try{await loadNotifications();}catch(ex){notificationList.textContent=ex.message;} };
      const closeNotifications = () => { notificationModal?.classList.remove('open'); notificationModal?.setAttribute('aria-hidden','true'); };
      $('.rd-icon-btn')?.addEventListener('click',openNotifications);
      $('#closeNotifications')?.addEventListener('click',closeNotifications); $('#closeNotificationsButton')?.addEventListener('click',closeNotifications);
      notificationModal?.addEventListener('click',e=>{if(e.target===notificationModal)closeNotifications();});
      $('#markAllRead')?.addEventListener('click',async()=>{const {error}=await client.from('resolvedesk_notifications').update({is_read:true}).eq('user_id',user.id);if(error){notificationList.textContent=error.message;return;}await loadNotifications();});
      client.channel('resolvedesk-notifications-'+user.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'resolvedesk_notifications',filter:`user_id=eq.${user.id}`},()=>{if(notificationModal?.classList.contains('open'))loadNotifications();const dot=$('.rd-icon-btn i');if(dot)dot.style.display='block';}).subscribe();

      const menus = {
        admin:[
          ['WORKSPACE',[['Overview','overview'],['Dashboard (Analytics)','analytics']]],
          ['COMPLAINT MANAGEMENT',[['All Complaints','complaints'],['Complaint Approval','approvals'],['Assign to Manager','assign-manager'],['Complaint Categories','categories']]],
          ['USER & ROLE MANAGEMENT',[['User Management','users'],['Manager Management','managers'],['Staff Management','staff-directory'],['Role & Permission','roles']]],
          ['SYSTEM',[['Settings','settings'],['Notifications','notifications']]]
        ],
        manager:[
          ['WORKSPACE',[['Overview','overview'],['Department Complaints','complaints'],['Assign to Staff','assignments'],['Staff Assignments','assignments'],['Complaint Progress','progress'],['Reports & Analytics','reports']]],
          ['MANAGEMENT',[['Department Management','departments'],['Staff Management','staff-directory'],['Categories','categories'],['Notifications','notifications']]]
        ],
        staff:[
          ['WORKSPACE',[['Overview','overview'],['Assigned Complaints','complaints'],['My Tasks','tasks'],['Update Progress','progress'],['Complaint History','history'],['My Performance','performance']]],
          ['ACCOUNT',[['My Profile','profile'],['Settings','settings'],['Notifications','notifications']]]
        ],
        user:[
          ['WORKSPACE',[['Overview','overview'],['My Complaints','complaints'],['New Complaint','new'],['Track Complaint','track'],['My Statistics','statistics'],['Notifications','notifications']]],
          ['MY COMPLAINT SERVICES',[['Conversation','conversation'],['Complaint History','history'],['My Feedback','feedback']]],
          ['ACCOUNT',[['My Profile','profile'],['Settings','settings']]]
        ]
      };
      nav.innerHTML = menus[role].map(([group,items]) =>
        `<div class="rd-nav-group"><div class="rd-nav-group-title">${esc(group)}</div>${items.map(([label,key]) =>
          `<a href="#${key}" data-view="${key}"><span class="rd-nav-dot" aria-hidden="true"></span>${esc(label)}</a>`
        ).join('')}</div>`
      ).join('');

      const loadComplaints = async () => {
        let q = client.from('resolvedesk_complaints').select('id,title,category,priority,status,description,created_at,user_id,assigned_to').order('created_at',{ascending:false});
        if (role === 'user') q = q.eq('user_id',user.id);
        if (role === 'staff') q = q.eq('assigned_to',user.id);
        const {data,error} = await q;
        if (error) throw error;
        rows = data || [];
        return rows;
      };
      const date = v => v ? new Date(v).toLocaleDateString() : '—';
      const statusClass = s => String(s||'pending').toLowerCase().replace(/\s+/g,'-');
      const card = (label,value,caption) => `<article class="rd-stat"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(caption)}</small></article>`;
      const complaintTable = data => `<div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Complaint</th><th>Category</th><th>Priority</th><th>Status</th><th>Submitted</th><th>Action</th></tr></thead><tbody>${data.map(x=>`<tr><td><b>${esc(x.title)}</b><small class="rd-cell-sub">#${esc(String(x.id).slice(0,8))}</small></td><td>${esc(x.category)}</td><td><span class="rd-priority ${statusClass(x.priority)}">${esc(x.priority)}</span></td><td><span class="rd-status ${statusClass(x.status)}">${esc(x.status)}</span></td><td>${date(x.created_at)}</td><td><button class="rd-btn rd-btn-light rd-small" data-complaint="${esc(x.id)}" type="button">View</button></td></tr>`).join('') || `<tr><td colspan="6" class="rd-empty">No complaint records yet.</td></tr>`}</tbody></table></div>`;

      const render = async view => {
        root.innerHTML = '<section class="rd-card rd-loading">Loading your workspace…</section>';
        if (view === 'new' && role === 'user') {
          root.innerHTML = `<section class="rd-page-heading"><span class="rd-eyebrow">NEW REQUEST</span><h1>Submit a complaint</h1><p>Share the details and our team will review your concern.</p></section><section class="rd-card"><form id="dashComplaint" class="rd-form-grid"><label class="rd-span-2">Complaint title<input name="title" maxlength="120" required placeholder="Briefly describe your concern"></label><label>Category<select name="category"><option>Technical</option><option>Facilities</option><option>Academic</option><option>Service</option><option>Other</option></select></label><label>Priority<select name="priority"><option>Medium</option><option>Low</option><option>High</option></select></label><label class="rd-span-2">Description<textarea name="description" rows="5" required placeholder="Provide the details that will help us resolve this issue"></textarea></label><div class="rd-span-2 rd-form-actions"><p id="dashMsg" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit">Submit complaint →</button></div></form></section>`;
          $('#dashComplaint').addEventListener('submit', async ev => {
            ev.preventDefault(); const btn=ev.currentTarget.querySelector('[type="submit"]'); btn.disabled=true; btn.textContent='Submitting…';
            try { const f=new FormData(ev.currentTarget); const {error}=await client.from('resolvedesk_complaints').insert({user_id:user.id,title:String(f.get('title')).trim(),category:String(f.get('category')),priority:String(f.get('priority')),description:String(f.get('description')).trim(),status:'Pending'}); if(error)throw error; show($('#dashMsg'),'Complaint submitted successfully.'); ev.currentTarget.reset(); }
            catch(ex){show($('#dashMsg'),ex.message,true);} finally{btn.disabled=false;btn.textContent='Submit complaint →';}
          });
          return;
        }
        if (['analytics','reports','statistics'].includes(view)) view = 'overview';
        if (['track','conversation','history','feedback','tasks','progress'].includes(view)) view = 'complaints';
        if (view === 'notifications') {
          $('#notificationsModal')?.classList.add('open');
          $('#notificationsModal')?.setAttribute('aria-hidden','false');
          return;
        }
        if (view === 'profile') {
          $('#editProfileBtn')?.click();
          return;
        }
        if (view === 'settings') {
          $('#editProfileBtn')?.click();
          return;
        }
        if (['approvals','assign-manager','categories','managers','staff-directory','roles','departments'].includes(view)) {
          const titles = {
            approvals:'Registration Approval', 'assign-manager':'Assign Complaints to Manager',
            categories:'Complaint Categories', managers:'Manager Management',
            'staff-directory':'Staff Management', roles:'Role & Permission',
            departments:'Department Management'
          };
          const descriptions = {
            approvals:'Review pending account registrations and approve or reject access.',
            'assign-manager':'Manager assignment needs a manager_id field or a dedicated assignment workflow in the database.',
            categories:'Manage complaint categories. A dedicated categories table is required for persistent category management.',
            managers:'Manager accounts are listed in User Management. Use that page to review account roles.',
            'staff-directory':'Staff accounts are listed in User Management or Staff Assignments.',
            roles:'Role changes are managed securely from User Management.',
            departments:'Department management requires a departments table and matching profile/complaint relationships.'
          };
          if (view === 'approvals' && role === 'admin') {
            root.innerHTML = `<section class="rd-page-heading"><span class="rd-eyebrow">ACCOUNT REVIEW</span><h1>${esc(titles[view])}</h1><p>${esc(descriptions[view])}</p></section><section class="rd-card"><p>Approval status is not currently stored in the profiles schema supplied with this project. No approval action is shown to avoid changing accounts incorrectly.</p><a class="rd-btn rd-btn-primary" href="#users" data-view="users">Open User Management</a></section>`;
          } else {
            root.innerHTML = `<section class="rd-page-heading"><span class="rd-eyebrow">${esc(labels[role])} WORKSPACE</span><h1>${esc(titles[view])}</h1><p>${esc(descriptions[view])}</p></section><section class="rd-card"><p>This menu is available, but its full data operation needs the corresponding database fields/table and access policies. Existing complaint and account data have not been modified.</p></section>`;
          }
          return;
        }
        if (view === 'users' && role === 'admin') {
          const {data,error}=await client.from('profiles').select('id,full_name,email,role').order('email',{ascending:true});
          if(error) throw error;
          const userRows = data || [];
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">DIRECTORY</span><h1>User management</h1><p>Manage registered accounts and assign workspace roles.</p></section><section class="rd-card"><div class="rd-section-head"><div><h2>Registered accounts</h2><p>Change a person's role using the controls in their row.</p></div><span>${userRows.length} accounts</span></div><div class="rd-list-tools"><input id="userSearch" type="search" placeholder="Search by name or email…" aria-label="Search users"></div><p id="userManageMessage" class="rd-inline-message" aria-live="polite"></p><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Action</th></tr></thead><tbody id="userManagementRows">${userRows.map(p=>`<tr data-user-row="${esc(p.id)}" data-search="${esc((p.full_name||'')+' '+(p.email||'' )).toLowerCase()}"><td><input class="rd-user-name" aria-label="Name" value="${esc(p.full_name||'')}" maxlength="100" ${p.id===user.id?'disabled':''}></td><td>${esc(p.email)}</td><td><select class="rd-user-role" aria-label="User role" ${p.id===user.id?'disabled':''}>${['user','staff','manager','admin'].map(r=>`<option value="${r}" ${p.role===r?'selected':''}>${esc(labels[r])}</option>`).join('')}</select></td><td><button class="rd-btn rd-btn-primary rd-save-user" type="button" ${p.id===user.id?'disabled title="You cannot change your own account role here."':''}>Save</button></td></tr>`).join('')||'<tr><td colspan="4" class="rd-empty">No profiles found.</td></tr>'}</tbody></table></div><p class="rd-inline-message">For security, you cannot change your own account role. New public registrations always receive the User role.</p></section>`;
          const userHost=$('#userManagementRows');
          userHost?.addEventListener('click',async ev=>{
            const btn=ev.target.closest('.rd-save-user'); if(!btn)return;
            const tr=btn.closest('[data-user-row]'); const id=tr.dataset.userRow;
            const full_name=tr.querySelector('.rd-user-name').value.trim(); const newRole=tr.querySelector('.rd-user-role').value;
            if(!full_name){show($('#userManageMessage'),'Name cannot be empty.',true);return;}
            btn.disabled=true;btn.textContent='Saving…';
            try{const {error:updateError}=await client.from('profiles').update({full_name,role:newRole}).eq('id',id);if(updateError)throw updateError;show($('#userManageMessage'),'Account updated successfully.');}
            catch(ex){show($('#userManageMessage'),ex.message,true);}
            finally{btn.disabled=false;btn.textContent='Save';}
          });
          $('#userSearch')?.addEventListener('input',ev=>{const term=ev.target.value.toLowerCase();userHost.querySelectorAll('[data-user-row]').forEach(tr=>{tr.hidden=!tr.dataset.search.includes(term);});});
          return;
        }
        const data = await loadComplaints();
        if (view === 'overview') {
          const pending=data.filter(x=>x.status==='Pending').length, progress=data.filter(x=>x.status==='In Progress').length, resolved=data.filter(x=>x.status==='Resolved').length;
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">${esc(labels[role])} WORKSPACE</span><h1>Welcome, ${esc(displayName)}</h1><p>Here is the latest activity across your complaint workspace.</p></section><section class="rd-stats">${card('Total complaints',data.length,'Records visible to your role')}${card('Pending',pending,'Waiting for review')}${card('In progress',progress,'Currently being handled')}${card('Resolved',resolved,'Successfully closed')}</section><section class="rd-card"><div class="rd-section-head"><div><h2>${role==='user'?'Your recent complaints':'Recent complaints'}</h2><p>Latest updates from your workspace</p></div><a href="#${role==='user'?'new':'complaints'}" data-view="${role==='user'?'new':'complaints'}" class="rd-btn rd-btn-primary">${role==='user'?'New complaint':'View all'} →</a></div>${complaintTable(data.slice(0,6))}</section>`;
        } else if (view === 'assignments' && role === 'manager') {
          const {data:staff,error:staffError}=await client.from('profiles').select('id,full_name,email').eq('role','staff').order('full_name');
          if(staffError) throw staffError;
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORK DISTRIBUTION</span><h1>Staff assignments</h1><p>Assign incoming complaints to a staff member.</p></section><section class="rd-card">${complaintTable(data)}</section><div class="rd-card rd-assignment-list"><h2>Assign a complaint</h2><form id="assignForm" class="rd-form-grid"><label>Complaint<select name="complaint" required>${data.map(x=>`<option value="${esc(x.id)}">${esc(x.title)} — ${esc(x.status)}</option>`).join('')}</select></label><label>Staff member<select name="staff" required>${(staff||[]).map(x=>`<option value="${esc(x.id)}">${esc(x.full_name||x.email)}</option>`).join('')}</select></label><div class="rd-span-2 rd-form-actions"><p id="assignMsg" class="rd-inline-message"></p><button class="rd-btn rd-btn-primary" type="submit" ${!data.length||!staff?.length?'disabled':''}>Save assignment</button></div></form>${!staff?.length?'<p class="rd-inline-message">No staff accounts are registered yet.</p>':''}</div>`;
          $('#assignForm')?.addEventListener('submit',async ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget);const {error}=await client.from('resolvedesk_complaints').update({assigned_to:f.get('staff')}).eq('id',f.get('complaint'));if(!error)client.functions.invoke('send-complaint-notification',{body:{complaint_id:f.get('complaint'),event:'assigned'}}).catch(err=>console.warn('Email/push notification delivery:',err));show($('#assignMsg'),error?error.message:'Staff assignment saved.',!!error);});
        } else {
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">COMPLAINT RECORDS</span><h1>${role==='staff'?'Assigned complaints':role==='user'?'My complaints':'All complaints'}</h1><p>Review complaint details and current status.</p></section><section class="rd-card"><div class="rd-list-tools"><input id="complaintSearch" type="search" placeholder="Search title, category or ID…" aria-label="Search complaints"><select id="complaintStatusFilter" aria-label="Filter by status"><option value="">All statuses</option><option>Pending</option><option>In Progress</option><option>Resolved</option><option>Rejected</option></select></div><div id="complaintTableHost">${complaintTable(data)}</div></section>`;
          const applyComplaintFilters=()=>{const term=($('#complaintSearch')?.value||'').toLowerCase();const st=$('#complaintStatusFilter')?.value||'';const filtered=data.filter(x=>(!st||x.status===st)&&(!term||[x.title,x.category,x.id].some(v=>String(v||'').toLowerCase().includes(term))));$('#complaintTableHost').innerHTML=complaintTable(filtered);};
          $('#complaintSearch')?.addEventListener('input',applyComplaintFilters);$('#complaintStatusFilter')?.addEventListener('change',applyComplaintFilters);
        }
      };

      nav.addEventListener('click',e=>{const a=e.target.closest('[data-view]');if(a){e.preventDefault();nav.querySelectorAll('a').forEach(x=>x.classList.toggle('active',x===a));render(a.dataset.view).catch(err=>{root.innerHTML=`<section class="rd-card"><h2>Unable to load this section</h2><p>${esc(err.message)}</p></section>`;});}});
      root.addEventListener('click',e=>{const a=e.target.closest('[data-view]');if(a){e.preventDefault();render(a.dataset.view);} const b=e.target.closest('[data-complaint]');if(b){const x=rows.find(r=>String(r.id)===b.dataset.complaint);if(x)openComplaint(x);}});
      const modal=$('#complaintModal'), details=$('#complaintDetails');
      function openComplaint(x){
        $('#complaintModalTitle').textContent=x.title;
        details.innerHTML=`<div><small>Category</small><b>${esc(x.category)}</b></div><div><small>Priority</small><b>${esc(x.priority)}</b></div><div><small>Status</small><b>${esc(x.status)}</b></div><div><small>Submitted</small><b>${date(x.created_at)}</b></div><div class="rd-detail-wide"><small>Description</small><p>${esc(x.description)}</p></div>${['admin','manager','staff'].includes(role)?`<div class="rd-detail-wide"><label class="rd-status-editor">Update status<select id="detailStatus"><option ${x.status==='Pending'?'selected':''}>Pending</option><option ${x.status==='In Progress'?'selected':''}>In Progress</option><option ${x.status==='Resolved'?'selected':''}>Resolved</option><option ${x.status==='Rejected'?'selected':''}>Rejected</option></select></label><p id="detailStatusMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" id="saveComplaintStatus" type="button">Save status</button></div>`:''}`;
        modal.classList.add('open'); modal.setAttribute('aria-hidden','false');
        $('#saveComplaintStatus')?.addEventListener('click',async()=>{const btn=$('#saveComplaintStatus');btn.disabled=true;try{const status=$('#detailStatus').value;const {error}=await client.from('resolvedesk_complaints').update({status,updated_at:new Date().toISOString()}).eq('id',x.id);if(error)throw error;x.status=status;show($('#detailStatusMessage'),'Status updated successfully.');client.functions.invoke('send-complaint-notification',{body:{complaint_id:x.id,event:'status_updated'}}).catch(err=>console.warn('Email/push notification delivery:',err));await loadComplaints();}catch(ex){show($('#detailStatusMessage'),ex.message,true);}finally{btn.disabled=false;}});
      }
      const closeComplaint=()=>{modal?.classList.remove('open');modal?.setAttribute('aria-hidden','true');};
      $('#closeComplaint')?.addEventListener('click',closeComplaint); $('#closeComplaintButton')?.addEventListener('click',closeComplaint);
      modal?.addEventListener('click',e=>{if(e.target===modal)closeComplaint();});

      // Profile editing: name is stored in profiles; email changes go through Supabase Auth.
      const profileModal=$('#profileModal'), profileForm=$('#profileForm');
      const openProfile=()=>{
        $('#profileName').value=profile.full_name||'';
        $('#profileEmail').value=profile.email||user.email||'';
        $('#profileRole').value=labels[role];
        renderAvatar(profile.avatar_url, profile.full_name);
        $('#profilePhoto').value='';
        profileModal.classList.add('open');profileModal.setAttribute('aria-hidden','false');
      };
      const closeProfile=()=>{profileModal?.classList.remove('open');profileModal?.setAttribute('aria-hidden','true');};
      $('#editProfileBtn')?.addEventListener('click',openProfile);
      $('#closeProfile')?.addEventListener('click',closeProfile); $('#cancelProfile')?.addEventListener('click',closeProfile);
      profileModal?.addEventListener('click',e=>{if(e.target===profileModal)closeProfile();});
      profileForm?.addEventListener('submit',async e=>{
        e.preventDefault();const btn=profileForm.querySelector('[type="submit"]');btn.disabled=true;btn.textContent='Saving…';
        try{
          const full_name=$('#profileName').value.trim(), email=$('#profileEmail').value.trim().toLowerCase(), newPassword=$('#profilePassword')?.value || '';
          if(!full_name)throw new Error('Please enter your full name.');
          if(newPassword && newPassword.length<8)throw new Error('New password must contain at least 8 characters.');
          let avatar_url=profile.avatar_url || null;
          const photo=$('#profilePhoto')?.files?.[0];
          if(photo){
            if(!['image/jpeg','image/png','image/webp'].includes(photo.type))throw new Error('Choose a JPG, PNG or WebP image.');
            if(photo.size>3*1024*1024)throw new Error('Profile picture must be 3 MB or smaller.');
            const ext=photo.type==='image/png'?'png':photo.type==='image/webp'?'webp':'jpg';
            const path=`${user.id}/avatar.${ext}`;
            const {error:uploadError}=await client.storage.from('resolvedesk-avatars').upload(path,photo,{upsert:true,contentType:photo.type,cacheControl:'3600'});
            if(uploadError)throw uploadError;
            const {data:publicData}=client.storage.from('resolvedesk-avatars').getPublicUrl(path); avatar_url=publicData.publicUrl+`?v=${Date.now()}`;
          }
          const {error:profileError}=await client.from('profiles').update({full_name,avatar_url}).eq('id',user.id);
          if(profileError)throw profileError;
          let notices=['Profile saved.']; profile.avatar_url=avatar_url; renderAvatar(avatar_url,full_name);
          if(email && email!==user.email){const {error}=await client.auth.updateUser({email});if(error)throw error;notices.push('Check your new email inbox to confirm the address change.');}
          if(newPassword){const {error}=await client.auth.updateUser({password:newPassword});if(error)throw error;notices.push('Password updated.');}
          profile.full_name=full_name;$('#sideName').textContent=full_name;renderAvatar(profile.avatar_url,full_name);
          $('#profilePassword').value='';show($('#profileFormMessage'),notices.join(' '));
        }catch(ex){show($('#profileFormMessage'),ex.message,true);}
        finally{btn.disabled=false;btn.textContent='Save changes';}
      });
      // Browser push subscription. Requires HTTPS, a service worker and a configured VAPID public key.
      const pushToggle=$('#pushNotificationsToggle');
      if(pushToggle && 'serviceWorker' in navigator && 'PushManager' in window){
        try{const reg=await navigator.serviceWorker.register('service-worker.js');const existing=await reg.pushManager.getSubscription();pushToggle.checked=!!existing;}
        catch(ex){console.warn('Push setup unavailable:',ex.message);pushToggle.disabled=true;}
        pushToggle.addEventListener('change',async()=>{
          try{
            if(pushToggle.checked){
              const vapid=window.RESOLVEDESK_VAPID_PUBLIC_KEY;
              if(!vapid)throw new Error('Push notifications are not configured yet. Add the VAPID public key to supabase-config.js.');
              const permission=await Notification.requestPermission();if(permission!=='granted')throw new Error('Browser notification permission was not granted.');
              const reg=await navigator.serviceWorker.ready;const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(vapid.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))});
              const {error}=await client.from('resolvedesk_push_subscriptions').upsert({user_id:user.id,subscription:sub.toJSON()},{onConflict:'user_id,endpoint'});if(error)throw error;
              show($('#profileFormMessage'),'Browser push notifications enabled.');
            }else{const reg=await navigator.serviceWorker.ready;const sub=await reg.pushManager.getSubscription();if(sub){await client.from('resolvedesk_push_subscriptions').delete().eq('user_id',user.id).eq('endpoint',sub.endpoint);await sub.unsubscribe();}show($('#profileFormMessage'),'Browser push notifications disabled.');}
          }catch(ex){pushToggle.checked=!pushToggle.checked;show($('#profileFormMessage'),ex.message,true);}
        });
      } else if(pushToggle){pushToggle.disabled=true;}
      $('#logoutBtn')?.addEventListener('click',async e=>{e.preventDefault();await client.auth.signOut();location.replace('login.html');});
      await render('overview');
      nav.querySelector('[data-view="overview"]')?.classList.add('active');
    } catch(ex) { root.innerHTML=`<section class="rd-card"><h2>Unable to load workspace</h2><p>${esc(ex.message)}</p></section>`; }
  })();
})();
