const products = [
  { id: 'postre', name: 'Postre Dulce Pimentón', price: 30, stock: 28, tone: 'rose', description: 'Postre artesanal de pimentón.' }
];
const $ = selector => document.querySelector(selector);
const money = value => `L. ${Number(value).toFixed(2)}`;
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
const statusClass = status => status === 'Cancelado' ? 'cancelled' : status === 'Pendiente' || status === 'En preparación' ? 'pending' : 'delivered';
const localDateInputValue = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
let orders = [];
const allOrders = () => orders;

async function apiRequest(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.text();
  let result;
  try { result = body ? JSON.parse(body) : null; } catch { result = { message: body }; }
  if (!response.ok) {
    const error = new Error(result?.message || `Error HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return result;
}

function detailValue(detail, label) {
  return String(detail || '').split('\n').find(line => line.startsWith(`${label}: `))?.slice(label.length + 2) || '';
}

function mapOrder(row) {
  const detail = row.detalle_pedido || '';
  const createdAt = row.fecha_creacion ? new Date(row.fecha_creacion) : null;
  const status = { PENDIENTE: 'Pendiente', PREPARANDO: 'En preparación', RECIBIDO: 'Entregado', CANCELADO: 'Cancelado' }[String(row.estado || '').toUpperCase()] || row.estado || 'Pendiente';
  return {
    id: Number(row.id),
    code: row.codigo_pedido || `DP-${String(row.id).padStart(3, '0')}`,
    client: row.cliente_nombre || '',
    phone: row.cliente_telefono || '',
    detail,
    product: detailValue(detail, 'Producto'),
    quantity: Number(detailValue(detail, 'Cantidad')) || 1,
    delivery: detailValue(detail, 'Entrega') || detail || '—',
    address: detailValue(detail, 'Dirección'),
    dateText: detailValue(detail, 'Fecha de entrega') || (createdAt && !Number.isNaN(createdAt.valueOf()) ? createdAt.toLocaleDateString('es-HN') : ''),
    time: detailValue(detail, 'Horario'),
    notes: detailValue(detail, 'Notas'),
    total: Number(row.total) || 0,
    status,
    date: row.fecha_creacion || ''
  };
}

async function loadOrders(showError = true) {
  try {
    const result = await apiRequest('/api/pedidos');
    orders = Array.isArray(result) ? result.map(mapOrder) : [];
    renderOrders($('#searchInput').value);
    if ($('#breadcrumb').textContent === 'Mis pedidos') renderHistory();
    return true;
  } catch (error) {
    orders = [];
    renderOrders($('#searchInput').value);
    if ($('#breadcrumb').textContent === 'Mis pedidos') renderHistory();
    if (error.status === 401) {
      $('#adminLogin').hidden = false;
      $('#loginError').hidden = true;
      if (showError) $('#adminPassword').focus();
    } else if (showError) {
      showToast(`No se pudieron cargar los pedidos: ${error.message}`);
    }
    return false;
  }
}

function renderOrders(filter = '') {
  const query = filter.trim().toLocaleLowerCase();
  const orders = allOrders().filter(order => Object.values(order).some(value => String(value).toLocaleLowerCase().includes(query)));
  $('#ordersBody').innerHTML = orders.slice(0, 8).map(order => `<tr><td><strong>${escapeHtml(order.code)}</strong></td><td>${escapeHtml(order.client)}</td><td>${escapeHtml(order.delivery)}</td><td>${money(order.total)}</td><td><span class="status ${statusClass(order.status)}">${escapeHtml(order.status)}</span></td><td class="row-actions"><button data-order="${escapeHtml(order.code)}" aria-label="Ver ${escapeHtml(order.code)}">⌾</button><button class="delete-order" data-code="${escapeHtml(order.code)}" aria-label="Eliminar ${escapeHtml(order.code)}">×</button></td></tr>`).join('');
  $('#ordersEmpty').hidden = orders.length !== 0;
  const today = new Date().toDateString();
  const todayOrders = allOrders().filter(order => {
    const date = new Date(order.date);
    return !Number.isNaN(date.valueOf()) && date.toDateString() === today;
  });
  $('#ordersMetric').textContent = todayOrders.length;
  $('#pendingMetric').textContent = allOrders().filter(order => order.status === 'Pendiente' || order.status === 'En preparación').length;
  $('#salesMetric').textContent = money(todayOrders.reduce((sum, order) => sum + Number(order.total || 0), 0));
  $('#productsMetric').textContent = products.length;
}

function renderProducts() {
  $('#productList').innerHTML = products.map(product => `<div class="product-item"><div class="product-image ${product.tone}" aria-hidden="true"><span>DP</span></div><div class="product-details"><strong>${product.name} - ${money(product.price)}</strong><span>Stock: ${product.stock} unidades</span><em>Disponible</em></div></div>`).join('');
  $('#catalogList').innerHTML = products.map(product => `<article class="catalog-card"><div class="product-image ${product.tone}"><span>DP</span></div><h3>${product.name}</h3><p>${product.description}</p><strong>${money(product.price)}</strong><button class="primary-button compact catalog-buy" data-product="${product.id}">Encargar</button></article>`).join('');
  $('#orderProduct').innerHTML = products.map(product => `<option value="${product.id}">${product.name} — ${money(product.price)}</option>`).join('');
}

function showView(view) {
  document.querySelectorAll('[data-view-panel]').forEach(panel => { panel.hidden = panel.dataset.viewPanel !== view; });
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === view));
  $('#breadcrumb').textContent = view;
  if (window.innerWidth < 800) closeMenu();
  if (view === 'Mis pedidos') renderHistory();
}

function updateTotal() {
  const product = products.find(item => item.id === $('#orderProduct').value) || products[0];
  const quantity = Math.max(1, Number($('#orderQuantity').value) || 1);
  const fee = { stand: 0, juticalpa: 60, 'san-francisco': 100 }[$('#deliveryType').value] || 0;
  $('#orderTotal').textContent = `Productos: ${money(product.price * quantity)} + envío: ${money(fee)} = ${money(product.price * quantity + fee)}`;
}

function renderHistory() {
  $('#historyList').innerHTML = orders.length ? orders.map(order => `<article class="history-item"><div><strong>${escapeHtml(order.code)}</strong><span>${escapeHtml(order.client)} · ${escapeHtml(order.delivery)}</span><span>${escapeHtml(order.dateText || '')} · ${order.quantity} unidad(es)</span></div><div><strong>${money(order.total)}</strong><span class="status ${statusClass(order.status)}">${escapeHtml(order.status)}</span>${order.status !== 'Cancelado' ? `<button class="text-button cancel-order" data-code="${escapeHtml(order.code)}">Cancelar</button>` : ''}<button class="text-button view-order" data-code="${escapeHtml(order.code)}">Ver detalle</button><button class="text-button delete-order" data-code="${escapeHtml(order.code)}">Eliminar</button></div></article>`).join('') : '<p class="empty-state">Aún no hay pedidos registrados.</p>';
}

function showOrder(order) {
  $('#modalContent').innerHTML = `<p><strong>${escapeHtml(order.code)}</strong> · ${escapeHtml(order.status)}</p><p>${escapeHtml(order.client)} · ${escapeHtml(order.phone)}</p><p>${escapeHtml(order.delivery)}${order.address ? ` · ${escapeHtml(order.address)}` : ''}</p><p>Entrega: ${escapeHtml(order.dateText)} · ${escapeHtml(order.time)}</p><p>${order.quantity} unidad(es) · Total: <strong>${money(order.total)}</strong></p>${order.notes ? `<p>Notas: ${escapeHtml(order.notes)}</p>` : ''}`;
  $('#orderModal').hidden = false;
}

function showToast(message) { const toast = $('#toast'); toast.textContent = message; toast.classList.add('visible'); window.setTimeout(() => toast.classList.remove('visible'), 2600); }

function answerAssistant(question) {
  const query = question.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let answer = 'Puedo guiarte por el panel administrativo. Usa Resumen para revisar el estado del día, Pedidos para registrar encargos, Productos para consultar el catálogo, Envíos para revisar costos y Mis pedidos para consultar el historial.';
  if (query.includes('como uso') || query.includes('como funciona') || query.includes('ayuda') || query.includes('guia') || query.includes('pagina') || query.includes('panel')) answer = 'Esta página es para administrar el negocio: revisa Resumen, registra encargos en Pedidos, consulta el Postre Dulce Pimentón en Productos, verifica las modalidades en Envíos y revisa los pedidos guardados en Mis pedidos. También puedes buscar pedidos desde la barra superior.';
  else if (query.includes('registr') || query.includes('pedido') || query.includes('encargo')) answer = 'Para registrar un pedido, abre Pedidos o pulsa Registrar Pedido. Selecciona el Postre Dulce Pimentón, indica la cantidad y los datos del cliente, elige la modalidad de entrega y confirma. Para entregas a domicilio también debes escribir una dirección o referencia.';
  else if (query.includes('product') || query.includes('catalog') || query.includes('invent')) answer = 'En Productos puedes consultar el catálogo activo y el inventario disponible. Actualmente solo está disponible el Postre Dulce Pimentón a L. 30.00 por unidad.';
  else if (query.includes('envio') || query.includes('entrega') || query.includes('domicil')) answer = 'En Envíos puedes consultar las opciones: retiro en el stand de la Feria UTH Juticalpa sin costo, domicilio en Juticalpa por L. 60.00 y domicilio en San Francisco de la Paz por L. 100.00.';
  else if (query.includes('historial') || query.includes('mis pedido')) answer = 'Abre Mis pedidos para revisar los pedidos registrados en la API. Desde allí puedes ver el detalle o cancelar un pedido que aún no haya sido cancelado.';
  else if (query.includes('picant')) answer = 'No es picante. Lleva pimentón rojo y un toque sutil de chile en hojuelas, con un sabor agradablemente dulce.';
  else if (query.includes('conserv') || query.includes('dura') || query.includes('refri')) answer = 'Debe mantenerse bien tapado en refrigeración a 4 °C. Su vida útil estimada es de 15 días.';
  else if (query.includes('alerg') || query.includes('lact') || query.includes('gluten') || query.includes('ingred')) answer = 'Ingredientes: pimentón rojo, azúcar, vinagre blanco, agua purificada y chile en hojuelas. Contiene lácteos y trigo/gluten.';
  else if (query.includes('precio') || query.includes('cuesta') || query.includes('vale') || query.includes('cuanto')) answer = 'El Postre Dulce Pimentón cuesta L. 30.00 por unidad. El envío a domicilio cuesta L. 60.00 en Juticalpa y L. 100.00 en San Francisco de la Paz.';
  else if (query.includes('que es') || query.includes('producto') || query.includes('present')) answer = 'El producto disponible es el Postre Dulce Pimentón, con un precio de L. 30.00 por unidad.';
  $('#assistantAnswer').textContent = answer;
}

$('#searchInput').addEventListener('input', event => renderOrders(event.target.value));
$('#adminLoginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true;
  $('#loginError').hidden = true;
  try {
    await apiRequest('/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: $('#adminPassword').value })
    });
    $('#adminPassword').value = '';
    $('#adminLogin').hidden = true;
    await loadOrders();
  } catch (error) {
    $('#loginError').textContent = error.message;
    $('#loginError').hidden = false;
  } finally {
    button.disabled = false;
  }
});
$('.logout').addEventListener('click', async () => {
  try { await apiRequest('/api/admin/auth/logout', { method: 'POST' }); } catch { }
  orders = [];
  renderOrders();
  $('#adminLogin').hidden = false;
  $('#adminPassword').focus();
});
document.querySelectorAll('.nav-item').forEach(item => item.addEventListener('click', () => showView(item.dataset.view)));
$('#newOrder').addEventListener('click', () => showView('Pedidos'));
$('#catalogOrder').addEventListener('click', () => showView('Pedidos'));
$('#newProduct').addEventListener('click', () => showView('Productos'));
$('#viewOrders').addEventListener('click', () => showView('Pedidos'));
$('#orderProduct').addEventListener('change', updateTotal);
$('#orderQuantity').addEventListener('input', updateTotal);
$('#deliveryType').addEventListener('change', updateTotal);
$('#deliveryAddress').addEventListener('input', event => { event.target.required = $('#deliveryType').value !== 'stand'; });
$('#catalogList').addEventListener('click', event => { const button = event.target.closest('.catalog-buy'); if (button) { $('#orderProduct').value = button.dataset.product; updateTotal(); showView('Pedidos'); } });
$('#ordersBody').addEventListener('click', async event => {
  const deleteButton = event.target.closest('.delete-order');
  if (deleteButton) {
    await deleteOrder(deleteButton.dataset.code);
    return;
  }
  const button = event.target.closest('[data-order]');
  const order = allOrders().find(item => item.code === button?.dataset.order);
  if (order) showOrder(order);
});
$('#historyList').addEventListener('click', async event => {
  const button = event.target.closest('[data-code]');
  const code = button?.dataset.code;
  if (!code) return;
  const order = allOrders().find(item => item.code === code);
  if (!order) return;
  if (button.classList.contains('delete-order')) {
    await deleteOrder(code);
  } else if (button.classList.contains('cancel-order')) {
    if (!window.confirm(`¿Cancelar el pedido ${code}?`)) return;
    try {
      await apiRequest('/api/pedidos/estado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo_pedido: order.code, estado: 'CANCELADO' })
      });
      await loadOrders(false);
      showToast('Pedido cancelado.');
    } catch (error) {
      if (error.status === 401) {
        $('#adminLogin').hidden = false;
        $('#adminPassword').focus();
      } else {
        showToast(`No se pudo cancelar el pedido: ${error.message}`);
      }
    }
  } else {
    showOrder(order);
  }
});
async function deleteOrder(code) {
  if (!code || !window.confirm(`Eliminar definitivamente el pedido ${code}? Esta acción no se puede deshacer.`)) return;
  try {
    await apiRequest(`/api/pedidos/${encodeURIComponent(code)}`, { method: 'DELETE' });
    await loadOrders(false);
    showToast('Pedido eliminado.');
  } catch (error) {
    if (error.status === 401) {
      $('#adminLogin').hidden = false;
      $('#adminPassword').focus();
    } else {
      showToast(`No se pudo eliminar el pedido: ${error.message}`);
    }
  }
}
$('#orderForm').addEventListener('submit', async event => {
  event.preventDefault();
  const phone = $('#customerPhone').value.trim();
  const delivery = $('#deliveryType').value;
  if (!/^\d{8}$/.test(phone)) { showToast('El teléfono debe tener 8 dígitos.'); return; }
  if (delivery !== 'stand' && !$('#deliveryAddress').value.trim()) { showToast('Indica una dirección o referencia.'); return; }
  const product = products.find(item => item.id === $('#orderProduct').value);
  const quantity = Number($('#orderQuantity').value);
  const fee = { stand: 0, juticalpa: 60, 'san-francisco': 100 }[delivery];
  const address = $('#deliveryAddress').value.trim();
  const dateText = new Date(`${$('#deliveryDate').value}T00:00:00`).toLocaleDateString('es-HN');
  const time = $('#deliveryTime').value;
  const notes = $('#orderNotes').value.trim();
  const total = product.price * quantity + fee;
  const detail = [`Producto: ${product.name}`, `Cantidad: ${quantity}`, `Entrega: ${$('#deliveryType').selectedOptions[0].textContent.split(' — ')[0]}`, `Dirección: ${address || 'No aplica'}`, `Fecha de entrega: ${dateText}`, `Horario: ${time}`, `Notas: ${notes || 'Sin notas'}`].join('\n');
  try {
    const result = await apiRequest('/api/pedidos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cliente_nombre: $('#customerName').value.trim(), cliente_telefono: phone, detalle_pedido: detail, total })
    });
    const savedOrder = mapOrder({ id: result.id_pedido, cliente_nombre: $('#customerName').value.trim(), cliente_telefono: phone, detalle_pedido: detail, total, estado: 'PENDIENTE', fecha_creacion: new Date().toISOString() });
    if (!await loadOrders(false)) orders.unshift(savedOrder);
    renderOrders($('#searchInput').value);
    showOrder(savedOrder);
    event.target.reset();
    $('#deliveryDate').value = localDateInputValue();
    updateTotal();
    showToast('Pedido guardado en la API.');
  } catch (error) {
    showToast(`No se pudo guardar el pedido: ${error.message}`);
  }
});
document.querySelectorAll('.quick-question').forEach(button => button.addEventListener('click', () => answerAssistant(button.textContent)));
$('#assistantAsk').addEventListener('click', () => answerAssistant($('#assistantInput').value));
$('#assistantClear').addEventListener('click', () => { $('#assistantInput').value = ''; $('#assistantAnswer').textContent = '¡Hola! Soy tu ayudante de Dulce Pimentón. Elige una pregunta rápida o cuéntame qué quieres saber.'; });
$('#humanHelp').addEventListener('click', () => showToast('Acércate al stand o solicita atención del equipo de Dulce Pimentón.'));
$('#orderModal').addEventListener('click', event => { if (event.target.id === 'orderModal' || event.target.classList.contains('modal-close')) $('#orderModal').hidden = true; });
const closeMenu = () => { $('#sidebar').classList.remove('open'); $('#overlay').classList.remove('visible'); };
$('#menuToggle').addEventListener('click', () => { $('#sidebar').classList.toggle('open'); $('#overlay').classList.toggle('visible'); });
$('#overlay').addEventListener('click', closeMenu);
$('#deliveryDate').value = localDateInputValue();
renderProducts(); updateTotal(); loadOrders();
window.setInterval(() => {
  if (!document.hidden && $('#adminLogin').hidden) loadOrders(false);
}, 10000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && $('#adminLogin').hidden) loadOrders(false);
});
