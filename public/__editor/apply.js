(function(){
  async function fetchOverrides(){
    try {
      const res = await fetch('/api/overrides', { credentials: 'include' });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) { return null; }
  }

  function applyTextOverride(elementId, value){
    const el = document.getElementById(elementId);
    if (!el) return;
    if (el.tagName === 'IMG' || el.tagName === 'VIDEO' || el.tagName === 'SOURCE') return;
    el.textContent = value;
  }

  function applyImageOverride(elementId, value){
    const el = document.getElementById(elementId);
    if (!el) return;
    if (el.tagName === 'IMG') {
      el.src = value;
    } else if (el.tagName === 'VIDEO') {
      el.src = value;
      const poster = el.getAttribute('poster');
      if (poster && value.endsWith('.mp4.jpg')) {
        el.setAttribute('poster', value + '.jpg');
      }
    } else if (el.tagName === 'SOURCE') {
      el.src = value;
    } else {
      // background images
      el.style.backgroundImage = `url(${value})`;
    }
  }

  function applyOverrides(overrides){
    if (!overrides) return;
    const { elements = {}, assets = {} } = overrides;
    Object.entries(elements).forEach(([id, entry]) => {
      if (!id) return;
      if (!entry) return;
      if (entry.type === 'text') applyTextOverride(id, entry.value);
      if (entry.type === 'image' || entry.type === 'video') applyImageOverride(id, entry.value);
    });
  }

  fetchOverrides().then(applyOverrides);
})();
