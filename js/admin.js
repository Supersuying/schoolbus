/**
 * 管理员后台
 */

import {
  seedDefaultData,
  listShipments,
  getShipmentSold,
  getShipment,
  addShipment,
  updateShipment,
  deleteShipment,
  setShipmentStatus,
  getAllRegistries,
  getRegistriesByShipment,
  setRegistryStatus,
  getStats,
  resetAll,
  exportJson as getStorageJson,
  importJson,
  listUsers,
  setUserRole,
  deleteUser,
  getCurrentUser,
  getSettings,
  setPayMode,
  addCampus,
  removeCampus,
  listRefunds,
  resolveRefund,
  listFeedback,
  replyFeedback,
  listLostFound,
  resolveLostFound,
  deleteLostFound,
  listReviews,
  getReviewStats,
  getShipmentBusSeats,
  getShipmentMaxBuses,
  getShipmentCapacity,
  getDispatchSummary,
} from './storage.js?v=12';

import { guardPage, attachUserBar, renderTabbar } from './auth.js';

document.addEventListener('DOMContentLoaded', () => {
  seedDefaultData();
  if (!guardPage('admin')) return;
  attachUserBar('.page-body');
  renderTabbar('admin');
  renderAll();

  // 目的地切换
  document.getElementById('m-dest').onchange = (e) => {
    document.getElementById('custom-dest-row').style.display = e.target.value === '自定义' ? 'block' : 'none';
  };
});

function renderAll() {
  renderStats();
  renderCharts();
  renderReviewSummary();
  renderSettings();
  renderShipments();
  renderDispatch();
  renderRegistries();
  renderRefunds();
  renderFeedback();
  renderLostFound();
  renderReviews();
  renderUsers();
}

// ========== 统计 ==========
function renderStats() {
  const s = getStats();
  document.getElementById('s-total').textContent = s.totalReg;
  document.getElementById('s-paid').textContent  = s.paidCount;
  document.getElementById('s-used').textContent  = s.usedCount;
  document.getElementById('s-rev').textContent    = '¥' + s.revenue.toFixed(0);
}

// ========== 班次管理 ==========
function renderShipments() {
  const list = listShipments();
  const box = document.getElementById('shipments-admin');
  if (list.length === 0) { box.innerHTML = '<div class="empty"><div class="ico">🚌</div>暂无班次</div>'; return; }

  box.innerHTML = list.map(s => {
    const sold = getShipmentSold(s.id);
    const seats = getShipmentBusSeats(s);
    const maxBuses = getShipmentMaxBuses(s);
    const buses = Math.max(1, Math.ceil(sold / seats));
    const cap = getShipmentCapacity(s);
    const statusText = s.status === 'open' ? '开放售票' : s.status === 'closed' ? '已关闭' : '已发车';
    const statusClass = s.status === 'open' ? 'badge-open' : s.status === 'closed' ? 'badge-closed' : 'badge-departed';
    return `
      <div class="shipment">
        <div class="top">
          <span class="time" style="font-size:17px;">${s.departTime}</span>
          <span class="badge ${statusClass}">${statusText}</span>
        </div>
        <div class="dest">🚍 学校 ➡️ ${s.destination} · ¥${s.price.toFixed(2)}</div>
        <div style="margin-top:6px;font-size:13px;color:#ff6b35;font-weight:600;">
          🚌 已缴费 ${sold} 人 → 最终需派 ${buses} 辆车接学生（每车 ${seats} 座）
        </div>
        <div class="bottom">
          <span class="seats">可售上限 ${cap} 座（最多 ${maxBuses} 辆车）</span>
          <span>
            <button class="btn btn-ghost" style="padding:4px 10px;font-size:12px;margin-right:4px;" onclick='openShipmentForm(${JSON.stringify(s)})'>编辑</button>
            ${s.status === 'open'
              ? `<button class="btn btn-ghost" style="padding:4px 10px;font-size:12px;color:#b45309;" onclick="toggleShipment('${s.id}','closed')">关闭</button>`
              : s.status === 'closed'
                ? `<button class="btn btn-ghost" style="padding:4px 10px;font-size:12px;color:#0369a1;" onclick="toggleShipment('${s.id}','open')">开放</button>`
                : `<button class="btn btn-ghost" style="padding:4px 10px;font-size:12px;color:#059669;" onclick="toggleShipment('${s.id}','open')">重开</button>`
            }
            <button class="btn btn-ghost" style="padding:4px 10px;font-size:12px;color:#ef4444;" onclick="deleteShipmentConfirm('${s.id}')">删除</button>
          </span>
        </div>
      </div>
    `;
  }).join('');
}

