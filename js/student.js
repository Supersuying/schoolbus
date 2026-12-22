/**
 * 学生端主逻辑
 *   步骤: 登录 → 选班次 → 信息已自动填充 → 模拟支付 → 生成乘车二维码
 */

import {
  seedDefaultData,
  listShipments,
  getShipmentSold,
  createRegistry,
  setRegistryStatus,
  getShipment,
  getCurrentUser,
  getUnreadCount,
  checkUpcomingReminders,
  verifyPassenger,
  getShipmentBusSeats,
  getShipmentCapacity,
} from './storage.js?v=12';

import { pay } from './pay.js';
import { guardPage, attachUserBar, renderTabbar } from './auth.js';
import QRCode from 'https://esm.sh/qrcode@1.5.3';

// 全局状态
let selectedShipment = null;
let currentRegistry  = null;

// ========== 初始化 ==========
document.addEventListener('DOMContentLoaded', () => {
  seedDefaultData();
  if (!guardPage('student')) return;

  attachUserBar('.page-body');
  renderTabbar('index');

  renderShipments();
  refreshMsgBadge();
  checkUpcomingReminders();

  document.getElementById('btn-purchase').onclick = onPurchase;
  document.getElementById('btn-back').onclick     = () => switchStep('select');
});

// ========== 消息铃铛 ==========
function refreshMsgBadge() {
  const u = getCurrentUser();
  if (!u) return;
  const n = getUnreadCount(u.id);
  const badge = document.getElementById('msg-badge');
  if (!badge) return;
  if (n > 0) {
    badge.textContent = n > 99 ? '99+' : n;
    badge.style.display = 'block';
  } else {
    badge.style.display = 'none';
  }
}

// ========== 渲染班次列表 ==========
function renderShipments() {
  const list = listShipments();
  const box = document.getElementById('shipment-list');
  if (list.length === 0) {
    box.innerHTML = '<div class="empty"><div class="ico">🚌</div>暂无班次，请联系管理员设置</div>';
    return;
  }

  box.innerHTML = list.map(s => {
    const sold = getShipmentSold(s.id);
    const seats = getShipmentBusSeats(s);
    const cap = getShipmentCapacity(s);
    const remaining = Math.max(0, cap - sold);
    const buses = Math.max(1, Math.ceil(sold / seats));
    const full = remaining === 0 || s.status !== 'open';
    const statusBadge = s.status === 'open' ? `<span class="badge badge-open">开放售票</span>`
                      : s.status === 'closed' ? `<span class="badge badge-closed">已关闭</span>`
                      : `<span class="badge badge-departed">已发车</span>`;

    return `
      <div class="shipment ${full ? 'full' : 'available'}" data-id="${s.id}">
        <div class="top">
          <span class="time">${s.departTime.split(' ')[1]} 发车</span>
          ${full ? `<span class="badge badge-full">${remaining === 0 ? '已售罄' : '不可用'}</span>` : statusBadge}
        </div>
        <div class="dest">🚍 学校 ➡️ ${s.destination}</div>
        <div class="bottom">
          <span class="price">¥${s.price.toFixed(2)}</span>
          <span class="seats">已售 ${sold} 人 · 预计 ${buses} 辆车 · 满员自动加车</span>
        </div>
      </div>
    `;
  }).join('');

  box.querySelectorAll('.shipment.available').forEach(el => {
    el.onclick = () => {
      selectedShipment = list.find(s => s.id === el.dataset.id);
      switchStep('form');
      document.getElementById('f-name').focus();
    };
  });
}

// ========== 步骤切换 ==========
function switchStep(name) {
  const map = { select: 'step-select', form: 'step-form', ticket: 'step-ticket' };
  Object.values(map).forEach(id => document.getElementById(id).style.display = 'none');
  document.getElementById(map[name]).style.display = 'block';

  if (name === 'form') fillFormPreview();
}

function fillFormPreview() {
  // 在步骤2里显示选中的班次
  const card = document.getElementById('step-form');
  let preview = card.querySelector('.selected-preview');
  if (!preview) {
    preview = document.createElement('div');
    preview.className = 'selected-preview';
    preview.style.cssText = 'background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:12px;margin-bottom:14px;font-size:13px;';
    card.insertBefore(preview, card.querySelector('.form-row'));
  }
  if (selectedShipment) {
    preview.innerHTML = `
      <div style="font-weight:600;color:#0369a1;margin-bottom:4px;">已选班次</div>
      <div>🚍 学校 ➡️ <b>${selectedShipment.destination}</b></div>
      <div>⏰ 发车时间 <b>${selectedShipment.departTime}</b></div>
      <div>💰 票价 <b style="color:#ff6b35;">¥${selectedShipment.price.toFixed(2)}</b></div>
    `;
  }
  // 自动填充学号和姓名（只读，来自登录信息）
  const u = getCurrentUser();
  if (u) {
    document.getElementById('f-studentId').value = u.studentId || '';
    document.getElementById('f-name').value      = u.name || '';
  }
}

