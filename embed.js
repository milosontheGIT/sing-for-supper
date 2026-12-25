// <script src="embed.js" data-pet="kopi" data-name="Kopi" async></script> adds a "Sing with me" button to a listing page.
(() => {
  const tag = document.currentScript,
    home = new URL('.', tag.src),
    pet = tag.dataset.pet || '',
    name = tag.dataset.name || 'me';
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = `Sing with ${name}`;
  b.style.cssText =
    'min-height:48px;padding:10px 22px;border:0;border-radius:12px;background:#e0342a;color:#fff;font:700 17px system-ui,sans-serif;cursor:pointer';
  b.onclick = () => {
    const d = document.createElement('dialog');
    d.style.cssText =
      'width:min(1120px,96vw);height:92dvh;max-width:none;max-height:none;padding:0;border:0;border-radius:18px;overflow:hidden;background:#ffc52e';
    const x = document.createElement('button');
    x.textContent = 'Close';
    x.style.cssText =
      'position:absolute;right:12px;top:10px;z-index:2;min-height:44px;padding:8px 16px;border:0;border-radius:10px;background:#20160f;color:#fff;font:700 15px system-ui,sans-serif;cursor:pointer';
    const f = document.createElement('iframe');
    f.src = `${home}index.html?embed=1&pet=${encodeURIComponent(pet)}`;
    f.allow = 'microphone; clipboard-write; autoplay';
    f.title = `Sing with ${name}`;
    f.style.cssText = 'width:100%;height:100%;border:0';
    x.onclick = () => d.close();
    d.onclose = () => d.remove();
    d.append(x, f);
    document.body.append(d);
    d.showModal();
  };
  tag.after(b);
})();
