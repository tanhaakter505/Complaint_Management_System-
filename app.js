/* ResolveDesk production client: Supabase Auth + database only. No seeded/demo users or local complaint storage. */
(() => {
  const client = window.supabase.createClient(window.RESOLVEDESK_SUPABASE_URL, window.RESOLVEDESK_SUPABASE_ANON_KEY);
  const $ = (s, r=document) => r.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const roleLabels = {admin:'Administrator',manager:'Manager',staff:'Staff',user:'User'};
  const message = (el, msg, error=false) => { if(!el)return; el.textContent=msg; el.style.display=msg?'block':'none'; el.style.color=error?'#b54454':'#39734a'; };
  const getProfile = async user => {
    const {data,error}=await client.from('profiles').select('id,full_name,email,role,department_id').eq('id',user.id).single();
    if(error) throw new Error('Profile পাওয়া যায়নি। Supabase SQL setup চালানো হয়েছে কি না যাচাই করো।');
    return data;
  };
  const loginForm=$('#roleLoginForm');
  if(loginForm) loginForm.addEventListener('submit',async e=>{
    e.preventDefault(); const btn=loginForm.querySelector('[type=submit]'), err=$('#loginError'); message(err,'');
    const role=$('#role').value, email=$('#email').value.trim().toLowerCase(), password=$('#password').value;
    btn.disabled=true; btn.textContent='Signing in…';
    try { const {data,error}=await client.auth.signInWithPassword({email,password}); if(error)throw error;
      const p=await getProfile(data.user); if(p.role!==role){await client.auth.signOut();throw new Error('Selected role does not match this account.');}
      location.href='dashboard.html';
    } catch(ex){message(err,ex.message||'Sign in failed.',true);} finally{btn.disabled=false;btn.textContent='Continue to workspace →';}
  });
  const registerForm=$('#registerForm');
  if(registerForm) registerForm.addEventListener('submit',async e=>{
    e.preventDefault(); const btn=registerForm.querySelector('[type=submit]'), err=$('#registerError'), info=$('#registerInfo'); message(err,''); message(info,'');
    const f=new FormData(registerForm), full_name=String(f.get('name')||'').trim(), email=String(f.get('email')||'').trim().toLowerCase(), password=String(f.get('password')||'');
    btn.disabled=true;btn.textContent='Creating account…';
    try { const {data,error}=await client.auth.signUp({email,password,options:{data:{full_name}}}); if(error)throw error;
      if(data.session) { message(info,'Account created. You can now sign in.'); location.href='login.html'; }
      else { registerForm.reset(); message(info,'Account created. Please verify your email, then sign in.'); }
    } catch(ex){message(err,ex.message||'Registration failed.',true);} finally{btn.disabled=false;btn.textContent='Create account';}
  });
  const complaintForm=$('[data-complaint-form]');
  if(complaintForm) complaintForm.addEventListener('submit',async e=>{
    e.preventDefault(); const btn=complaintForm.querySelector('[type=submit]'); btn.disabled=true; btn.textContent='Submitting…';
    try { const {data:{user},error:ue}=await client.auth.getUser(); if(ue||!user)throw new Error('Please sign in first.');
      const f=new FormData(complaintForm); const row={user_id:user.id,title:String(f.get('title')).trim(),category:String(f.get('category')),priority:String(f.get('priority')||'Medium'),description:String(f.get('description')).trim(),status:'Pending'};
      const {error}=await client.from('resolvedesk_complaints').insert(row); if(error)throw error;
      alert('Complaint submitted successfully.'); location.href='dashboard.html';
    } catch(ex){alert(ex.message||'Could not submit complaint.');} finally{btn.disabled=false;btn.textContent='Submit complaint';}
  });
  const root=$('#dashboardRoot'), nav=$('#sideNav'); if(!root||!nav)return;
  (async()=>{
    try {
      const {data:{user},error}=await client.auth.getUser(); if(error||!user){location.replace('login.html');return;}
      let profile=await getProfile(user); let role=profile.role||'user'; if(!roleLabels[role])throw new Error('Invalid account role.');
      const name=role==='admin'?'Admin':(profile.full_name||profile.email);
      $('#sideName').textContent=name;$('#sideRole').textContent=roleLabels[role];$('#sideAvatar').textContent=(name[0]||'U').toUpperCase();$('#todayDate').textContent=new Date().toLocaleDateString();$('#roleBadge').textContent=roleLabels[role];
      const menu={admin:[['Overview','overview'],['All complaints','complaints'],['User management','users']],manager:[['Overview','overview'],['Department complaints','complaints'],['Staff assignments','assignments']],staff:[['Overview','overview'],['Assigned complaints','complaints']],user:[['Overview','overview'],['My complaints','complaints'],['New complaint','new']]};
      nav.innerHTML=menu[role].map(([label,key])=>`<a href="#${key}" data-view="${key}">${esc(label)}</a>`).join('');
      const query=async()=>{let q=client.from('resolvedesk_complaints').select('id,title,category,priority,status,description,created_at,user_id,assigned_to').order('created_at',{ascending:false}); if(role==='user')q=q.eq('user_id',user.id); if(role==='staff')q=q.eq('assigned_to',user.id); const {data,error}=await q; if(error)throw error; return data||[];};
      const date=v=>v?new Date(v).toLocaleDateString():'—';
      const render=async view=>{
        root.innerHTML='<p>Loading records…</p>';
        if(view==='new'&&role==='user'){root.innerHTML=`<section class="rd-card"><h2>Submit a complaint</h2><form id="dashComplaint" class="form-stack"><label>Title<input name="title" required maxlength="120"></label><label>Category<select name="category"><option>Technical</option><option>Facilities</option><option>Academic</option><option>Service</option><option>Other</option></select></label><label>Priority<select name="priority"><option>Medium</option><option>Low</option><option>High</option></select></label><label>Description<textarea name="description" required rows="5"></textarea></label><button class="rd-btn rd-btn-primary">Submit complaint</button><p id="dashMsg"></p></form></section>`;
          $('#dashComplaint').addEventListener('submit',async ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget);const {error}=await client.from('resolvedesk_complaints').insert({user_id:user.id,title:f.get('title'),category:f.get('category'),priority:f.get('priority'),description:f.get('description'),status:'Pending'});message($('#dashMsg'),error?error.message:'Complaint submitted successfully.',!!error);if(!error)ev.currentTarget.reset();});return;}
        if(view==='users'&&role==='admin'){const {data,error}=await client.from('profiles').select('full_name,email,role,created_at').order('created_at',{ascending:false});if(error)throw error;root.innerHTML=`<h2>User management</h2><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th></tr></thead><tbody>${(data||[]).map(p=>`<tr><td>${esc(p.full_name)}</td><td>${esc(p.email)}</td><td>${esc(p.role)}</td><td>${date(p.created_at)}</td></tr>`).join('')||'<tr><td colspan="4">No profiles found.</td></tr>'}</tbody></table></div>`;return;}
        const rows=await query();
        if(view==='overview')root.innerHTML=`<section class="rd-card"><span class="rd-eyebrow">${esc(roleLabels[role])}</span><h1>Welcome, ${esc(name)}</h1><p>Your workspace is connected to the ResolveDesk database.</p><h3>${rows.length} complaint record(s)</h3><a class="rd-btn rd-btn-primary" href="#${role==='user'?'new':'complaints'}" data-view="${role==='user'?'new':'complaints'}">${role==='user'?'Submit a complaint':'View complaints'}</a></section>`;
        else root.innerHTML=`<h2>${view==='assignments'?'Staff assignments':'Complaints'}</h2><div class="rd-table-scroll"><table class="rd-table"><thead><tr><th>Title</th><th>Category</th><th>Priority</th><th>Status</th><th>Date</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.title)}</td><td>${esc(x.category)}</td><td>${esc(x.priority)}</td><td>${esc(x.status)}</td><td>${date(x.created_at)}</td></tr>`).join('')||'<tr><td colspan="5">No complaint records found.</td></tr>'}</tbody></table></div>`;
      };
      nav.addEventListener('click',e=>{const a=e.target.closest('[data-view]');if(a){e.preventDefault();render(a.dataset.view);}});root.addEventListener('click',e=>{const a=e.target.closest('[data-view]');if(a){e.preventDefault();render(a.dataset.view);}});
      $('#logoutBtn')?.addEventListener('click',async e=>{e.preventDefault();await client.auth.signOut();location.href='login.html';});
      $('#editProfileBtn')?.addEventListener('click',()=>{alert('Profile editing can be enabled after profile update policy is configured.');});
      await render('overview');
    } catch(ex){root.innerHTML=`<section class="rd-card"><h2>Unable to load workspace</h2><p>${esc(ex.message)}</p></section>`;}
  })();
})();
