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
        admin:[['Overview','overview'],['All complaints','complaints'],['User management','users'],['Manager Management','managers'],['Staff Management','staff'],['Role & Permission','permissions']],
        manager:[['Overview','overview'],['Department complaints','complaints'],['Staff assignments','assignments']],
        staff:[['Overview','overview'],['Assigned complaints','complaints']],
        user:[['Overview','overview'],['Submit complaint','new'],['My complaints','complaints'],['Track complaint','track'],['Support a complaint','support'],['My statistics','statistics']]
      };
      nav.innerHTML = menus[role].map(([label,key]) => `<a href="#${key}" data-view="${key}"><span class="rd-nav-dot"></span>${esc(label)}</a>`).join('');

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
      const dateTime = v => v ? new Date(v).toLocaleString() : '—';
      const statusClass = s => String(s||'pending').toLowerCase().replace(/\s+/g,'-');
      const card = (label,value,caption) => `<article class="rd-stat"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(caption)}</small></article>`;
      const complaintTable = data => `<div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Complaint</th><th>Category</th><th>Priority</th><th>Status</th><th>Submitted</th><th>Action</th></tr></thead><tbody>${data.map(x=>`<tr><td><b>${esc(x.title)}</b><small class="rd-cell-sub">#${esc(String(x.id).slice(0,8))}</small></td><td>${esc(x.category)}</td><td><span class="rd-priority ${statusClass(x.priority)}">${esc(x.priority)}</span></td><td><span class="rd-status ${statusClass(x.status)}">${esc(x.status)}</span></td><td>${date(x.created_at)}</td><td><button class="rd-btn rd-btn-light rd-small" data-complaint="${esc(x.id)}" type="button">View</button></td></tr>`).join('') || `<tr><td colspan="6" class="rd-empty">No complaint records yet.</td></tr>`}</tbody></table></div>`;

      const render = async view => {
        root.innerHTML = '<section class="rd-card rd-loading">Loading your workspace…</section>';
        if (view === 'new' && role === 'user') {
          root.innerHTML = `<section class="rd-page-heading"><span class="rd-eyebrow">NEW REQUEST</span><h1>Submit a complaint</h1><p>Share the details and our team will review your concern.</p></section><section class="rd-card"><form id="dashComplaint" class="rd-form-grid"><label class="rd-span-2">Complaint title<input name="title" maxlength="120" required placeholder="Briefly describe your concern"></label><label>Category<select name="category"><option>Technical</option><option>Facilities</option><option>Academic</option><option>Service</option><option>Other</option></select></label><label>Priority<select name="priority"><option>Medium</option><option>Low</option><option>High</option><option>Urgent</option></select></label><label class="rd-span-2">Description<textarea name="description" rows="5" required placeholder="Provide the details that will help us resolve this issue"></textarea></label><div class="rd-span-2 rd-form-actions"><p id="dashMsg" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit">Submit complaint →</button></div></form></section>`;
          $('#dashComplaint').addEventListener('submit', async ev => {
            ev.preventDefault(); const btn=ev.currentTarget.querySelector('[type="submit"]'); btn.disabled=true; btn.textContent='Submitting…';
            try { const f=new FormData(ev.currentTarget); const {error}=await client.from('resolvedesk_complaints').insert({user_id:user.id,title:String(f.get('title')).trim(),category:String(f.get('category')),priority:String(f.get('priority')),description:String(f.get('description')).trim(),status:'Pending'}); if(error)throw error; show($('#dashMsg'),'Complaint submitted successfully.'); ev.currentTarget.reset(); }
            catch(ex){show($('#dashMsg'),ex.message,true);} finally{btn.disabled=false;btn.textContent='Submit complaint →';}
          });
          return;
        }
        const data = await loadComplaints();
        if (role === 'user' && view === 'track') {
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">COMPLAINT TRACKING</span><h1>Track a complaint</h1><p>Search your complaints by title or complaint reference.</p></section><section class="rd-card"><div class="rd-list-tools"><input id="userTrackSearch" type="search" placeholder="Enter complaint title or ID…" aria-label="Search your complaints"></div><div id="userTrackResults">${complaintTable(data)}</div></section>`;
          const filter=()=>{const term=($('#userTrackSearch')?.value||'').trim().toLowerCase();const found=data.filter(x=>!term||[x.title,x.category,x.id].some(v=>String(v||'').toLowerCase().includes(term)));$('#userTrackResults').innerHTML=complaintTable(found);};
          $('#userTrackSearch')?.addEventListener('input',filter);
          return;
        }
        if (role === 'user' && view === 'statistics') {
          const total=data.length, pending=data.filter(x=>x.status==='Pending').length, progress=data.filter(x=>x.status==='In Progress').length, resolved=data.filter(x=>['Resolved','Closed'].includes(x.status)).length;
          const categories=[...new Set(data.map(x=>x.category).filter(Boolean))];
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">YOUR ACTIVITY</span><h1>My statistics</h1><p>A personal summary of your submitted complaints.</p></section><section class="rd-stats">${card('Total complaints',total,'All submissions')}${card('Pending',pending,'Awaiting review')}${card('In progress',progress,'Being handled')}${card('Resolved',resolved,'Completed')}</section><section class="rd-card"><div class="rd-section-head"><div><h2>Category breakdown</h2><p>Your complaint submissions by category</p></div></div>${categories.length?categories.map(cat=>{const n=data.filter(x=>x.category===cat).length;const pct=Math.round(n/Math.max(total,1)*100);return `<div class="rd-user-stat-row"><div><b>${esc(cat)}</b><span>${n} complaint${n===1?'':'s'} · ${pct}%</span></div><div class="rd-user-stat-track"><i style="width:${pct}%"></i></div></div>`;}).join(''):'<p class="rd-empty">No category data yet.</p>'}</section>`;
          return;
        }
        if (role === 'user' && view === 'support') {
          const {data:items,error:supportError}=await client.rpc('resolvedesk_get_supportable_complaints');
          if(supportError) throw supportError;
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">COMMUNITY SUPPORT</span><h1>Support a complaint</h1><p>Use “Me Too” to show that another user is facing the same issue.</p></section><section class="rd-card"><div class="rd-list-tools"><input id="supportSearch" type="search" placeholder="Search by title or category…" aria-label="Search complaints"></div><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Complaint</th><th>Category</th><th>Priority</th><th>Status</th><th>Support</th></tr></thead><tbody id="supportRows">${(items||[]).map(x=>`<tr data-support-search="${esc((x.title||'')+' '+(x.category||''))}"><td><b>${esc(x.title)}</b><small class="rd-cell-sub">#${esc(String(x.id).slice(0,8))}</small></td><td>${esc(x.category)}</td><td>${esc(x.priority)}</td><td><span class="rd-status ${statusClass(x.status)}">${esc(x.status)}</span></td><td><button class="rd-btn ${x.supported_by_me?'rd-btn-light':'rd-btn-primary'} rd-small" type="button" data-support-toggle="${esc(x.id)}">${x.supported_by_me?'Remove Me Too':'Me Too'} · ${Number(x.support_count)||0}</button></td></tr>`).join('')||'<tr><td colspan="5" class="rd-empty">No other open complaints are available for support.</td></tr>'}</tbody></table></div><p id="supportMessage" class="rd-inline-message" aria-live="polite"></p></section>`;
          $('#supportSearch')?.addEventListener('input',ev=>{const q=ev.target.value.trim().toLowerCase();$('#supportRows')?.querySelectorAll('tr[data-support-search]').forEach(tr=>tr.hidden=!tr.dataset.supportSearch.toLowerCase().includes(q));});
          $('#supportRows')?.addEventListener('click',async ev=>{const btn=ev.target.closest('[data-support-toggle]');if(!btn)return;btn.disabled=true;try{const {data:added,error}=await client.rpc('resolvedesk_toggle_complaint_support',{p_complaint_id:btn.dataset.supportToggle});if(error)throw error;const {data:updated,error:reloadError}=await client.rpc('resolvedesk_get_supportable_complaints');if(reloadError)throw reloadError;const x=(updated||[]).find(r=>String(r.id)===btn.dataset.supportToggle);if(x){btn.textContent=`${x.supported_by_me?'Remove Me Too':'Me Too'} · ${Number(x.support_count)||0}`;btn.className=`rd-btn ${x.supported_by_me?'rd-btn-light':'rd-btn-primary'} rd-small`; }show($('#supportMessage'),added?'Your support was added.':'Your support was removed.');}catch(ex){show($('#supportMessage'),ex.message,true);}finally{btn.disabled=false;}});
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

        if (role === 'admin' && ['managers','staff'].includes(view)) {
          const selectedRole = view === 'managers' ? 'manager' : 'staff';
          const heading = view === 'managers' ? 'Manager Management' : 'Staff Management';
          const {data:people,error:peopleError}=await client.from('profiles')
            .select('id,full_name,email,role,account_status,created_at')
            .eq('role',selectedRole).order('created_at',{ascending:false});
          if(peopleError) throw peopleError;
          const peopleRows=people||[];
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ADMINISTRATOR WORKSPACE</span><h1>${heading}</h1><p>Review ${selectedRole} accounts and manage their access status.</p></section>
          <section class="rd-card"><div class="rd-section-head"><div><h2>${heading}</h2><p>${peopleRows.length} ${selectedRole} account(s)</p></div></div>
          <div class="rd-list-tools"><input id="rolePeopleSearch" type="search" placeholder="Search by name or email…" aria-label="Search accounts"><select id="rolePeopleStatus"><option value="">All statuses</option><option value="active">Active</option><option value="pending">Pending</option><option value="blocked">Blocked</option><option value="rejected">Rejected</option></select></div>
          <p id="rolePeopleMessage" class="rd-inline-message" aria-live="polite"></p>
          <div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Account status</th><th>Change status</th><th>Action</th></tr></thead><tbody id="rolePeopleRows">
          ${peopleRows.map(person=>{const st=String(person.account_status||'active').toLowerCase();return `<tr data-person-id="${esc(person.id)}" data-search="${esc(((person.full_name||'')+' '+(person.email||'')).toLowerCase())}" data-status="${esc(st)}"><td><b>${esc(person.full_name||'—')}</b></td><td>${esc(person.email||'—')}</td><td>${esc(labels[person.role]||person.role)}</td><td><span class="rd-status ${statusClass(st)}">${esc(st)}</span></td><td><select class="rd-person-status" aria-label="Account status">${['active','pending','blocked','rejected'].map(v=>`<option value="${v}" ${st===v?'selected':''}>${v[0].toUpperCase()+v.slice(1)}</option>`).join('')}</select></td><td><button class="rd-btn rd-btn-primary rd-small" type="button" data-save-person>Status update</button></td></tr>`;}).join('')||'<tr><td colspan="6" class="rd-empty">No accounts found for this role.</td></tr>'}
          </tbody></table></div></section>`;
          const host=$('#rolePeopleRows');
          const filterPeople=()=>{const term=($('#rolePeopleSearch')?.value||'').trim().toLowerCase();const st=$('#rolePeopleStatus')?.value||'';host?.querySelectorAll('[data-person-id]').forEach(tr=>{tr.hidden=!(tr.dataset.search.includes(term)&&(!st||tr.dataset.status===st));});};
          $('#rolePeopleSearch')?.addEventListener('input',filterPeople);
          $('#rolePeopleStatus')?.addEventListener('change',filterPeople);
          host?.addEventListener('click',async ev=>{
            const btn=ev.target.closest('[data-save-person]');if(!btn)return;
            const tr=btn.closest('[data-person-id]');const personId=tr.dataset.personId;const nextStatus=tr.querySelector('.rd-person-status').value;
            if(personId===user.id){show($('#rolePeopleMessage'),'You cannot change your own account status here.',true);return;}
            btn.disabled=true;btn.textContent='Saving…';
            try{
              const {error}=await client.rpc('resolvedesk_admin_set_account_status',{p_user_id:personId,p_status:nextStatus,p_note:`Updated from ${heading}.`});
              if(error)throw error;
              tr.dataset.status=nextStatus;
              tr.children[3].innerHTML=`<span class="rd-status ${statusClass(nextStatus)}">${esc(nextStatus)}</span>`;
              show($('#rolePeopleMessage'),`${heading}: account status updated successfully.`);
              filterPeople();
            }catch(ex){show($('#rolePeopleMessage'),ex.message,true);}
            finally{btn.disabled=false;btn.textContent='Status update';}
          });
          return;
        }
        if (role === 'admin' && view === 'permissions') {
          const {data:people,error:peopleError}=await client.from('profiles')
            .select('id,full_name,email,role,account_status').order('email',{ascending:true});
          if(peopleError) throw peopleError;
          const peopleRows=people||[];
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ADMINISTRATOR WORKSPACE</span><h1>Role & Permission</h1><p>Manage workspace roles. Public registrations are created with the User role.</p></section>
          <section class="rd-card"><div class="rd-section-head"><div><h2>Role directory</h2><p>Assign User, Staff, Manager or Administrator access.</p></div><span>${peopleRows.length} accounts</span></div>
          <div class="rd-list-tools"><input id="permissionSearch" type="search" placeholder="Search by name or email…" aria-label="Search accounts"></div>
          <p id="permissionMessage" class="rd-inline-message" aria-live="polite"></p>
          <div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Name</th><th>Email</th><th>Account status</th><th>Workspace role</th><th>Action</th></tr></thead><tbody id="permissionRows">
          ${peopleRows.map(person=>`<tr data-person-id="${esc(person.id)}" data-search="${esc(((person.full_name||'')+' '+(person.email||'')).toLowerCase())}"><td><b>${esc(person.full_name||'—')}</b></td><td>${esc(person.email||'—')}</td><td>${esc(person.account_status||'active')}</td><td><select class="rd-permission-role" aria-label="Workspace role" ${person.id===user.id?'disabled':''}>${['user','staff','manager','admin'].map(v=>`<option value="${v}" ${person.role===v?'selected':''}>${esc(labels[v])}</option>`).join('')}</select></td><td><button class="rd-btn rd-btn-primary rd-small" type="button" data-save-role ${person.id===user.id?'disabled title="You cannot change your own role."':''}>Save role</button></td></tr>`).join('')||'<tr><td colspan="5" class="rd-empty">No accounts found.</td></tr>'}
          </tbody></table></div></section>`;
          const host=$('#permissionRows');
          $('#permissionSearch')?.addEventListener('input',ev=>{const term=ev.target.value.trim().toLowerCase();host?.querySelectorAll('[data-person-id]').forEach(tr=>tr.hidden=!tr.dataset.search.includes(term));});
          host?.addEventListener('click',async ev=>{
            const btn=ev.target.closest('[data-save-role]');if(!btn)return;
            const tr=btn.closest('[data-person-id]');const personId=tr.dataset.personId;const nextRole=tr.querySelector('.rd-permission-role').value;
            if(personId===user.id){show($('#permissionMessage'),'You cannot change your own role.',true);return;}
            btn.disabled=true;btn.textContent='Saving…';
            try{
              const {error}=await client.rpc('resolvedesk_admin_set_role',{p_user_id:personId,p_role:nextRole});
              if(error)throw error;
              show($('#permissionMessage'),'Workspace role updated successfully.');
            }catch(ex){show($('#permissionMessage'),ex.message,true);}
            finally{btn.disabled=false;btn.textContent='Save role';}
          });
          return;
        }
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
        details.innerHTML=`<div class="rd-detail-item"><small>Category</small><b>${esc(x.category)}</b></div><div class="rd-detail-item"><small>Priority</small><b>${esc(x.priority)}</b></div><div class="rd-detail-item"><small>Status</small><b>${esc(x.status)}</b></div><div class="rd-detail-item"><small>Submitted</small><b>${date(x.created_at)}</b></div><div class="rd-detail-description"><b>Description</b><p>${esc(x.description)}</p></div>${role==='user'?`<div class="rd-detail-wide rd-user-actions"><button class="rd-btn rd-btn-light" id="userEditComplaint" type="button" ${x.status!=='Pending'?'disabled':''}>Edit complaint</button><button class="rd-btn rd-btn-light" id="userReminderComplaint" type="button" ${['Resolved','Closed','Rejected','Cancelled'].includes(x.status)?'disabled':''}>Send reminder</button>${['Resolved','Closed'].includes(x.status)?`<button class="rd-btn rd-btn-light" id="userFeedbackComplaint" type="button">Rate & feedback</button><button class="rd-btn rd-btn-light" id="userReopenComplaint" type="button">Reopen complaint</button>`:''}${['Pending','In Progress'].includes(x.status)?`<button class="rd-btn rd-btn-danger" id="userCancelComplaint" type="button">Cancel complaint</button>`:''}</div><div id="userComplaintActionHost" class="rd-detail-wide"></div>`:''}${['admin','manager','staff'].includes(role)?`<div class="rd-detail-wide"><label class="rd-status-editor">Update status<select id="detailStatus"><option ${x.status==='Pending'?'selected':''}>Pending</option><option ${x.status==='In Progress'?'selected':''}>In Progress</option><option ${x.status==='Resolved'?'selected':''}>Resolved</option><option ${x.status==='Closed'?'selected':''}>Closed</option><option ${x.status==='Rejected'?'selected':''}>Rejected</option></select></label><p id="detailStatusMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" id="saveComplaintStatus" type="button">Save status</button></div>`:''}<div class="rd-detail-wide"><h3>Activity history</h3><div id="userComplaintHistory" class="rd-history-list">Loading history…</div></div><div class="rd-detail-wide"><h3>Conversation</h3><div id="userComplaintReplies" class="rd-history-list">Loading messages…</div><form id="userReplyForm" class="rd-reply-form"><textarea name="message" rows="2" maxlength="2000" required placeholder="Write a message…"></textarea><button class="rd-btn rd-btn-primary" type="submit">Send reply</button></form><p id="userReplyMessage" class="rd-inline-message"></p></div>`;
        modal.classList.add('open'); modal.setAttribute('aria-hidden','false');
        const historyHost=$('#userComplaintHistory'), repliesHost=$('#userComplaintReplies');
        if(historyHost){client.from('complaint_history').select('action,description,old_status,new_status,created_at').eq('complaint_id',x.id).order('created_at',{ascending:false}).then(({data,error})=>{historyHost.innerHTML=error?`<p class="rd-empty">${esc(error.message)}</p>`:(data||[]).map(h=>`<article class="rd-history-item"><b>${esc(h.action)}</b><p>${esc(h.description||[h.old_status,h.new_status].filter(Boolean).join(' → '))}</p><small>${dateTime(h.created_at)}</small></article>`).join('')||'<p class="rd-empty">No activity history yet.</p>';});}
        if(repliesHost){client.from('complaint_replies').select('id,sender_id,message,created_at').eq('complaint_id',x.id).order('created_at',{ascending:true}).then(({data,error})=>{repliesHost.innerHTML=error?`<p class="rd-empty">${esc(error.message)}</p>`:(data||[]).map(r=>`<article class="rd-history-item"><b>${r.sender_id===user.id?'You':'Workspace team'}</b><p>${esc(r.message)}</p><small>${dateTime(r.created_at)}</small></article>`).join('')||'<p class="rd-empty">No messages yet.</p>';});}
        $('#userReplyForm')?.addEventListener('submit',async ev=>{ev.preventDefault();const btn=ev.currentTarget.querySelector('button');btn.disabled=true;try{const message=new FormData(ev.currentTarget).get('message').toString().trim();const {error}=await client.from('complaint_replies').insert({complaint_id:x.id,sender_id:user.id,message});if(error)throw error;ev.currentTarget.reset();show($('#userReplyMessage'),'Message sent.');const {data}=await client.from('complaint_replies').select('id,sender_id,message,created_at').eq('complaint_id',x.id).order('created_at',{ascending:true});repliesHost.innerHTML=(data||[]).map(r=>`<article class="rd-history-item"><b>${r.sender_id===user.id?'You':'Workspace team'}</b><p>${esc(r.message)}</p><small>${dateTime(r.created_at)}</small></article>`).join('');}catch(ex){show($('#userReplyMessage'),ex.message,true);}finally{btn.disabled=false;}});
        $('#userReminderComplaint')?.addEventListener('click',async()=>{const message=prompt('Write a short reminder for the team (optional):')||'Please review my complaint update.';try{const {error}=await client.from('complaint_reminders').insert({complaint_id:x.id,user_id:user.id,message});if(error)throw error;show($('#userComplaintActionHost'),'Reminder sent to the workspace team.');}catch(ex){show($('#userComplaintActionHost'),ex.message,true);}});
        $('#userFeedbackComplaint')?.addEventListener('click',()=>{const host=$('#userComplaintActionHost');host.innerHTML=`<form id="userFeedbackForm" class="rd-feedback-form"><label>Rating<select name="rating" required><option value="5">5 - Excellent</option><option value="4">4 - Good</option><option value="3">3 - Average</option><option value="2">2 - Poor</option><option value="1">1 - Very poor</option></select></label><label>Feedback<textarea name="feedback" rows="3" maxlength="1500" placeholder="Share your experience (optional)"></textarea></label><button class="rd-btn rd-btn-primary" type="submit">Submit feedback</button></form><p id="userFeedbackMessage" class="rd-inline-message"></p>`;$('#userFeedbackForm')?.addEventListener('submit',async ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget);const {error}=await client.from('complaint_feedback').insert({complaint_id:x.id,user_id:user.id,rating:Number(f.get('rating')),feedback:String(f.get('feedback')||'').trim()});show($('#userFeedbackMessage'),error?error.message:'Thank you for your feedback.',!!error);if(!error)ev.currentTarget.querySelector('button').disabled=true;});});
        $('#userEditComplaint')?.addEventListener('click',()=>{const host=$('#userComplaintActionHost');host.innerHTML=`<form id="userEditComplaintForm" class="rd-form-grid"><label class="rd-span-2">Title<input name="title" maxlength="120" required value="${esc(x.title)}"></label><label>Category<input name="category" maxlength="80" required value="${esc(x.category)}"></label><label>Priority<select name="priority">${['Low','Medium','High','Urgent'].map(v=>`<option ${x.priority===v?'selected':''}>${v}</option>`).join('')}</select></label><label class="rd-span-2">Description<textarea name="description" rows="4" required>${esc(x.description)}</textarea></label><div class="rd-span-2"><button class="rd-btn rd-btn-primary" type="submit">Save changes</button></div></form><p id="userEditMessage" class="rd-inline-message"></p>`;$('#userEditComplaintForm')?.addEventListener('submit',async ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget);const {error}=await client.rpc('resolvedesk_user_update_complaint',{p_complaint_id:x.id,p_title:String(f.get('title')).trim(),p_category:String(f.get('category')).trim(),p_priority:String(f.get('priority')),p_description:String(f.get('description')).trim()});show($('#userEditMessage'),error?error.message:'Complaint updated successfully.',!!error);if(!error){Object.assign(x,{title:String(f.get('title')).trim(),category:String(f.get('category')).trim(),priority:String(f.get('priority')),description:String(f.get('description')).trim()});await loadComplaints();}});});
        $('#userCancelComplaint')?.addEventListener('click',async()=>{if(!confirm('Are you sure you want to cancel this complaint?'))return;const reason=prompt('Reason for cancellation (optional):')||'';const {error}=await client.rpc('resolvedesk_user_cancel_complaint',{p_complaint_id:x.id,p_reason:reason});if(error){show($('#userComplaintActionHost'),error.message,true);return;}x.status='Cancelled';show($('#userComplaintActionHost'),'Complaint cancelled.');await loadComplaints();});
        $('#userReopenComplaint')?.addEventListener('click',async()=>{const reason=prompt('Why do you want to reopen this complaint?')||'';if(!reason.trim()){show($('#userComplaintActionHost'),'Please provide a reason to reopen.',true);return;}const {error}=await client.rpc('resolvedesk_user_reopen_complaint',{p_complaint_id:x.id,p_reason:reason});if(error){show($('#userComplaintActionHost'),error.message,true);return;}x.status='Reopened';show($('#userComplaintActionHost'),'Complaint reopened successfully.');await loadComplaints();});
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
