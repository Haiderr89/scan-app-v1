(function(){
  const fileInput = document.getElementById('fileInput');
  const openCameraBtn = document.getElementById('openCamera');
  const scanBtn = document.getElementById('scanBtn');
  const preview = document.getElementById('preview');
  const video = document.getElementById('video');
  const canvas = document.getElementById('canvas');
  const ocrStatus = document.getElementById('ocrStatus');
  const cartList = document.getElementById('cartList');
  const grand = document.getElementById('grand');
  const clearCart = document.getElementById('clearCart');
  const checkout = document.getElementById('checkout');
  const toast = document.getElementById('toast');

  let stream = null;
  let currentImageBlob = null;
  const state = { cart: loadCart() };
  renderCart();

  function showToast(msg){ toast.textContent = msg; toast.classList.add('show'); setTimeout(()=>toast.classList.remove('show'), 1200); }

  function loadCart(){
    try{ return JSON.parse(localStorage.getItem('snapshop_cart')||'[]'); }catch(e){ return []; }
  }
  function saveCart(){ localStorage.setItem('snapshop_cart', JSON.stringify(state.cart)); }

  function renderCart(){
    cartList.innerHTML = '';
    let total = 0;
    state.cart.forEach((item, idx)=>{
      total += (item.price||0) * (item.qty||1);
      const el = document.createElement('div');
      el.className = 'cart-item';
      el.innerHTML = `
        <div style="flex:1;min-width:0">
          <input class="name" value="${escapeHtml(item.name)}" style="width:100%;background:transparent;border:0;color:#e5e7eb;font-weight:600"/>
          <div class="muted">Tap to edit</div>
        </div>
        <div class="qty">
          <button class="icon-btn minus">−</button>
          <div class="price">${item.qty||1}</div>
          <button class="icon-btn plus">+</button>
        </div>
        <div style="text-align:right">
          <input class="price-input price" value="${Number(item.price||0).toFixed(3)}" style="width:90px;background:transparent;border:0;color:#e5e7eb;text-align:right"/>
          <div class="muted">ea</div>
        </div>
        <button class="icon-btn del" title="Remove">✖</button>
      `;

      el.querySelector('.minus').onclick = ()=>{ item.qty=Math.max(1,(item.qty||1)-1); saveCart(); renderCart(); };
      el.querySelector('.plus').onclick = ()=>{ item.qty=(item.qty||1)+1; saveCart(); renderCart(); };
      el.querySelector('.del').onclick = ()=>{ state.cart.splice(idx,1); saveCart(); renderCart(); };
      el.querySelector('.name').onchange = (e)=>{ item.name=e.target.value.trim()||'Item'; saveCart(); };
      el.querySelector('.price-input').onchange = (e)=>{ const v=parseFloat(e.target.value.replace(/[^0-9.]/g,'')); if(!isNaN(v)) item.price=v; saveCart(); renderCart(); };

      cartList.appendChild(el);
    });
    grand.textContent = total.toFixed(3);
  }

  // Camera handling
  openCameraBtn.addEventListener('click', async ()=>{
    try{
      if(stream){ stopStream(); openCameraBtn.textContent='🎥 Live Camera'; scanBtn.disabled = !currentImageBlob; return; }
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode:'environment' }, audio:false });
      video.srcObject = stream; video.classList.remove('hidden'); video.play();
      preview.innerHTML=''; preview.appendChild(video);
      openCameraBtn.textContent='📷 Capture Frame';
      scanBtn.disabled = false;
    }catch(err){
      alert('Camera unavailable. Use Take/Upload Photo.\n'+err.message);
    }
  });

  fileInput.addEventListener('change', async (e)=>{
    const file = e.target.files?.[0];
    if(!file) return;
    currentImageBlob = file;
    const img = document.createElement('img');
    img.src = URL.createObjectURL(file);
    img.onload = ()=> URL.revokeObjectURL(img.src);
    preview.innerHTML=''; preview.appendChild(img);
    scanBtn.disabled = false;
    ocrStatus.textContent = 'Ready to scan…';
  });

  function stopStream(){
    if(stream){ stream.getTracks().forEach(t=>t.stop()); stream=null; }
    if(video.parentElement===preview){ preview.removeChild(video); }
    video.classList.add('hidden');
    openCameraBtn.textContent='🎥 Live Camera';
  }

  // Capture current video frame to image blob
  async function captureFrame(){
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    return await new Promise(res=> canvas.toBlob(res,'image/jpeg',0.95));
  }

  scanBtn.addEventListener('click', async ()=>{
    try{
      let blob = currentImageBlob;
      if(stream && !currentImageBlob){
        blob = await captureFrame();
        const img = document.createElement('img');
        img.src = URL.createObjectURL(blob);
        img.onload = ()=> URL.revokeObjectURL(img.src);
        preview.innerHTML=''; preview.appendChild(img);
      }
      if(!blob){ alert('Please provide an image first.'); return; }

      scanBtn.disabled = true; scanBtn.textContent = '⏳ Scanning…'; ocrStatus.textContent='Running OCR…';

      const { createWorker } = Tesseract;
      const worker = await createWorker('eng', 1, { logger:m=>{ if(m.status) ocrStatus.textContent = m.status+ (m.progress?` ${(m.progress*100).toFixed(0)}%`:'' ); }});
      const image = await blobToImageData(blob);
      const result = await worker.recognize(image);
      await worker.terminate();

      const text = result.data.text || '';
      ocrStatus.textContent = text ? 'OCR complete.' : 'No text found.';

      const price = extractPrice(text);
      if(price){
        const currency = detectCurrency(text) || guessCurrencyFromSymbols(text) || 'BHD';
        const name = (text.split('\n').map(s=>s.trim()).find(s=>s && !s.match(/^[^a-zA-Z]*[0-9][^a-zA-Z]*$/))||'Item');
        addToCart({ name, price: price.value, currency, qty:1 });
        showToast(`Added ${currency} ${price.value.toFixed(3)}`);
      }else{
        alert('No price detected. Try a clearer shot of the label/receipt.');
      }
    }catch(e){
      console.error(e);
      alert('Scan failed: '+e.message);
    }finally{
      scanBtn.disabled = false; scanBtn.textContent = '🔍 Scan for Price';
    }
  });

  function addToCart(item){
    state.cart.unshift(item);
    saveCart();
    renderCart();
  }

  clearCart.addEventListener('click', ()=>{ if(confirm('Clear all items?')){ state.cart=[]; saveCart(); renderCart(); }});
  checkout.addEventListener('click', ()=>{
    const total = grand.textContent;
    alert('Demo checkout. Total: '+total);
  });

  function escapeHtml(s){ return (s||'').replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[m])); }

  async function blobToImageData(blob){
    const img = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    // upscale small images for better OCR
    const scale = Math.max(1, Math.min(2, 1000 / Math.min(img.width, img.height)));
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return ctx.getImageData(0,0,c.width,c.height);
  }

  function detectCurrency(text){
    const map = {
      'BHD':'\\b(?:BHD|B\.D\.?|BD)\\b',
      'SAR':'\\b(?:SAR|ر\\.?س)\\b',
      'AED':'\\b(?:AED|د\\.?إ)\\b',
      'KWD':'\\bKWD\\b',
      'OMR':'\\bOMR\\b',
      'USD':'\\bUSD\\b',
      'EUR':'\\bEUR\\b',
      'GBP':'\\bGBP\\b'
    };
    for(const [code, rx] of Object.entries(map)){
      const re = new RegExp(rx, 'i');
      if(re.test(text)) return code;
    }
    return null;
  }

  function guessCurrencyFromSymbols(text){
    if(/[\$]/.test(text)) return 'USD';
    if(/[£]/.test(text)) return 'GBP';
    if(/[€]/.test(text)) return 'EUR';
    if(/[د][.\s]*?ب|BD/.test(text)) return 'BHD';
    return null;
  }

  function extractPrice(text){
    // Look for typical price patterns, e.g. BHD 1.250, $12.99, 3.500, 1,299.990 etc
    const lines = text.replace(/[, ]+(?=\d{3}(\D|$))/g,'').split(/\n+/);
    let best = null;
    const pattern = /(?:BHD|BD|KWD|OMR|AED|SAR|USD|EUR|GBP|[£$€])?\s*([0-9]+(?:\.[0-9]{1,3})?)/i;
    for(const ln of lines){
      const m = ln.match(pattern);
      if(m){
        const val = parseFloat(m[1]);
        if(isNaN(val)) continue;
        if(!best || val>best.value) best = { value:val, source:ln.trim() };
      }
    }
    return best;
  }

  // Stop camera when page hidden (battery-friendly)
  document.addEventListener('visibilitychange', ()=>{ if(document.hidden) stopStream(); });

})();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/service-worker.js")
    .then(() => console.log("Service Worker registered"));
}