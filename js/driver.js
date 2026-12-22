/**
 * 司机端扫码核验
 *   - 使用浏览器原生 BarcodeDetector (Chrome/Edge 支持)
 *   - 扫不到 → 手动输入票据号
 *   - 核验通过 → 显示大绿色勾 + 确认核销
 */

import {
  seedDefaultData,
  verifyTicket,
  setRegistryStatus,
  getAllRegistries,
  getShipment,
} from './storage.js?v=12';

let stream = null;
let scanning = false;
let detector = null;

document.addEventListener('DOMContentLoaded', () => {
  seedDefaultData();

  document.getElementById('btn-start').onclick  = startScan;
  document.getElementById('btn-stop').onclick   = stopScan;
  document.getElementById('btn-manual').onclick  = () => tryVerify(document.getElementById('manual-id').value.trim().toUpperCase());
  document.getElementById('manual-id').addEventListener('keydown', e => {
    if (e.key === 'Enter') tryVerify(e.target.value.trim().toUpperCase());
  });
  document.getElementById('btn-confirm').onclick = confirmUse;
  document.getElementById('btn-again').onclick  = resetResult;

  refreshTodayStats();

  // 检测 BarcodeDetector 支持
  if ('BarcodeDetector' in window) {
    detector = new BarcodeDetector({ formats: ['qr_code'] });
  } else {
    toast('当前浏览器不支持自动扫码，请用"手动输入票据号"');
  }
});

// ========== 摄像头扫码 ==========
async function startScan() {
  if (!detector) { toast('浏览器不支持扫码，请手动输入票据号'); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    const video = document.getElementById('camera');
    video.srcObject = stream;
    await video.play();
    scanning = true;
    document.getElementById('btn-start').disabled = true;
    document.getElementById('btn-stop').disabled  = false;
    loopDetect();
  } catch (err) {
    toast('无法开启摄像头：' + err.message);
  }
}

function stopScan() {
  scanning = false;
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  document.getElementById('btn-start').disabled = false;
  document.getElementById('btn-stop').disabled  = true;
}

async function loopDetect() {
  const video = document.getElementById('camera');
  while (scanning && video.readyState === 4) {
    try {
      const codes = await detector.detect(video);
      if (codes && codes.length > 0) {
        const raw = codes[0].rawValue || codes[0].raw;
        if (raw && raw.startsWith('T')) {
          stopScan();
          tryVerify(raw.toUpperCase());
          break;
        }
      }
    } catch (e) { /* ignore transient errors */ }
    await new Promise(r => setTimeout(r, 250));
  }
}

// ========== 核验 ==========
let lastResult = null;

function tryVerify(ticketId) {
  if (!ticketId) { toast('请输入票据号'); return; }
  const result = verifyTicket(ticketId);
  lastResult = result;
  showResult(result);
}

function showResult(result) {
  const box = document.getElementById('result-box');
  const reasonEl = document.getElementById('result-reason');
  const detailEl = document.getElementById('result-detail');
  const confirmBtn = document.getElementById('btn-confirm');

  const section = document.getElementById('result-section');
  section.style.display = 'block';
  section.scrollIntoView({ behavior: 'smooth', block: 'center' });

  if (result.ok) {
    // 通过
    box.className = 'scan-result ok';
    box.querySelector('.icon').textContent = '✅';
    box.querySelector('h2').textContent = '核验通过，可以上车';
    reasonEl.textContent = '该学生已完成缴费，票据有效';
    const r = result.registry, s = result.shipment;
    detailEl.innerHTML = `
      <div><b>姓名：</b>${r.studentName}</div>
      <div><b>班次：</b>${s.name}</div>
      <div><b>车号：</b>${r.busNo ? `第 ${r.busNo} 辆车 · ${r.seatNo} 号座` : '—'}</div>
      <div><b>发车：</b>${s.departTime}</div>
      <div><b>票价：</b>¥${r.amount.toFixed(2)} <span class="badge badge-paid">已缴费</span></div>
      <div><b>票据号：</b>${r.id}</div>
    `;
    confirmBtn.style.display = 'block';
  } else {
    // 拒绝
    box.className = 'scan-result fail';
    box.querySelector('.icon').textContent = '❌';
    box.querySelector('h2').textContent = '核验失败，拒绝上车';
    reasonEl.textContent = result.reason || '票据无效';
    detailEl.innerHTML = '';
    confirmBtn.style.display = 'none';
  }
}

function confirmUse() {
  if (!lastResult || !lastResult.ok) return;
  setRegistryStatus(lastResult.registry.id, 'used');
  toast('已核销');
  resetResult();
  refreshTodayStats();
}

function resetResult() {
  document.getElementById('result-section').style.display = 'none';
  document.getElementById('manual-id').value = '';
  lastResult = null;
}

// ========== 今日统计 ==========
function refreshTodayStats() {
  const today = new Date().toISOString().slice(0, 10);
  const all = getAllRegistries();
  const usedCount = all.filter(r => r.status === 'used'
    && r.usedAt && new Date(r.usedAt).toISOString().slice(0, 10) === today).length;
  const paidCount = all.filter(r => r.status === 'paid').length;
  document.getElementById('stat-used').textContent = usedCount;
  document.getElementById('stat-paid').textContent = paidCount;
}

// ========== 工具 ==========
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1800);
}
