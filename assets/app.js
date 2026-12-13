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
      const actualRole = String(profile.role || '').toLowerCase().trim();
      if (actualRole !== role) {
        await client.auth.signOut();
        throw new Error(`This account is registered as ${labels[actualRole] || actualRole}. Select the matching role.`);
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
      role = String(profile.role || '').toLowerCase().trim();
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
          {label:'Overview',key:'overview'},
          {label:'User Management',key:'users'},
          {label:'Complaint Management',key:'complaints'},
          {label:'Manager Management',group:'manager-group',items:[['All Managers','managers'],['Add Manager','add-manager'],['Manager Activity','manager-activity']]},
          {label:'Staff Management',group:'staff-group',items:[['All Staff','staff-list'],['Add Staff','add-staff'],['Assign Staff','assignments'],['Staff Activity','staff-activity']]},
          {label:'Role & Permission',group:'roles-group',items:[['All Roles','roles'],['Create Role','roles'],['Manage Permissions','permissions'],['Assign Roles','users']]},
          {label:'Settings',group:'settings-group',items:[['General Settings','general-settings'],['Profile Settings','profile-settings'],['Security Settings','security-settings']]},
          {label:'Notifications',group:'notifications-group',items:[['All Notifications','notifications'],['Send Notification','send-notification'],['Notification History','notification-history']]},
          {label:'Reports',key:'reports'}
        ],
        manager:[{label:'Overview',key:'overview'},{label:'Department complaints',key:'complaints'},{label:'Staff assignments',key:'assignments'}],
        staff:[{label:'Overview',key:'overview'},{label:'Assigned complaints',key:'complaints'}],
        user:[{label:'Overview',key:'overview'},{label:'My complaints',key:'complaints'},{label:'New complaint',key:'new'}]
      };
      nav.innerHTML = menus[role].map(item => item.group
        ? `<section class="rd-nav-group rd-nav-accordion"><button class="rd-nav-group-toggle" type="button" aria-expanded="false" aria-controls="${item.group}"><span class="rd-nav-dot"></span><span>${esc(item.label)}</span><b class="rd-nav-chevron">⌄</b></button><div class="rd-nav-submenu" id="${item.group}">${item.items.map(([label,key])=>`<a href="#${key}" data-view="${key}">${esc(label)}</a>`).join('')}</div></section>`
        : `<a href="#${item.key}" data-view="${item.key}"><span class="rd-nav-dot"></span>${esc(item.label)}</a>`).join('');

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
      const complaintTable = data => `<div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Complaint</th><th>Category</th><th>Priority</th><th>Status</th><th>Submitted</th><th>Action</th></tr></thead><tbody>${data.map(x=>`<tr><td><b>${esc(x.title)}</b><small class="rd-cell-sub">#${esc(String(x.id).slice(0,8))}</small></td><td>${esc(x.category)}</td><td><span class="rd-priority ${statusClass(x.priority)}">${esc(x.priority)}</span></td><td><span class="rd-status ${statusClass(x.status)}">${esc(x.status)}</span></td><td>${date(x.created_at)}</td><td><button class="rd-btn rd-btn-light rd-small" data-complaint="${esc(x.id)}" type="button">View</button>${role==='user' && x.status==='Pending' ? ` <button class="rd-btn rd-btn-light rd-small" data-edit-complaint="${esc(x.id)}" type="button">Edit</button> <button class="rd-btn rd-btn-light rd-small" data-cancel-complaint="${esc(x.id)}" type="button">Cancel</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="6" class="rd-empty">No complaint records yet.</td></tr>`}</tbody></table></div>`;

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
        if (role === 'admin' && ['managers','add-manager','manager-activity','staff-list','add-staff','staff-activity','roles','permissions','general-settings','profile-settings','security-settings','notifications','send-notification','notification-history','reports'].includes(view)) {
          const adminComplaintData = await loadComplaints();
          const directoryView = view === 'managers' || view === 'add-manager' || view === 'manager-activity' || view === 'staff-list' || view === 'add-staff' || view === 'staff-activity';
          if (directoryView) {
            const targetRole = view.startsWith('manager') || view === 'managers' || view === 'add-manager' ? 'manager' : 'staff';
            const title = targetRole === 'manager' ? 'Manager Management' : 'Staff Management';
            const {data:people,error:peopleError}=await client.from('profiles').select('id,full_name,email,role').eq('role',targetRole).order('full_name');
            if (peopleError) throw peopleError;
            if (view === 'manager-activity' || view === 'staff-activity') {
              const activityRows = adminComplaintData.filter(x => targetRole === 'manager' ? true : !!x.assigned_to);
              root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ADMINISTRATION</span><h1>${title} Activity</h1><p>Recent complaint activity visible in the workspace.</p></section><section class="rd-stats">${card('Team members',(people||[]).length,'Active profiles')}${card('Visible complaints',activityRows.length,'Complaint records')}${card('In progress',activityRows.filter(x=>x.status==='In Progress').length,'Currently being handled')}${card('Resolved',activityRows.filter(x=>x.status==='Resolved').length,'Completed')}</section><section class="rd-card">${complaintTable(activityRows)}</section>`;
            } else {
              const addMode = view === 'add-manager' || view === 'add-staff';
              root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ADMINISTRATION</span><h1>${addMode?'Add '+(targetRole==='manager'?'Manager':'Staff'): 'All '+(targetRole==='manager'?'Managers':'Staff')}</h1><p>${addMode?'Promote an existing registered account to this workspace role.':'View registered team members and their account details.'}</p></section>${addMode?`<section class="rd-card"><form id="promoteRoleForm" class="rd-form-grid"><label class="rd-span-2">Registered account<select name="account" required><option value="">Select an account</option></select></label><div class="rd-span-2 rd-form-actions"><p id="promoteRoleMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit">Add ${targetRole==='manager'?'Manager':'Staff'}</button></div></form><p class="rd-inline-message">Only existing registered accounts can be promoted. New accounts must register through the normal registration page first.</p></section>`:''}<section class="rd-card"><div class="rd-section-head"><div><h2>${targetRole==='manager'?'Managers':'Staff'} directory</h2><p>${(people||[]).length} registered ${targetRole} account(s)</p></div></div><div class="rd-list-tools"><input id="teamSearch" type="search" placeholder="Search by name or email…" aria-label="Search team members"></div><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead><tbody id="teamRows">${(people||[]).map(p=>`<tr data-team-row data-search="${esc(((p.full_name||'')+' '+(p.email||'')).toLowerCase())}"><td>${esc(p.full_name||'—')}</td><td>${esc(p.email||'—')}</td><td>${esc(labels[p.role]||p.role)}</td></tr>`).join('')||`<tr><td colspan="3" class="rd-empty">No ${targetRole} accounts found.</td></tr>`}</tbody></table></div></section>`;
              $('#teamSearch')?.addEventListener('input',ev=>{const term=ev.target.value.toLowerCase();$('#teamRows')?.querySelectorAll('[data-team-row]').forEach(tr=>tr.hidden=!tr.dataset.search.includes(term));});
              if(addMode){
                const {data:candidates,error:candidateError}=await client.from('profiles').select('id,full_name,email,role').eq('role','user').order('email');
                if(candidateError) throw candidateError;
                const select=$('#promoteRoleForm select');
                (candidates||[]).filter(p=>p.id!==user.id).forEach(p=>{const option=document.createElement('option');option.value=p.id;option.textContent=`${p.full_name||'Unnamed'} — ${p.email} (${labels[p.role]||p.role})`;select.append(option);});
                $('#promoteRoleForm')?.addEventListener('submit',async ev=>{ev.preventDefault();const btn=ev.currentTarget.querySelector('[type="submit"]');btn.disabled=true;try{const id=new FormData(ev.currentTarget).get('account');if(!id)throw new Error('Select an account first.');const {error}=await client.from('profiles').update({role:targetRole}).eq('id',id);if(error)throw error;show($('#promoteRoleMessage'),`${targetRole==='manager'?'Manager':'Staff'} role assigned successfully.`);ev.currentTarget.reset();}catch(ex){show($('#promoteRoleMessage'),ex.message,true);}finally{btn.disabled=false;}});
              }
            }
            return;
          }
          if (view === 'roles' || view === 'permissions') {
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ACCESS CONTROL</span><h1>${view==='roles'?'Roles & Permissions':'Manage Permissions'}</h1><p>Review the four built-in ResolveDesk roles and their workspace access.</p></section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Role</th><th>Workspace access</th><th>Typical permissions</th></tr></thead><tbody><tr><td><b>Administrator</b></td><td>All modules</td><td>Manage accounts, team roles, complaints, settings and reports</td></tr><tr><td><b>Manager</b></td><td>Overview, department complaints, assignments</td><td>Review complaints and assign staff</td></tr><tr><td><b>Support Staff</b></td><td>Overview, assigned complaints</td><td>Work on assigned complaints and update status</td></tr><tr><td><b>User</b></td><td>Overview, own complaints, new complaint</td><td>Submit, track and respond to own complaints</td></tr></tbody></table></div><p class="rd-inline-message">Role assignment is managed from User Management. Fine-grained custom permissions are not currently stored in a separate permissions table.</p><a class="rd-btn rd-btn-primary" href="#users" data-view="users">Open User Management →</a></section>`;
            return;
          }
          if (view === 'general-settings' || view === 'profile-settings' || view === 'security-settings') {
            const settingTitle = view==='general-settings'?'General Settings':view==='profile-settings'?'Profile Settings':'Security Settings';
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORKSPACE CONFIGURATION</span><h1>${settingTitle}</h1><p>Manage your administrator account and workspace preferences.</p></section><section class="rd-card rd-admin-settings"><article><span>ACCOUNT PROFILE</span><h2>${esc(displayName)}</h2><p>${esc(profile.email||user.email||'')}</p><button class="rd-btn rd-btn-primary" id="openAdminProfile" type="button">Edit profile</button></article><article><span>SECURITY</span><h2>Password & sign-in</h2><p>Update your password and review your account details using profile settings.</p><button class="rd-btn rd-btn-light" id="openSecurityProfile" type="button">Open security settings</button></article><article><span>WORKSPACE</span><h2>ResolveDesk</h2><p>Role-based complaint management workspace.</p><small>Application preferences are currently controlled by the project configuration.</small></article></section>`;
            $('#openAdminProfile')?.addEventListener('click',openProfile);$('#openSecurityProfile')?.addEventListener('click',openProfile);
            return;
          }
          if (view === 'notifications' || view === 'notification-history' || view === 'send-notification') {
            if (view === 'send-notification') {
              root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORKSPACE UPDATES</span><h1>Send Notification</h1><p>Send a message to a registered account.</p></section><section class="rd-card"><form id="adminNoticeForm" class="rd-form-grid"><label>Recipient<select name="recipient" required><option value="">Select recipient</option></select></label><label>Title<input name="title" maxlength="120" required></label><label class="rd-span-2">Message<textarea name="message" rows="4" maxlength="1000" required></textarea></label><div class="rd-span-2 rd-form-actions"><p id="adminNoticeMessage" class="rd-inline-message"></p><button class="rd-btn rd-btn-primary" type="submit">Send notification</button></div></form></section>`;
              const {data:recipients,error:recipientError}=await client.from('profiles').select('id,full_name,email').order('email');if(recipientError)throw recipientError;
              const select=$('#adminNoticeForm select');(recipients||[]).forEach(p=>{const option=document.createElement('option');option.value=p.id;option.textContent=`${p.full_name||'User'} — ${p.email}`;select.append(option);});
              $('#adminNoticeForm')?.addEventListener('submit',async ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget);const {error}=await client.from('resolvedesk_notifications').insert({user_id:f.get('recipient'),title:String(f.get('title')).trim(),message:String(f.get('message')).trim(),is_read:false});show($('#adminNoticeMessage'),error?error.message:'Notification sent.',!!error);if(!error)ev.currentTarget.reset();});
            } else {
              const {data:notices,error:noticeError}=await client.from('resolvedesk_notifications').select('id,user_id,title,message,created_at,is_read').order('created_at',{ascending:false}).limit(100);if(noticeError)throw noticeError;
              root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORKSPACE UPDATES</span><h1>${view==='notifications'?'All Notifications':'Notification History'}</h1><p>Recent notification records in ResolveDesk.</p></section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Title</th><th>Message</th><th>Recipient ID</th><th>Date</th><th>Status</th></tr></thead><tbody>${(notices||[]).map(n=>`<tr><td><b>${esc(n.title)}</b></td><td>${esc(n.message)}</td><td><small>${esc(String(n.user_id).slice(0,8))}</small></td><td>${date(n.created_at)}</td><td>${n.is_read?'Read':'Unread'}</td></tr>`).join('')||'<tr><td colspan="5" class="rd-empty">No notifications found.</td></tr>'}</tbody></table></div></section>`;
            }
            return;
          }
          if (view === 'reports') {
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">INSIGHTS</span><h1>Workspace Reports</h1><p>Complaint performance summary based on records visible to the administrator.</p></section><section class="rd-stats">${card('Total complaints',adminComplaintData.length,'All visible records')}${card('Pending',adminComplaintData.filter(x=>x.status==='Pending').length,'Awaiting review')}${card('In progress',adminComplaintData.filter(x=>x.status==='In Progress').length,'Being handled')}${card('Resolved',adminComplaintData.filter(x=>x.status==='Resolved').length,'Completed')}</section><section class="rd-card"><h2>Complaint summary</h2>${complaintTable(adminComplaintData)}</section>`;
            return;
          }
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
        } else if (view === 'assignments' && ['manager','admin'].includes(role)) {
          const {data:staff,error:staffError}=await client.from('profiles').select('id,full_name,email').eq('role','staff').order('full_name');
          if(staffError) throw staffError;
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORK DISTRIBUTION</span><h1>Staff assignments</h1><p>Assign incoming complaints to a staff member.</p></section><section class="rd-card">${complaintTable(data)}</section><div class="rd-card rd-assignment-list"><h2>Assign a complaint</h2><form id="assignForm" class="rd-form-grid"><label>Complaint<select name="complaint" required>${data.map(x=>`<option value="${esc(x.id)}">${esc(x.title)} — ${esc(x.status)}</option>`).join('')}</select></label><label>Staff member<select name="staff" required>${(staff||[]).map(x=>`<option value="${esc(x.id)}">${esc(x.full_name||x.email)}</option>`).join('')}</select></label><div class="rd-span-2 rd-form-actions"><p id="assignMsg" class="rd-inline-message"></p><button class="rd-btn rd-btn-primary" type="submit" ${!data.length||!staff?.length?'disabled':''}>Save assignment</button></div></form>${!staff?.length?'<p class="rd-inline-message">No staff accounts are registered yet.</p>':''}</div>`;
          $('#assignForm')?.addEventListener('submit',async ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget);const {error}=await client.from('resolvedesk_complaints').update({assigned_to:f.get('staff')}).eq('id',f.get('complaint'));if(!error)client.functions.invoke('send-complaint-notification',{body:{complaint_id:f.get('complaint'),event:'assigned'}}).catch(err=>console.warn('Email/push notification delivery:',err));show($('#assignMsg'),error?error.message:'Staff assignment saved.',!!error);});
        } else {
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">COMPLAINT RECORDS</span><h1>${role==='staff'?'Assigned complaints':role==='user'?'My complaints':'All complaints'}</h1><p>Review complaint details and current status.</p></section><section class="rd-card"><div class="rd-list-tools"><input id="complaintSearch" type="search" placeholder="Search title, category or ID…" aria-label="Search complaints"><select id="complaintStatusFilter" aria-label="Filter by status"><option value="">All statuses</option><option>Pending</option><option>In Progress</option><option>Resolved</option><option>Rejected</option><option>Cancelled</option></select></div><div id="complaintTableHost">${complaintTable(data)}</div></section>`;
          const applyComplaintFilters=()=>{const term=($('#complaintSearch')?.value||'').toLowerCase();const st=$('#complaintStatusFilter')?.value||'';const filtered=data.filter(x=>(!st||x.status===st)&&(!term||[x.title,x.category,x.id].some(v=>String(v||'').toLowerCase().includes(term))));$('#complaintTableHost').innerHTML=complaintTable(filtered);};
          $('#complaintSearch')?.addEventListener('input',applyComplaintFilters);$('#complaintStatusFilter')?.addEventListener('change',applyComplaintFilters);
        }
      };

      nav.addEventListener('click',e=>{
        const toggle=e.target.closest('.rd-nav-group-toggle');
        if(toggle){const group=toggle.closest('.rd-nav-accordion');const expanded=group.classList.toggle('is-open');toggle.setAttribute('aria-expanded',String(expanded));return;}
        const a=e.target.closest('[data-view]');
        if(a){e.preventDefault();nav.querySelectorAll('a[data-view]').forEach(x=>x.classList.toggle('active',x===a));const parent=a.closest('.rd-nav-accordion');if(parent){parent.classList.add('is-open');parent.querySelector('.rd-nav-group-toggle')?.setAttribute('aria-expanded','true');}render(a.dataset.view).catch(err=>{root.innerHTML=`<section class="rd-card"><h2>Unable to load this section</h2><p>${esc(err.message)}</p></section>`;});}
      });
      root.addEventListener('click',async e=>{const a=e.target.closest('[data-view]');if(a){e.preventDefault();render(a.dataset.view);}const edit=e.target.closest('[data-edit-complaint]');if(edit){const x=rows.find(r=>r.id===edit.dataset.editComplaint);if(x){const title=prompt('Edit complaint title:',x.title);if(title===null)return;const description=prompt('Edit complaint description:',x.description);if(description===null)return;if(!title.trim()||!description.trim())return alert('Title and description are required.');const {error}=await client.from('resolvedesk_complaints').update({title:title.trim(),description:description.trim()}).eq('id',x.id).eq('user_id',user.id);if(error)alert(error.message);else{alert('Complaint updated.');await loadComplaints();render('complaints');}}}const cancel=e.target.closest('[data-cancel-complaint]');if(cancel){const x=rows.find(r=>r.id===cancel.dataset.cancelComplaint);if(x&&confirm('Cancel this complaint?')){const {error}=await client.from('resolvedesk_complaints').update({status:'Cancelled'}).eq('id',x.id).eq('user_id',user.id);if(error)alert(error.message);else{alert('Complaint cancelled.');await loadComplaints();render('complaints');}}}const b=e.target.closest('[data-complaint]');if(b){const x=rows.find(r=>String(r.id)===b.dataset.complaint);if(x)openComplaint(x);}});
      const modal=$('#complaintModal'), details=$('#complaintDetails');
      async function openComplaint(x){
        $('#complaintModalTitle').textContent=x.title;
        details.innerHTML=`<div><small>Category</small><b>${esc(x.category)}</b></div><div><small>Priority</small><b>${esc(x.priority)}</b></div><div><small>Status</small><b>${esc(x.status)}</b></div><div><small>Submitted</small><b>${date(x.created_at)}</b></div><div class="rd-detail-wide"><small>Description</small><p>${esc(x.description)}</p></div><div class="rd-detail-wide" id="rdHistory"><small>Complaint history</small><p>Loading history…</p></div><div class="rd-detail-wide" id="rdConversation"><small>Conversation</small><p>Loading replies…</p></div>${role==='user' ? `<div class="rd-detail-wide rd-user-actions"><label>Reply to team<textarea id="rdReplyText" rows="3" maxlength="2000" placeholder="Write a message…"></textarea></label><button class="rd-btn rd-btn-primary" id="rdSendReply" type="button">Send reply</button><p id="rdReplyMessage" class="rd-inline-message"></p></div>${x.status==='Resolved' || x.status==='Rejected' ? `<div class="rd-detail-wide rd-user-actions"><button class="rd-btn rd-btn-light" id="rdReopen" type="button">Reopen complaint</button><label>Rating<select id="rdRating"><option value="5">5 - Excellent</option><option value="4">4 - Good</option><option value="3">3 - Average</option><option value="2">2 - Poor</option><option value="1">1 - Very poor</option></select></label><label>Feedback<textarea id="rdFeedback" rows="2" maxlength="1500"></textarea></label><button class="rd-btn rd-btn-primary" id="rdSendFeedback" type="button">Submit feedback</button><p id="rdFeedbackMessage" class="rd-inline-message"></p></div>` : `<div class="rd-detail-wide rd-user-actions"><button class="rd-btn rd-btn-light" id="rdReminder" type="button">Send reminder</button><p id="rdActionMessage" class="rd-inline-message"></p></div>`}` : ''}${['admin','manager','staff'].includes(role)?`<div class="rd-detail-wide"><label class="rd-status-editor">Update status<select id="detailStatus"><option ${x.status==='Pending'?'selected':''}>Pending</option><option ${x.status==='In Progress'?'selected':''}>In Progress</option><option ${x.status==='Resolved'?'selected':''}>Resolved</option><option ${x.status==='Rejected'?'selected':''}>Rejected</option></select></label><p id="detailStatusMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" id="saveComplaintStatus" type="button">Save status</button></div>`:''}`;
        modal.classList.add('open'); modal.setAttribute('aria-hidden','false');
        const historyHost=$('#rdHistory'), replyHost=$('#rdConversation');
        const [hist,replies]=await Promise.all([
          client.from('complaint_history').select('old_status,new_status,comment,action,description,created_at').eq('complaint_id',x.id).order('created_at',{ascending:false}),
          client.from('complaint_replies').select('sender_id,message,created_at').eq('complaint_id',x.id).order('created_at',{ascending:true})
        ]);
        if(historyHost) historyHost.innerHTML=`<small>Complaint history</small>${hist.error?`<p>${esc(hist.error.message)}</p>`:(hist.data||[]).map(h=>`<p>${esc(h.action||'Update')}: ${esc(h.old_status||'')} → ${esc(h.new_status||'')} ${esc(h.comment||h.description||'')} <small>${date(h.created_at)}</small></p>`).join('')||'<p>No history yet.</p>'}`;
        if(replyHost) replyHost.innerHTML=`<small>Conversation</small>${replies.error?`<p>${esc(replies.error.message)}</p>`:(replies.data||[]).map(r=>`<p><b>${r.sender_id===user.id?'You':'Support team'}:</b> ${esc(r.message)} <small>${date(r.created_at)}</small></p>`).join('')||'<p>No replies yet.</p>'}`;
        $('#rdSendReply')?.addEventListener('click',async()=>{const message=$('#rdReplyText').value.trim();if(!message)return show($('#rdReplyMessage'),'Write a message first.',true);const {error}=await client.from('complaint_replies').insert({complaint_id:x.id,sender_id:user.id,message});if(error)return show($('#rdReplyMessage'),error.message,true);show($('#rdReplyMessage'),'Reply sent.');openComplaint(x);});
        $('#rdReminder')?.addEventListener('click',async()=>{const {error}=await client.from('complaint_reminders').insert({complaint_id:x.id,user_id:user.id,message:'The user is requesting an update on this complaint.'});if(error)show($('#rdActionMessage'),error.message,true);else show($('#rdActionMessage'),'Reminder sent to the team.');});
        $('#rdReopen')?.addEventListener('click',async()=>{const {error}=await client.from('resolvedesk_complaints').update({status:'Pending'}).eq('id',x.id).eq('user_id',user.id);if(error)show($('#rdFeedbackMessage'),error.message,true);else{show($('#rdFeedbackMessage'),'Complaint reopened.');x.status='Pending';await loadComplaints();}});
        $('#rdSendFeedback')?.addEventListener('click',async()=>{const rating=Number($('#rdRating').value),feedback=$('#rdFeedback').value.trim();const {error}=await client.from('complaint_feedback').upsert({complaint_id:x.id,user_id:user.id,rating,feedback},{onConflict:'complaint_id,user_id'});if(error)show($('#rdFeedbackMessage'),error.message,true);else show($('#rdFeedbackMessage'),'Thank you for your feedback.');});
        $('#saveComplaintStatus')?.addEventListener('click',async()=>{const btn=$('#saveComplaintStatus');btn.disabled=true;try{const status=$('#detailStatus').value;const {error}=await client.from('resolvedesk_complaints').update({status,updated_at:new Date().toISOString()}).eq('id',x.id);if(error)throw error;x.status=status;client.functions.invoke('send-complaint-notification',{body:{complaint_id:x.id,event:'status_updated'}}).catch(err=>console.warn('Email/push notification delivery:',err));show($('#detailStatusMessage'),'Status updated successfully.');await loadComplaints();}catch(ex){show($('#detailStatusMessage'),ex.message,true);}finally{btn.disabled=false;}});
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
              const {error}=await client.from('resolvedesk_push_subscriptions').upsert({user_id:user.id,endpoint:sub.endpoint,subscription:sub.toJSON()},{onConflict:'user_id,endpoint'});if(error)throw error;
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
