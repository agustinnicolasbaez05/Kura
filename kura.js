// ============================================================
// SUPABASE
// ============================================================
var SUPABASE_URL = 'https://gumhqmimivajrrfiszes.supabase.co';
var SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd1bWhxbWltaXZhanJyZmlzemVzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE5OTA4NDEsImV4cCI6MjA4NzU2Njg0MX0.zBTQulglARLr2HTbY6qrAyJcNj81PgGvWmhkBEucnYY';

function sbFetch(path, opts) {
  opts = opts || {};
  return fetch(SUPABASE_URL + '/rest/v1/' + path, {
    method: opts.method || 'GET',
    headers: { 'apikey': SUPABASE_KEY, 'Authorization': 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json', 'Prefer': opts.prefer || 'return=representation' },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  }).then(function(r) {
    if (r.status === 204 || r.headers.get('content-length') === '0') return [];
    return r.json().then(function(d) { if (d && d.code) throw new Error(d.message||'Error'); return d; });
  });
}

// ============================================================
// STATE
// ============================================================
var currentUser = null;
var products = [], sales = [], cart = [], activityLog = [], clients = [];
var USERS = [];
var discountType = 'pct', currentTicketSaleId = null, alertDismissed = false;
var chartInstances = {};
var cashSessions = [], returns = [], currentCashAction = 'open', currentReturnId = null;
var stockMovements = [], quotes = [], salesGoals = [], currentQuoteId = null;

// ============================================================
// THEME
// ============================================================
function toggleTheme() {
  var html = document.documentElement;
  var next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-theme', next);
  document.getElementById('theme-icon').textContent = next === 'dark' ? '☀' : '🌙';
  localStorage.setItem('kura_theme', next);
}
(function() {
  var t = localStorage.getItem('kura_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', t);
  var i = document.getElementById('theme-icon');
  if (i) i.textContent = t === 'dark' ? '☀' : '🌙';
})();

// ============================================================
// AUTH
// ============================================================
function doLogin() {
  var u = document.getElementById('login-user').value.trim();
  var p = document.getElementById('login-pass').value;
  if (!u||!p) { document.getElementById('login-error').style.display='block'; return; }
  var btn = document.querySelector('.login-btn');
  if (btn) btn.disabled = true;
  sbFetch('users?username=eq.'+encodeURIComponent(u)+'&pass=eq.'+encodeURIComponent(p)+'&select=*')
    .then(function(data) {
      if (!data||!data.length) { document.getElementById('login-error').style.display='block'; if(btn) btn.disabled=false; return; }
      currentUser = { id:data[0].id, name:data[0].name, username:data[0].username, pass:data[0].pass, role:data[0].role, email:data[0].email||'' };
      document.getElementById('login-screen').style.display = 'none';
      document.getElementById('dashboard').style.display = 'block';
      initDashboard();
    }).catch(function() { document.getElementById('login-error').style.display='block'; if(btn) btn.disabled=false; });
}
document.getElementById('login-pass').addEventListener('keydown', function(e) { if(e.key==='Enter') doLogin(); });

function doLogout() {
  currentUser=null; cart=[]; products=[]; sales=[]; activityLog=[]; clients=[]; USERS=[]; alertDismissed=false;
  document.getElementById('dashboard').style.display='none';
  document.getElementById('login-screen').style.display='flex';
  document.getElementById('login-user').value='';
  document.getElementById('login-pass').value='';
  document.getElementById('login-error').style.display='none';
}

// ============================================================
// INIT
// ============================================================
function initDashboard() {
  document.getElementById('sb-avatar').textContent = currentUser.name[0].toUpperCase();
  document.getElementById('sb-name').textContent = currentUser.name;
  document.getElementById('sb-role').textContent = currentUser.role==='admin'?'Administrador':'Empleado';
  document.querySelectorAll('.admin-only').forEach(function(el) {
    el.style.display = currentUser.role==='admin' ? (el.classList.contains('nav-item')?'flex':'block') : 'none';
  });
  renderProfile();
  showLoading(true);
  loadAll().then(function() {
    showLoading(false);
    renderAll();
    showView('overview');
    logActivity('Sesión iniciada por '+currentUser.name);
    startClock();
  }).catch(function() { showLoading(false); showNotif('error','⚠ Error al conectar.'); });
}

function loadAll() { return Promise.all([loadProducts(), loadSales(), loadUsers(), loadClients(), loadCashSessions(), loadReturns(), loadStockMovements(), loadQuotes(), loadSalesGoals()]); }

function renderAll() {
  renderStats(); renderOverviewTable(); renderOverviewSales();
  renderProductsTable(); renderSalesGrid(); renderSalesHistory();
  renderUsers(); renderActivity(); renderClientsTable(); checkStockAlerts(); renderCash(); renderReturns(); renderMovements(); renderQuotes(); renderGoals();
  updateClientsDatalist();
}

function showLoading(show) { var el=document.getElementById('loading-overlay'); if(el) el.style.display=show?'flex':'none'; }

// ============================================================
// LOADERS
// ============================================================
function loadProducts() {
  return sbFetch('products?select=*&order=id.asc').then(function(d) {
    products = (d||[]).map(function(p) {
      return { id:p.id, name:p.name, category:p.category, price:parseFloat(p.price), stock:parseInt(p.stock), desc:p.description||'', emoji:p.emoji||'📦', minStock:parseInt(p.min_stock)||5 };
    });
  });
}

function loadSales() {
  return sbFetch('sales?select=*,sale_items(*)&order=id.desc').then(function(d) {
    sales = (d||[]).map(function(s) {
      return { id:s.id, client:s.client, clientId:s.client_id, payment:s.payment, subtotal:parseFloat(s.subtotal), discountTotal:parseFloat(s.discount_total)||0, total:parseFloat(s.total), seller:s.seller, date:s.date,
        items:(s.sale_items||[]).map(function(i) { return { productId:i.product_id, name:i.name, emoji:i.emoji||'📦', price:parseFloat(i.price), qty:parseInt(i.qty), subtotal:parseFloat(i.subtotal), originalSubtotal:parseFloat(i.price)*parseInt(i.qty), discPct:parseFloat(i.disc_pct)||0, discAmt:parseFloat(i.disc_amt)||0 }; })
      };
    });
  });
}

function loadUsers() {
  return sbFetch('users?select=*&order=id.asc').then(function(d) {
    USERS = (d||[]).map(function(u) { return { id:u.id, name:u.name, username:u.username, pass:u.pass, role:u.role, email:u.email||'' }; });
  });
}

function loadClients() {
  return sbFetch('clients?select=*&order=name.asc').then(function(d) {
    clients = (d||[]).map(function(c) { return { id:c.id, name:c.name, email:c.email||'', phone:c.phone||'', notes:c.notes||'' }; });
  });
}

// ============================================================
// CLOCK
// ============================================================
function startClock() {
  function tick() { document.getElementById('topbar-time').textContent = new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'}); }
  tick(); setInterval(tick,1000);
}

// ============================================================
// VIEWS
// ============================================================
var VIEW_TITLES = { overview:'Resumen', charts:'Gráficos', products:'Productos', sales:'Nueva venta', 'sales-history':'Historial de ventas', clients:'Clientes', users:'Usuarios', profile:'Mi perfil', activity:'Actividad' };

function showView(name) {
  document.querySelectorAll('.view').forEach(function(v) { v.classList.remove('active'); });
  document.getElementById('view-'+name).classList.add('active');
  document.getElementById('topbar-title').textContent = VIEW_TITLES[name]||name;
  document.querySelectorAll('.nav-item').forEach(function(n) { n.classList.remove('active'); });
  document.querySelectorAll('.nav-item').forEach(function(n) {
    var l = n.textContent.trim().toLowerCase();
    if(name==='overview'      && l.includes('resumen'))   n.classList.add('active');
    if(name==='charts'        && l.includes('grá'))       n.classList.add('active');
    if(name==='products'      && l.includes('producto'))  n.classList.add('active');
    if(name==='sales'         && l.includes('ventas') && !l.includes('hist')) n.classList.add('active');
    if(name==='sales-history' && l.includes('historial')) n.classList.add('active');
    if(name==='clients'       && l.includes('clientes'))  n.classList.add('active');
    if(name==='users'         && l.includes('usuarios'))  n.classList.add('active');
    if(name==='profile'       && l.includes('perfil'))    n.classList.add('active');
    if(name==='activity'      && l.includes('actividad')) n.classList.add('active');
  });
  document.getElementById('search-dropdown').classList.remove('open');
  if(name==='products')      loadProducts().then(function(){ renderProductsTable(); renderStats(); checkStockAlerts(); });
  else if(name==='sales')    loadProducts().then(function(){ renderSalesGrid(); });
  else if(name==='sales-history') loadSales().then(function(){ renderSalesHistory(); renderSalesStats(); });
  else if(name==='overview') loadAll().then(function(){ renderStats(); renderOverviewTable(); renderOverviewSales(); checkStockAlerts(); });
  else if(name==='charts')   loadSales().then(function(){ renderCharts(); });
  else if(name==='clients')  loadClients().then(function(){ renderClientsTable(); });
  else if(name==='users')    loadUsers().then(function(){ renderUsers(); });
  else if(name==='cash')     loadCashSessions().then(function(){ loadSales().then(function(){ renderCash(); }); });
  else if(name==='returns')  loadReturns().then(function(){ renderReturns(); });
  else if(name==='stock-movements') loadStockMovements().then(function(){ renderMovements(); });
  else if(name==='quotes')   loadQuotes().then(function(){ renderQuotes(); });
  else if(name==='goals')    Promise.all([loadSalesGoals(),loadSales()]).then(function(){ renderGoals(); });
}

// ============================================================
// STOCK ALERTS
// ============================================================
function checkStockAlerts() {
  var low = products.filter(function(p){ return p.stock<=p.minStock; });
  var badge=document.getElementById('stock-alert-badge'), banner=document.getElementById('alert-banner');
  if(low.length>0) {
    badge.textContent=low.length; badge.style.display='inline';
    if(!alertDismissed) {
      var out=low.filter(function(p){ return p.stock===0; }).length, lo=low.filter(function(p){ return p.stock>0; }).length;
      var msg=''; if(out) msg+=out+' producto'+(out>1?'s':'')+' sin stock'; if(out&&lo) msg+=' · '; if(lo) msg+=lo+' con stock bajo';
      msg+='. '+low.slice(0,2).map(function(p){ return p.name; }).join(', ')+(low.length>2?'...':'');
      document.getElementById('alert-banner-text').textContent=msg; banner.classList.add('show');
    }
  } else { badge.style.display='none'; banner.classList.remove('show'); }
}
function dismissAlert(){ alertDismissed=true; document.getElementById('alert-banner').classList.remove('show'); }

// ============================================================
// STATS
// ============================================================
function renderStats() {
  var tot=sales.reduce(function(a,b){ return a+b.total; },0);
  var low=products.filter(function(p){ return p.stock<=p.minStock; }).length;
  var out=products.filter(function(p){ return p.stock===0; }).length;
  var ts=products.reduce(function(a,b){ return a+b.stock; },0);
  document.getElementById('stats-grid').innerHTML = [
    { label:'Total productos', value:products.length, change:products.length+' en sistema', neutral:true },
    { label:'Unidades en stock', value:ts, change:'Inventario actual', neutral:true },
    { label:'Sin stock / stock bajo', value:low, change:out>0?'⚠ Requiere atención':'✓ Todo en orden', down:out>0, neutral:out===0 },
    { label:'Total vendido', value:'$'+(tot/1000).toFixed(0)+'k', change:sales.length+' venta'+(sales.length!==1?'s':''), neutral:sales.length===0 },
  ].map(function(s) {
    return '<div class="stat-card"><div class="stat-label">'+s.label+'</div><div class="stat-value">'+s.value+'</div><div class="stat-change '+(s.down?'down':s.neutral?'neutral':'')+'">'+ s.change+'</div></div>';
  }).join('');
}

// ============================================================
// OVERVIEW
// ============================================================
function renderOverviewTable() {
  document.getElementById('overview-table').innerHTML = products.slice(-5).reverse().map(function(p) {
    return '<tr><td><span class="prod-thumb">'+p.emoji+'</span></td><td>'+p.name+'</td><td class="price-mono">$'+p.price.toLocaleString('es-AR')+'</td><td class="td-mono">'+p.stock+' uds.</td></tr>';
  }).join('')||'<tr><td colspan="4" style="padding:24px;text-align:center;color:var(--text-subtle);font-size:0.78rem">Sin productos</td></tr>';
}
function renderOverviewSales() {
  document.getElementById('overview-sales-table').innerHTML = sales.slice(0,5).map(function(s) {
    return '<tr><td>'+s.client+'</td><td class="price-mono">$'+s.total.toLocaleString('es-AR')+'</td><td><span class="badge badge-paid">Pagado</span></td></tr>';
  }).join('')||'<tr><td colspan="3" style="padding:24px;text-align:center;color:var(--text-subtle);font-size:0.78rem">Sin ventas aún</td></tr>';
}

// ============================================================
// CHARTS
// ============================================================
function renderCharts() {
  var days = parseInt(document.getElementById('chart-period').value)||30;
  var now = new Date(), cutoff = new Date(now - days*24*60*60*1000);
  var filtered = sales.filter(function(s) {
    var parts = s.date.split(',')[0].split('/');
    var d = new Date(parseInt(parts[2]), parseInt(parts[1])-1, parseInt(parts[0]));
    return d >= cutoff;
  });

  var accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()||'#c9a96e';
  var surface2 = getComputedStyle(document.documentElement).getPropertyValue('--surface2').trim()||'#1a1a1a';
  var textMuted = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim()||'#888';

  var chartDefaults = {
    plugins: { legend: { labels: { color: textMuted, font: { family: 'DM Mono', size: 11 } } } },
    scales: { x: { ticks: { color: textMuted, font: { family: 'DM Mono', size: 10 } }, grid: { color: surface2 } }, y: { ticks: { color: textMuted, font: { family: 'DM Mono', size: 10 } }, grid: { color: surface2 } } }
  };

  // 1. Ventas por día
  var dayMap = {};
  filtered.forEach(function(s) {
    var d = s.date.split(',')[0]; dayMap[d] = (dayMap[d]||0) + s.total;
  });
  var dayLabels = Object.keys(dayMap).slice(-14), dayVals = dayLabels.map(function(k){ return dayMap[k]; });
  destroyChart('chart-sales-daily');
  chartInstances['chart-sales-daily'] = new Chart(document.getElementById('chart-sales-daily'), {
    type: 'line',
    data: { labels: dayLabels, datasets: [{ label: 'Ventas ($)', data: dayVals, borderColor: accent, backgroundColor: accent+'22', tension: 0.4, fill: true, pointBackgroundColor: accent }] },
    options: Object.assign({}, chartDefaults, { plugins: Object.assign({}, chartDefaults.plugins, { legend: { display: false } }) })
  });

  // 2. Top productos
  var prodMap = {};
  filtered.forEach(function(s) { s.items.forEach(function(i) { prodMap[i.name] = (prodMap[i.name]||0) + i.qty; }); });
  var prodEntries = Object.entries(prodMap).sort(function(a,b){ return b[1]-a[1]; }).slice(0,6);
  var colors = ['#c9a96e','#a07a4a','#e8c99e','#7a5a30','#d4a876','#8a6a40'];
  destroyChart('chart-top-products');
  chartInstances['chart-top-products'] = new Chart(document.getElementById('chart-top-products'), {
    type: 'bar',
    data: { labels: prodEntries.map(function(e){ return e[0]; }), datasets: [{ data: prodEntries.map(function(e){ return e[1]; }), backgroundColor: colors, borderRadius: 3 }] },
    options: Object.assign({}, chartDefaults, { plugins: Object.assign({}, chartDefaults.plugins, { legend: { display: false } }) })
  });

  // 3. Por método de pago
  var payMap = {};
  filtered.forEach(function(s) { payMap[s.payment] = (payMap[s.payment]||0) + s.total; });
  destroyChart('chart-payment-methods');
  chartInstances['chart-payment-methods'] = new Chart(document.getElementById('chart-payment-methods'), {
    type: 'doughnut',
    data: { labels: Object.keys(payMap), datasets: [{ data: Object.values(payMap), backgroundColor: colors, borderWidth: 0 }] },
    options: { plugins: { legend: { labels: { color: textMuted, font: { family: 'DM Mono', size: 11 } } } } }
  });

  // 4. Por vendedor
  var sellerMap = {};
  filtered.forEach(function(s) { sellerMap[s.seller] = (sellerMap[s.seller]||0) + s.total; });
  destroyChart('chart-by-seller');
  chartInstances['chart-by-seller'] = new Chart(document.getElementById('chart-by-seller'), {
    type: 'bar',
    data: { labels: Object.keys(sellerMap), datasets: [{ label: 'Total ($)', data: Object.values(sellerMap), backgroundColor: accent, borderRadius: 3 }] },
    options: chartDefaults
  });
}

function destroyChart(id) {
  if (chartInstances[id]) { chartInstances[id].destroy(); delete chartInstances[id]; }
}

// ============================================================
// PRODUCTS
// ============================================================
function filterProducts() {
  var q=document.getElementById('prod-search').value.toLowerCase(), cat=document.getElementById('prod-cat-filter').value, stk=document.getElementById('prod-stock-filter').value;
  renderProductRows(products.filter(function(p) {
    return (p.name.toLowerCase().includes(q)||p.category.toLowerCase().includes(q)) && (!cat||p.category===cat) &&
      (stk==='in'?p.stock>p.minStock : stk==='low'?p.stock>0&&p.stock<=p.minStock : stk==='out'?p.stock===0 : true);
  }));
}
function renderProductsTable() {
  var cats=[]; products.forEach(function(p){ if(cats.indexOf(p.category)===-1) cats.push(p.category); });
  var sel=document.getElementById('prod-cat-filter');
  sel.innerHTML='<option value="">Todas las categorías</option>'+cats.map(function(c){ return '<option value="'+c+'">'+c+'</option>'; }).join('');
  document.getElementById('products-meta').textContent=products.length+' producto'+(products.length!==1?'s':'')+' en el sistema';
  filterProducts();
}
function renderStockCell(p) {
  if(currentUser&&currentUser.role==='admin') return '<span onclick="makeStockEditable('+p.id+')" title="Clic para editar" style="cursor:pointer;border-bottom:1px dashed var(--text-subtle);padding-bottom:1px">'+p.stock+'</span>';
  return String(p.stock);
}
function renderProductRows(list) {
  var isAdmin=currentUser.role==='admin';
  if(!list.length) { document.getElementById('products-table').innerHTML='<tr><td colspan="7" style="padding:48px;text-align:center;font-family:\'DM Mono\',monospace;font-size:0.78rem;color:var(--text-subtle)">◈ Sin resultados</td></tr>'; var cl=document.getElementById('products-card-list'); if(cl) cl.innerHTML='<div style="padding:32px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◈ Sin resultados</div>'; return; }
  document.getElementById('products-table').innerHTML=list.map(function(p) {
    var bc=p.stock===0?'badge-out':p.stock<=p.minStock?'badge-low':'badge-stock', bt=p.stock===0?'Sin stock':p.stock<=p.minStock?'Stock bajo':'En stock';
    var act=isAdmin?'<button class="btn btn-ghost btn-sm" onclick="openEditProductModal('+p.id+')">Editar</button><button class="btn btn-danger btn-sm" onclick="confirmDeleteProduct('+p.id+')">✕</button>':'<span class="td-mono" style="font-size:0.68rem">Solo lectura</span>';
    return '<tr><td><span class="prod-thumb">'+p.emoji+'</span></td><td><div>'+p.name+'</div><div style="font-family:\'DM Mono\',monospace;font-size:0.68rem;color:var(--text-muted);margin-top:2px">'+p.desc+'</div></td><td><span class="cat-chip">'+p.category+'</span></td><td class="price-mono">$'+p.price.toLocaleString('es-AR')+'</td><td class="td-mono" id="stock-cell-'+p.id+'">'+renderStockCell(p)+'</td><td><span class="badge '+bc+'">'+bt+'</span></td><td><div class="td-actions">'+act+'</div></td></tr>';
  }).join('');
  var cl=document.getElementById('products-card-list'); if(!cl) return;
  cl.innerHTML=list.map(function(p) {
    var bc=p.stock===0?'badge-out':p.stock<=p.minStock?'badge-low':'badge-stock', bt=p.stock===0?'Sin stock':p.stock<=p.minStock?'Stock bajo':'En stock';
    var se=isAdmin?'<span id="stock-cell-mob-'+p.id+'" onclick="makeStockEditableMob('+p.id+')" style="cursor:pointer;border-bottom:1px dashed var(--text-subtle)">'+p.stock+' uds.</span>':p.stock+' uds.';
    var act=isAdmin?'<button class="btn btn-ghost btn-sm" onclick="openEditProductModal('+p.id+')">Editar</button><button class="btn btn-danger btn-sm" onclick="confirmDeleteProduct('+p.id+')">Eliminar</button>':'';
    return '<div class="mobile-card"><div class="mobile-card-header"><span style="font-size:1.6rem">'+p.emoji+'</span><div style="flex:1;min-width:0"><div class="mobile-card-title">'+p.name+'</div><div style="font-family:\'DM Mono\',monospace;font-size:0.68rem;color:var(--text-muted)">'+p.desc+'</div></div><span class="badge '+bc+'">'+bt+'</span></div><div class="mobile-card-row"><span class="mobile-card-label">Categoría</span><span class="mobile-card-val"><span class="cat-chip">'+p.category+'</span></span></div><div class="mobile-card-row"><span class="mobile-card-label">Precio</span><span class="mobile-card-val price-mono">$'+p.price.toLocaleString('es-AR')+'</span></div><div class="mobile-card-row"><span class="mobile-card-label">Stock</span><span class="mobile-card-val">'+se+'</span></div>'+(act?'<div class="mobile-card-actions">'+act+'</div>':'')+'</div>';
  }).join('');
}

function makeStockEditable(id) {
  var p=products.find(function(x){ return x.id===id; }); if(!p) return;
  var cell=document.getElementById('stock-cell-'+id); if(!cell) return;
  cell.innerHTML='<input id="si-'+id+'" type="number" min="0" value="'+p.stock+'" style="width:60px;background:var(--surface2);border:1px solid var(--accent);border-radius:3px;padding:3px 6px;color:var(--text);font-family:\'DM Mono\',monospace;font-size:0.82rem;outline:none" onblur="saveInlineStock('+id+')" onkeydown="if(event.key===\'Enter\')saveInlineStock('+id+');if(event.key===\'Escape\')cancelInlineStock('+id+');">';
  var inp=document.getElementById('si-'+id); if(inp){ inp.focus(); inp.select(); }
}
function saveInlineStock(id) {
  var inp=document.getElementById('si-'+id); if(!inp) return;
  var v=parseInt(inp.value); if(isNaN(v)||v<0){ cancelInlineStock(id); return; }
  var idx=products.findIndex(function(p){ return p.id===id; }); if(idx===-1) return;
  var old=products[idx].stock;
  sbFetch('products?id=eq.'+id,{method:'PATCH',body:{stock:v}}).then(function() {
    sbFetch('price_history',{method:'POST',body:{product_id:id,old_price:old,new_price:v,changed_by:currentUser.name}}).catch(function(){});
    products[idx].stock=v; logActivity('Stock "'+products[idx].name+'": '+old+' → '+v); showNotif('success','✓ Stock actualizado.'); renderProductsTable(); renderStats(); checkStockAlerts();
  }).catch(function(){ showNotif('error','⚠ Error.'); cancelInlineStock(id); });
}
function cancelInlineStock(id) { var p=products.find(function(x){ return x.id===id; }); if(!p) return; var c=document.getElementById('stock-cell-'+id); if(c) c.innerHTML=renderStockCell(p); }
function makeStockEditableMob(id) {
  var p=products.find(function(x){ return x.id===id; }); if(!p) return;
  var c=document.getElementById('stock-cell-mob-'+id); if(!c) return;
  c.outerHTML='<input id="sim-'+id+'" type="number" min="0" value="'+p.stock+'" style="width:70px;background:var(--surface2);border:1px solid var(--accent);border-radius:3px;padding:4px 8px;color:var(--text);font-family:\'DM Mono\',monospace;font-size:0.82rem;outline:none" onblur="saveInlineStockMob('+id+')" onkeydown="if(event.key===\'Enter\')saveInlineStockMob('+id+');if(event.key===\'Escape\')filterProducts();">';
  var inp=document.getElementById('sim-'+id); if(inp){ inp.focus(); inp.select(); }
}
function saveInlineStockMob(id) {
  var inp=document.getElementById('sim-'+id); if(!inp) return;
  var v=parseInt(inp.value); if(isNaN(v)||v<0){ filterProducts(); return; }
  var idx=products.findIndex(function(p){ return p.id===id; }); if(idx===-1) return;
  var old=products[idx].stock;
  sbFetch('products?id=eq.'+id,{method:'PATCH',body:{stock:v}}).then(function() {
    products[idx].stock=v; logActivity('Stock "'+products[idx].name+'": '+old+' → '+v); showNotif('success','✓ Stock actualizado.'); renderProductsTable(); renderStats(); checkStockAlerts();
  }).catch(function(){ showNotif('error','⚠ Error.'); filterProducts(); });
}

function openAddProductModal() { document.getElementById('modal-product-title').textContent='Agregar producto'; document.getElementById('edit-product-id').value=''; ['prod-name','prod-cat','prod-price','prod-stock','prod-desc'].forEach(function(id){ document.getElementById(id).value=''; }); document.getElementById('prod-emoji').value='📦'; document.getElementById('prod-min-stock').value='5'; openModal('modal-product'); }
function openEditProductModal(id) {
  var p=products.find(function(x){ return x.id===id; }); if(!p) return;
  document.getElementById('modal-product-title').textContent='Editar producto'; document.getElementById('edit-product-id').value=id;
  document.getElementById('prod-name').value=p.name; document.getElementById('prod-cat').value=p.category; document.getElementById('prod-price').value=p.price; document.getElementById('prod-stock').value=p.stock; document.getElementById('prod-desc').value=p.desc; document.getElementById('prod-emoji').value=p.emoji; document.getElementById('prod-min-stock').value=p.minStock;
  openModal('modal-product');
}
function saveProduct() {
  var name=document.getElementById('prod-name').value.trim(), cat=document.getElementById('prod-cat').value.trim(), price=parseFloat(document.getElementById('prod-price').value), stock=parseInt(document.getElementById('prod-stock').value), desc=document.getElementById('prod-desc').value.trim(), emoji=document.getElementById('prod-emoji').value||'📦', minSt=parseInt(document.getElementById('prod-min-stock').value)||5;
  if(!name||!cat||isNaN(price)||isNaN(stock)){ showNotif('error','⚠ Completá todos los campos.'); return; }
  var payload={name:name,category:cat,price:price,stock:stock,description:desc,emoji:emoji,min_stock:minSt};
  var editId=parseInt(document.getElementById('edit-product-id').value), isEdit=!!editId;
  closeModal('modal-product'); showNotif('info',isEdit?'⏳ Actualizando...':'⏳ Guardando...');
  var req=isEdit?sbFetch('products?id=eq.'+editId,{method:'PATCH',body:payload}):sbFetch('products',{method:'POST',body:payload});
  req.then(function() {
    if(isEdit) { var p=products.find(function(x){ return x.id===editId; }); if(p&&p.price!==price) sbFetch('price_history',{method:'POST',body:{product_id:editId,old_price:p.price,new_price:price,changed_by:currentUser.name}}).catch(function(){}); }
    logActivity((isEdit?'Producto "'+name+'" actualizado':'Producto "'+name+'" agregado'));
    return loadProducts();
  }).then(function(){ renderProductsTable(); renderOverviewTable(); renderSalesGrid(); renderStats(); checkStockAlerts(); showNotif('success',isEdit?'✓ Actualizado.':'✓ Agregado.'); }).catch(function(){ showNotif('error','⚠ Error al guardar.'); });
}
function confirmDeleteProduct(id) {
  var p=products.find(function(x){ return x.id===id; });
  document.getElementById('confirm-title').textContent='¿Eliminar producto?'; document.getElementById('confirm-msg').textContent='"'+p.name+'" será eliminado permanentemente.'; document.getElementById('confirm-btn').onclick=function(){ deleteProduct(id); }; openModal('modal-confirm');
}
function deleteProduct(id) {
  var p=products.find(function(x){ return x.id===id; });
  closeModal('modal-confirm');
  sbFetch('products?id=eq.'+id,{method:'DELETE',prefer:'return=minimal'}).then(function() {
    cart=cart.filter(function(c){ return c.productId!==id; }); logActivity('Producto "'+p.name+'" eliminado'); return loadProducts();
  }).then(function(){ renderProductsTable(); renderOverviewTable(); renderSalesGrid(); renderStats(); checkStockAlerts(); updateCartUI(); showNotif('info','✕ Eliminado.'); }).catch(function(){ showNotif('error','⚠ Error.'); });
}

// ============================================================
// CLIENTS
// ============================================================
function filterClients() {
  var q=document.getElementById('client-search').value.toLowerCase();
  renderClientRows(clients.filter(function(c){ return c.name.toLowerCase().includes(q)||(c.email&&c.email.toLowerCase().includes(q)); }));
}
function renderClientsTable() {
  document.getElementById('clients-meta').textContent=clients.length+' cliente'+(clients.length!==1?'s':'')+' registrados';
  filterClients();
}
function renderClientRows(list) {
  if(!list.length){ document.getElementById('clients-table').innerHTML='<tr><td colspan="6" style="padding:48px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◈ Sin clientes</td></tr>'; var cl=document.getElementById('clients-card-list'); if(cl) cl.innerHTML='<div style="padding:32px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◈ Sin clientes</div>'; return; }
  document.getElementById('clients-table').innerHTML=list.map(function(c) {
    var clientSales=sales.filter(function(s){ return s.client===c.name||s.clientId===c.id; });
    var total=clientSales.reduce(function(a,b){ return a+b.total; },0);
    return '<tr><td style="font-weight:500">'+c.name+'</td><td class="td-mono" style="font-size:0.78rem">'+( c.email||'—')+'</td><td class="td-mono" style="font-size:0.78rem">'+(c.phone||'—')+'</td><td class="client-purchases">'+clientSales.length+' compra'+(clientSales.length!==1?'s':'')+'</td><td class="client-total">$'+total.toLocaleString('es-AR')+'</td><td><div class="td-actions"><button class="btn btn-info btn-sm" onclick="showClientHistory('+c.id+')">Ver</button><button class="btn btn-ghost btn-sm" onclick="openEditClientModal('+c.id+')">Editar</button><button class="btn btn-danger btn-sm" onclick="confirmDeleteClient('+c.id+')">✕</button></div></td></tr>';
  }).join('');
  var cl=document.getElementById('clients-card-list'); if(!cl) return;
  cl.innerHTML=list.map(function(c) {
    var cs=sales.filter(function(s){ return s.client===c.name||s.clientId===c.id; }), tot=cs.reduce(function(a,b){ return a+b.total; },0);
    return '<div class="mobile-card"><div class="mobile-card-header"><div style="flex:1"><div class="mobile-card-title">'+c.name+'</div><div style="font-family:\'DM Mono\',monospace;font-size:0.68rem;color:var(--text-muted)">'+(c.email||'Sin email')+'</div></div><div class="client-total">$'+tot.toLocaleString('es-AR')+'</div></div><div class="mobile-card-row"><span class="mobile-card-label">Teléfono</span><span class="mobile-card-val">'+(c.phone||'—')+'</span></div><div class="mobile-card-row"><span class="mobile-card-label">Compras</span><span class="mobile-card-val">'+cs.length+'</span></div><div class="mobile-card-actions"><button class="btn btn-info btn-sm" onclick="showClientHistory('+c.id+')">Historial</button><button class="btn btn-ghost btn-sm" onclick="openEditClientModal('+c.id+')">Editar</button><button class="btn btn-danger btn-sm" onclick="confirmDeleteClient('+c.id+')">✕</button></div></div>';
  }).join('');
}
function showClientHistory(id) {
  var c=clients.find(function(x){ return x.id===id; }); if(!c) return;
  var cs=sales.filter(function(s){ return s.client===c.name||s.clientId===id; });
  var total=cs.reduce(function(a,b){ return a+b.total; },0);
  document.getElementById('client-history-title').textContent=c.name+' — Historial';
  document.getElementById('client-history-content').innerHTML=
    '<div style="display:flex;gap:16px;margin-bottom:18px;flex-wrap:wrap">'+
    '<div class="stat-card" style="flex:1;min-width:120px"><div class="stat-label">Compras</div><div class="stat-value" style="font-size:1.4rem">'+cs.length+'</div></div>'+
    '<div class="stat-card" style="flex:1;min-width:120px"><div class="stat-label">Total gastado</div><div class="stat-value" style="font-size:1.4rem">$'+(total/1000).toFixed(1)+'k</div></div>'+
    '</div>'+
    (c.notes?'<div style="font-family:\'DM Mono\',monospace;font-size:0.72rem;color:var(--text-muted);margin-bottom:14px;padding:10px 14px;background:var(--surface2);border-radius:3px">'+c.notes+'</div>':'')+
    (cs.length?'<div style="background:var(--surface2);border-radius:3px;overflow:hidden">'+cs.map(function(s) {
      return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid var(--border)"><div><div style="font-size:0.88rem">Venta #'+s.id+'</div><div style="font-family:\'DM Mono\',monospace;font-size:0.68rem;color:var(--text-muted)">'+s.date+' · '+s.payment+'</div></div><div class="price-mono" style="color:var(--success)">$'+s.total.toLocaleString('es-AR')+'</div></div>';
    }).join('')+'</div>':'<div style="padding:24px;text-align:center;color:var(--text-subtle);font-size:0.78rem">Sin compras registradas</div>');
  openModal('modal-client-history');
}
function openAddClientModal() { document.getElementById('modal-client-title').textContent='Agregar cliente'; document.getElementById('edit-client-id').value=''; ['client-name','client-email','client-phone','client-notes'].forEach(function(id){ document.getElementById(id).value=''; }); openModal('modal-client'); }
function openEditClientModal(id) {
  var c=clients.find(function(x){ return x.id===id; }); if(!c) return;
  document.getElementById('modal-client-title').textContent='Editar cliente'; document.getElementById('edit-client-id').value=id;
  document.getElementById('client-name').value=c.name; document.getElementById('client-email').value=c.email; document.getElementById('client-phone').value=c.phone; document.getElementById('client-notes').value=c.notes;
  openModal('modal-client');
}
function saveClient() {
  var name=document.getElementById('client-name').value.trim(), email=document.getElementById('client-email').value.trim(), phone=document.getElementById('client-phone').value.trim(), notes=document.getElementById('client-notes').value.trim();
  if(!name){ showNotif('error','⚠ El nombre es obligatorio.'); return; }
  var editId=parseInt(document.getElementById('edit-client-id').value), isEdit=!!editId;
  var payload={name:name,email:email,phone:phone,notes:notes};
  closeModal('modal-client');
  var req=isEdit?sbFetch('clients?id=eq.'+editId,{method:'PATCH',body:payload}):sbFetch('clients',{method:'POST',body:payload});
  req.then(function(){ logActivity((isEdit?'Cliente "'+name+'" actualizado':'Cliente "'+name+'" agregado')); return loadClients(); })
    .then(function(){ renderClientsTable(); updateClientsDatalist(); showNotif('success',isEdit?'✓ Cliente actualizado.':'✓ Cliente agregado.'); })
    .catch(function(){ showNotif('error','⚠ Error al guardar.'); });
}
function confirmDeleteClient(id) {
  var c=clients.find(function(x){ return x.id===id; });
  document.getElementById('confirm-title').textContent='¿Eliminar cliente?'; document.getElementById('confirm-msg').textContent='"'+c.name+'" será eliminado.'; document.getElementById('confirm-btn').onclick=function(){ deleteClient(id); }; openModal('modal-confirm');
}
function deleteClient(id) {
  var c=clients.find(function(x){ return x.id===id; });
  closeModal('modal-confirm');
  sbFetch('clients?id=eq.'+id,{method:'DELETE',prefer:'return=minimal'}).then(function(){ logActivity('Cliente "'+c.name+'" eliminado'); return loadClients(); })
    .then(function(){ renderClientsTable(); updateClientsDatalist(); showNotif('info','✕ Cliente eliminado.'); })
    .catch(function(){ showNotif('error','⚠ Error.'); });
}
function updateClientsDatalist() {
  var dl=document.getElementById('clients-datalist'); if(!dl) return;
  dl.innerHTML=clients.map(function(c){ return '<option value="'+c.name+'">'; }).join('');
}

// ============================================================
// PROFILE & PASSWORD
// ============================================================
function renderProfile() {
  if(!currentUser) return;
  document.getElementById('profile-avatar').textContent=currentUser.name[0].toUpperCase();
  document.getElementById('profile-name').textContent=currentUser.name;
  document.getElementById('profile-role').textContent=currentUser.role==='admin'?'Administrador':'Empleado';
  document.getElementById('profile-email').textContent=currentUser.email||'Sin email';
}
function changePassword() {
  var curr=document.getElementById('pass-current').value;
  var newP=document.getElementById('pass-new').value;
  var conf=document.getElementById('pass-confirm').value;
  if(!curr||!newP||!conf){ showNotif('error','⚠ Completá todos los campos.'); return; }
  if(curr!==currentUser.pass){ showNotif('error','⚠ La contraseña actual es incorrecta.'); return; }
  if(newP!==conf){ showNotif('error','⚠ Las contraseñas nuevas no coinciden.'); return; }
  if(newP.length<4){ showNotif('error','⚠ La contraseña debe tener al menos 4 caracteres.'); return; }
  sbFetch('users?id=eq.'+currentUser.id,{method:'PATCH',body:{pass:newP}}).then(function() {
    currentUser.pass=newP; logActivity('Contraseña actualizada por '+currentUser.name);
    document.getElementById('pass-current').value=''; document.getElementById('pass-new').value=''; document.getElementById('pass-confirm').value='';
    showNotif('success','✓ Contraseña actualizada correctamente.');
  }).catch(function(){ showNotif('error','⚠ Error al actualizar contraseña.'); });
}

// ============================================================
// DISCOUNTS
// ============================================================
function setDiscountType(type) { discountType=type; document.getElementById('disc-pct-btn').classList.toggle('active',type==='pct'); document.getElementById('disc-amt-btn').classList.toggle('active',type==='amt'); updateCartUI(); }
function openItemDiscountModal(pid) { var p=products.find(function(x){ return x.id===pid; }), c=cart.find(function(x){ return x.productId===pid; }); if(!p||!c) return; document.getElementById('item-disc-product-id').value=pid; document.getElementById('item-disc-product-name').textContent=p.name; document.getElementById('item-disc-pct').value=c.discPct||0; document.getElementById('item-disc-amt').value=c.discAmt||0; openModal('modal-item-discount'); }
function applyItemDiscount() { var pid=parseInt(document.getElementById('item-disc-product-id').value), c=cart.find(function(x){ return x.productId===pid; }); if(c){ c.discPct=Math.min(parseFloat(document.getElementById('item-disc-pct').value)||0,100); c.discAmt=parseFloat(document.getElementById('item-disc-amt').value)||0; } closeModal('modal-item-discount'); updateCartUI(); showNotif('success','✓ Descuento aplicado.'); }
function getItemPrice(c) { var p=products.find(function(x){ return x.id===c.productId; }); if(!p) return 0; var u=p.price; if(c.discPct) u=u*(1-c.discPct/100); if(c.discAmt) u=Math.max(0,u-c.discAmt); return u*c.qty; }

// ============================================================
// CART
// ============================================================
function renderSalesGrid() {
  var q=document.getElementById('sales-search').value.toLowerCase(), cat=document.getElementById('sales-cat-filter').value;
  var cats=[]; products.forEach(function(p){ if(cats.indexOf(p.category)===-1) cats.push(p.category); });
  var sel=document.getElementById('sales-cat-filter'), prev=sel.value; sel.innerHTML='<option value="">Todas</option>'+cats.map(function(c){ return '<option value="'+c+'">'+c+'</option>'; }).join(''); sel.value=prev;
  document.getElementById('sales-grid').innerHTML=products.filter(function(p){ return (p.name.toLowerCase().includes(q)||p.category.toLowerCase().includes(q))&&(!cat||p.category===cat); }).map(function(p) {
    var out=p.stock===0, ic=cart.find(function(c){ return c.productId===p.id; });
    return '<div class="product-card'+(out?' out-of-stock':'')+'" style="'+(ic?'border-color:var(--accent)':'')+'" '+(out?'':'onclick="addToCart('+p.id+')"')+'><div class="pc-emoji">'+p.emoji+'</div><div class="pc-name">'+p.name+'</div><div class="pc-cat">'+p.category+'</div><div class="pc-price">$'+p.price.toLocaleString('es-AR')+'</div><div class="pc-stock">'+(out?'✕ Sin stock':p.stock+' disponibles'+(ic?' · '+ic.qty+' en carrito':''))+'</div></div>';
  }).join('');
}
function addToCart(id) { var p=products.find(function(x){ return x.id===id; }); if(!p||p.stock===0) return; var ex=cart.find(function(c){ return c.productId===id; }); if(ex){ if(ex.qty>=p.stock){ showNotif('error','⚠ Stock insuficiente.'); return; } ex.qty++; } else cart.push({productId:id,qty:1,discPct:0,discAmt:0}); updateCartUI(); renderSalesGrid(); }
function removeFromCart(id){ cart=cart.filter(function(c){ return c.productId!==id; }); updateCartUI(); renderSalesGrid(); }
function changeQty(id,d){ var item=cart.find(function(c){ return c.productId===id; }),p=products.find(function(x){ return x.id===id; }); if(!item) return; item.qty=Math.max(1,Math.min(item.qty+d,p.stock)); updateCartUI(); renderSalesGrid(); }
function clearCart(){ cart=[]; document.getElementById('global-discount-val').value=0; updateCartUI(); renderSalesGrid(); }
function updateCartUI() {
  var sub=cart.reduce(function(s,c){ var p=products.find(function(x){ return x.id===c.productId; }); return s+(p?p.price*c.qty:0); },0);
  var ad=cart.reduce(function(s,c){ return s+getItemPrice(c); },0);
  var gv=parseFloat(document.getElementById('global-discount-val').value)||0;
  var gd=gv>0?(discountType==='pct'?ad*(gv/100):Math.min(gv,ad)):0;
  var total=Math.max(0,ad-gd), disc=sub-total, count=cart.reduce(function(s,c){ return s+c.qty; },0);
  document.getElementById('cart-count').textContent=cart.length+' ítem'+(cart.length!==1?'s':'');
  document.getElementById('cart-subtotal').textContent='$'+sub.toLocaleString('es-AR');
  document.getElementById('cart-total').textContent='$'+total.toLocaleString('es-AR');
  document.getElementById('cart-items-count').textContent=count;
  var dr=document.getElementById('cart-discount-row');
  if(disc>0){ dr.style.display='flex'; document.getElementById('cart-discount-label').textContent=gv>0&&discountType==='pct'?'Descuento ('+gv+'%)':'Descuento'; document.getElementById('cart-discount-val').textContent='-$'+disc.toLocaleString('es-AR'); } else dr.style.display='none';
  if(!cart.length){ document.getElementById('cart-items').innerHTML='<div class="cart-empty">Seleccioná un producto para comenzar</div>'; return; }
  document.getElementById('cart-items').innerHTML=cart.map(function(c) {
    var p=products.find(function(x){ return x.id===c.productId; }); if(!p) return '';
    var hd=c.discPct||c.discAmt, it=getItemPrice(c), ot=p.price*c.qty;
    var dl=hd?'<span class="item-disc-badge">-'+(c.discPct?c.discPct+'%':'$'+c.discAmt)+'</span>':'<span class="item-disc-btn" onclick="openItemDiscountModal('+p.id+')">% desc.</span>';
    var ps='$'+it.toLocaleString('es-AR')+(hd?' <span style="text-decoration:line-through;font-size:0.68rem;color:var(--text-subtle)">$'+ot.toLocaleString('es-AR')+'</span>':'');
    return '<div class="cart-item"><span class="cart-item-emoji">'+p.emoji+'</span><div class="cart-item-info"><div class="cart-item-name">'+p.name+'</div><div style="display:flex;align-items:center;gap:6px;margin-top:2px"><div class="cart-item-price">'+ps+'</div>'+dl+'</div></div><div class="cart-item-controls"><div class="qty-btn" onclick="changeQty('+p.id+',-1)">−</div><div class="qty-val">'+c.qty+'</div><div class="qty-btn" onclick="changeQty('+p.id+',1)">+</div><button class="cart-remove" onclick="removeFromCart('+p.id+')">✕</button></div></div>';
  }).join('');
}

// ============================================================
// PROCESS SALE
// ============================================================
function processSale() {
  if(!cart.length){ showNotif('error','⚠ El carrito está vacío.'); return; }
  var clientName=document.getElementById('sale-client').value.trim()||'Cliente general';
  var payment=document.getElementById('sale-payment').value;
  var sub=cart.reduce(function(s,c){ var p=products.find(function(x){ return x.id===c.productId; }); return s+(p?p.price*c.qty:0); },0);
  var ad=cart.reduce(function(s,c){ return s+getItemPrice(c); },0);
  var gv=parseFloat(document.getElementById('global-discount-val').value)||0;
  var gd=gv>0?(discountType==='pct'?ad*(gv/100):Math.min(gv,ad)):0;
  var total=Math.max(0,ad-gd), snap=cart.slice();
  var clientObj=clients.find(function(c){ return c.name.toLowerCase()===clientName.toLowerCase(); });
  showNotif('info','⏳ Registrando venta...');
  sbFetch('sales',{method:'POST',body:{client:clientName,client_id:clientObj?clientObj.id:null,payment:payment,subtotal:sub,discount_total:sub-total,total:total,seller:currentUser.name,branch:'Principal',date:new Date().toLocaleString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}})
    .then(function(data) {
      var sid=data[0].id;
      return sbFetch('sale_items',{method:'POST',body:snap.map(function(c){ var p=products.find(function(x){ return x.id===c.productId; }); return {sale_id:sid,product_id:p.id,name:p.name,emoji:p.emoji,price:p.price,qty:c.qty,subtotal:getItemPrice(c),disc_pct:c.discPct||0,disc_amt:c.discAmt||0}; })})
        .then(function(){ return Promise.all(snap.map(function(c){ var p=products.find(function(x){ return x.id===c.productId; }); return sbFetch('products?id=eq.'+c.productId,{method:'PATCH',body:{stock:Math.max(0,p.stock-c.qty)}}); })); })
        .then(function(){ return sid; });
    }).then(function(sid) {
      cart=[]; document.getElementById('sale-client').value=''; document.getElementById('global-discount-val').value=0;
      logActivity('Venta #'+sid+' — '+clientName+' — $'+total.toLocaleString('es-AR'));
      return loadAll();
    }).then(function(){ return loadStockMovements(); }).then(function(){ updateCartUI(); renderSalesGrid(); renderStats(); renderOverviewSales(); renderSalesHistory(); renderSalesStats(); renderMovements(); checkStockAlerts(); showNotif('success','✓ Venta registrada correctamente.'); })
    .catch(function(e){ console.error(e); showNotif('error','⚠ Error al registrar la venta.'); });
}

// ============================================================
// SALES HISTORY
// ============================================================
function renderSalesStats() {
  var tot=sales.reduce(function(a,b){ return a+b.total; },0), avg=sales.length?tot/sales.length:0;
  document.getElementById('sales-stats').innerHTML=[{label:'Total ventas',value:sales.length,change:'Registradas'},{label:'Ingresos totales',value:'$'+(tot/1000).toFixed(1)+'k',change:'ARS'},{label:'Ticket promedio',value:'$'+(avg/1000).toFixed(1)+'k',change:'Por transacción'}].map(function(s){ return '<div class="stat-card"><div class="stat-label">'+s.label+'</div><div class="stat-value">'+s.value+'</div><div class="stat-change neutral">'+s.change+'</div></div>'; }).join('');
}
function filterSalesHistory() { var q=document.getElementById('sh-search').value.toLowerCase(),pm=document.getElementById('sh-payment-filter').value; renderSalesHistoryRows(sales.filter(function(s){ return s.client.toLowerCase().includes(q)&&(!pm||s.payment===pm); })); }
function renderSalesHistory() { renderSalesStats(); document.getElementById('sales-history-meta').textContent=sales.length+' venta'+(sales.length!==1?'s':'')+' registradas'; filterSalesHistory(); }
function renderSalesHistoryRows(list) {
  document.getElementById('sales-history-table').innerHTML=list.length?list.map(function(s){ return '<tr><td class="td-mono">#'+s.id+'</td><td>'+s.client+'</td><td class="td-mono">'+s.items.length+' ítem'+(s.items.length!==1?'s':'')+'</td><td><span class="cat-chip">'+s.payment+'</span></td><td class="price-mono" style="color:var(--success)">$'+s.total.toLocaleString('es-AR')+'</td><td class="td-mono">'+s.date+'</td><td><div class="td-actions"><button class="btn btn-info btn-sm" onclick="showSaleDetail('+s.id+')">Ver</button></div></td></tr>'; }).join(''):'<tr><td colspan="7" style="padding:48px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◎ Sin ventas</td></tr>';
  var cl=document.getElementById('sales-history-card-list'); if(!cl) return;
  cl.innerHTML=list.length?list.map(function(s){ var d=s.discountTotal>0?'<div class="mobile-card-row"><span class="mobile-card-label">Descuento</span><span class="mobile-card-val" style="color:var(--success)">-$'+s.discountTotal.toLocaleString('es-AR')+'</span></div>':''; return '<div class="mobile-card"><div class="mobile-card-header"><div style="flex:1"><div class="mobile-card-title">'+s.client+'</div><div style="font-family:\'DM Mono\',monospace;font-size:0.68rem;color:var(--text-muted)">'+s.date+'</div></div><div style="font-family:\'DM Mono\',monospace;font-size:1rem;color:var(--success)">$'+s.total.toLocaleString('es-AR')+'</div></div><div class="mobile-card-row"><span class="mobile-card-label">Venta</span><span class="mobile-card-val">#'+s.id+'</span></div><div class="mobile-card-row"><span class="mobile-card-label">Pago</span><span class="mobile-card-val"><span class="cat-chip">'+s.payment+'</span></span></div>'+d+'<div class="mobile-card-actions"><button class="btn btn-info btn-sm" onclick="showSaleDetail('+s.id+')">Ver detalle</button></div></div>'; }).join(''):'<div style="padding:32px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◎ Sin ventas</div>';
}

// ============================================================
// TICKET
// ============================================================
function buildTicketHTML(s) {
  var rows=s.items.map(function(i){ var d=(i.discPct||i.discAmt)?' [-'+(i.discPct?i.discPct+'%':'$'+i.discAmt)+']':''; return '<div class="tp-item-name">'+i.emoji+' '+i.name+d+'</div><div class="tp-item-detail">'+i.qty+' x $'+i.price.toLocaleString('es-AR')+' = $'+i.subtotal.toLocaleString('es-AR')+'</div>'; }).join('');
  var dr=s.discountTotal>0?'<div class="tp-discount"><span>Descuento</span><span>-$'+s.discountTotal.toLocaleString('es-AR')+'</span></div>':'';
  return '<div class="tp-logo">KURA</div><div class="tp-sub">Panel de Gestión · '+new Date().getFullYear()+'</div><hr class="tp-dash"><div class="tp-row"><span class="tp-label">Ticket N°</span><span class="tp-val">#'+s.id+'</span></div><div class="tp-row"><span class="tp-label">Fecha</span><span class="tp-val">'+s.date+'</span></div><div class="tp-row"><span class="tp-label">Cliente</span><span class="tp-val">'+s.client+'</span></div><div class="tp-row"><span class="tp-label">Vendedor</span><span class="tp-val">'+s.seller+'</span></div><div class="tp-row"><span class="tp-label">Pago</span><span class="tp-val">'+s.payment+'</span></div><hr class="tp-dash">'+rows+'<hr class="tp-dash"><div class="tp-row"><span class="tp-label">Subtotal</span><span class="tp-val">$'+s.subtotal.toLocaleString('es-AR')+'</span></div>'+dr+'<div class="tp-total"><span>TOTAL</span><span>$'+s.total.toLocaleString('es-AR')+'</span></div><hr class="tp-dash"><div class="tp-qr">▦</div><div class="tp-footer">Gracias por su compra · kura.panel · Ref: KUR-'+s.id+'</div>';
}
function showSaleDetail(id) {
  var s=sales.find(function(x){ return x.id===id; }); if(!s) return;
  currentTicketSaleId=id;
  document.getElementById('sale-detail-title').textContent='Venta #'+s.id+' — '+s.client;
  document.getElementById('sale-detail-content').innerHTML='<div style="font-family:\'DM Mono\',monospace;font-size:0.72rem;color:var(--text-muted);margin-bottom:14px">'+s.date+' · '+s.payment+' · Vendedor: '+s.seller+'</div><div style="background:var(--surface2);border-radius:3px;overflow:hidden;margin-bottom:14px">'+s.items.map(function(i){ var hd=i.discPct||i.discAmt, db=hd?'<span style="color:var(--success);margin-left:6px">-'+(i.discPct?i.discPct+'%':'$'+i.discAmt)+'</span>':'', st=hd?'<div style="font-family:\'DM Mono\',monospace;font-size:0.68rem;text-decoration:line-through;color:var(--text-subtle)">$'+i.originalSubtotal.toLocaleString('es-AR')+'</div>':''; return '<div style="display:flex;align-items:center;gap:12px;padding:11px 16px;border-bottom:1px solid var(--border)"><span style="font-size:1.1rem">'+i.emoji+'</span><div style="flex:1"><div style="font-size:0.88rem">'+i.name+'</div><div style="font-family:\'DM Mono\',monospace;font-size:0.7rem;color:var(--text-muted)">'+i.qty+' × $'+i.price.toLocaleString('es-AR')+db+'</div></div><div>'+st+'<div class="price-mono" style="color:var(--accent)">$'+i.subtotal.toLocaleString('es-AR')+'</div></div></div>'; }).join('')+'</div>'+(s.discountTotal>0?'<div style="display:flex;justify-content:space-between;padding:8px 14px;background:var(--success-dim);border-radius:3px;margin-bottom:8px;font-family:\'DM Mono\',monospace;font-size:0.78rem;color:var(--success)"><span>Descuento</span><span>-$'+s.discountTotal.toLocaleString('es-AR')+'</span></div>':'')+
  '<div style="display:flex;justify-content:space-between;align-items:center;padding:13px 16px;background:var(--accent-dim);border-radius:3px"><span style="font-family:\'DM Mono\',monospace;font-size:0.78rem;text-transform:uppercase;letter-spacing:0.08em;color:var(--text-muted)">Total</span><span style="font-family:\'DM Mono\',monospace;font-size:1.1rem;color:var(--accent);font-weight:500">$'+s.total.toLocaleString('es-AR')+'</span></div>';
  document.getElementById('ticket-preview-content').innerHTML=buildTicketHTML(s);
  openModal('modal-sale-detail');
}
function printTicket(){ var s=sales.find(function(x){ return x.id===currentTicketSaleId; }); if(!s) return; document.getElementById('ticket-print-area').innerHTML=buildTicketHTML(s); window.print(); logActivity('Ticket #'+s.id+' impreso'); }

// ============================================================
// CSV
// ============================================================
function exportCSV() {
  if(!sales.length){ showNotif('error','⚠ No hay ventas.'); return; }
  var rows=[['#','Fecha','Cliente','Vendedor','Método','Subtotal','Descuento','Total','Ítems']].concat(sales.map(function(s){ return [s.id,s.date,s.client,s.seller,s.payment,s.subtotal,s.discountTotal||0,s.total,s.items.map(function(i){ return i.qty+'x '+i.name; }).join(' | ')]; }));
  var csv=rows.map(function(r){ return r.map(function(v){ return '"'+String(v).replace(/"/g,'""')+'"'; }).join(','); }).join('\r\n');
  var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'})); a.download='kura-ventas-'+new Date().toISOString().slice(0,10)+'.csv'; a.click();
  logActivity('CSV exportado ('+sales.length+' ventas)'); showNotif('success','✓ CSV exportado.');
}

// ============================================================
// USERS
// ============================================================
function renderUsers() {
  document.getElementById('users-grid').innerHTML=USERS.map(function(u) {
    var ac=u.role==='admin'?'avatar-admin':'avatar-emp', bc=u.role==='admin'?'badge-admin':'badge-emp';
    var del=currentUser&&u.id!==currentUser.id?'<button class="btn btn-danger btn-sm" onclick="confirmDeleteUser('+u.id+')">✕</button>':'<span style="font-size:0.68rem;color:var(--text-subtle)">Tu cuenta</span>';
    return '<div class="user-card"><div class="user-card-header"><div class="user-avatar-lg '+ac+'">'+u.name[0]+'</div><div><div class="user-card-name">'+u.name+'</div><div class="user-card-email">'+u.email+'</div></div></div><div class="user-card-meta"><span class="badge '+bc+'">'+u.role+'</span><span class="td-mono" style="font-size:0.68rem">@'+u.username+'</span>'+del+'</div></div>';
  }).join('');
}
function openAddUserModal(){ ['new-user-name','new-user-username','new-user-pass','new-user-email'].forEach(function(id){ document.getElementById(id).value=''; }); openModal('modal-user'); }
function saveUser() {
  var name=document.getElementById('new-user-name').value.trim(), user=document.getElementById('new-user-username').value.trim(), pass=document.getElementById('new-user-pass').value, role=document.getElementById('new-user-role').value, email=document.getElementById('new-user-email').value.trim();
  if(!name||!user||!pass){ showNotif('error','⚠ Completá nombre, usuario y contraseña.'); return; }
  if(USERS.find(function(u){ return u.username===user; })){ showNotif('error','⚠ El usuario ya existe.'); return; }
  closeModal('modal-user');
  sbFetch('users',{method:'POST',body:{name:name,username:user,pass:pass,role:role,email:email}}).then(function(){ logActivity('Usuario "@'+user+'" creado con rol '+role); return loadUsers(); }).then(function(){ renderUsers(); showNotif('success','✓ Usuario creado.'); }).catch(function(){ showNotif('error','⚠ Error al crear usuario.'); });
}
function confirmDeleteUser(id) {
  var u=USERS.find(function(x){ return x.id===id; });
  document.getElementById('confirm-title').textContent='¿Eliminar usuario?'; document.getElementById('confirm-msg').textContent='"'+u.name+'" perderá el acceso.'; document.getElementById('confirm-btn').onclick=function(){ deleteUser(id); }; openModal('modal-confirm');
}
function deleteUser(id) {
  var u = USERS.find(function(x){ return x.id===id; });
  closeModal('modal-confirm');
  sbFetch('users?id=eq.'+id, {method:'DELETE', prefer:'return=minimal'})
    .then(function() {
      logActivity('Usuario "@'+u.username+'" eliminado');
      USERS = USERS.filter(function(x){ return x.id !== id; });
      renderUsers();
      showNotif('info','✕ Usuario eliminado.');
      loadUsers().then(function(){ renderUsers(); }).catch(function(){});
    }).catch(function(e){ console.error(e); showNotif('error','⚠ Error al eliminar.'); });
}

// ============================================================
// ACTIVITY
// ============================================================
function logActivity(text) { activityLog.unshift({text:text,time:new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})}); renderActivity(); }
function renderActivity() {
  document.getElementById('activity-list').innerHTML=activityLog.length?activityLog.map(function(a,i){ return '<div class="activity-item" style="animation:fadeIn 0.25s ease '+(i*0.03)+'s both"><div class="activity-dot"></div><div><div class="activity-text">'+a.text+'</div><div class="activity-time">'+a.time+'</div></div></div>'; }).join(''):'<div style="padding:32px;text-align:center;font-family:\'DM Mono\',monospace;font-size:0.78rem;color:var(--text-subtle)">Sin actividad</div>';
}

// ============================================================
// GLOBAL SEARCH
// ============================================================
function globalSearch(q) {
  var dd=document.getElementById('search-dropdown'); if(!q||q.length<2){ dd.classList.remove('open'); return; }
  var lo=q.toLowerCase(), r=[];
  products.filter(function(p){ return p.name.toLowerCase().includes(lo)||p.category.toLowerCase().includes(lo); }).slice(0,3).forEach(function(p){ r.push({icon:p.emoji,label:p.name,meta:'Producto · $'+p.price.toLocaleString('es-AR')+' · '+p.stock+' uds.',action:"showView('products')"}); });
  clients.filter(function(c){ return c.name.toLowerCase().includes(lo); }).slice(0,2).forEach(function(c){ r.push({icon:'◉',label:c.name,meta:'Cliente',action:"showClientHistory("+c.id+")"}); });
  sales.filter(function(s){ return s.client.toLowerCase().includes(lo); }).slice(0,2).forEach(function(s){ r.push({icon:'◐',label:'Venta #'+s.id+' — '+s.client,meta:'$'+s.total.toLocaleString('es-AR')+' · '+s.date,action:'showSaleDetail('+s.id+')'}); });
  dd.innerHTML=r.length?r.map(function(x){ return '<div class="search-result-item" onclick="'+x.action+';document.getElementById(\'global-search\').value=\'\';document.getElementById(\'search-dropdown\').classList.remove(\'open\')"><span style="font-size:1.1rem;width:24px;text-align:center;flex-shrink:0">'+x.icon+'</span><div><div class="search-result-label">'+x.label+'</div><div class="search-result-meta">'+x.meta+'</div></div></div>'; }).join(''):'<div class="search-empty">Sin resultados para "'+q+'"</div>';
  dd.classList.add('open');
}
document.addEventListener('keydown', function(e) { if((e.ctrlKey||e.metaKey)&&e.key==='k'){ e.preventDefault(); if(currentUser) document.getElementById('global-search').focus(); } if(e.key==='Escape'){ document.getElementById('search-dropdown').classList.remove('open'); document.querySelectorAll('.modal-overlay.open').forEach(function(m){ m.classList.remove('open'); }); } });
document.addEventListener('click', function(e) { if(!e.target.closest('.global-search-wrap')) document.getElementById('search-dropdown').classList.remove('open'); });

// ============================================================
// MODALS & NOTIFICATIONS
// ============================================================
function openModal(id){ document.getElementById(id).classList.add('open'); }
function closeModal(id){ document.getElementById(id).classList.remove('open'); }
document.querySelectorAll('.modal-overlay').forEach(function(o){ o.addEventListener('click',function(e){ if(e.target===o) closeModal(o.id); }); });
var _nt;
function showNotif(type,msg){ clearTimeout(_nt); var n=document.getElementById('notif'); document.getElementById('notif-msg').textContent=msg; n.className='notif '+type+' show'; _nt=setTimeout(function(){ n.classList.remove('show'); },3600); }

// ============================================================
// MOBILE SIDEBAR
// ============================================================
function toggleSidebar(){ document.querySelector('.sidebar').classList.toggle('open'); document.getElementById('sidebar-overlay').classList.toggle('show'); }
function closeSidebar(){ document.querySelector('.sidebar').classList.remove('open'); document.getElementById('sidebar-overlay').classList.remove('show'); }
function handleResize(){ var btn=document.getElementById('hamburger-btn'); if(!btn) return; btn.style.display=window.innerWidth<=768?'flex':'none'; if(window.innerWidth>768) closeSidebar(); }
window.addEventListener('resize',handleResize); handleResize();
document.querySelectorAll('.nav-item').forEach(function(item){ item.addEventListener('click',function(){ if(window.innerWidth<=768) closeSidebar(); }); });

// ============================================================
// PWA
// ============================================================
if('serviceWorker' in navigator){ window.addEventListener('load',function(){ navigator.serviceWorker.register('/service-worker.js').catch(function(){}); }); }

// ============================================================
// CASH SESSIONS
// ============================================================
function loadCashSessions() {
  return sbFetch('cash_sessions?select=*&order=id.desc').then(function(d) {
    cashSessions = d || [];
  });
}

function getOpenSession() {
  return cashSessions.find(function(s) { return s.status === 'open'; });
}

function renderCash() {
  var open = getOpenSession();
  var badge = document.getElementById('cash-status-badge');
  if (badge) badge.style.display = open ? 'inline' : 'none';

  // Today's sales total (cash only from open session)
  var todayStr = new Date().toLocaleDateString('es-AR', {day:'2-digit',month:'2-digit',year:'numeric'});
  var todaySales = sales.filter(function(s) { return s.date.startsWith(todayStr); });
  var todayCash  = todaySales.filter(function(s) { return s.payment === 'efectivo'; }).reduce(function(a,b){ return a+b.total; },0);
  var todayTotal = todaySales.reduce(function(a,b){ return a+b.total; },0);
  var todayCount = todaySales.length;

  // Stats
  document.getElementById('cash-stats').innerHTML = [
    { label:'Estado de caja',    value: open ? '● Abierta' : '○ Cerrada', change: open ? 'Sesión activa' : 'Sin sesión', neutral: !open, down: false },
    { label:'Ventas hoy',        value: todayCount, change: 'Transacciones', neutral: true },
    { label:'Efectivo hoy',      value: '$'+todayCash.toLocaleString('es-AR'), change: 'Cobrado en efectivo', neutral: true },
    { label:'Total hoy',         value: '$'+todayTotal.toLocaleString('es-AR'), change: 'Todos los métodos', neutral: true },
  ].map(function(s) {
    return '<div class="stat-card"><div class="stat-label">'+s.label+'</div><div class="stat-value" style="'+(s.label==='Estado de caja'&&open?'color:var(--success)':'')+'">'+s.value+'</div><div class="stat-change '+(s.down?'down':s.neutral?'neutral':'')+'">'+ s.change+'</div></div>';
  }).join('');

  // Current session card
  var sessionHTML = '';
  if (open) {
    var expected = parseFloat(open.opening_amount) + todayCash;
    sessionHTML = '<div class="cash-session-card cash-session-open">' +
      '<div><div class="cash-session-label"><span class="cash-open-dot"></span>Sesión abierta</div>' +
      '<div class="cash-session-value">Apertura: $'+parseFloat(open.opening_amount).toLocaleString('es-AR')+'</div>' +
      '<div style="font-family:\'DM Mono\',monospace;font-size:0.72rem;color:var(--text-muted);margin-top:4px">Por '+open.opened_by+' · '+new Date(open.opened_at).toLocaleString('es-AR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+'</div></div>' +
      '<div style="text-align:right"><div class="cash-session-label">Efectivo esperado</div><div class="cash-session-value" style="color:var(--success)">$'+expected.toLocaleString('es-AR')+'</div></div>' +
      '<button class="btn btn-danger btn-sm" onclick="openCashModal(\'close\')">Cerrar caja</button>' +
      '</div>';
    document.getElementById('cash-meta').textContent = 'Caja abierta · Sesión #' + open.id;
    document.getElementById('cash-actions').innerHTML = '<button class="btn btn-danger btn-sm" onclick="openCashModal(\'close\')">Cerrar caja</button>';
  } else {
    document.getElementById('cash-meta').textContent = 'Sin sesión activa';
    document.getElementById('cash-actions').innerHTML = '<button class="btn btn-success btn-sm" onclick="openCashModal(\'open\')">Abrir caja</button>';
  }
  document.getElementById('cash-current-session').innerHTML = sessionHTML;

  // History table
  document.getElementById('cash-history-table').innerHTML = cashSessions.length ? cashSessions.map(function(s) {
    var diff = s.difference !== null && s.difference !== undefined ? parseFloat(s.difference) : null;
    var diffHTML = diff !== null ? '<span class="'+(diff>=0?'diff-positive':'diff-negative')+'">'+(diff>=0?'+':'')+diff.toLocaleString('es-AR')+'</span>' : '—';
    var stBadge = s.status==='open' ? '<span class="badge badge-open">Abierta</span>' : '<span class="badge badge-closed">Cerrada</span>';
    return '<tr><td class="td-mono">#'+s.id+'</td><td>'+s.opened_by+'</td>' +
      '<td class="price-mono">$'+parseFloat(s.opening_amount).toLocaleString('es-AR')+'</td>' +
      '<td class="price-mono">'+(s.expected_amount!==null?'$'+parseFloat(s.expected_amount).toLocaleString('es-AR'):'—')+'</td>' +
      '<td class="price-mono">'+(s.closing_amount!==null?'$'+parseFloat(s.closing_amount).toLocaleString('es-AR'):'—')+'</td>' +
      '<td>'+diffHTML+'</td><td>'+stBadge+'</td></tr>';
  }).join('') : '<tr><td colspan="7" style="padding:32px;text-align:center;color:var(--text-subtle);font-size:0.78rem">Sin sesiones registradas</td></tr>';
}

function openCashModal(action) {
  currentCashAction = action;
  if (action === 'open') {
    document.getElementById('modal-cash-title').textContent = 'Abrir caja';
    document.getElementById('cash-amount-label').textContent = 'Monto inicial en efectivo ($)';
    document.getElementById('cash-confirm-btn').textContent = 'Abrir caja';
    document.getElementById('cash-confirm-btn').className = 'btn btn-success btn-sm';
  } else {
    var todayStr = new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
    var todayCash = sales.filter(function(s){ return s.date.startsWith(todayStr)&&s.payment==='efectivo'; }).reduce(function(a,b){ return a+b.total; },0);
    var open = getOpenSession();
    var expected = open ? parseFloat(open.opening_amount)+todayCash : 0;
    document.getElementById('modal-cash-title').textContent = 'Cerrar caja';
    document.getElementById('cash-amount-label').textContent = 'Monto real en caja ($) — Esperado: $'+expected.toLocaleString('es-AR');
    document.getElementById('cash-amount').value = expected;
    document.getElementById('cash-confirm-btn').textContent = 'Cerrar caja';
    document.getElementById('cash-confirm-btn').className = 'btn btn-danger btn-sm';
  }
  document.getElementById('cash-notes').value = '';
  openModal('modal-cash');
}

function confirmCashAction() {
  var amount = parseFloat(document.getElementById('cash-amount').value);
  var notes  = document.getElementById('cash-notes').value.trim();
  if (isNaN(amount)||amount<0) { showNotif('error','⚠ Ingresá un monto válido.'); return; }
  closeModal('modal-cash');

  if (currentCashAction === 'open') {
    if (getOpenSession()) { showNotif('error','⚠ Ya hay una caja abierta.'); return; }
    sbFetch('cash_sessions',{method:'POST',body:{opened_by:currentUser.name,opening_amount:amount,notes:notes,status:'open'}})
      .then(function(){ logActivity('Caja abierta con $'+amount.toLocaleString('es-AR')); return loadCashSessions(); })
      .then(function(){ renderCash(); showNotif('success','✓ Caja abierta.'); })
      .catch(function(){ showNotif('error','⚠ Error al abrir caja.'); });
  } else {
    var open = getOpenSession(); if(!open){ showNotif('error','⚠ No hay caja abierta.'); return; }
    var todayStr = new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
    var todayCash = sales.filter(function(s){ return s.date.startsWith(todayStr)&&s.payment==='efectivo'; }).reduce(function(a,b){ return a+b.total; },0);
    var expected = parseFloat(open.opening_amount)+todayCash;
    var diff = amount - expected;
    sbFetch('cash_sessions?id=eq.'+open.id,{method:'PATCH',body:{closed_by:currentUser.name,closed_at:new Date().toISOString(),closing_amount:amount,expected_amount:expected,difference:diff,notes:notes,status:'closed'}})
      .then(function(){ logActivity('Caja cerrada · Esperado: $'+expected.toLocaleString('es-AR')+' · Real: $'+amount.toLocaleString('es-AR')+' · Diferencia: $'+diff.toLocaleString('es-AR')); return loadCashSessions(); })
      .then(function(){ renderCash(); showNotif(diff===0?'success':(diff>0?'info':'error'),'✓ Caja cerrada. Diferencia: '+(diff>=0?'+':'')+diff.toLocaleString('es-AR')); })
      .catch(function(){ showNotif('error','⚠ Error al cerrar caja.'); });
  }
}

// ============================================================
// RETURNS
// ============================================================
function loadReturns() {
  return sbFetch('returns?select=*&order=id.desc').then(function(d) {
    returns = d || [];
  });
}

function renderReturns() {
  document.getElementById('returns-meta').textContent = returns.length+' devolución'+(returns.length!==1?'es':'')+' registradas';
  document.getElementById('returns-table').innerHTML = returns.length ? returns.map(function(r) {
    return '<tr><td class="td-mono">#'+r.id+'</td>' +
      '<td><button class="btn btn-ghost btn-sm" onclick="showSaleDetail('+r.sale_id+')" style="padding:2px 8px">Venta #'+r.sale_id+'</button></td>' +
      '<td style="font-size:0.85rem;max-width:200px">'+r.reason+'</td>' +
      '<td class="price-mono" style="color:#e05555">-$'+parseFloat(r.total).toLocaleString('es-AR')+'</td>' +
      '<td>'+r.seller+'</td><td class="td-mono">'+r.date+'</td>' +
      '<td><div class="td-actions"><button class="btn btn-info btn-sm" onclick="showReturnDetail('+r.id+')">Ver</button></div></td></tr>';
  }).join('') : '<tr><td colspan="7" style="padding:48px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◎ Sin devoluciones</td></tr>';

  var cl = document.getElementById('returns-card-list'); if(!cl) return;
  cl.innerHTML = returns.length ? returns.map(function(r) {
    return '<div class="mobile-card">' +
      '<div class="mobile-card-header"><div style="flex:1"><div class="mobile-card-title">Devolución #'+r.id+'</div><div style="font-family:\'DM Mono\',monospace;font-size:0.68rem;color:var(--text-muted)">'+r.date+'</div></div><div style="font-family:\'DM Mono\',monospace;color:#e05555">-$'+parseFloat(r.total).toLocaleString('es-AR')+'</div></div>' +
      '<div class="mobile-card-row"><span class="mobile-card-label">Venta orig.</span><span class="mobile-card-val">#'+r.sale_id+'</span></div>' +
      '<div class="mobile-card-row"><span class="mobile-card-label">Motivo</span><span class="mobile-card-val" style="font-size:0.82rem">'+r.reason+'</span></div>' +
      '<div class="mobile-card-actions"><button class="btn btn-info btn-sm" onclick="showReturnDetail('+r.id+')">Ver detalle</button></div></div>';
  }).join('') : '<div style="padding:32px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◎ Sin devoluciones</div>';
}

function openNewReturnModal() {
  document.getElementById('return-sale-id').value = '';
  document.getElementById('return-reason').value = '';
  document.getElementById('return-amount').value = '';
  document.getElementById('return-sale-preview').style.display = 'none';
  openModal('modal-return');
}

function lookupSaleForReturn() {
  var sid = parseInt(document.getElementById('return-sale-id').value);
  if (!sid) { showNotif('error','⚠ Ingresá un número de venta.'); return; }
  var s = sales.find(function(x){ return x.id===sid; });
  var preview = document.getElementById('return-sale-preview');
  if (!s) { preview.style.display='block'; preview.innerHTML='<span style="color:#e05555">✕ Venta #'+sid+' no encontrada.</span>'; document.getElementById('return-amount').value=''; return; }
  document.getElementById('return-amount').value = s.total;
  preview.style.display = 'block';
  preview.innerHTML = '<div style="margin-bottom:8px;font-weight:500">Venta #'+s.id+' — '+s.client+'</div>' +
    '<div style="font-family:\'DM Mono\',monospace;font-size:0.72rem;color:var(--text-muted);margin-bottom:8px">'+s.date+' · '+s.payment+' · Vendedor: '+s.seller+'</div>' +
    s.items.map(function(i){ return '<div style="font-size:0.82rem;padding:3px 0">'+i.emoji+' '+i.name+' × '+i.qty+' — $'+i.subtotal.toLocaleString('es-AR')+'</div>'; }).join('') +
    '<div style="font-family:\'DM Mono\',monospace;font-size:0.88rem;margin-top:8px;color:var(--accent)">Total: $'+s.total.toLocaleString('es-AR')+'</div>';
}

function saveReturn() {
  var saleId = parseInt(document.getElementById('return-sale-id').value);
  var reason = document.getElementById('return-reason').value.trim();
  var amount = parseFloat(document.getElementById('return-amount').value);
  if (!saleId||!reason||isNaN(amount)||amount<=0) { showNotif('error','⚠ Completá todos los campos.'); return; }
  var s = sales.find(function(x){ return x.id===saleId; });
  if (!s) { showNotif('error','⚠ Venta no encontrada.'); return; }
  closeModal('modal-return');
  sbFetch('returns',{method:'POST',body:{sale_id:saleId,reason:reason,items:JSON.stringify(s.items),total:amount,seller:currentUser.name,date:new Date().toLocaleString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}})
    .then(function(){ logActivity('Devolución registrada — Venta #'+saleId+' — $'+amount.toLocaleString('es-AR')); return loadReturns(); })
    .then(function(){ renderReturns(); showNotif('success','✓ Devolución registrada.'); })
    .catch(function(){ showNotif('error','⚠ Error al registrar devolución.'); });
}

function showReturnDetail(id) {
  var r = returns.find(function(x){ return x.id===id; }); if(!r) return;
  currentReturnId = id;
  document.getElementById('return-detail-title').textContent = 'Devolución #'+r.id;
  var items = [];
  try { items = typeof r.items==='string' ? JSON.parse(r.items) : (r.items||[]); } catch(e){}
  document.getElementById('return-detail-content').innerHTML =
    '<div style="font-family:\'DM Mono\',monospace;font-size:0.72rem;color:var(--text-muted);margin-bottom:14px">'+r.date+' · Vendedor: '+r.seller+'</div>' +
    '<div style="background:var(--surface2);border-radius:3px;padding:12px 16px;margin-bottom:14px">' +
    '<div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:6px">Venta original #'+r.sale_id+'</div>' +
    '<div style="font-size:0.9rem;margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid var(--border)">'+r.reason+'</div>' +
    (items.length?items.map(function(i){ return '<div style="font-size:0.82rem;padding:3px 0">'+i.emoji+' '+i.name+' × '+i.qty+'</div>'; }).join(''):'') +
    '</div>' +
    '<div style="display:flex;justify-content:space-between;align-items:center;padding:13px 16px;background:rgba(220,80,80,0.1);border-radius:3px;border:1px solid rgba(220,80,80,0.2)">' +
    '<span style="font-family:\'DM Mono\',monospace;font-size:0.78rem;text-transform:uppercase;letter-spacing:0.08em;color:var(--text-muted)">Monto devuelto</span>' +
    '<span style="font-family:\'DM Mono\',monospace;font-size:1.1rem;color:#e05555;font-weight:500">-$'+parseFloat(r.total).toLocaleString('es-AR')+'</span></div>';
  openModal('modal-return-detail');
}

function printReturn() {
  var r = returns.find(function(x){ return x.id===currentReturnId; }); if(!r) return;
  var items = []; try { items = typeof r.items==='string'?JSON.parse(r.items):(r.items||[]); } catch(e){}
  var html = '<div class="tp-logo">KURA</div><div class="tp-sub">Nota de devolución · '+new Date().getFullYear()+'</div><hr class="tp-dash">' +
    '<div class="tp-row"><span class="tp-label">Devolución N°</span><span class="tp-val">#'+r.id+'</span></div>' +
    '<div class="tp-row"><span class="tp-label">Venta original</span><span class="tp-val">#'+r.sale_id+'</span></div>' +
    '<div class="tp-row"><span class="tp-label">Fecha</span><span class="tp-val">'+r.date+'</span></div>' +
    '<div class="tp-row"><span class="tp-label">Atendido por</span><span class="tp-val">'+r.seller+'</span></div>' +
    '<hr class="tp-dash"><div class="tp-item-name">Motivo: '+r.reason+'</div>' +
    (items.length?items.map(function(i){ return '<div class="tp-item-detail">'+i.emoji+' '+i.name+' × '+i.qty+'</div>'; }).join(''):'') +
    '<hr class="tp-dash"><div class="tp-total"><span>MONTO DEVUELTO</span><span>$'+parseFloat(r.total).toLocaleString('es-AR')+'</span></div>' +
    '<hr class="tp-dash"><div class="tp-footer">Kura · Panel de Gestión · Ref: DEV-'+r.id+'</div>';
  document.getElementById('ticket-print-area').innerHTML = html;
  window.print();
  logActivity('Nota de devolución #'+r.id+' impresa');
}

// ============================================================
// DAILY REPORT PDF
// ============================================================
function generateDailyReport() {
  var todayStr = new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
  var todaySales = sales.filter(function(s){ return s.date.startsWith(todayStr); });
  var total = todaySales.reduce(function(a,b){ return a+b.total; },0);
  var cash  = todaySales.filter(function(s){ return s.payment==='efectivo'; }).reduce(function(a,b){ return a+b.total; },0);
  var card  = todaySales.filter(function(s){ return s.payment==='tarjeta'; }).reduce(function(a,b){ return a+b.total; },0);
  var trans = todaySales.filter(function(s){ return s.payment==='transferencia'; }).reduce(function(a,b){ return a+b.total; },0);
  var mp    = todaySales.filter(function(s){ return s.payment==='mercadopago'; }).reduce(function(a,b){ return a+b.total; },0);
  var prodMap = {};
  todaySales.forEach(function(s){ s.items.forEach(function(i){ prodMap[i.name]=(prodMap[i.name]||0)+i.qty; }); });
  var topProds = Object.entries(prodMap).sort(function(a,b){ return b[1]-a[1]; }).slice(0,5);
  var open = getOpenSession();

  var html = '<div class="tp-logo">KURA</div><div class="tp-sub">Resumen del día · '+todayStr+'</div><hr class="tp-dash">' +
    '<div class="tp-row"><span class="tp-label">Ventas totales</span><span class="tp-val">'+todaySales.length+'</span></div>' +
    '<div class="tp-row"><span class="tp-label">Ingresos totales</span><span class="tp-val">$'+total.toLocaleString('es-AR')+'</span></div>' +
    '<div class="tp-row"><span class="tp-label">Ticket promedio</span><span class="tp-val">$'+(todaySales.length?Math.round(total/todaySales.length):0).toLocaleString('es-AR')+'</span></div>' +
    '<hr class="tp-dash"><div class="tp-item-name">Por método de pago:</div>' +
    (cash?'<div class="tp-item-detail">Efectivo: $'+cash.toLocaleString('es-AR')+'</div>':'') +
    (card?'<div class="tp-item-detail">Tarjeta: $'+card.toLocaleString('es-AR')+'</div>':'') +
    (trans?'<div class="tp-item-detail">Transferencia: $'+trans.toLocaleString('es-AR')+'</div>':'') +
    (mp?'<div class="tp-item-detail">MercadoPago: $'+mp.toLocaleString('es-AR')+'</div>':'') +
    (topProds.length?'<hr class="tp-dash"><div class="tp-item-name">Productos más vendidos:</div>'+topProds.map(function(p){ return '<div class="tp-item-detail">'+p[0]+' — '+p[1]+' unidades</div>'; }).join(''):'') +
    (open?'<hr class="tp-dash"><div class="tp-item-detail">Caja abierta por '+open.opened_by+'</div><div class="tp-item-detail">Efectivo en caja: $'+(parseFloat(open.opening_amount)+cash).toLocaleString('es-AR')+'</div>':'') +
    '<hr class="tp-dash"><div class="tp-footer">Generado el '+new Date().toLocaleString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})+' · Kura</div>';

  document.getElementById('ticket-print-area').innerHTML = html;
  window.print();
  logActivity('Resumen del día impreso — $'+total.toLocaleString('es-AR')+' en '+todaySales.length+' ventas');
}

// ============================================================
// STOCK MOVEMENTS
// ============================================================
function loadStockMovements() {
  return sbFetch('stock_movements?select=*&order=id.desc&limit=200').then(function(d) {
    stockMovements = d || [];
  });
}

function logStockMovement(productId, productName, type, qty, stockBefore, stockAfter, reason) {
  return sbFetch('stock_movements', { method:'POST', body:{
    product_id: productId, product_name: productName, type: type,
    qty: qty, stock_before: stockBefore, stock_after: stockAfter,
    reason: reason || '', created_by: currentUser.name
  }}).catch(function(){});
}

function filterMovements() {
  var q   = document.getElementById('mov-search').value.toLowerCase();
  var typ = document.getElementById('mov-type-filter').value;
  renderMovementRows(stockMovements.filter(function(m) {
    return m.product_name.toLowerCase().includes(q) && (!typ || m.type === typ);
  }));
}

function renderMovements() {
  document.getElementById('movements-meta').textContent = stockMovements.length + ' movimiento' + (stockMovements.length !== 1 ? 's' : '') + ' registrados';
  filterMovements();
}

function renderMovementRows(list) {
  var empty = '<tr><td colspan="8" style="padding:48px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◈ Sin movimientos</td></tr>';
  document.getElementById('movements-table').innerHTML = list.length ? list.map(function(m) {
    var sign = (m.type==='entrada'||m.type==='devolucion') ? '+' : m.type==='ajuste' ? '→' : '-';
    var qtyColor = (m.type==='entrada'||m.type==='devolucion') ? 'color:var(--success)' : m.type==='ajuste' ? '' : 'color:#e05555';
    var date = new Date(m.created_at).toLocaleString('es-AR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    return '<tr>' +
      '<td style="font-weight:500">'+m.product_name+'</td>' +
      '<td><span class="badge badge-'+m.type+'">'+m.type+'</span></td>' +
      '<td class="td-mono" style="'+qtyColor+'">'+sign+m.qty+'</td>' +
      '<td class="td-mono">'+m.stock_before+'</td>' +
      '<td class="td-mono">'+m.stock_after+'</td>' +
      '<td style="font-size:0.82rem;color:var(--text-muted)">'+( m.reason||'—')+'</td>' +
      '<td style="font-size:0.82rem">'+m.created_by+'</td>' +
      '<td class="td-mono" style="font-size:0.72rem">'+date+'</td></tr>';
  }).join('') : empty;

  var cl = document.getElementById('movements-card-list'); if (!cl) return;
  cl.innerHTML = list.length ? list.map(function(m) {
    var sign = (m.type==='entrada'||m.type==='devolucion') ? '+' : m.type==='ajuste' ? '→' : '-';
    var qtyColor = (m.type==='entrada'||m.type==='devolucion') ? 'color:var(--success)' : m.type==='ajuste' ? '' : 'color:#e05555';
    var date = new Date(m.created_at).toLocaleString('es-AR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    return '<div class="mobile-card">' +
      '<div class="mobile-card-header"><div style="flex:1"><div class="mobile-card-title">'+m.product_name+'</div><div style="font-family:\'DM Mono\',monospace;font-size:0.68rem;color:var(--text-muted)">'+date+' · '+m.created_by+'</div></div>' +
      '<span class="badge badge-'+m.type+'">'+m.type+'</span></div>' +
      '<div class="mobile-card-row"><span class="mobile-card-label">Cantidad</span><span class="mobile-card-val td-mono" style="'+qtyColor+'">'+sign+m.qty+'</span></div>' +
      '<div class="mobile-card-row"><span class="mobile-card-label">Stock</span><span class="mobile-card-val td-mono">'+m.stock_before+' → '+m.stock_after+'</span></div>' +
      (m.reason?'<div class="mobile-card-row"><span class="mobile-card-label">Motivo</span><span class="mobile-card-val" style="font-size:0.82rem">'+m.reason+'</span></div>':'')+
      '</div>';
  }).join('') : '<div style="padding:32px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◈ Sin movimientos</div>';
}

function openStockMovementModal() {
  var sel = document.getElementById('mov-product-id');
  sel.innerHTML = '<option value="">Seleccioná un producto...</option>' +
    products.map(function(p) { return '<option value="'+p.id+'">'+p.emoji+' '+p.name+' (stock: '+p.stock+')</option>'; }).join('');
  document.getElementById('mov-qty').value = '';
  document.getElementById('mov-reason').value = '';
  document.getElementById('mov-type').value = 'entrada';
  openModal('modal-stock-movement');
}

function saveStockMovement() {
  var pid    = parseInt(document.getElementById('mov-product-id').value);
  var type   = document.getElementById('mov-type').value;
  var qty    = parseInt(document.getElementById('mov-qty').value);
  var reason = document.getElementById('mov-reason').value.trim();
  if (!pid)           { showNotif('error','⚠ Seleccioná un producto.'); return; }
  if (isNaN(qty)||qty<=0) { showNotif('error','⚠ Ingresá una cantidad válida.'); return; }
  var p = products.find(function(x){ return x.id===pid; }); if (!p) return;
  var before = p.stock;
  var after  = type==='entrada' ? before+qty : type==='salida' ? Math.max(0,before-qty) : qty;
  closeModal('modal-stock-movement');
  sbFetch('products?id=eq.'+pid,{method:'PATCH',body:{stock:after}}).then(function() {
    return logStockMovement(pid, p.name, type, qty, before, after, reason);
  }).then(function() {
    logActivity('Ajuste de stock "'+p.name+'": '+before+' → '+after+' ('+type+')');
    return Promise.all([loadProducts(), loadStockMovements()]);
  }).then(function() {
    renderProductsTable(); renderMovements(); renderStats(); checkStockAlerts();
    showNotif('success','✓ Stock actualizado: '+before+' → '+after);
  }).catch(function(){ showNotif('error','⚠ Error al ajustar stock.'); });
}

// ============================================================
// QUOTES
// ============================================================
function loadQuotes() {
  return sbFetch('quotes?select=*&order=id.desc').then(function(d) { quotes = d || []; });
}

function saveAsQuote() {
  if (!cart.length) { showNotif('error','⚠ El carrito está vacío.'); return; }
  var clientName = document.getElementById('sale-client').value.trim() || 'Cliente general';
  var sub  = cart.reduce(function(s,c){ var p=products.find(function(x){ return x.id===c.productId; }); return s+(p?p.price*c.qty:0); },0);
  var ad   = cart.reduce(function(s,c){ return s+getItemPrice(c); },0);
  var gv   = parseFloat(document.getElementById('global-discount-val').value)||0;
  var gd   = gv>0?(discountType==='pct'?ad*(gv/100):Math.min(gv,ad)):0;
  var total= Math.max(0,ad-gd);
  var validDate = new Date(); validDate.setDate(validDate.getDate()+15);
  var validStr  = validDate.toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
  var items = cart.map(function(c) {
    var p=products.find(function(x){ return x.id===c.productId; });
    return { productId:p.id, name:p.name, emoji:p.emoji, price:p.price, qty:c.qty, subtotal:getItemPrice(c), discPct:c.discPct||0, discAmt:c.discAmt||0 };
  });
  showNotif('info','⏳ Guardando presupuesto...');
  sbFetch('quotes',{method:'POST',body:{
    client:clientName, items:JSON.stringify(items), subtotal:sub,
    discount_total:sub-total, total:total, seller:currentUser.name,
    valid_until:validStr, status:'pendiente',
    date:new Date().toLocaleString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})
  }}).then(function(data) {
    var qid = data[0].id;
    logActivity('Presupuesto #'+qid+' generado — '+clientName+' — $'+total.toLocaleString('es-AR'));
    return loadQuotes();
  }).then(function() {
    renderQuotes();
    showNotif('success','✓ Presupuesto guardado. Podés verlo en la sección Presupuestos.');
  }).catch(function(){ showNotif('error','⚠ Error al guardar presupuesto.'); });
}

function filterQuotes() {
  var q  = document.getElementById('quote-search').value.toLowerCase();
  var st = document.getElementById('quote-status-filter').value;
  renderQuoteRows(quotes.filter(function(x){ return x.client.toLowerCase().includes(q)&&(!st||x.status===st); }));
}

function renderQuotes() {
  document.getElementById('quotes-meta').textContent = quotes.length+' presupuesto'+(quotes.length!==1?'s':'')+' generados';
  filterQuotes();
}

function renderQuoteRows(list) {
  document.getElementById('quotes-table').innerHTML = list.length ? list.map(function(q) {
    var items = []; try{ items=typeof q.items==='string'?JSON.parse(q.items):(q.items||[]); }catch(e){}
    return '<tr>' +
      '<td class="td-mono">#'+q.id+'</td>' +
      '<td>'+q.client+'</td>' +
      '<td class="td-mono">'+items.length+' ítem'+(items.length!==1?'s':'')+'</td>' +
      '<td class="price-mono">$'+parseFloat(q.total).toLocaleString('es-AR')+'</td>' +
      '<td class="td-mono">'+(q.valid_until||'—')+'</td>' +
      '<td><span class="badge badge-'+q.status+'">'+q.status+'</span></td>' +
      '<td><div class="td-actions">' +
        '<button class="btn btn-info btn-sm" onclick="showQuoteDetail('+q.id+')">Ver</button>' +
        (q.status==='pendiente'?'<button class="btn btn-success btn-sm" onclick="convertQuoteToSale('+q.id+')">→ Venta</button>':'')+
      '</div></td></tr>';
  }).join('') : '<tr><td colspan="7" style="padding:48px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◫ Sin presupuestos</td></tr>';

  var cl = document.getElementById('quotes-card-list'); if (!cl) return;
  cl.innerHTML = list.length ? list.map(function(q) {
    var items=[]; try{ items=typeof q.items==='string'?JSON.parse(q.items):(q.items||[]); }catch(e){}
    return '<div class="mobile-card">' +
      '<div class="mobile-card-header"><div style="flex:1"><div class="mobile-card-title">'+q.client+'</div><div style="font-family:\'DM Mono\',monospace;font-size:0.68rem;color:var(--text-muted)">'+q.date+'</div></div>' +
      '<span class="badge badge-'+q.status+'">'+q.status+'</span></div>' +
      '<div class="mobile-card-row"><span class="mobile-card-label">Total</span><span class="mobile-card-val price-mono">$'+parseFloat(q.total).toLocaleString('es-AR')+'</span></div>' +
      '<div class="mobile-card-row"><span class="mobile-card-label">Válido hasta</span><span class="mobile-card-val">'+(q.valid_until||'—')+'</span></div>' +
      '<div class="mobile-card-actions"><button class="btn btn-info btn-sm" onclick="showQuoteDetail('+q.id+')">Ver</button>'+(q.status==='pendiente'?'<button class="btn btn-success btn-sm" onclick="convertQuoteToSale('+q.id+')">→ Venta</button>':'')+'</div></div>';
  }).join('') : '<div style="padding:32px;text-align:center;color:var(--text-subtle);font-size:0.78rem">◫ Sin presupuestos</div>';
}

function showQuoteDetail(id) {
  var q = quotes.find(function(x){ return x.id===id; }); if (!q) return;
  currentQuoteId = id;
  var items=[]; try{ items=typeof q.items==='string'?JSON.parse(q.items):(q.items||[]); }catch(e){}
  document.getElementById('quote-detail-title').textContent = 'Presupuesto #'+q.id+' — '+q.client;
  document.getElementById('quote-detail-content').innerHTML =
    '<div style="font-family:\'DM Mono\',monospace;font-size:0.72rem;color:var(--text-muted);margin-bottom:14px">'+q.date+' · Válido hasta: '+(q.valid_until||'—')+' · '+q.seller+'</div>' +
    '<div style="background:var(--surface2);border-radius:3px;overflow:hidden;margin-bottom:14px">'+
    items.map(function(i){ return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 16px;border-bottom:1px solid var(--border)"><div><span style="font-size:1rem">'+i.emoji+'</span> '+i.name+'<div style="font-family:\'DM Mono\',monospace;font-size:0.68rem;color:var(--text-muted)">'+i.qty+' × $'+parseFloat(i.price).toLocaleString('es-AR')+(i.discPct?' [-'+i.discPct+'%]':i.discAmt?' [-$'+i.discAmt+']':'')+'</div></div><div class="price-mono">$'+parseFloat(i.subtotal).toLocaleString('es-AR')+'</div></div>'; }).join('')+
    '</div>'+
    (parseFloat(q.discount_total)>0?'<div style="display:flex;justify-content:space-between;padding:8px 14px;background:var(--success-dim);border-radius:3px;margin-bottom:8px;font-family:\'DM Mono\',monospace;font-size:0.78rem;color:var(--success)"><span>Descuento</span><span>-$'+parseFloat(q.discount_total).toLocaleString('es-AR')+'</span></div>':'')+
    '<div style="display:flex;justify-content:space-between;align-items:center;padding:13px 16px;background:var(--accent-dim);border-radius:3px"><span style="font-family:\'DM Mono\',monospace;font-size:0.78rem;text-transform:uppercase;letter-spacing:0.08em;color:var(--text-muted)">Total</span><span style="font-family:\'DM Mono\',monospace;font-size:1.1rem;color:var(--accent);font-weight:500">$'+parseFloat(q.total).toLocaleString('es-AR')+'</span></div>';

  var acceptBtn = document.getElementById('quote-accept-btn');
  if (q.status === 'pendiente') {
    acceptBtn.style.display = 'inline-flex';
    acceptBtn.onclick = function(){ convertQuoteToSale(id); closeModal('modal-quote-detail'); };
  } else { acceptBtn.style.display = 'none'; }
  openModal('modal-quote-detail');
}

function convertQuoteToSale(id) {
  var q = quotes.find(function(x){ return x.id===id; }); if (!q) return;
  var items=[]; try{ items=typeof q.items==='string'?JSON.parse(q.items):(q.items||[]); }catch(e){}
  // Load cart with quote items
  cart = items.map(function(i){ return { productId:i.productId, qty:i.qty, discPct:i.discPct||0, discAmt:i.discAmt||0 }; });
  document.getElementById('sale-client').value = q.client;
  // Mark quote as accepted
  sbFetch('quotes?id=eq.'+id,{method:'PATCH',body:{status:'aceptado'}}).then(function(){
    return loadQuotes();
  }).then(function(){
    renderQuotes();
    showView('sales'); updateCartUI(); renderSalesGrid();
    showNotif('success','✓ Presupuesto cargado como venta. Confirmá para registrarla.');
  });
}

function printQuote() {
  var q = quotes.find(function(x){ return x.id===currentQuoteId; }); if (!q) return;
  var items=[]; try{ items=typeof q.items==='string'?JSON.parse(q.items):(q.items||[]); }catch(e){}
  var rows = items.map(function(i){ var d=(i.discPct||i.discAmt)?' [-'+(i.discPct?i.discPct+'%':'$'+i.discAmt)+']':''; return '<div class="tp-item-name">'+i.emoji+' '+i.name+d+'</div><div class="tp-item-detail">'+i.qty+' × $'+parseFloat(i.price).toLocaleString('es-AR')+' = $'+parseFloat(i.subtotal).toLocaleString('es-AR')+'</div>'; }).join('');
  var html = '<div class="tp-logo">KURA</div><div class="tp-sub">Presupuesto · '+new Date().getFullYear()+'</div><hr class="tp-dash">' +
    '<div class="tp-row"><span class="tp-label">Presupuesto N°</span><span class="tp-val">#'+q.id+'</span></div>' +
    '<div class="tp-row"><span class="tp-label">Fecha</span><span class="tp-val">'+q.date+'</span></div>' +
    '<div class="tp-row"><span class="tp-label">Cliente</span><span class="tp-val">'+q.client+'</span></div>' +
    '<div class="tp-row"><span class="tp-label">Válido hasta</span><span class="tp-val">'+(q.valid_until||'—')+'</span></div>' +
    '<div class="tp-row"><span class="tp-label">Vendedor</span><span class="tp-val">'+q.seller+'</span></div>' +
    '<hr class="tp-dash">'+rows+'<hr class="tp-dash">' +
    (parseFloat(q.discount_total)>0?'<div class="tp-discount"><span>Descuento</span><span>-$'+parseFloat(q.discount_total).toLocaleString('es-AR')+'</span></div>':'')+
    '<div class="tp-total"><span>TOTAL</span><span>$'+parseFloat(q.total).toLocaleString('es-AR')+'</span></div>' +
    '<hr class="tp-dash"><div class="tp-footer">Este presupuesto tiene validez hasta '+q.valid_until+' · Kura · Ref: PRE-'+q.id+'</div>';
  document.getElementById('ticket-print-area').innerHTML = html;
  window.print();
  logActivity('Presupuesto #'+q.id+' impreso');
}

// ============================================================
// SALES GOALS
// ============================================================
function loadSalesGoals() {
  return sbFetch('sales_goals?select=*&order=period.desc').then(function(d) { salesGoals = d || []; });
}

function renderGoals() {
  var now = new Date();
  var currentPeriod = now.getFullYear()+'-'+(String(now.getMonth()+1).padStart(2,'0'));
  var currentGoal = salesGoals.find(function(g){ return g.period===currentPeriod; });

  // Current period sales
  var periodSales = sales.filter(function(s) {
    var parts=s.date.split(',')[0].split('/');
    var d=new Date(parseInt(parts[2]),parseInt(parts[1])-1,parseInt(parts[0]));
    return d.getFullYear()===now.getFullYear()&&d.getMonth()===now.getMonth();
  });
  var periodTotal = periodSales.reduce(function(a,b){ return a+b.total; },0);

  document.getElementById('goals-meta').textContent = currentPeriod;

  // Current goal card
  var currentHTML = '';
  if (currentGoal) {
    var pctAmt  = Math.min(100, Math.round(periodTotal / parseFloat(currentGoal.goal_amount) * 100));
    var pctSales = currentGoal.goal_sales ? Math.min(100, Math.round(periodSales.length / parseInt(currentGoal.goal_sales) * 100)) : null;
    currentHTML = '<div class="goal-card">' +
      '<div class="goal-period">Meta del mes — '+currentPeriod+'</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">' +
        '<div><div style="font-family:\'DM Mono\',monospace;font-size:0.72rem;color:var(--text-muted)">Ingresos</div>' +
        '<div style="font-size:1.2rem;margin:4px 0">$'+periodTotal.toLocaleString('es-AR')+' <span style="font-size:0.78rem;color:var(--text-muted)">/ $'+parseFloat(currentGoal.goal_amount).toLocaleString('es-AR')+'</span></div>' +
        '<div class="goal-progress-bar"><div class="goal-progress-fill'+(pctAmt>=100?' complete':'')+'" style="width:'+pctAmt+'%"></div></div>' +
        '<div style="font-family:\'DM Mono\',monospace;font-size:0.72rem;color:'+(pctAmt>=100?'var(--success)':'var(--accent)')+'">'+pctAmt+'% completado</div></div>' +
        (pctSales!==null?'<div><div style="font-family:\'DM Mono\',monospace;font-size:0.72rem;color:var(--text-muted)">Ventas</div>' +
        '<div style="font-size:1.2rem;margin:4px 0">'+periodSales.length+' <span style="font-size:0.78rem;color:var(--text-muted)">/ '+currentGoal.goal_sales+'</span></div>' +
        '<div class="goal-progress-bar"><div class="goal-progress-fill'+(pctSales>=100?' complete':'')+'" style="width:'+pctSales+'%"></div></div>' +
        '<div style="font-family:\'DM Mono\',monospace;font-size:0.72rem;color:'+(pctSales>=100?'var(--success)':'var(--accent)')+'">'+pctSales+'% completado</div></div>':'') +
      '</div></div>';
  } else {
    currentHTML = '<div class="goal-card" style="text-align:center;color:var(--text-muted)">' +
      '<div style="font-size:1.6rem;margin-bottom:8px">◎</div>' +
      '<div style="font-family:\'DM Mono\',monospace;font-size:0.78rem">Sin meta para este mes</div>' +
      '<button class="btn btn-primary btn-sm" style="margin-top:12px" onclick="openGoalModal()">Crear meta para '+currentPeriod+'</button></div>';
  }
  document.getElementById('goals-current').innerHTML = currentHTML;

  // History table
  document.getElementById('goals-table').innerHTML = salesGoals.length ? salesGoals.map(function(g) {
    var gSales = sales.filter(function(s) {
      var parts=s.date.split(',')[0].split('/');
      var d=new Date(parseInt(parts[2]),parseInt(parts[1])-1,parseInt(parts[0]));
      return d.getFullYear()+'-'+(String(d.getMonth()+1).padStart(2,'0'))===g.period;
    });
    var gTotal = gSales.reduce(function(a,b){ return a+b.total; },0);
    var pct = Math.round(gTotal/parseFloat(g.goal_amount)*100);
    var done = pct >= 100;
    return '<tr>' +
      '<td class="td-mono">'+g.period+'</td>' +
      '<td class="price-mono">$'+parseFloat(g.goal_amount).toLocaleString('es-AR')+'</td>' +
      '<td class="td-mono">'+(g.goal_sales||'—')+'</td>' +
      '<td class="price-mono" style="color:var(--success)">$'+gTotal.toLocaleString('es-AR')+'</td>' +
      '<td><div style="display:flex;align-items:center;gap:8px"><div class="goal-progress-bar" style="flex:1;margin:0"><div class="goal-progress-fill'+(done?' complete':'')+'" style="width:'+Math.min(100,pct)+'%"></div></div><span style="font-family:\'DM Mono\',monospace;font-size:0.72rem;min-width:36px">'+pct+'%</span></div></td>' +
      '<td><span class="badge '+(done?'badge-aceptado':'badge-pendiente')+'">'+(done?'Cumplida':'En curso')+'</span></td></tr>';
  }).join('') : '<tr><td colspan="6" style="padding:32px;text-align:center;color:var(--text-subtle);font-size:0.78rem">Sin metas registradas</td></tr>';
}

function openGoalModal() {
  var now = new Date();
  document.getElementById('goal-period').value = now.getFullYear()+'-'+(String(now.getMonth()+1).padStart(2,'0'));
  document.getElementById('goal-amount').value = '';
  document.getElementById('goal-sales').value = '';
  openModal('modal-goal');
}

function saveGoal() {
  var period = document.getElementById('goal-period').value;
  var amount = parseFloat(document.getElementById('goal-amount').value);
  var cnt    = parseInt(document.getElementById('goal-sales').value)||null;
  if (!period||isNaN(amount)||amount<=0) { showNotif('error','⚠ Completá el período y la meta de ingresos.'); return; }
  if (salesGoals.find(function(g){ return g.period===period; })) { showNotif('error','⚠ Ya existe una meta para ese período.'); return; }
  closeModal('modal-goal');
  sbFetch('sales_goals',{method:'POST',body:{period:period,goal_amount:amount,goal_sales:cnt,created_by:currentUser.name}})
    .then(function(){ logActivity('Meta creada para '+period+' — $'+amount.toLocaleString('es-AR')); return loadSalesGoals(); })
    .then(function(){ renderGoals(); showNotif('success','✓ Meta guardada.'); })
    .catch(function(){ showNotif('error','⚠ Error al guardar meta.'); });
}
