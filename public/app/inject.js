(function(){
  const HIGHLIGHT_CLASS = '__editor-highlight';
  const STYLE = document.createElement('style');
  STYLE.textContent = `
    .${HIGHLIGHT_CLASS}{ outline: 2px dashed #2b6; outline-offset: 2px }
  `;
  document.documentElement.appendChild(STYLE);

  const state = {
    editing: false,
    selected: null,
  };

  function setEditing(on){
    state.editing = !!on;
    if (on) attach(); else detach();
  }

  function attach(){
    document.addEventListener('mouseover', onHover, true);
    document.addEventListener('mouseout', onUnhover, true);
    document.addEventListener('click', onPick, true);
  }

  function detach(){
    document.removeEventListener('mouseover', onHover, true);
    document.removeEventListener('mouseout', onUnhover, true);
    document.removeEventListener('click', onPick, true);
    clearHighlights();
  }

  function clearHighlights(){
    document.querySelectorAll('.' + HIGHLIGHT_CLASS).forEach(el => el.classList.remove(HIGHLIGHT_CLASS));
  }

  function onHover(e){ if (!state.editing) return; e.target.classList.add(HIGHLIGHT_CLASS); }
  function onUnhover(e){ if (!state.editing) return; e.target.classList.remove(HIGHLIGHT_CLASS); }

  function onPick(e){
    if (!state.editing) return;
    e.preventDefault(); e.stopPropagation();
    const el = e.target;
    state.selected = el;
    const info = collectInfo(el);
    window.parent.postMessage({ type: 'element-picked', payload: info }, '*');
  }

  function collectInfo(el){
    const tagName = el.tagName;
    const id = el.id || '';
    const src = (el.getAttribute && (el.getAttribute('src') || el.getAttribute('data-src'))) || '';
    const text = (el.tagName === 'IMG' || el.tagName === 'VIDEO' || el.tagName === 'SOURCE') ? '' : (el.textContent || '');
    const pagePath = location.pathname;
    return { tagName, id, src: src ? new URL(src, location.href).pathname : '', text, pagePath };
  }

  function setText(value){
    if (!state.selected) return;
    const el = state.selected;
    if (el.tagName === 'IMG' || el.tagName === 'VIDEO' || el.tagName === 'SOURCE') return;
    el.textContent = value;
  }

  function setAttr(name, value){
    if (!state.selected) return;
    state.selected.setAttribute(name, value);
  }

  function serialize(){
    const html = document.documentElement.outerHTML;
    window.parent.postMessage({ type: 'serialized-html', payload: { pagePath: location.pathname, html } }, '*');
  }

  window.addEventListener('message', (event) => {
    const msg = event.data || {};
    if (msg.type === 'toggle-edit') setEditing(!state.editing);
    if (msg.type === 'set-text') { setText(msg.value || ''); }
    if (msg.type === 'get-html') { serialize(); }
    if (msg.type === 'set-attr') { setAttr(msg.name, msg.value); }
  });

  // notify parent that frame ready
  window.parent.postMessage({ type: 'frame-ready' }, '*');
})();
