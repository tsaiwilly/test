(function(){
  const style = document.createElement('style');
  style.textContent = `
  .__editor-toolbar{position:fixed;top:10px;right:10px;background:#111;color:#fff;padding:8px 10px;border-radius:8px;font-family:system-ui, sans-serif;z-index:999999;display:flex;gap:6px;align-items:center}
  .__editor-btn{background:#2b6;border:none;color:#fff;padding:6px 8px;border-radius:6px;cursor:pointer}
  .__editor-btn.secondary{background:#555}
  .__editor-highlight{outline:2px dashed #2b6;outline-offset:2px}
  .__editor-panel{position:fixed;top:60px;right:10px;width:320px;background:#1c1c1c;color:#eee;border-radius:10px;padding:10px;z-index:999999}
  .__editor-field{display:flex;flex-direction:column;gap:6px;margin-bottom:10px}
  .__editor-label{font-size:12px;color:#aaa}
  .__editor-input, .__editor-textarea{padding:6px;border-radius:6px;border:1px solid #444;background:#2a2a2a;color:#fff}
  `;
  document.head.appendChild(style);

  const toolbar = document.createElement('div');
  toolbar.className = '__editor-toolbar';
  toolbar.innerHTML = `
    <span>Editor</span>
    <input type="password" placeholder="Password" id="__editor_pwd" class="__editor-input" style="width:120px"/>
    <button class="__editor-btn" id="__editor_login">Login</button>
    <button class="__editor-btn secondary" id="__editor_logout">Logout</button>
    <button class="__editor-btn" id="__editor_toggle">Toggle Edit</button>
    <button class="__editor-btn" id="__editor_save">Save</button>
  `;
  document.body.appendChild(toolbar);

  const panel = document.createElement('div');
  panel.className = '__editor-panel';
  panel.style.display = 'none';
  panel.innerHTML = `
    <div class="__editor-field">
      <label class="__editor-label">Selected element id</label>
      <input class="__editor-input" id="__editor_selected" readonly/>
    </div>
    <div class="__editor-field">
      <label class="__editor-label">Text content</label>
      <textarea rows="4" class="__editor-textarea" id="__editor_text"></textarea>
    </div>
    <div class="__editor-field">
      <label class="__editor-label">Replace image/video</label>
      <input type="file" id="__editor_file" accept="image/*,video/*"/>
    </div>
  `;
  document.body.appendChild(panel);

  const state = {
    editing: false,
    overrides: { elements: {}, assets: {} },
    selectedId: null,
    authed: false
  };

  async function loadOverrides(){
    try {
      const res = await fetch('/api/overrides', { credentials: 'include' });
      if (!res.ok) return;
      state.overrides = await res.json();
    } catch {}
  }

  function enterEditMode(){
    state.editing = true;
    panel.style.display = 'block';
    document.querySelectorAll('[id]').forEach(el=>{
      el.addEventListener('mouseenter', mouseEnter);
      el.addEventListener('mouseleave', mouseLeave);
      el.addEventListener('click', onPick, true);
    });
  }

  function exitEditMode(){
    state.editing = false;
    panel.style.display = 'none';
    clearHighlights();
    document.querySelectorAll('[id]').forEach(el=>{
      el.removeEventListener('mouseenter', mouseEnter);
      el.removeEventListener('mouseleave', mouseLeave);
      el.removeEventListener('click', onPick, true);
    });
  }

  function mouseEnter(e){ e.currentTarget.classList.add('__editor-highlight'); }
  function mouseLeave(e){ e.currentTarget.classList.remove('__editor-highlight'); }
  function clearHighlights(){ document.querySelectorAll('.__editor-highlight').forEach(el=>el.classList.remove('__editor-highlight')); }

  function onPick(e){
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    state.selectedId = el.id;
    document.getElementById('__editor_selected').value = el.id;
    if (el.tagName === 'IMG' || el.tagName === 'VIDEO' || el.tagName === 'SOURCE') {
      document.getElementById('__editor_text').value = '';
    } else {
      document.getElementById('__editor_text').value = el.textContent.trim();
    }
  }

  async function login(){
    const pwd = document.getElementById('__editor_pwd').value;
    const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pwd }), credentials: 'include' });
    state.authed = res.ok;
    alert(res.ok ? 'Logged in' : 'Login failed');
  }
  async function logout(){
    await fetch('/api/logout', { method: 'POST', credentials: 'include' });
    state.authed = false;
    alert('Logged out');
  }

  function captureElementType(el){
    if (!el) return 'text';
    if (el.tagName === 'IMG') return 'image';
    if (el.tagName === 'VIDEO' || el.tagName === 'SOURCE') return 'video';
    return 'text';
  }

  function setTextOverride(){
    if (!state.selectedId) return alert('Pick an element');
    const el = document.getElementById(state.selectedId);
    const value = document.getElementById('__editor_text').value;
    const type = captureElementType(el);
    state.overrides.elements[state.selectedId] = { type, value };
    // Live apply
    if (type === 'text') {
      el.textContent = value;
    }
  }

  async function uploadAsset(file){
    const form = new FormData();
    form.append('file', file);
    const res = await fetch('/api/upload', { method: 'POST', body: form, credentials: 'include' });
    if (!res.ok) throw new Error('Upload failed');
    const data = await res.json();
    return data.url;
  }

  async function replaceMedia(){
    if (!state.selectedId) return alert('Pick an element');
    const el = document.getElementById(state.selectedId);
    const input = document.getElementById('__editor_file');
    if (!input.files || !input.files[0]) return alert('Choose a file');
    try {
      const url = await uploadAsset(input.files[0]);
      const type = captureElementType(el);
      state.overrides.elements[state.selectedId] = { type, value: url };
      if (type === 'image' && el.tagName === 'IMG') el.src = url;
      if (type === 'video' && (el.tagName === 'VIDEO' || el.tagName === 'SOURCE')) el.src = url;
    } catch (e) { alert(e.message); }
  }

  async function save(){
    const res = await fetch('/api/overrides', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state.overrides), credentials: 'include' });
    if (res.ok) alert('Saved'); else alert('Save failed');
  }

  document.getElementById('__editor_login').addEventListener('click', login);
  document.getElementById('__editor_logout').addEventListener('click', logout);
  document.getElementById('__editor_toggle').addEventListener('click', () => state.editing ? exitEditMode() : enterEditMode());
  document.getElementById('__editor_save').addEventListener('click', () => { setTextOverride(); save(); });
  document.getElementById('__editor_file').addEventListener('change', replaceMedia);

  loadOverrides();
})();
