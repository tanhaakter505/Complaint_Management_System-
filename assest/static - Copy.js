(() => {
  const $ = (s) => document.querySelector(s);
  const open = (id) => { document.querySelectorAll('.modal').forEach(m => m.classList.remove('open')); $('#' + id).classList.add('open'); };
  const close = () => document.querySelectorAll('.modal').forEach(m => m.classList.remove('open'));
  document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => open(b.dataset.open)));
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) close(); }));
  const read = () => JSON.parse(localStorage.getItem('rd_static_complaints') || '[]');
  const save = (items) => localStorage.setItem('rd_static_complaints', JSON.stringify(items));
  function render() {
    const items = read();
    $('#totalCount').textContent = items.length;
    $('#progressCount').textContent = items.filter(x => x.status === 'In Progress').length;
    $('#resolvedCount').textContent = items.filter(x => x.status === 'Resolved').length;
    $('#complaintList').innerHTML = items.length ? items.slice().reverse().map(x => `<article class="complaint-item"><b>${escapeHtml(x.title)}</b><p>${escapeHtml(x.description)}</p><small>${escapeHtml(x.category)} · ${escapeHtml(x.status)} · ${escapeHtml(x.date)}</small></article>`).join('') : '<article class="complaint-item">No demo complaints yet. Select “New complaint” to add one.</article>';
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function enter(name, role) {
    close(); document.querySelector('.rd-navbar').classList.add('hidden'); document.querySelector('.rd-home-wrap').classList.add('hidden'); document.querySelector('.below').classList.add('hidden'); document.querySelector('.site-footer').classList.add('hidden');
    $('#dashboard').classList.add('show'); $('#welcome').textContent = `Welcome, ${name}`; $('#roleLabel').textContent = `Demo role: ${role}`; render(); window.scrollTo(0,0);
  }
  $('#loginForm').addEventListener('submit', e => { e.preventDefault(); const d = new FormData(e.target); enter(d.get('name'), d.get('role')); });
  $('#registerForm').addEventListener('submit', e => { e.preventDefault(); const d = new FormData(e.target); localStorage.setItem('rd_static_profile', JSON.stringify({name:d.get('name'), email:d.get('email'), role:d.get('role')})); enter(d.get('name'), d.get('role')); });
  $('#newComplaint').addEventListener('click', () => open('complaintModal'));
  $('#complaintForm').addEventListener('submit', e => { e.preventDefault(); const d = new FormData(e.target); const items = read(); items.push({title:d.get('title'),category:d.get('category'),description:d.get('description'),status:'Pending',date:new Date().toLocaleDateString()}); save(items); e.target.reset(); close(); render(); });
  $('#logout').addEventListener('click', () => { $('#dashboard').classList.remove('show'); document.querySelectorAll('.hidden').forEach(x => x.classList.remove('hidden')); window.scrollTo(0,0); });
})();