// ========== 提交购票 ==========
async function onPurchase() {
  const name  = document.getElementById('f-name').value.trim();
  const phone = document.getElementById('f-phone').value.trim();
  const grade = document.getElementById('f-grade').value.trim();

  if (!selectedShipment) { toast('请先选择班次'); return; }
  if (!name)                 { toast('请填写姓名'); return; }
  if (name.length < 2)       { toast('姓名至少 2 个字'); return; }
  if (!phone)                { toast('请填写手机号'); return; }
  if (!/^\d{11}$/.test(phone)) { toast('手机号必须为 11 位数字'); return; }
  if (!grade)                { toast('请填写年级/班级'); return; }

  // 家长代买
  const isProxy = document.getElementById('f-isProxy').checked;
  let proxyUser = null;
  const proxyName  = isProxy ? document.getElementById('f-proxyName').value.trim() : '';
  const proxySid   = isProxy ? document.getElementById('f-proxySid').value.replace(/\s/g, '') : '';
  const proxyPhone = isProxy ? document.getElementById('f-proxyPhone').value.replace(/\s/g, '') : '';
  if (isProxy) {
    if (!proxyName)                  { toast('请填写实际乘车人姓名'); return; }
    if (!proxySid)                   { toast('请填写实际乘车人学号'); return; }
    if (!/^\d{11}$/.test(proxySid))  { toast('实际乘车人学号必须为 11 位数字'); return; }
    if (!proxyPhone)                 { toast('请填写实际乘车人手机号'); return; }
    if (!/^\d{11}$/.test(proxyPhone)){ toast('实际乘车人手机号必须为 11 位'); return; }

    // 必须是本平台已注册用户，且姓名/学号/手机号三者一致
    const vp = verifyPassenger({ studentId: proxySid, name: proxyName, phone: proxyPhone });
    if (!vp.ok) { toast(vp.reason); return; }
    proxyUser = vp.user;
  }

  try {
    const reg = createRegistry({
      // 代买时，票据归属实际乘车人，核验时显示的是乘车人信息
      studentName: proxyUser ? proxyUser.name : name,
      studentId:   proxyUser ? proxyUser.studentId : undefined,
      userId:      proxyUser ? proxyUser.id : undefined,
      phone:       proxyUser ? proxyPhone : phone,
      grade,
      shipmentId: selectedShipment.id,
      isProxy, proxyName, proxySid, proxyPhone,
    });
    currentRegistry = reg;
  } catch (err) {
    toast(err.message);
    return;
  }

  // 弹出支付（测试/生产模式由 settings.payMode 决定）
  const result = await pay(selectedShipment.price, '学校班车管理中心', { orderId: currentRegistry.id, description: '班车车票' });
  if (!result.ok) {
    toast('已取消支付');
    goHome();
    return;
  }

  // 标记已缴费
  setRegistryStatus(currentRegistry.id, 'paid');
  currentRegistry.status = 'paid';

  switchStep('ticket');
  renderTicket();
  refreshMsgBadge();
}

// ========== 渲染票据（二维码 + 信息） ==========
let lastQrDataUrl = null;
async function renderTicket() {
  const qrBox = document.getElementById('qrcode');
  qrBox.innerHTML = '';
  try {
    const url = await QRCode.toDataURL(currentRegistry.id, {
      width: 220, margin: 1,
      color: { dark: '#1f2937', light: '#ffffff' },
    });
    lastQrDataUrl = url;
    const img = document.createElement('img');
    img.src = url; img.alt = '乘车二维码';
    qrBox.appendChild(img);
  } catch (err) {
    console.error('qr gen err', err);
    qrBox.textContent = '二维码生成失败：' + err.message;
  }

  const ship = getShipment(currentRegistry.shipmentId);
  document.getElementById('ticket-info').innerHTML = `
    <div class="row"><span class="k">票号</span><span class="v" style="font-family:monospace;">${currentRegistry.id}</span></div>
    <div class="row"><span class="k">学号</span><span class="v">${currentRegistry.studentId || '-'}</span></div>
    <div class="row"><span class="k">乘车人</span><span class="v">${currentRegistry.studentName}</span></div>
    <div class="row"><span class="k">班次</span><span class="v">${ship.name}</span></div>
    <div class="row"><span class="k">车号</span><span class="v" style="color:#0369a1;font-weight:600;">${currentRegistry.busNo ? `第 ${currentRegistry.busNo} 辆车 · ${currentRegistry.seatNo} 号座` : '缴费后自动分配'}</span></div>
    <div class="row"><span class="k">发车</span><span class="v">${ship.departTime}</span></div>
    <div class="row"><span class="k">票价</span><span class="v" style="color:#ff6b35;">¥${currentRegistry.amount.toFixed(2)}</span></div>
    <div class="row"><span class="k">状态</span><span class="v"><span class="badge badge-paid">已缴费</span></span></div>
  `;
}

// ========== 票据操作 ==========
function saveTicket() {
  if (!lastQrDataUrl) { toast('二维码未生成'); return; }
  const a = document.createElement('a');
  a.href = lastQrDataUrl;
  a.download = `班车票据_${currentRegistry.id}_${currentRegistry.studentName}.png`;
  document.body.appendChild(a); a.click(); a.remove();
  toast('已保存到本地');
}

function goHome() {
  selectedShipment = null;
  currentRegistry  = null;
  document.getElementById('f-name').value  = '';
  document.getElementById('f-phone').value = '';
  document.getElementById('f-grade').value = '';
  renderShipments();
  switchStep('select');
}

// ========== 工具 ==========
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1800);
}

// 导出方便按钮调用
window.saveTicket = saveTicket;
window.goHome     = goHome;