function openShipmentForm(shipment) {
  // 填充校区下拉
  const settings = getSettings();
  const campusSel = document.getElementById('m-campus');
  campusSel.innerHTML = settings.campuses.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');

  document.getElementById('modal').style.display = 'flex';
  if (shipment) {
    document.getElementById('modal-title').textContent = '编辑班次';
    document.getElementById('m-id').value = shipment.id;
    if (shipment.campus) campusSel.value = shipment.campus;
    const destSel = document.getElementById('m-dest');
    const options = Array.from(destSel.options).map(o => o.value);
    if (options.includes(shipment.destination)) {
      destSel.value = shipment.destination;
      document.getElementById('custom-dest-row').style.display = 'none';
    } else {
      destSel.value = '自定义';
      document.getElementById('custom-dest-row').style.display = 'block';
      document.getElementById('m-dest-custom').value = shipment.destination;
    }
    document.getElementById('m-time').value  = shipment.departTime;
    document.getElementById('m-price').value = shipment.price;
    document.getElementById('m-bus-seats').value = getShipmentBusSeats(shipment);
    document.getElementById('m-max-buses').value = getShipmentMaxBuses(shipment);
  } else {
    document.getElementById('modal-title').textContent = '新增班次';
    document.getElementById('m-id').value = '';
    document.getElementById('m-dest').value = '乳山站';
    document.getElementById('custom-dest-row').style.display = 'none';
    // 给个自动建议时间
    const d = new Date(); d.setDate(d.getDate() + 1);
    document.getElementById('m-time').value = `${d.toISOString().slice(0,10)} 07:30`;
    document.getElementById('m-price').value = 5;
    document.getElementById('m-bus-seats').value = 45;
    document.getElementById('m-max-buses').value = 10;
  }
}

function closeModal() { document.getElementById('modal').style.display = 'none'; }

function saveShipment() {
  const id    = document.getElementById('m-id').value.trim();
  const campus = document.getElementById('m-campus').value;
  const destSel = document.getElementById('m-dest').value;
  const dest  = destSel === '自定义'
    ? document.getElementById('m-dest-custom').value.trim()
    : destSel;
  const time  = document.getElementById('m-time').value.trim();
  const price = Number(document.getElementById('m-price').value);
  const seats = Number(document.getElementById('m-bus-seats').value);
  const maxBuses = Number(document.getElementById('m-max-buses').value);

  if (!dest)  { toast('请填写目的地'); return; }
  if (!time)  { toast('请填写发车时间'); return; }
  if (isNaN(price) || price <= 0) { toast('票价不合法'); return; }
  if (isNaN(seats) || seats <= 0 || seats > 200) { toast('每车座位数不合法（1~200）'); return; }
  if (isNaN(maxBuses) || maxBuses < 1 || maxBuses > 50) { toast('最多派车数不合法（1~50）'); return; }

  // 有票已售时不允许把上限调到低于已缴费人数
  if (id) {
    const sold = getShipmentSold(id);
    if (sold > seats * maxBuses) {
      toast(`已缴费 ${sold} 人，超过新的上限 ${seats * maxBuses} 座`);
      return;
    }
    updateShipment(id, { destination: dest, departTime: time, price, busSeats: seats, maxBuses, capacity: seats, campus });
  } else {
    addShipment({ destination: dest, departTime: time, price, busSeats: seats, maxBuses, capacity: seats, campus });
  }
  closeModal();
  renderAll();
  toast('已保存');
}

function toggleShipment(id, status) {
  setShipmentStatus(id, status);
  renderAll();
}

function deleteShipmentConfirm(id) {
  const s = getShipment(id);
  if (!confirm(`确认删除班次 "${s.departTime} → ${s.destination}"？\n该班次下未乘车的报名将被取消。`)) return;
  deleteShipment(id);
  renderAll();
}

