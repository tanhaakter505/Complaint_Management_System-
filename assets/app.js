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

      // Shared outline icon set for every role navigation item.
      const navIconPaths = {
        overview:'<rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="5" rx="1.2"/><rect x="14" y="11" width="7" height="10" rx="1.2"/><rect x="3" y="13" width="7" height="8" rx="1.2"/>',
        users:'<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
        complaints:'<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
        managers:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 21v-1.5A5.5 5.5 0 0 1 8 14h2a5.5 5.5 0 0 1 5.5 5.5V21M16 4.5a3.5 3.5 0 0 1 0 7M18 14a5 5 0 0 1 3.5 4.8V21"/>',
        staff:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        roles:'<path d="M12 3 4 7v5c0 5 3.4 8 8 9 4.6-1 8-4 8-9V7z"/><path d="m9 12 2 2 4-4"/>',
        settings:'<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.5.9l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8Z" transform="translate(-1 -1) scale(1.08)"/>',
        notifications:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
        reports:'<path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 6-7"/>',
        assignments:'<path d="M9 5h11M9 12h11M9 19h11"/><path d="m3 5 1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2"/>',
        progress:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        categories:'<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
        profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        add:'<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
        security:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
        history:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
        default:'<circle cx="12" cy="12" r="9"/>'
      };
      const navIcon = key => `<svg class="rd-nav-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${navIconPaths[key] || navIconPaths.default}</svg>`;
      const iconKeyFor = (label,key='') => {
        const value = `${label} ${key}`.toLowerCase();
        if (/overview|dashboard/.test(value)) return 'overview';
        if (/complaint/.test(value)) return 'complaints';
        if (/manager/.test(value)) return 'managers';
        if (/staff|assign/.test(value)) return /assign/.test(value) ? 'assignments' : 'staff';
        if (/role|permission/.test(value)) return 'roles';
        if (/setting/.test(value)) return 'settings';
        if (/notification/.test(value)) return 'notifications';
        if (/report|analytic|performance|statistic/.test(value)) return 'reports';
        if (/progress|track|task/.test(value)) return 'progress';
        if (/categor/.test(value)) return 'categories';
        if (/profile|account/.test(value)) return 'profile';
        if (/password|security/.test(value)) return 'security';
        if (/history|activity/.test(value)) return 'history';
        if (/add|new|create|send/.test(value)) return 'add';
        if (/user/.test(value)) return 'users';
        return 'default';
      };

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
        manager:[
          {section:'WORKSPACE'},
          {label:'Overview',key:'overview',icon:'⌂'},
          {label:'Department Complaints',key:'complaints',icon:'▱'},
          {label:'Assign to Staff',key:'assignments',icon:'♙'},
          {label:'Staff Assignments',key:'staff-assignments',icon:'♧'},
          {label:'Complaint Progress',key:'complaint-progress',icon:'⌁'},
          {label:'Reports & Analytics',key:'manager-reports',icon:'▥'},
          {section:'MANAGEMENT'},
          {label:'Department Management',key:'department-management',icon:'⚙'},
          {label:'Staff Management',key:'manager-staff',icon:'♟'},
          {label:'Categories',key:'categories',icon:'▤'},
          {label:'Notifications',key:'manager-notifications',icon:'♧'}
        ],
        staff:[
          {section:'WORKSPACE'},
          {label:'Overview',key:'overview',icon:'⌂'},
          {label:'Assigned Complaints',key:'complaints',icon:'▣'},
          {label:'My Tasks',key:'tasks',icon:'⟳'},
          {label:'Update Progress',key:'update-progress',icon:'⌁'},
          {label:'Complaint History',key:'staff-history',icon:'◷'},
          {label:'My Performance',key:'performance',icon:'▥'},
          {section:'ACCOUNT'},
          {label:'My Profile',key:'staff-profile',icon:'♙'},
          {label:'Settings',group:'staff-settings-group',items:[['Profile Settings','staff-profile'],['Security Settings','staff-security']]},
          {label:'Notifications',key:'staff-notifications',icon:'♧'}
        ],
        user:[
          {section:'WORKSPACE'},
          {label:'Overview',key:'overview',icon:'⌂'},
          {label:'My Complaints',key:'complaints',icon:'▣'},
          {label:'New Complaint',key:'new',icon:'⊕'},
          {label:'Track Complaint',key:'track',icon:'⌕'},
          {label:'My Statistics',key:'statistics',icon:'▥'},
          {label:'Notifications',key:'user-notifications',icon:'♧'},
          {section:'MY COMPLAINT SERVICES'},
          {label:'Conversation',key:'conversation',icon:'▤'},
          {label:'Complaint History',key:'history',icon:'◷'},
          {label:'My Feedback',key:'feedback',icon:'☆'},
          {section:'ACCOUNT'},
          {label:'My Profile',key:'my-profile',icon:'♙'},
          {label:'Change Password',key:'change-password',icon:'♙'}
        ]
      };
      nav.innerHTML = menus[role].map(item => item.section
        ? `<div class="rd-nav-section-label">${esc(item.section)}</div>`
        : item.group
          ? `<section class="rd-nav-group rd-nav-accordion"><button class="rd-nav-group-toggle" type="button" aria-expanded="false" aria-controls="${item.group}">${navIcon(iconKeyFor(item.label))}<span>${esc(item.label)}</span><b class="rd-nav-chevron">⌄</b></button><div class="rd-nav-submenu" id="${item.group}">${item.items.map(([label,key])=>`<a href="#${key}" data-view="${key}">${navIcon(iconKeyFor(label,key))}<span>${esc(label)}</span></a>`).join('')}</div></section>`
          : `<a href="#${item.key}" data-view="${item.key}" class="rd-user-nav-link">${navIcon(iconKeyFor(item.label,item.key))}<span>${esc(item.label)}</span></a>`).join('');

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
        root.dataset.adminView = role === 'admin' ? String(view || 'overview') : '';
        root.classList.toggle('rd-admin-workspace', role === 'admin');
        root.innerHTML = '<section class="rd-card rd-loading">Loading your workspace…</section>';
        if (view === 'new' && role === 'user') {
          root.innerHTML = `<section class="rd-page-heading"><span class="rd-eyebrow">NEW REQUEST</span><h1>Submit a complaint</h1><p>Share the details and our team will review your concern.</p></section><section class="rd-card"><form id="dashComplaint" class="rd-form-grid"><label class="rd-span-2">Complaint title<input name="title" maxlength="120" required placeholder="Briefly describe your concern"></label><label>Category<select name="category"><option>Technical</option><option>Facilities</option><option>Academic</option><option>Service</option><option>Other</option></select></label><label>Priority<select name="priority"><option>Medium</option><option>Low</option><option>High</option></select></label><label class="rd-span-2">Description<textarea name="description" rows="5" required placeholder="Provide the details that will help us resolve this issue"></textarea></label><div class="rd-span-2 rd-form-actions"><p id="dashMsg" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit">Submit complaint →</button></div></form></section>`;
          $('#dashComplaint').addEventListener('submit', async ev => {
            ev.preventDefault(); const form=ev.currentTarget; const btn=form.querySelector('[type="submit"]'); btn.disabled=true; btn.textContent='Submitting…';
            try { const f=new FormData(form); const {error}=await client.from('resolvedesk_complaints').insert({user_id:user.id,title:String(f.get('title')).trim(),category:String(f.get('category')),priority:String(f.get('priority')),description:String(f.get('description')).trim(),status:'Pending'}); if(error)throw error; show($('#dashMsg'),'Complaint submitted successfully.'); form.reset(); }
            catch(ex){show($('#dashMsg'),ex.message,true);} finally{btn.disabled=false;btn.textContent='Submit complaint →';}
          });
          return;
        }
        if (role === 'admin' && ['managers','add-manager','manager-activity','staff-list','add-staff','staff-activity','assignments','roles','permissions','general-settings','profile-settings','security-settings','notifications','send-notification','notification-history','reports'].includes(view)) {
          const adminComplaintData = await loadComplaints();
          const logAdminAction = async (action, module, description, targetId = null) => {
            const { error } = await client.from('activity_logs').insert({
              actor_id: user.id, actor_role: role, target_role: ['manager','staff'].includes(module) ? module : null, action, module, description, target_id: targetId
            });
            if (error) console.warn('Activity log was not saved:', error.message);
          };

          // Manager and staff directories. New Auth accounts are created securely by an Edge Function.
          const directoryView = ['managers','add-manager','manager-activity','staff-list','add-staff','staff-activity'].includes(view);
          if (directoryView) {
            const targetRole = ['managers','add-manager','manager-activity'].includes(view) ? 'manager' : 'staff';
            const title = targetRole === 'manager' ? 'Manager Management' : 'Staff Management';
            if (view === 'manager-activity' || view === 'staff-activity') {
              const { data: logs, error } = await client.from('activity_logs')
                .select('id,actor_id,actor_role,action,module,description,target_id,created_at')
                .eq('actor_role', targetRole).order('created_at', { ascending: false }).limit(150);
              if (error) throw error;
              const { data: members, error: memberError } = await client.from('profiles').select('id').eq('role', targetRole);
              if (memberError) throw memberError;
              root.innerHTML = `<section class="rd-page-heading"><span class="rd-eyebrow">ADMINISTRATION</span><h1>${title} Activity</h1><p>Actions performed by ${targetRole}s, including complaint updates and assignments.</p></section><section class="rd-stats">${card('Team members',(members||[]).length,'Current accounts')}${card('Recorded actions',(logs||[]).length,'Activity log entries')}${card('Related complaints',adminComplaintData.filter(x=>targetRole==='staff' ? !!x.assigned_to : true).length,'Visible records')}</section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Action</th><th>Module</th><th>Description</th><th>Target</th><th>Date</th></tr></thead><tbody>${(logs||[]).map(x=>`<tr><td>${esc(x.action)}</td><td>${esc(x.module||'—')}</td><td>${esc(x.description||'—')}</td><td><small>${esc(x.target_id||'—')}</small></td><td>${date(x.created_at)}</td></tr>`).join('')||'<tr><td colspan="5" class="rd-empty">No activity has been recorded for this team yet.</td></tr>'}</tbody></table></div></section>`;
              return;
            }

            const addMode = view === 'add-manager' || view === 'add-staff';
            const { data: people, error: peopleError } = await client.from('profiles')
              .select('id,full_name,email,role').eq('role', targetRole).order('full_name');
            if (peopleError) throw peopleError;
            root.innerHTML = `<section class="rd-page-heading"><span class="rd-eyebrow">ADMINISTRATION</span><h1>${addMode ? `Add ${targetRole==='manager'?'Manager':'Staff'}` : `All ${targetRole==='manager'?'Managers':'Staff'}`}</h1><p>${addMode?'Create a new Supabase Auth account and assign its workspace role.':'Edit team member names or return an account to the User role.'}</p></section>
              ${addMode?`<section class="rd-card"><form id="createTeamAccountForm" class="rd-form-grid"><label>Full name<input name="full_name" maxlength="100" required></label><label>Email address<input name="email" type="email" maxlength="254" required></label><label class="rd-span-2">Temporary password<input name="password" type="password" minlength="8" autocomplete="new-password" required><small>Give this temporary password to the new team member securely. They can change it from Profile Settings.</small></label><div class="rd-span-2 rd-form-actions"><p id="createTeamAccountMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit">Create ${targetRole==='manager'?'Manager':'Staff'} account</button></div></form></section>`:''}
              <section class="rd-card"><div class="rd-section-head"><div><h2>${targetRole==='manager'?'Managers':'Staff'} directory</h2><p>${(people||[]).length} account(s)</p></div></div><div class="rd-list-tools"><input id="teamSearch" type="search" placeholder="Search by name or email…" aria-label="Search team members"></div><p id="teamManageMessage" class="rd-inline-message" aria-live="polite"></p><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Action</th></tr></thead><tbody id="teamRows">${(people||[]).map(person=>`<tr data-team-row="${esc(person.id)}" data-search="${esc(((person.full_name||'')+' '+(person.email||'')).toLowerCase())}"><td><input class="rd-team-name" value="${esc(person.full_name||'')}" aria-label="Name" maxlength="100"></td><td>${esc(person.email||'—')}</td><td>${esc(labels[person.role]||person.role)}</td><td><button class="rd-btn rd-btn-primary rd-small" data-save-team type="button">Save</button> <button class="rd-btn rd-btn-light rd-small" data-demote-team type="button">Return to User</button></td></tr>`).join('')||`<tr><td colspan="4" class="rd-empty">No ${targetRole} accounts found.</td></tr>`}</tbody></table></div></section>`;
            $('#teamSearch')?.addEventListener('input', ev => { const term=ev.target.value.toLowerCase(); $('#teamRows')?.querySelectorAll('[data-team-row]').forEach(tr=>tr.hidden=!tr.dataset.search.includes(term)); });
            if (addMode) {
              const createForm=$('#createTeamAccountForm');
              createForm?.addEventListener('submit',async ev=>{
                ev.preventDefault(); const form=ev.currentTarget; const btn=form.querySelector('[type="submit"]'); const f=new FormData(form);
                const payload={full_name:String(f.get('full_name')).trim(),email:String(f.get('email')).trim().toLowerCase(),password:String(f.get('password')),role:targetRole};
                if(payload.full_name.length<2)return show($('#createTeamAccountMessage'),'Enter a name with at least 2 characters.',true);
                if(payload.password.length<8)return show($('#createTeamAccountMessage'),'Temporary password must be at least 8 characters.',true);
                btn.disabled=true; btn.textContent='Creating account…';
                try{
                  const {data,error}=await client.functions.invoke('admin-create-user',{body:payload});
                  if(error)throw error; if(data?.error)throw new Error(data.error);
                  await logAdminAction('team_account_created',targetRole,`${targetRole} account created for ${payload.email}.`,data?.user?.id||null);
                  show($('#createTeamAccountMessage'),`${targetRole==='manager'?'Manager':'Staff'} account created successfully. The account can now sign in.`);
                  form.reset();
                }catch(ex){show($('#createTeamAccountMessage'),ex.message||'Could not create account. Deploy the admin-create-user Edge Function and check its secrets.',true);}
                finally{btn.disabled=false;btn.textContent=`Create ${targetRole==='manager'?'Manager':'Staff'} account`;}
              });
            }
            $('#teamRows')?.addEventListener('click',async ev=>{
              const tr=ev.target.closest('[data-team-row]');if(!tr)return;const id=tr.dataset.teamRow;
              if(ev.target.closest('[data-save-team]')){const name=tr.querySelector('.rd-team-name').value.trim();if(!name)return show($('#teamManageMessage'),'Name cannot be empty.',true);const {error}=await client.from('profiles').update({full_name:name}).eq('id',id);if(error)return show($('#teamManageMessage'),error.message,true);await logAdminAction('profile_updated',targetRole,`${targetRole} profile name updated.`,id);show($('#teamManageMessage'),'Team member updated.');}
              if(ev.target.closest('[data-demote-team]')){if(!confirm('Return this account to the User role?'))return;const {error}=await client.from('profiles').update({role:'user'}).eq('id',id);if(error)return show($('#teamManageMessage'),error.message,true);await logAdminAction('role_removed',targetRole,`${targetRole} role removed; account returned to User.`,id);tr.remove();show($('#teamManageMessage'),'Account returned to User role.');}
            });
            return;
          }

          // Staff assignment is available to the Administrator as well as the Manager.
          if (view === 'assignments') {
            const { data: staff, error: staffError } = await client.from('profiles').select('id,full_name,email').eq('role','staff').order('full_name');
            if (staffError) throw staffError;
            root.innerHTML = `<section class="rd-page-heading"><span class="rd-eyebrow">WORK DISTRIBUTION</span><h1>Assign Staff</h1><p>Assign a complaint to a support staff member.</p></section><section class="rd-card"><form id="adminAssignForm" class="rd-form-grid"><label>Complaint<select name="complaint" required>${adminComplaintData.map(x=>`<option value="${esc(x.id)}">${esc(x.title)} — ${esc(x.status)}</option>`).join('')}</select></label><label>Staff member<select name="staff" required>${(staff||[]).map(x=>`<option value="${esc(x.id)}">${esc(x.full_name||x.email||x.id)}</option>`).join('')}</select></label><div class="rd-span-2 rd-form-actions"><p id="adminAssignMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit" ${!adminComplaintData.length||!staff?.length?'disabled':''}>Save assignment</button></div></form></section><section class="rd-card">${complaintTable(adminComplaintData.filter(x=>x.assigned_to))}</section>`;
            const assignForm=$('#adminAssignForm');
            assignForm?.addEventListener('submit',async ev=>{ev.preventDefault();const form=ev.currentTarget;const f=new FormData(form);const complaintId=f.get('complaint'),staffId=f.get('staff');const {error}=await client.from('resolvedesk_complaints').update({assigned_to:staffId,assigned_at:new Date().toISOString(),assigned_by:user.id}).eq('id',complaintId);if(error)return show($('#adminAssignMessage'),error.message,true);await logAdminAction('complaint_assigned','staff','Complaint assigned to staff member.',staffId);show($('#adminAssignMessage'),'Staff assignment saved.');client.functions.invoke('send-complaint-notification',{body:{complaint_id:complaintId,event:'assigned'}}).catch(ex=>console.warn('Notification delivery:',ex.message));});
            return;
          }

          if (view === 'roles' || view === 'permissions') {
            const [{data:roles,error:rolesError},{data:permissions,error:permissionsError}] = await Promise.all([
              client.from('roles').select('id,role_name,description,created_at').order('role_name'),
              client.from('permissions').select('id,permission_key,permission_name,description').order('permission_name')
            ]);
            if(rolesError)throw rolesError;if(permissionsError)throw permissionsError;
            if(view==='roles'){
              root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ACCESS CONTROL</span><h1>All Roles</h1><p>Manage the built-in role definitions used by ResolveDesk.</p></section><section class="rd-card"><h2>Create role definition</h2><form id="createRoleForm" class="rd-form-grid"><label>Role name<input name="role_name" required maxlength="40" pattern="[a-z][a-z0-9_]*" placeholder="e.g. auditor"></label><label>Description<input name="description" maxlength="180" placeholder="Describe this role"></label><div class="rd-span-2 rd-form-actions"><p id="createRoleMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit">Create role</button></div></form><p class="rd-inline-message">Custom role definitions can be configured here. The current sign-in workspace still supports the four built-in account roles only; custom role login routing must be added before assigning custom roles to user profiles.</p></section><section class="rd-card"><h2>Saved roles</h2><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Role</th><th>Description</th><th>Created</th></tr></thead><tbody>${(roles||[]).map(r=>`<tr><td><b>${esc(r.role_name)}</b></td><td>${esc(r.description||'—')}</td><td>${date(r.created_at)}</td></tr>`).join('')||'<tr><td colspan="3" class="rd-empty">No roles found.</td></tr>'}</tbody></table></div></section>`;
              const roleForm=$('#createRoleForm');roleForm?.addEventListener('submit',async ev=>{ev.preventDefault();const form=ev.currentTarget;const f=new FormData(form);const role_name=String(f.get('role_name')).trim().toLowerCase();const description=String(f.get('description')||'').trim();const {error}=await client.from('roles').insert({role_name,description});if(error)return show($('#createRoleMessage'),error.message,true);await logAdminAction('role_created','roles',`Role definition ${role_name} created.`);show($('#createRoleMessage'),'Role definition created.');form.reset();});
            }else{
              root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ACCESS CONTROL</span><h1>Manage Permissions</h1><p>Select a built-in role and configure its permissions.</p></section><section class="rd-card"><label>Role<select id="permissionRole">${(roles||[]).map(r=>`<option value="${esc(r.role_name)}">${esc(r.role_name)}</option>`).join('')}</select></label><div id="permissionChecks" class="rd-permission-list">Loading permissions…</div><p id="permissionMessage" class="rd-inline-message" aria-live="polite"></p><button id="savePermissions" class="rd-btn rd-btn-primary" type="button">Save permissions</button></section>`;
              const roleSelect=$('#permissionRole'), checks=$('#permissionChecks');
              const loadRolePermissions=async()=>{const roleName=roleSelect.value;const {data:assigned,error}=await client.from('role_permissions').select('permission_id').eq('role_name',roleName);if(error)throw error;const selected=new Set((assigned||[]).map(x=>x.permission_id));checks.innerHTML=(permissions||[]).map(x=>`<label class="rd-permission-row"><input type="checkbox" value="${esc(x.id)}" ${selected.has(x.id)?'checked':''}> <span><b>${esc(x.permission_name)}</b><small>${esc(x.description||x.permission_key)}</small></span></label>`).join('')||'<p>No permissions have been defined.</p>';};
              await loadRolePermissions();roleSelect?.addEventListener('change',()=>loadRolePermissions().catch(ex=>show($('#permissionMessage'),ex.message,true)));
              $('#savePermissions')?.addEventListener('click',async ev=>{const btn=ev.currentTarget;btn.disabled=true;try{const roleName=roleSelect.value;const selected=[...checks.querySelectorAll('input:checked')].map(x=>x.value);const {data:current,error:readError}=await client.from('role_permissions').select('permission_id').eq('role_name',roleName);if(readError)throw readError;const currentIds=(current||[]).map(x=>x.permission_id);const add=selected.filter(id=>!currentIds.includes(id));const remove=currentIds.filter(id=>!selected.includes(id));if(add.length){const {error}=await client.from('role_permissions').insert(add.map(permission_id=>({role_name:roleName,permission_id})));if(error)throw error;}for(const permission_id of remove){const {error}=await client.from('role_permissions').delete().eq('role_name',roleName).eq('permission_id',permission_id);if(error)throw error;}await logAdminAction('permissions_updated','roles',`Permissions updated for ${roleName}.`);show($('#permissionMessage'),'Permissions saved successfully.');}catch(ex){show($('#permissionMessage'),ex.message,true);}finally{btn.disabled=false;}});
            }
            return;
          }

          if (view === 'general-settings' || view === 'profile-settings' || view === 'security-settings') {
            if(view!=='general-settings'){
              const settingTitle=view==='profile-settings'?'Profile Settings':'Security Settings';
              root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ACCOUNT CONFIGURATION</span><h1>${settingTitle}</h1><p>Manage your administrator account.</p></section><section class="rd-card rd-admin-settings"><article><span>ACCOUNT PROFILE</span><h2>${esc(displayName)}</h2><p>${esc(profile.email||user.email||'')}</p><button class="rd-btn rd-btn-primary" id="openAdminProfile" type="button">${view==='profile-settings'?'Edit profile':'Change password / account details'}</button></article></section>`;
              $('#openAdminProfile')?.addEventListener('click',openProfile);return;
            }
            const {data:settings,error}=await client.from('system_settings').select('id,setting_key,setting_value,updated_at').order('setting_key');if(error)throw error;
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORKSPACE CONFIGURATION</span><h1>General Settings</h1><p>Update JSON settings stored in Supabase.</p></section><section class="rd-card"><form id="newSettingForm" class="rd-form-grid"><label>Setting key<input name="setting_key" required maxlength="80" pattern="[a-zA-Z0-9_.-]+" placeholder="e.g. support_email"></label><label class="rd-span-2">JSON value<textarea name="setting_value" rows="3" required placeholder='{"value":"example"}'></textarea></label><div class="rd-span-2 rd-form-actions"><p id="settingMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit">Save new setting</button></div></form></section><section class="rd-card"><h2>Existing settings</h2><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Key</th><th>JSON value</th><th>Action</th></tr></thead><tbody>${(settings||[]).map(x=>`<tr data-setting-row="${esc(x.id)}"><td><b>${esc(x.setting_key)}</b></td><td><textarea class="rd-setting-value" rows="2" aria-label="${esc(x.setting_key)} value">${esc(JSON.stringify(x.setting_value))}</textarea></td><td><button class="rd-btn rd-btn-primary rd-small" data-save-setting type="button">Save</button></td></tr>`).join('')||'<tr><td colspan="3" class="rd-empty">No settings found.</td></tr>'}</tbody></table></div></section>`;
            const settingForm=$('#newSettingForm');settingForm?.addEventListener('submit',async ev=>{ev.preventDefault();const form=ev.currentTarget;const f=new FormData(form);let value;try{value=JSON.parse(String(f.get('setting_value')));}catch{return show($('#settingMessage'),'Enter valid JSON.',true);}const setting_key=String(f.get('setting_key')).trim();const {error:saveError}=await client.from('system_settings').upsert({setting_key,setting_value:value,updated_by:user.id},{onConflict:'setting_key'});if(saveError)return show($('#settingMessage'),saveError.message,true);await logAdminAction('setting_created','settings',`Setting ${setting_key} saved.`);show($('#settingMessage'),'Setting saved.');form.reset();});
            root.querySelectorAll('[data-save-setting]').forEach(btn=>btn.addEventListener('click',async()=>{const tr=btn.closest('[data-setting-row]');let value;try{value=JSON.parse(tr.querySelector('.rd-setting-value').value);}catch{return show($('#settingMessage'),'Enter valid JSON.',true);}btn.disabled=true;try{const {error:saveError}=await client.from('system_settings').update({setting_value:value,updated_by:user.id,updated_at:new Date().toISOString()}).eq('id',tr.dataset.settingRow);if(saveError)throw saveError;await logAdminAction('setting_updated','settings','A system setting was updated.',tr.dataset.settingRow);show($('#settingMessage'),'Setting updated.');}catch(ex){show($('#settingMessage'),ex.message,true);}finally{btn.disabled=false;}}));
            return;
          }

          if (view === 'notifications' || view === 'notification-history' || view === 'send-notification') {
            if(view==='send-notification'){
              root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORKSPACE UPDATES</span><h1>Send Notification</h1><p>Send a message to a registered account.</p></section><section class="rd-card"><form id="adminNoticeForm" class="rd-form-grid"><label>Recipient<select name="recipient" required><option value="">Select recipient</option></select></label><label>Title<input name="title" maxlength="120" required></label><label class="rd-span-2">Message<textarea name="message" rows="4" maxlength="1000" required></textarea></label><div class="rd-span-2 rd-form-actions"><p id="adminNoticeMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit">Send notification</button></div></form></section>`;
              const {data:recipients,error:recipientError}=await client.from('profiles').select('id,full_name,email').order('email');if(recipientError)throw recipientError;const select=$('#adminNoticeForm select');(recipients||[]).forEach(person=>{const option=document.createElement('option');option.value=person.id;option.textContent=`${person.full_name||'User'} — ${person.email||person.id}`;select.append(option);});
              const noticeForm=$('#adminNoticeForm');noticeForm?.addEventListener('submit',async ev=>{ev.preventDefault();const form=ev.currentTarget;const btn=form.querySelector('[type="submit"]');btn.disabled=true;try{const f=new FormData(form);const {error}=await client.from('resolvedesk_notifications').insert({user_id:f.get('recipient'),title:String(f.get('title')).trim(),message:String(f.get('message')).trim(),is_read:false});if(error)throw error;await logAdminAction('notification_sent','notifications','A notification was sent.',String(f.get('recipient')));show($('#adminNoticeMessage'),'Notification sent.');form.reset();}catch(ex){show($('#adminNoticeMessage'),ex.message,true);}finally{btn.disabled=false;}});
            }else{
              const {data:notices,error:noticeError}=await client.from('resolvedesk_notifications').select('id,user_id,title,message,created_at,is_read').order('created_at',{ascending:false}).limit(100);if(noticeError)throw noticeError;
              root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORKSPACE UPDATES</span><h1>${view==='notifications'?'All Notifications':'Notification History'}</h1><p>Recent notification records in ResolveDesk.</p></section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Title</th><th>Message</th><th>Recipient ID</th><th>Date</th><th>Status</th></tr></thead><tbody>${(notices||[]).map(n=>`<tr><td><b>${esc(n.title)}</b></td><td>${esc(n.message)}</td><td><small>${esc(String(n.user_id).slice(0,8))}</small></td><td>${date(n.created_at)}</td><td>${n.is_read?'Read':'Unread'}</td></tr>`).join('')||'<tr><td colspan="5" class="rd-empty">No notifications found.</td></tr>'}</tbody></table></div></section>`;
            }
            return;
          }
          if(view==='reports'){
            const [{count:activityCount,error:activityError},{data:staffProfiles,error:staffError}]=await Promise.all([
              client.from('activity_logs').select('*',{count:'exact',head:true}),
              client.from('profiles').select('id,full_name,email').eq('role','staff').order('full_name')
            ]);
            if(activityError)throw activityError;if(staffError)throw staffError;
            const staffRows=(staffProfiles||[]).map(person=>{const assigned=adminComplaintData.filter(c=>c.assigned_to===person.id);return {...person,total:assigned.length,pending:assigned.filter(c=>c.status==='Pending').length,progress:assigned.filter(c=>c.status==='In Progress').length,resolved:assigned.filter(c=>c.status==='Resolved').length};});
            const monthMap=new Map();adminComplaintData.forEach(c=>{const d=new Date(c.created_at);if(Number.isNaN(d.getTime()))return;const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;monthMap.set(key,(monthMap.get(key)||0)+1);});
            const months=[...monthMap.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-6);
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">INSIGHTS</span><h1>Workspace Reports</h1><p>Complaint volume, resolution status and staff workload.</p></section><section class="rd-stats">${card('Total complaints',adminComplaintData.length,'All visible records')}${card('Pending',adminComplaintData.filter(x=>x.status==='Pending').length,'Awaiting review')}${card('In progress',adminComplaintData.filter(x=>x.status==='In Progress').length,'Being handled')}${card('Resolved',adminComplaintData.filter(x=>x.status==='Resolved').length,'Completed')}${card('Activity records',activityCount??'—','Recorded actions')}</section><section class="rd-card"><div class="rd-section-head"><div><h2>Monthly complaint volume</h2><p>Latest six months with recorded complaints.</p></div><button class="rd-btn rd-btn-light rd-small" id="exportComplaintReport" type="button">Export CSV</button></div><div class="rd-report-bars">${months.map(([m,n])=>`<div class="rd-report-bar-row"><span>${esc(m)}</span><div class="rd-report-bar-track"><i style="width:${Math.max(2,Math.round(n/Math.max(1,...months.map(x=>x[1]))*100))}%"></i></div><b>${n}</b></div>`).join('')||'<p class="rd-empty">No monthly complaint data available.</p>'}</div></section><section class="rd-card"><h2>Staff performance</h2><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Staff member</th><th>Assigned</th><th>Pending</th><th>In progress</th><th>Resolved</th></tr></thead><tbody>${staffRows.map(x=>`<tr><td>${esc(x.full_name||x.email||x.id)}</td><td>${x.total}</td><td>${x.pending}</td><td>${x.progress}</td><td>${x.resolved}</td></tr>`).join('')||'<tr><td colspan="5" class="rd-empty">No staff accounts found.</td></tr>'}</tbody></table></div></section><section class="rd-card"><h2>Complaint details</h2>${complaintTable(adminComplaintData)}</section>`;
            $('#exportComplaintReport')?.addEventListener('click',()=>{const header=['id','title','category','priority','status','user_id','assigned_to','created_at'];const csv=[header.join(','),...adminComplaintData.map(row=>header.map(k=>'"'+String(row[k]??'').replace(/"/g,'""')+'"').join(','))].join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='resolvedesk-complaint-report.csv';a.click();URL.revokeObjectURL(url);});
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
        // Dedicated user workspace pages. All queries are scoped to the signed-in user's records.
        if (role === 'user' && view === 'track') {
          const data = await loadComplaints();
          root.innerHTML = `<section class="rd-page-heading"><span class="rd-eyebrow">COMPLAINT TRACKING</span><h1>Track Complaint</h1><p>Follow the latest status of every complaint you submitted.</p></section><section class="rd-card"><div class="rd-list-tools"><input id="trackSearch" type="search" placeholder="Search by complaint title or ID…" aria-label="Search complaints to track"></div><div class="rd-user-track-list">${data.map(x=>`<article class="rd-track-card"><div class="rd-track-head"><div><b>${esc(x.title)}</b><small>#${esc(String(x.id).slice(0,8))} · ${date(x.created_at)}</small></div><span class="rd-status ${statusClass(x.status)}">${esc(x.status)}</span></div><div class="rd-track-steps"><span class="done">Submitted</span><i class="${['In Progress','Resolved'].includes(x.status)?'done':''}"></i><span class="${['In Progress','Resolved'].includes(x.status)?'done':''}">In progress</span><i class="${x.status==='Resolved'?'done':''}"></i><span class="${x.status==='Resolved'?'done':''}">Resolved</span></div><button class="rd-btn rd-btn-light rd-small" data-complaint="${esc(x.id)}" type="button">View details</button></article>`).join('') || '<p class="rd-empty">You have not submitted any complaints yet.</p>'}</div></section>`;
          $('#trackSearch')?.addEventListener('input',ev=>{const term=ev.target.value.toLowerCase();root.querySelectorAll('.rd-track-card').forEach(card=>card.hidden=!card.textContent.toLowerCase().includes(term));});
          return;
        }
        if (role === 'user' && view === 'statistics') {
          const data = await loadComplaints();
          const counts = {pending:data.filter(x=>x.status==='Pending').length,progress:data.filter(x=>x.status==='In Progress').length,resolved:data.filter(x=>x.status==='Resolved').length,closed:data.filter(x=>['Rejected','Cancelled'].includes(x.status)).length};
          const monthMap=new Map();data.forEach(x=>{const d=new Date(x.created_at);if(!Number.isNaN(d.getTime())){const k=d.toLocaleDateString(undefined,{month:'short',year:'2-digit'});monthMap.set(k,(monthMap.get(k)||0)+1);}});
          const months=[...monthMap.entries()].slice(-6), max=Math.max(1,...months.map(x=>x[1]));
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">YOUR ACTIVITY</span><h1>My Statistics</h1><p>A personal summary of your complaint activity.</p></section><section class="rd-stats">${card('Total complaints',data.length,'All submitted records')}${card('Pending',counts.pending,'Waiting for review')}${card('In progress',counts.progress,'Currently being handled')}${card('Resolved',counts.resolved,'Successfully closed')}</section><section class="rd-card"><h2>Complaint activity</h2><div class="rd-user-month-chart">${months.map(([m,n])=>`<div class="rd-user-month-bar"><b>${n}</b><i style="height:${Math.max(8,Math.round(n/max*150))}px"></i><small>${esc(m)}</small></div>`).join('')||'<p class="rd-empty">No activity data available yet.</p>'}</div></section><section class="rd-card"><h2>Status breakdown</h2><div class="rd-user-breakdown"><span>Pending <b>${counts.pending}</b></span><span>In progress <b>${counts.progress}</b></span><span>Resolved <b>${counts.resolved}</b></span><span>Rejected / Cancelled <b>${counts.closed}</b></span></div></section>`;
          return;
        }
        if (role === 'user' && view === 'user-notifications') {
          const {data:notices,error}=await client.from('resolvedesk_notifications').select('id,title,message,created_at,is_read,complaint_id').eq('user_id',user.id).order('created_at',{ascending:false}).limit(100);
          if(error)throw error;
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORKSPACE UPDATES</span><h1>Notifications</h1><p>Updates about your complaints and account.</p></section><section class="rd-card"><div class="rd-user-notice-list">${(notices||[]).map(n=>`<article class="rd-user-notice ${n.is_read?'':'unread'}"><span class="rd-user-notice-icon">♧</span><div><b>${esc(n.title)}</b><p>${esc(n.message)}</p><small>${date(n.created_at)}</small></div><span class="rd-badge ${n.is_read?'green':'violet'}">${n.is_read?'Read':'New'}</span></article>`).join('')||'<p class="rd-empty">No notifications yet.</p>'}</div><button class="rd-btn rd-btn-light" id="userMarkAllRead" type="button">Mark all as read</button><p id="userNoticeMessage" class="rd-inline-message"></p></section>`;
          $('#userMarkAllRead')?.addEventListener('click',async()=>{const {error:updateError}=await client.from('resolvedesk_notifications').update({is_read:true}).eq('user_id',user.id);if(updateError)show($('#userNoticeMessage'),updateError.message,true);else{show($('#userNoticeMessage'),'All notifications marked as read.');render('user-notifications');}});
          return;
        }
        if (role === 'user' && view === 'conversation') {
          const data=await loadComplaints(); const ids=data.map(x=>x.id);
          let replies=[]; if(ids.length){const {data:replyData,error}=await client.from('complaint_replies').select('id,complaint_id,sender_id,message,created_at').in('complaint_id',ids).order('created_at',{ascending:false});if(error)throw error;replies=replyData||[];}
          const byId=new Map(data.map(x=>[x.id,x]));
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">SUPPORT MESSAGES</span><h1>Conversation</h1><p>Messages between you and the ResolveDesk support team.</p></section><section class="rd-card"><div class="rd-user-conversation-list">${replies.map(r=>{const c=byId.get(r.complaint_id);return `<article class="rd-user-message ${r.sender_id===user.id?'mine':'team'}"><div><b>${r.sender_id===user.id?'You':'Support team'}</b><small>${esc(c?.title||'Complaint')} · ${date(r.created_at)}</small><p>${esc(r.message)}</p><button class="rd-btn rd-btn-light rd-small" data-complaint="${esc(r.complaint_id)}" type="button">Open complaint</button></div></article>`;}).join('')||'<p class="rd-empty">No messages yet. Open a complaint and send a message to the support team.</p>'}</div></section>`;
          return;
        }
        if (role === 'user' && view === 'history') {
          const data=await loadComplaints();const ids=data.map(x=>x.id);let history=[];
          if(ids.length){const {data:hist,error}=await client.from('complaint_history').select('id,complaint_id,old_status,new_status,action,comment,description,created_at').in('complaint_id',ids).order('created_at',{ascending:false});if(error)throw error;history=hist||[];}
          const byId=new Map(data.map(x=>[x.id,x]));
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">RECORD TIMELINE</span><h1>Complaint History</h1><p>A timeline of status changes and updates to your complaints.</p></section><section class="rd-card"><div class="rd-user-history-list">${history.map(h=>`<article><span class="rd-history-dot"></span><div><b>${esc(byId.get(h.complaint_id)?.title||'Complaint update')}</b><p>${esc(h.action||'Update')}${h.old_status||h.new_status?`: ${esc(h.old_status||'New')} → ${esc(h.new_status||'')}`:''}</p><small>${esc(h.comment||h.description||'')} · ${date(h.created_at)}</small></div></article>`).join('')||'<p class="rd-empty">No complaint history available yet.</p>'}</div></section>`;
          return;
        }
        if (role === 'user' && view === 'feedback') {
          const {data:feedback,error}=await client.from('complaint_feedback').select('id,complaint_id,rating,feedback,created_at').eq('user_id',user.id).order('created_at',{ascending:false});if(error)throw error;
          const data=await loadComplaints();const byId=new Map(data.map(x=>[x.id,x]));
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">YOUR VOICE</span><h1>My Feedback</h1><p>Feedback you have submitted after complaint resolution.</p></section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Complaint</th><th>Rating</th><th>Feedback</th><th>Submitted</th></tr></thead><tbody>${(feedback||[]).map(f=>`<tr><td>${esc(byId.get(f.complaint_id)?.title||String(f.complaint_id).slice(0,8))}</td><td>${'★'.repeat(Number(f.rating)||0)}${'☆'.repeat(5-(Number(f.rating)||0))}</td><td>${esc(f.feedback||'—')}</td><td>${date(f.created_at)}</td></tr>`).join('')||'<tr><td colspan="4" class="rd-empty">You have not submitted feedback yet. You can leave feedback from a resolved complaint.</td></tr>'}</tbody></table></div></section>`;
          return;
        }
        if (role === 'user' && view === 'my-profile') {
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ACCOUNT</span><h1>My Profile</h1><p>View and update your personal account information.</p></section><section class="rd-card rd-user-profile-card"><div class="rd-user-profile-avatar">${profile.avatar_url?`<img src="${esc(profile.avatar_url)}" alt="Profile picture">`:esc((profile.full_name||'U').charAt(0).toUpperCase())}</div><div><h2>${esc(profile.full_name||'User')}</h2><p>${esc(profile.email||user.email||'')}</p><span class="rd-badge violet">${esc(labels[role])}</span></div><button class="rd-btn rd-btn-primary" id="userEditProfile" type="button">Edit profile</button></section>`;
          $('#userEditProfile')?.addEventListener('click',openProfile);
          return;
        }
        if (role === 'user' && view === 'change-password') {
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ACCOUNT SECURITY</span><h1>Change Password</h1><p>Choose a strong password that you do not use elsewhere.</p></section><section class="rd-card rd-user-password-card"><form id="userPasswordForm" class="rd-form-grid"><label>New password<input type="password" name="password" minlength="8" autocomplete="new-password" required></label><label>Confirm new password<input type="password" name="confirm" minlength="8" autocomplete="new-password" required></label><div class="rd-span-2 rd-form-actions"><p id="userPasswordMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit">Update password</button></div></form></section>`;
          $('#userPasswordForm')?.addEventListener('submit',async ev=>{ev.preventDefault();const form=ev.currentTarget;const f=new FormData(form);const password=String(f.get('password')||'');if(password!==String(f.get('confirm')||''))return show($('#userPasswordMessage'),'Passwords do not match.',true);if(password.length<8)return show($('#userPasswordMessage'),'Password must contain at least 8 characters.',true);const btn=form.querySelector('[type="submit"]');btn.disabled=true;try{const {error}=await client.auth.updateUser({password});if(error)throw error;form.reset();show($('#userPasswordMessage'),'Password updated successfully.');}catch(ex){show($('#userPasswordMessage'),ex.message,true);}finally{btn.disabled=false;}});
          return;
        }

        const data = await loadComplaints();

        // Manager workspace pages use the existing complaint/profile/notification tables.
        if (role === 'manager' && ['assignments','staff-assignments','complaint-progress','manager-reports','department-management','manager-staff','categories','manager-notifications'].includes(view)) {
          if (view === 'assignments') {
            const {data:staff,error:staffError}=await client.from('profiles').select('id,full_name,email').eq('role','staff').order('full_name');
            if(staffError)throw staffError;
            const unassigned=data.filter(c=>!c.assigned_to);
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORK DISTRIBUTION</span><h1>Assign to Staff</h1><p>Assign a department complaint to a staff member.</p></section><section class="rd-stats">${card('Complaints',data.length,'Visible department records')}${card('Unassigned',unassigned.length,'Waiting for an owner')}${card('Staff members',(staff||[]).length,'Available team accounts')}</section><section class="rd-card"><form id="managerAssignForm" class="rd-form-grid"><label>Complaint<select name="complaint" required>${unassigned.map(c=>`<option value="${esc(c.id)}">${esc(c.title)} — ${esc(c.status)}</option>`).join('')}</select></label><label>Staff member<select name="staff" required>${(staff||[]).map(x=>`<option value="${esc(x.id)}">${esc(x.full_name||x.email||x.id)}</option>`).join('')}</select></label><div class="rd-span-2 rd-form-actions"><p id="managerAssignMessage" class="rd-inline-message" aria-live="polite"></p><button class="rd-btn rd-btn-primary" type="submit" ${!unassigned.length||!staff?.length?'disabled':''}>Save assignment</button></div></form></section><section class="rd-card"><h2>Current assignments</h2>${complaintTable(data.filter(c=>c.assigned_to))}</section>`;
            $('#managerAssignForm')?.addEventListener('submit',async ev=>{ev.preventDefault();const form=ev.currentTarget;const f=new FormData(form);const complaintId=String(f.get('complaint'));const staffId=String(f.get('staff'));const btn=form.querySelector('[type="submit"]');btn.disabled=true;try{const {error}=await client.from('resolvedesk_complaints').update({assigned_to:staffId,updated_at:new Date().toISOString()}).eq('id',complaintId);if(error)throw error;show($('#managerAssignMessage'),'Complaint assigned successfully.');await render('assignments');}catch(ex){show($('#managerAssignMessage'),ex.message,true);}finally{btn.disabled=false;}});
            return;
          }
          if (view === 'staff-assignments') {
            const {data:staff,error:staffError}=await client.from('profiles').select('id,full_name,email').eq('role','staff').order('full_name');
            if(staffError)throw staffError;
            const assigned=data.filter(c=>c.assigned_to);
            const staffById=new Map((staff||[]).map(s=>[s.id,s]));
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORK DISTRIBUTION</span><h1>Staff Assignments</h1><p>Review which complaints are assigned to each staff member.</p></section><section class="rd-stats">${card('Assigned',assigned.length,'Complaints with an owner')}${card('Unassigned',data.filter(c=>!c.assigned_to).length,'Waiting for assignment')}${card('Staff members',(staff||[]).length,'Available team accounts')}</section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Complaint</th><th>Staff member</th><th>Status</th><th>Priority</th><th>Submitted</th></tr></thead><tbody>${assigned.map(c=>`<tr><td><b>${esc(c.title)}</b><small class="rd-cell-sub">#${esc(String(c.id).slice(0,8))}</small></td><td>${esc(staffById.get(c.assigned_to)?.full_name||staffById.get(c.assigned_to)?.email||'Staff account')}</td><td><span class="rd-status ${statusClass(c.status)}">${esc(c.status)}</span></td><td>${esc(c.priority)}</td><td>${date(c.created_at)}</td></tr>`).join('')||'<tr><td colspan="5" class="rd-empty">No staff assignments yet.</td></tr>'}</tbody></table></div></section>`;
            return;
          }
          if (view === 'complaint-progress') {
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">TEAM OPERATIONS</span><h1>Complaint Progress</h1><p>Monitor complaint status across the department.</p></section><section class="rd-stats">${card('Pending',data.filter(x=>x.status==='Pending').length,'Awaiting action')}${card('In progress',data.filter(x=>x.status==='In Progress').length,'Being handled')}${card('Resolved',data.filter(x=>x.status==='Resolved').length,'Completed')}</section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Complaint</th><th>Current status</th><th>Assigned to</th><th>Update</th></tr></thead><tbody>${data.map(c=>`<tr data-progress-row="${esc(c.id)}"><td><b>${esc(c.title)}</b><small class="rd-cell-sub">${esc(c.category)} · ${esc(c.priority)}</small></td><td><span class="rd-status ${statusClass(c.status)}">${esc(c.status)}</span></td><td>${c.assigned_to?'Assigned':'Unassigned'}</td><td><select class="rd-progress-status" aria-label="Status for ${esc(c.title)}"><option ${c.status==='Pending'?'selected':''}>Pending</option><option ${c.status==='In Progress'?'selected':''}>In Progress</option><option ${c.status==='Resolved'?'selected':''}>Resolved</option><option ${c.status==='Rejected'?'selected':''}>Rejected</option></select><button class="rd-btn rd-btn-light rd-small" data-save-progress type="button">Save</button></td></tr>`).join('')||'<tr><td colspan="4" class="rd-empty">No complaints available.</td></tr>'}</tbody></table></div><p id="managerProgressMessage" class="rd-inline-message" aria-live="polite"></p></section>`;
            root.querySelectorAll('[data-save-progress]').forEach(btn=>btn.addEventListener('click',async()=>{const tr=btn.closest('[data-progress-row]'),item=data.find(x=>String(x.id)===tr.dataset.progressRow),next=tr.querySelector('.rd-progress-status').value;if(!item||next===item.status)return;btn.disabled=true;try{const {error}=await client.from('resolvedesk_complaints').update({status:next,updated_at:new Date().toISOString()}).eq('id',item.id);if(error)throw error;// The database trigger in SUPABASE_SETUP.sql records this status change in complaint_history.
show($('#managerProgressMessage'),'Complaint progress updated.');item.status=next;tr.children[1].innerHTML=`<span class="rd-status ${statusClass(next)}">${esc(next)}</span>`;}catch(ex){show($('#managerProgressMessage'),ex.message,true);}finally{btn.disabled=false;}}));
            return;
          }
          if (view === 'manager-reports') {
            const {data:staff,error:staffError}=await client.from('profiles').select('id,full_name,email').eq('role','staff');
            if(staffError)throw staffError;
            const assigned=data.filter(c=>c.assigned_to);
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">INSIGHTS</span><h1>Reports & Analytics</h1><p>Department complaint volume and staff workload.</p></section><section class="rd-stats">${card('Total complaints',data.length,'Visible department records')}${card('Assigned',assigned.length,'Assigned to staff')}${card('In progress',data.filter(c=>c.status==='In Progress').length,'Being handled')}${card('Resolved',data.filter(c=>c.status==='Resolved').length,'Completed')}</section><section class="rd-card"><h2>Staff workload</h2><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Staff member</th><th>Assigned</th><th>Pending</th><th>In progress</th><th>Resolved</th></tr></thead><tbody>${(staff||[]).map(s=>{const mine=assigned.filter(c=>c.assigned_to===s.id);return `<tr><td>${esc(s.full_name||s.email||'Staff')}</td><td>${mine.length}</td><td>${mine.filter(c=>c.status==='Pending').length}</td><td>${mine.filter(c=>c.status==='In Progress').length}</td><td>${mine.filter(c=>c.status==='Resolved').length}</td></tr>`;}).join('')||'<tr><td colspan="5" class="rd-empty">No staff accounts found.</td></tr>'}</tbody></table></div></section>`;
            return;
          }
          if (view === 'manager-staff') {
            const {data:staff,error}=await client.from('profiles').select('id,full_name,email').eq('role','staff').order('full_name');
            if(error)throw error;
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">MANAGEMENT</span><h1>Staff Management</h1><p>View the staff members available to your department.</p></section><section class="rd-stats">${card('Staff members',(staff||[]).length,'Registered staff accounts')}${card('Assigned complaints',data.filter(c=>c.assigned_to).length,'Currently allocated')}</section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Staff member</th><th>Email</th><th>Assigned complaints</th><th>Open tasks</th></tr></thead><tbody>${(staff||[]).map(s=>{const mine=data.filter(c=>c.assigned_to===s.id);return `<tr><td><b>${esc(s.full_name||'Staff')}</b></td><td>${esc(s.email||'—')}</td><td>${mine.length}</td><td>${mine.filter(c=>['Pending','In Progress'].includes(c.status)).length}</td></tr>`;}).join('')||'<tr><td colspan="4" class="rd-empty">No staff accounts found.</td></tr>'}</tbody></table></div></section>`;
            return;
          }
          if (view === 'department-management') {
            const cats=[...new Set(data.map(c=>c.category).filter(Boolean))];
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">MANAGEMENT</span><h1>Department Management</h1><p>Department-level workload overview based on the complaint categories currently stored in ResolveDesk.</p></section><section class="rd-stats">${card('Complaint categories',cats.length,'Categories represented')}${card('Total complaints',data.length,'Visible records')}${card('Assigned',data.filter(c=>c.assigned_to).length,'Allocated to staff')}</section><section class="rd-card"><h2>Department workload by category</h2><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Category</th><th>Total</th><th>Pending</th><th>In progress</th><th>Resolved</th></tr></thead><tbody>${cats.map(cat=>{const list=data.filter(c=>c.category===cat);return `<tr><td><b>${esc(cat)}</b></td><td>${list.length}</td><td>${list.filter(c=>c.status==='Pending').length}</td><td>${list.filter(c=>c.status==='In Progress').length}</td><td>${list.filter(c=>c.status==='Resolved').length}</td></tr>`;}).join('')||'<tr><td colspan="5" class="rd-empty">No department records yet.</td></tr>'}</tbody></table></div><p class="rd-inline-message">Note: this project database does not currently include a separate departments table. This page summarizes department workload from complaint categories.</p></section>`;
            return;
          }
          if (view === 'categories') {
            const cats=[...new Set(data.map(c=>c.category).filter(Boolean))];
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">MANAGEMENT</span><h1>Categories</h1><p>Review the complaint categories currently used in submitted requests.</p></section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Category</th><th>Complaint count</th><th>Open</th><th>Resolved</th></tr></thead><tbody>${cats.map(cat=>{const list=data.filter(c=>c.category===cat);return `<tr><td><b>${esc(cat)}</b></td><td>${list.length}</td><td>${list.filter(c=>['Pending','In Progress'].includes(c.status)).length}</td><td>${list.filter(c=>c.status==='Resolved').length}</td></tr>`;}).join('')||'<tr><td colspan="4" class="rd-empty">No categories in use yet.</td></tr>'}</tbody></table></div><p class="rd-inline-message">Categories are currently stored as text on complaint records; category creation/editing needs a dedicated categories table, which is not present in this project SQL.</p></section>`;
            return;
          }
          if (view === 'manager-notifications') {
            const {data:notices,error}=await client.from('resolvedesk_notifications').select('id,title,message,created_at,is_read').eq('user_id',user.id).order('created_at',{ascending:false}).limit(100);
            if(error)throw error;
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORKSPACE UPDATES</span><h1>Notifications</h1><p>Messages and updates for your manager account.</p></section><section class="rd-card"><div class="rd-user-notice-list">${(notices||[]).map(n=>`<article class="rd-user-notice ${n.is_read?'':'unread'}"><span class="rd-user-notice-icon">♧</span><div><b>${esc(n.title)}</b><p>${esc(n.message)}</p><small>${date(n.created_at)}</small></div><span class="rd-badge ${n.is_read?'green':'violet'}">${n.is_read?'Read':'New'}</span></article>`).join('')||'<p class="rd-empty">No notifications yet.</p>'}</div><button class="rd-btn rd-btn-light" id="managerMarkAllRead" type="button">Mark all as read</button><p id="managerNoticeMessage" class="rd-inline-message"></p></section>`;
            $('#managerMarkAllRead')?.addEventListener('click',async()=>{const {error}=await client.from('resolvedesk_notifications').update({is_read:true}).eq('user_id',user.id);if(error)show($('#managerNoticeMessage'),error.message,true);else render('manager-notifications');});
            return;
          }
        }

        if (role === 'staff' && ['tasks','update-progress','staff-history','performance','staff-profile','staff-security','staff-notifications'].includes(view)) {
          if (view === 'tasks') {
            const tasks=data.filter(c=>['Pending','In Progress'].includes(c.status));
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">MY WORK</span><h1>My Tasks</h1><p>Open complaints assigned to you.</p></section><section class="rd-stats">${card('Open tasks',tasks.length,'Pending or in progress')}${card('Pending',tasks.filter(c=>c.status==='Pending').length,'Not started')}${card('In progress',tasks.filter(c=>c.status==='In Progress').length,'Being handled')}</section><section class="rd-card">${complaintTable(tasks)}</section>`;
            return;
          }
          if (view === 'update-progress') {
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">MY WORK</span><h1>Update Progress</h1><p>Update the status of complaints assigned to you.</p></section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Complaint</th><th>Current status</th><th>New status</th><th>Action</th></tr></thead><tbody>${data.map(c=>`<tr data-staff-progress="${esc(c.id)}"><td><b>${esc(c.title)}</b><small class="rd-cell-sub">${esc(c.category)} · ${esc(c.priority)}</small></td><td><span class="rd-status ${statusClass(c.status)}">${esc(c.status)}</span></td><td><select class="rd-staff-status"><option ${c.status==='Pending'?'selected':''}>Pending</option><option ${c.status==='In Progress'?'selected':''}>In Progress</option><option ${c.status==='Resolved'?'selected':''}>Resolved</option></select></td><td><button class="rd-btn rd-btn-primary rd-small" data-staff-save type="button">Save</button></td></tr>`).join('')||'<tr><td colspan="4" class="rd-empty">No assigned complaints to update.</td></tr>'}</tbody></table></div><p id="staffProgressMessage" class="rd-inline-message" aria-live="polite"></p></section>`;
            root.querySelectorAll('[data-staff-save]').forEach(btn=>btn.addEventListener('click',async()=>{const tr=btn.closest('[data-staff-progress]'),item=data.find(c=>String(c.id)===tr.dataset.staffProgress),next=tr.querySelector('.rd-staff-status').value;if(!item||next===item.status)return;btn.disabled=true;try{const {error}=await client.from('resolvedesk_complaints').update({status:next,updated_at:new Date().toISOString()}).eq('id',item.id).eq('assigned_to',user.id);if(error)throw error;// The database trigger in SUPABASE_SETUP.sql records this status change in complaint_history.
show($('#staffProgressMessage'),'Progress updated successfully.');item.status=next;tr.children[1].innerHTML=`<span class="rd-status ${statusClass(next)}">${esc(next)}</span>`;}catch(ex){show($('#staffProgressMessage'),ex.message,true);}finally{btn.disabled=false;}}));
            return;
          }
          if (view === 'staff-history') {
            const ids=data.map(c=>c.id);let hist=[];
            if(ids.length){const {data:history,error}=await client.from('complaint_history').select('complaint_id,old_status,new_status,action,comment,created_at').in('complaint_id',ids).order('created_at',{ascending:false});if(error)throw error;hist=history||[];}
            const byId=new Map(data.map(c=>[c.id,c]));
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">MY WORK</span><h1>Complaint History</h1><p>Status and activity history for your assigned complaints.</p></section><section class="rd-card"><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Complaint</th><th>Change</th><th>Action</th><th>Comment</th><th>Date</th></tr></thead><tbody>${hist.map(h=>`<tr><td>${esc(byId.get(h.complaint_id)?.title||String(h.complaint_id).slice(0,8))}</td><td>${esc(h.old_status||'—')} → ${esc(h.new_status||'—')}</td><td>${esc(h.action||'Update')}</td><td>${esc(h.comment||'—')}</td><td>${date(h.created_at)}</td></tr>`).join('')||'<tr><td colspan="5" class="rd-empty">No complaint history has been recorded yet.</td></tr>'}</tbody></table></div></section>`;
            return;
          }
          if (view === 'performance') {
            const total=data.length, resolved=data.filter(c=>c.status==='Resolved').length, pending=data.filter(c=>c.status==='Pending').length, progress=data.filter(c=>c.status==='In Progress').length;
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">MY PERFORMANCE</span><h1>My Performance</h1><p>A summary of your assigned complaint workload.</p></section><section class="rd-stats">${card('Assigned',total,'Total complaints assigned')}${card('Pending',pending,'Waiting to start')}${card('In progress',progress,'Currently active')}${card('Resolved',resolved,'Successfully completed')}</section><section class="rd-card"><h2>Resolution rate</h2><p class="rd-performance-rate">${total?Math.round(resolved/total*100):0}%</p><p class="rd-inline-message">Calculated from complaints currently assigned to your account.</p></section>`;
            return;
          }
          if (view === 'staff-profile') {
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ACCOUNT</span><h1>My Profile</h1><p>Manage your personal account information.</p></section><section class="rd-card rd-user-profile-card"><div class="rd-user-profile-avatar">${profile.avatar_url?`<img src="${esc(profile.avatar_url)}" alt="Profile picture">`:esc((profile.full_name||'S').charAt(0).toUpperCase())}</div><div><h2>${esc(profile.full_name||'Staff')}</h2><p>${esc(profile.email||user.email||'')}</p><span class="rd-badge violet">Staff</span></div><button class="rd-btn rd-btn-primary" id="staffEditProfile" type="button">Edit profile</button></section>`;
            $('#staffEditProfile')?.addEventListener('click',openProfile);
            return;
          }
          if (view === 'staff-security') {
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">ACCOUNT SECURITY</span><h1>Security Settings</h1><p>Update your password to protect your account.</p></section><section class="rd-card"><form id="staffPasswordForm" class="rd-form-grid"><label>New password<input type="password" name="password" minlength="8" required></label><label>Confirm password<input type="password" name="confirm" minlength="8" required></label><div class="rd-span-2 rd-form-actions"><p id="staffPasswordMessage" class="rd-inline-message"></p><button class="rd-btn rd-btn-primary" type="submit">Update password</button></div></form></section>`;
            $('#staffPasswordForm')?.addEventListener('submit',async ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget),pw=String(f.get('password')),confirmPw=String(f.get('confirm'));if(pw!==confirmPw)return show($('#staffPasswordMessage'),'Passwords do not match.',true);if(pw.length<8)return show($('#staffPasswordMessage'),'Password must contain at least 8 characters.',true);const {error}=await client.auth.updateUser({password:pw});if(error)show($('#staffPasswordMessage'),error.message,true);else{ev.currentTarget.reset();show($('#staffPasswordMessage'),'Password updated successfully.');}});
            return;
          }
          if (view === 'staff-notifications') {
            const {data:notices,error}=await client.from('resolvedesk_notifications').select('id,title,message,created_at,is_read').eq('user_id',user.id).order('created_at',{ascending:false}).limit(100);
            if(error)throw error;
            root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">WORKSPACE UPDATES</span><h1>Notifications</h1><p>Updates for your staff account.</p></section><section class="rd-card"><div class="rd-user-notice-list">${(notices||[]).map(n=>`<article class="rd-user-notice ${n.is_read?'':'unread'}"><span class="rd-user-notice-icon">♧</span><div><b>${esc(n.title)}</b><p>${esc(n.message)}</p><small>${date(n.created_at)}</small></div><span class="rd-badge ${n.is_read?'green':'violet'}">${n.is_read?'Read':'New'}</span></article>`).join('')||'<p class="rd-empty">No notifications yet.</p>'}</div><button class="rd-btn rd-btn-light" id="staffMarkAllRead" type="button">Mark all as read</button><p id="staffNoticeMessage" class="rd-inline-message"></p></section>`;
            $('#staffMarkAllRead')?.addEventListener('click',async()=>{const {error}=await client.from('resolvedesk_notifications').update({is_read:true}).eq('user_id',user.id);if(error)show($('#staffNoticeMessage'),error.message,true);else render('staff-notifications');});
            return;
          }
        }

        if (view === 'overview') {
          const pending=data.filter(x=>x.status==='Pending').length, progress=data.filter(x=>x.status==='In Progress').length, resolved=data.filter(x=>x.status==='Resolved').length;
          root.innerHTML=`<section class="rd-page-heading"><span class="rd-eyebrow">${esc(labels[role])} WORKSPACE</span><h1>Welcome, ${esc(displayName)}</h1><p>Here is the latest activity across your complaint workspace.</p></section><section class="rd-stats">${card('Total complaints',data.length,'Records visible to your role')}${card('Pending',pending,'Waiting for review')}${card('In progress',progress,'Currently being handled')}${card('Resolved',resolved,'Successfully closed')}</section><section class="rd-card"><div class="rd-section-head"><div><h2>${role==='user'?'Your recent complaints':'Recent complaints'}</h2><p>Latest updates from your workspace</p></div><a href="#${role==='user'?'new':'complaints'}" data-view="${role==='user'?'new':'complaints'}" class="rd-btn rd-btn-primary">${role==='user'?'New complaint':'View all'} →</a></div>${complaintTable(data.slice(0,6))}</section>`;
        } else if (view === 'assignments' && ['manager','admin'].includes(role)) {
          const {data:canAssign,error:permissionError}=await client.rpc('resolvedesk_has_permission',{p_permission:'assign_complaints'});
          if(permissionError)throw permissionError;
          if(!canAssign){root.innerHTML='<section class="rd-card"><h2>Access restricted</h2><p>Your account does not have permission to assign complaints.</p></section>';return;}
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