// ========== 派车单 ==========
function renderDispatch() {
  const box = document.getElementById('dispatch-list');
  if (!box) return;
  const list = getDispatchSummary();
  if (list.length === 0) {
    box.innerHTML = '<div class="empty"><div class="ico">🚌</div>暂无班次</div>';
    return;
  }
  const totalPaid  = list.reduce((n, d) => n + d.paid, 0);
  const totalBuses = list.reduce((n, d) => n + d.buses, 0);
  box.innerHTML = `
    <div style="margin-bottom:10px;padding:10px 12px;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;font-size:13px;color:#9a3412;">
      📊 合计已缴费 <b>${totalPaid}</b> 人 · 最终需派 <b style="font-size:16px;">${totalBuses}</b> 辆车去接学生
    </div>
    <div style="overflow-x:auto;">
      <table>
        <thead><tr>
          <th>发车时间</th><th>目的地</th><th>已缴费</th><th>需派车</th><th>末车人数</th><th>空座</th>
        </tr></thead>
        <tbody>
          ${list.map(d => `
            <tr>
              <td style="font-size:12px;">${esc(d.shipment.departTime)}</td>
              <td>${esc(d.shipment.destination)}</td>
              <td><b style="color:#ff6b35;">${d.paid}</b> 人</td>
              <td><b>${d.buses}</b> 辆 <span style="color:#9ca3af;font-size:11px;">（上限 ${d.maxBuses} 辆）</span></td>
              <td>${d.lastBusLoad} 人</td>
              <td>${d.emptySeats}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    <div style="font-size:11px;color:#9ca3af;margin-top:8px;">
      计算方式：需派车数 = 已缴费人数 ÷ 每车座位数（向上取整）；已缴费人数涨上去自动加车，退票后自动减少。
    </div>
  `;
}

function copyDispatch() {
  const list = getDispatchSummary();
  if (list.length === 0) { toast('暂无班次'); return; }
  const today = new Date().toLocaleDateString('zh-CN');
  let txt = `山东外事职业大学 班车派车单（${today}）\n`;
  list.forEach(d => {
    const parts = String(d.shipment.departTime).split(' ');
    txt += `${parts[0]} ${parts[1]} 学校→${d.shipment.destination}：已缴费 ${d.paid} 人，需派 ${d.buses} 辆车（每车 ${d.seats} 座），末车 ${d.lastBusLoad} 人\n`;
  });
  txt += `\n说明：车辆数按已缴费人数核定，退票会自动减少人数。`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt)
      .then(() => toast('已复制，可直接发给公交公司'))
      .catch(() => prompt('复制下面内容发给公交公司：', txt));
  } else {
    prompt('复制下面内容发给公交公司：', txt);
  }
}

// ========== 报名列表 ==========
function renderRegistries() {
  const all = getAllRegistries().sort((a,b) => b.createdAt - a.createdAt);
  const box = document.getElementById('registries-admin');
  if (all.length === 0) { box.innerHTML = '<div class="empty"><div class="ico">📋</div>暂无报名</div>'; return; }

  const statusLabel = {
    pending:   { text: '待缴费',  cls: 'badge-pending'   },
    paid:      { text: '已缴费',  cls: 'badge-paid'      },
    cancelled: { text: '已取消',  cls: 'badge-cancelled' },
    used:      { text: '已乘车',  cls: 'badge-used'      },
  };

  box.innerHTML = `
    <div style="overflow-x:auto;">
      <table>
        <thead><tr>
          <th>票号</th><th>姓名</th><th>班次</th><th>金额</th><th>状态</th><th>操作</th>
        </tr></thead>
        <tbody>
          ${all.map(r => {
            const s = getShipment(r.shipmentId);
            const sl = statusLabel[r.status] || statusLabel.pending;
            return `
              <tr>
                <td style="font-family:monospace;font-size:12px;">${r.id}</td>
                <td>${r.studentName}<div style="color:#9ca3af;font-size:11px;">${r.grade || ''}${r.phone ? ' · '+r.phone : ''}</div></td>
                <td style="font-size:12px;">${s ? s.departTime+'<br>→ '+s.destination : '已删除'}
                  ${r.busNo ? `<div style="color:#0369a1;">第 ${r.busNo} 辆车 · ${r.seatNo} 号座</div>` : ''}
                </td>
                <td>¥${r.amount.toFixed(0)}</td>
                <td><span class="badge ${sl.cls}">${sl.text}</span></td>
                <td>
                  ${r.status === 'pending' || r.status === 'paid'
                    ? `<button class="btn btn-ghost" style="padding:3px 8px;font-size:11px;" onclick='openStatusModal("${r.id}")'>改状态</button>`
                    : `<span style="color:#9ca3af;font-size:11px;">-</span>`
                  }
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

// ========== 手动改状态 ==========
let statusTargetId = null;
function openStatusModal(id) {
  statusTargetId = id;
  const r = getAllRegistries().find(x => x.id === id);
  document.getElementById('modal-status-info').innerHTML = `
    <div>票号: ${r.id}</div>
    <div>姓名: ${r.studentName}</div>
    <div>当前状态: ${r.status}</div>
  `;
  document.getElementById('modal-status').style.display = 'flex';
}
function closeStatusModal() { document.getElementById('modal-status').style.display = 'none'; }
function applyStatus(status) {
  if (!statusTargetId) return;
  setRegistryStatus(statusTargetId, status);
  closeStatusModal();
  renderAll();
  toast('已更新');
}

// ========== 导出 ==========
const STATUS_TEXT = { pending:'待缴费', paid:'已缴费', cancelled:'已取消', used:'已乘车', refunded:'已退票' };

function _csv(header, rows) {
  return '\uFEFF' + [header, ...rows].map(row => row.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\n');
}

function _time(ts) { return ts ? new Date(ts).toLocaleString('zh-CN', { hour12: false }) : ''; }

/** 全部报名记录（含待缴费 / 已取消） */
function exportCsv() {
  const all = getAllRegistries().slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const header = ['票号','姓名','学号','手机','年级/班级','班次ID','目的地','发车时间','车号','座位号','票价','状态','是否代买','实际乘车人','创建时间','缴费时间','乘车时间'];
  const rows = all.map(r => {
    const s = getShipment(r.shipmentId) || {};
    return [
      r.id, r.studentName, r.studentId, r.phone, r.grade,
      s.id || '', s.destination || '', s.departTime || '',
      r.busNo ? `第${r.busNo}辆` : '', r.seatNo || '',
      r.amount.toFixed(2), STATUS_TEXT[r.status] || r.status,
      r.isProxy ? '是' : '否',
      r.isProxy ? `${r.proxyName}${r.proxySid ? '(' + r.proxySid + ')' : ''}` : '',
      _time(r.createdAt), _time(r.paidAt), _time(r.usedAt),
    ];
  });
  downloadBlob(_csv(header, rows), 'bus-registries.csv', 'text/csv;charset=utf-8');
  toast('全部报名记录已导出');
}

/** 乘车人名单（只含已缴费 / 已乘车，按班次 + 车号 + 座位排序，可交司机点名） */
function exportPassengers() {
  const list = getAllRegistries()
    .filter(r => r.status === 'paid' || r.status === 'used')
    .sort((a, b) => {
      const sa = getShipment(a.shipmentId) || {}, sb = getShipment(b.shipmentId) || {};
      return String(sa.departTime || '').localeCompare(String(sb.departTime || ''))
        || (a.busNo || 0) - (b.busNo || 0)
        || (a.seatNo || 0) - (b.seatNo || 0);
    });

  if (list.length === 0) { toast('暂无已缴费的乘车人'); return; }

  const header = ['序号','班次发车时间','目的地','车号','座位号','姓名','学号','手机','年级/班级','票价','状态','是否代买','核验时间'];
  const rows = list.map((r, i) => {
    const s = getShipment(r.shipmentId) || {};
    return [
      i + 1, s.departTime || '', s.destination || '',
      r.busNo ? `第${r.busNo}辆` : '未分配', r.seatNo || '',
      r.studentName, r.studentId, r.phone, r.grade,
      r.amount.toFixed(2), STATUS_TEXT[r.status] || r.status,
      r.isProxy ? `是（代买人: ${r.proxyName || ''}）` : '否',
      _time(r.usedAt),
    ];
  });
  const d = new Date().toISOString().slice(0, 10);
  downloadBlob(_csv(header, rows), `乘车人名单-${d}.csv`, 'text/csv;charset=utf-8');
  toast(`已导出 ${list.length} 位乘车人`);
}

function exportJson() {
  downloadBlob(getStorageJson(), 'bus-data.json', 'application/json');
  toast('JSON 已导出');
}

function downloadBlob(text, filename, mime) {
  const blob = new Blob([text], { type: mime });
  const url  = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
}

// ========== 重置 ==========
function resetAllData() {
  if (!confirm('⚠️ 确定要清空所有报名和班次数据吗？此操作不可恢复！')) return;
  if (!confirm('再次确认：真的要清空吗？')) return;
  resetAll();
  renderAll();
  toast('已重置');
}

// ========== 用户管理（仅 superadmin） ==========
function renderUsers() {
  const u = getCurrentUser();
  const card = document.getElementById('users-card');
  if (!card) return;
  if (!u || u.role !== 'superadmin') { card.style.display = 'none'; return; }
  card.style.display = 'block';

  const list = listUsers();
  const box = document.getElementById('users-admin');
  if (!box) return;

  const roleLabel = {
    superadmin: { text: '👑 总管理员', cls: 'badge-used', color: '#dc2626' },
    admin:      { text: '⚙️ 管理员',   cls: 'badge-paid', color: '#ff6b35' },
    student:    { text: '🎓 学生',     cls: 'badge-pending', color: '#6b7280' },
  };

  box.innerHTML = `
    <div style="overflow-x:auto;">
      <table>
        <thead><tr>
          <th>账号</th><th>姓名</th><th>学号</th><th>角色</th><th>注册时间</th><th>操作</th>
        </tr></thead>
        <tbody>
          ${list.map(user => {
            const rl = roleLabel[user.role] || roleLabel.student;
            const isSelf = user.id === u.id;
            const isSuper = user.role === 'superadmin';
            return `
              <tr>
                <td style="font-family:monospace;font-size:12px;">${user.login}</td>
                <td>${user.name}${isSelf ? '<span style="color:#9ca3af;font-size:11px;">（我）</span>' : ''}</td>
                <td style="font-size:12px;">${user.studentId || '<span style="color:#d1d5db;">—</span>'}</td>
                <td><span class="badge ${rl.cls}" style="color:${rl.color};">${rl.text}</span></td>
                <td style="font-size:12px;color:#9ca3af;">${user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</td>
                <td>
                  ${isSuper
                    ? '<span style="color:#9ca3af;font-size:11px;">不可修改</span>'
                    : isSelf
                      ? '<span style="color:#9ca3af;font-size:11px;">-</span>'
                      : user.role === 'student'
                        ? `<button class="btn btn-ghost" style="padding:3px 8px;font-size:11px;border-color:#ff6b35;color:#ff6b35;" onclick="promoteUser('${user.id}','admin')">提升为管理员</button>`
                        : `<button class="btn btn-ghost" style="padding:3px 8px;font-size:11px;" onclick="promoteUser('${user.id}','student')">降回学生</button>`
                  }
                  ${!isSuper && !isSelf ? `<button class="btn btn-ghost" style="padding:3px 8px;font-size:11px;color:#ef4444;margin-left:4px;" onclick="deleteUserConfirm('${user.id}','${user.name.replace(/'/g,'')}')">删除</button>` : ''}
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function promoteUser(userId, newRole) {
  const roleName = newRole === 'admin' ? '管理员' : '学生';
  const u = getAllUsers().find(x => x.id === userId);
  if (!confirm(`确认将 "${u ? u.name : userId}" 的角色改为"${roleName}"？`)) return;
  const r = setUserRole(userId, newRole);
  if (!r.ok) { alert(r.reason); return; }
  toast(`已设为${roleName}`);
  renderUsers();
}

function deleteUserConfirm(userId, name) {
  if (!confirm(`⚠️ 确认删除用户 "${name}"？\n该用户未乘车的报名将被自动取消，此操作不可恢复！`)) return;
  const r = deleteUser(userId);
  if (!r.ok) { alert(r.reason); return; }
  toast('用户已删除');
  renderUsers();
  renderRegistries();
}

function getAllUsers() { return listUsers(); }

// ========== 工具 ==========
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1800);
}

function esc(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ========== 图表（纯 SVG） ==========
function renderCharts() {
  const s = getStats();
  // 饼图
  const data = [
    { label:'已缴费', value: s.paidCount,     color: '#10b981' },
    { label:'待缴费', value: s.pendingCount,  color: '#fbbf24' },
    { label:'已乘车', value: s.usedCount,     color: '#3b82f6' },
    { label:'已取消', value: s.cancelledCount,color: '#9ca3af' },
  ];
  const total = data.reduce((sum,d) => sum + d.value, 0);
  const pie = document.getElementById('chart-pie');
  if (pie) {
    if (total === 0) {
      pie.innerHTML = '<div style="text-align:center;color:#9ca3af;padding:30px 0;font-size:13px;">暂无数据</div>';
    } else {
      pie.innerHTML = `<svg viewBox="0 0 200 200" style="width:100%;max-width:200px;display:block;margin:0 auto;">${_pieSlices(data, total)}</svg>
        <div style="font-size:11px;margin-top:8px;">${data.map(d=>`<span style="display:inline-block;margin-right:8px;"><span style="display:inline-block;width:8px;height:8px;background:${d.color};border-radius:2px;margin-right:3px;"></span>${d.label} ${d.value}</span>`).join('')}</div>`;
    }
  }
  // 柱状图
  const bar = document.getElementById('chart-bar');
  if (bar) {
    const items = s.perShipment.slice(0, 5);
    const max = Math.max(...items.map(i => i.sold), 1);
    bar.innerHTML = `<svg viewBox="0 0 200 150" style="width:100%;max-width:200px;display:block;margin:0 auto;">
      ${items.map((item,i) => {
        const h = (item.sold / max) * 110;
        const x = 10 + i * 38;
        const y = 130 - h;
        return `<rect x="${x}" y="${y}" width="28" height="${h}" fill="#ff6b35" rx="3"/>
          <text x="${x+14}" y="${y-4}" font-size="10" text-anchor="middle" fill="#374151">${item.sold}</text>
          <text x="${x+14}" y="145" font-size="9" text-anchor="middle" fill="#6b7280">${item.shipment.destination.slice(0,3)}</text>`;
      }).join('')}
    </svg>`;
  }
}

function _pieSlices(data, total) {
  let acc = 0;
  const cx = 100, cy = 100, r = 70;
  return data.filter(d => d.value > 0).map(d => {
    const start = (acc / total) * Math.PI * 2 - Math.PI/2;
    acc += d.value;
    const end = (acc / total) * Math.PI * 2 - Math.PI/2;
    const x1 = cx + r * Math.cos(start), y1 = cy + r * Math.sin(start);
    const x2 = cx + r * Math.cos(end),   y2 = cy + r * Math.sin(end);
    const large = (end - start) > Math.PI ? 1 : 0;
    return `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z" fill="${d.color}" stroke="#fff" stroke-width="1"/>`;
  }).join('');
}

function renderReviewSummary() {
  const s = getReviewStats();
  const box = document.getElementById('review-summary');
  if (!box) return;
  if (s.count === 0) {
    box.innerHTML = '<span style="color:#9ca3af;font-size:13px;">暂无评价</span>';
    return;
  }
  const stars = '★'.repeat(Math.round(s.avg)) + '☆'.repeat(5 - Math.round(s.avg));
  box.innerHTML = `
    <span style="color:#fbbf24;font-size:18px;">${stars}</span>
    <span style="font-size:18px;font-weight:700;color:#1f2937;margin-left:6px;">${s.avg.toFixed(1)}</span>
    <span style="color:#9ca3af;font-size:12px;margin-left:6px;">共 ${s.count} 条评价</span>
  `;
}

// ========== 系统设置 ==========
function renderSettings() {
  const settings = getSettings();
  const desc = document.getElementById('pay-mode-desc');
  if (desc) {
    desc.textContent = settings.payMode === 'production'
      ? '⚠️ 生产模式（真实微信支付，需要后端支持）'
      : '🧪 测试模式（不产生真实扣款）';
    desc.style.color = settings.payMode === 'production' ? '#ef4444' : '#92400e';
  }
  // 校区列表
  const campusBox = document.getElementById('campus-list');
  if (campusBox) {
    campusBox.innerHTML = settings.campuses.map(c => `
      <span style="display:inline-flex;align-items:center;gap:4px;background:#f3f4f6;padding:4px 10px;border-radius:14px;font-size:12px;">
        🏫 ${esc(c)}
        ${settings.campuses.length > 1 ? `<a href="javascript:void(0)" onclick="removeCampusAction('${esc(c)}')" style="color:#ef4444;text-decoration:none;margin-left:4px;">×</a>` : ''}
      </span>
    `).join('');
  }
}

function togglePayMode() {
  const settings = getSettings();
  const next = settings.payMode === 'test' ? 'production' : 'test';
  if (next === 'production' && !confirm('⚠️ 切换到生产模式需要：\n1. 学校主体小程序\n2. 微信支付商户号\n3. 后端订单服务\n\n确定切换吗？')) return;
  setPayMode(next);
  renderSettings();
  toast('已切换到' + (next === 'production' ? '生产模式' : '测试模式'));
}

function addCampusAction() {
  const name = document.getElementById('new-campus').value.trim();
  if (!name) { toast('请输入校区名'); return; }
  addCampus(name);
  document.getElementById('new-campus').value = '';
  renderSettings();
  toast('已添加校区');
}

function removeCampusAction(name) {
  if (!confirm(`确认删除校区"${name}"？`)) return;
  removeCampus(name);
  renderSettings();
}

function exportBackup() {
  downloadBlob(getStorageJson(), `bus-backup-${new Date().toISOString().slice(0,10)}.json`, 'application/json');
  toast('备份已导出');
}

function importBackup(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    if (!confirm('⚠️ 导入备份将覆盖当前所有数据，确定继续吗？')) return;
    const r = importJson(e.target.result);
    if (!r.ok) { alert('导入失败：' + r.reason); return; }
    toast('导入成功');
    setTimeout(() => location.reload(), 800);
  };
  reader.readAsText(file);
  event.target.value = '';
}

// ========== 退票审批 ==========
function renderRefunds() {
  const list = listRefunds();
  const box = document.getElementById('refunds-admin');
  const cnt = document.getElementById('refund-count');
  if (!box) return;
  const pending = list.filter(r => r.status === 'pending').length;
  if (cnt) cnt.textContent = pending > 0 ? `（${pending} 待审批）` : '';
  if (list.length === 0) {
    box.innerHTML = '<div class="empty"><div class="ico">↩️</div>暂无退票申请</div>';
    return;
  }
  const statusMap = { pending:{text:'待审批',cls:'badge-pending'}, approved:{text:'已通过',cls:'badge-paid'}, rejected:{text:'已拒绝',cls:'badge-cancelled'} };
  box.innerHTML = `<div style="overflow-x:auto;"><table><thead><tr><th>申请人</th><th>班次</th><th>金额</th><th>原因</th><th>状态</th><th>操作</th></tr></thead><tbody>
    ${list.map(f => {
      const reg = getAllRegistries().find(r => r.id === f.registryId);
      const ship = reg ? getShipment(reg.shipmentId) : null;
      const st = statusMap[f.status];
      return `<tr>
        <td>${esc(f.studentName)}<div style="font-size:11px;color:#9ca3af;">${new Date(f.createdAt).toLocaleDateString()}</div></td>
        <td style="font-size:12px;">${ship ? esc(ship.departTime + ' → ' + ship.destination) : '—'}</td>
        <td>¥${f.amount.toFixed(2)}</td>
        <td style="font-size:12px;max-width:150px;">${esc(f.reason)}</td>
        <td><span class="badge ${st.cls}">${st.text}</span></td>
        <td>
          ${f.status === 'pending' ? `
            <button class="btn btn-ghost" style="padding:3px 8px;font-size:11px;color:#10b981;" onclick="approveRefund('${f.id}',true)">通过</button>
            <button class="btn btn-ghost" style="padding:3px 8px;font-size:11px;color:#ef4444;" onclick="approveRefund('${f.id}',false)">拒绝</button>
          ` : '<span style="color:#9ca3af;font-size:11px;">-</span>'}
        </td>
      </tr>`;
    }).join('')}
  </tbody></table></div>`;
}

function approveRefund(refundId, approve) {
  const note = approve ? '' : prompt('请输入拒绝原因（可选）：') || '';
  const r = resolveRefund(refundId, approve, note);
  if (!r.ok) { alert(r.reason); return; }
  toast(approve ? '已通过退票' : '已拒绝');
  renderRefunds();
  renderRegistries();
  renderStats();
}

// ========== 意见反馈 ==========
function renderFeedback() {
  const list = listFeedback();
  const box = document.getElementById('feedback-admin');
  const cnt = document.getElementById('feedback-count');
  if (!box) return;
  const pending = list.filter(f => f.status === 'pending').length;
  if (cnt) cnt.textContent = pending > 0 ? `（${pending} 待回复）` : '';
  if (list.length === 0) {
    box.innerHTML = '<div class="empty"><div class="ico">💬</div>暂无反馈</div>';
    return;
  }
  const catMap = { service:'服务态度', vehicle:'车辆状况', schedule:'班次时间', app:'系统功能', other:'其他' };
  box.innerHTML = list.map(f => `
    <div style="border:1px solid #f3f4f6;border-radius:8px;padding:12px;margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
        <span style="font-size:11px;padding:2px 8px;background:#f0f9ff;color:#0369a1;border-radius:4px;">${catMap[f.category] || '其他'}</span>
        <span style="font-size:11px;color:#9ca3af;">${new Date(f.createdAt).toLocaleString()}</span>
      </div>
      <div style="font-size:13px;color:#1f2937;margin-bottom:4px;">${esc(f.content)}</div>
      <div style="font-size:11px;color:#9ca3af;">来自 ${esc(f.studentName)} ${f.contact ? ' · ' + esc(f.contact) : ''}</div>
      ${f.reply ? `
        <div style="margin-top:8px;background:#f0f9ff;border-left:3px solid #0369a1;padding:8px 10px;border-radius:4px;font-size:12px;">
          <div style="color:#0369a1;font-weight:600;margin-bottom:2px;">💬 已回复</div>
          <div>${esc(f.reply)}</div>
        </div>
      ` : `
        <button class="btn btn-primary" style="margin-top:8px;padding:5px 12px;font-size:12px;" onclick="replyFb('${f.id}')">回复</button>
      `}
    </div>
  `).join('');
}

function replyFb(id) {
  const reply = prompt('请输入回复内容：');
  if (!reply) return;
  replyFeedback(id, reply);
  toast('已回复');
  renderFeedback();
}

// ========== 失物招领 ==========
function renderLostFound() {
  const list = listLostFound();
  const box = document.getElementById('lostfound-admin');
  if (!box) return;
  if (list.length === 0) {
    box.innerHTML = '<div class="empty"><div class="ico">🔍</div>暂无失物招领</div>';
    return;
  }
  box.innerHTML = list.map(l => `
    <div style="border:1px solid #f3f4f6;border-left:3px solid ${l.kind === 'lost' ? '#ff6b35' : '#10b981'};border-radius:8px;padding:10px;margin-bottom:8px;${l.status === 'resolved' ? 'opacity:.6;' : ''}">
      <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
        <span style="font-weight:600;">${l.kind === 'lost' ? '😢' : '🎁'} ${esc(l.title)}</span>
        <span class="badge ${l.status === 'open' ? 'badge-pending' : 'badge-paid'}">${l.status === 'open' ? '寻找中' : '已解决'}</span>
      </div>
      ${l.description ? `<div style="font-size:12px;color:#6b7280;">${esc(l.description)}</div>` : ''}
      <div style="font-size:11px;color:#9ca3af;margin-top:4px;">
        📍 ${esc(l.location) || '—'} · 👤 ${esc(l.studentName)} · 📞 ${esc(l.contactPhone)}
      </div>
      <div style="margin-top:6px;">
        ${l.status === 'open' ? `<button class="btn btn-ghost" style="padding:3px 8px;font-size:11px;color:#10b981;" onclick="markResolved('${l.id}')">标记已解决</button>` : ''}
        <button class="btn btn-ghost" style="padding:3px 8px;font-size:11px;color:#ef4444;" onclick="deleteLf('${l.id}')">删除</button>
      </div>
    </div>
  `).join('');
}

function markResolved(id) {
  resolveLostFound(id);
  toast('已标记解决');
  renderLostFound();
}

function deleteLf(id) {
  if (!confirm('确认删除？')) return;
  deleteLostFound(id);
  renderLostFound();
}

// ========== 评价列表 ==========
function renderReviews() {
  const list = listReviews();
  const box = document.getElementById('reviews-admin');
  if (!box) return;
  if (list.length === 0) {
    box.innerHTML = '<div class="empty"><div class="ico">⭐</div>暂无评价</div>';
    return;
  }
  box.innerHTML = list.map(v => {
    const ship = getShipment(v.shipmentId);
    const stars = '★'.repeat(v.rating) + '☆'.repeat(5 - v.rating);
    return `
      <div style="border:1px solid #f3f4f6;border-radius:8px;padding:10px;margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
          <span style="font-weight:600;">${esc(v.studentName)}</span>
          <span style="color:#fbbf24;font-size:14px;">${stars}</span>
        </div>
        <div style="font-size:11px;color:#9ca3af;margin-bottom:4px;">
          ${ship ? esc(ship.departTime + ' → ' + ship.destination) : ''} · ${new Date(v.createdAt).toLocaleDateString()}
        </div>
        ${v.tags && v.tags.length ? `
          <div style="margin:4px 0;">
            ${v.tags.map(t => `<span style="display:inline-block;background:#f3f4f6;padding:2px 8px;border-radius:8px;font-size:11px;color:#6b7280;margin-right:4px;">${esc(t)}</span>`).join('')}
          </div>
        ` : ''}
        ${v.comment ? `<div style="font-size:13px;color:#374151;margin-top:4px;">"${esc(v.comment)}"</div>` : ''}
      </div>
    `;
  }).join('');
}

// 暴露给 HTML 的全局函数
window.openShipmentForm    = openShipmentForm;
window.closeModal          = closeModal;
window.saveShipment        = saveShipment;
window.toggleShipment      = toggleShipment;
window.deleteShipmentConfirm = deleteShipmentConfirm;
window.copyDispatch        = copyDispatch;
window.openStatusModal     = openStatusModal;
window.closeStatusModal    = closeStatusModal;
window.applyStatus         = applyStatus;
window.exportCsv           = exportCsv;
window.exportPassengers    = exportPassengers;
window.exportJson          = exportJson;
window.resetAllData        = resetAllData;
window.promoteUser         = promoteUser;
window.deleteUserConfirm   = deleteUserConfirm;
window.togglePayMode       = togglePayMode;
window.addCampusAction     = addCampusAction;
window.removeCampusAction  = removeCampusAction;
window.exportBackup        = exportBackup;
window.importBackup        = importBackup;
window.approveRefund       = approveRefund;
window.replyFb             = replyFb;
window.markResolved        = markResolved;
window.deleteLf            = deleteLf;
