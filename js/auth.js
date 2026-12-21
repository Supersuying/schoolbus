/**
 * 权限守卫 + 动态导航渲染
 *
 * 三层权限控制（经验总结）:
 *   入口层 —— renderTabbar() 只渲染当前角色该看到的 tab
 *   路由层 —— guardPage() 未登录/错角色时静默跳走
 *   业务层 —— storage.js 里的 createRegistry / verifyTicket 等函数内部校验
 */
import { getCurrentUser, logout } from './storage.js';

// ===================== 顶部用户栏 =====================
export function attachUserBar(containerSelector) {
  const u = getCurrentUser();
  if (!u) return null;
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:10px 16px;background:#fff;border-bottom:1px solid #eee;font-size:13px;position:sticky;top:70px;z-index:99;';
  bar.innerHTML = `
    <div>
      👋 你好，<b>${u.name}</b>
      ${u.role === 'student'    ? `<span style="color:#9ca3af;">（学号 ${u.studentId}）</span>` : ''}
      ${u.role === 'admin'      ? `<span style="color:#ff6b35;">管理员</span>` : ''}
      ${u.role === 'superadmin' ? `<span style="color:#dc2626;font-weight:700;">👑 总管理员</span>` : ''}
    </div>
    <a href="#" style="color:#ef4444;text-decoration:none;font-size:13px;" id="logout-btn">退出登录</a>
  `;
  const container = document.querySelector(containerSelector) || document.body;
  container.prepend(bar);
  document.getElementById('logout-btn').onclick = (e) => {
    e.preventDefault();
    if (confirm('确定退出登录吗？')) {
      logout();
      location.href = 'login.html';
    }
  };
  return bar;
}

// ===================== 导航栏（完全按角色渲染） =====================
/**
 * @param {'index'|'admin'|'driver'|'self-checkin'} currentPage  当前页面 key
 *
 * 角色可见的 tab：
 *   student:    购票 | 我的票据
 *   admin:      管理后台 | 扫码核验
 *   公共:       自助机 / 司机（任何人都能进）
 */
const TAB_MAP = {
  student: [
    { key: 'index',      href: 'index.html',    ico: '🎫', label: '购票' },
    { key: 'my-tickets', href: 'my-tickets.html', ico: '🎟️', label: '我的票据' },
    { key: 'carpool',    href: 'carpool.html',    ico: '🚗', label: '拼车' },
    { key: 'lost-found', href: 'lost-found.html', ico: '🔍', label: '失物' },
    { key: 'feedback',   href: 'feedback.html',   ico: '💬', label: '反馈' },
  ],
  admin: [
    { key: 'admin',          href: 'admin.html',          ico: '⚙️', label: '管理后台' },
    { key: 'admin-scan',     href: 'admin-scan.html',     ico: '📷', label: '扫码核验' },
  ],
  superadmin: [
    { key: 'admin',          href: 'admin.html',          ico: '⚙️', label: '管理后台' },
    { key: 'admin-scan',     href: 'admin-scan.html',     ico: '📷', label: '扫码核验' },
    { key: 'users',          href: 'admin.html#users',    ico: '👥', label: '用户管理' },
  ],
  public: [
    { key: 'self-checkin',   href: 'self-checkin.html',   ico: '🚌', label: '自助乘车' },
  ],
};

export function renderTabbar(currentPage) {
  const u = getCurrentUser();
  const role = u ? u.role : null;

  // 根据角色取 tab 列表
  let tabs = [];
  if (role === 'student')         tabs = TAB_MAP.student;
  else if (role === 'admin')      tabs = TAB_MAP.admin;
  else if (role === 'superadmin') tabs = TAB_MAP.superadmin;
  else tabs = TAB_MAP.public;  // 未登录 / device 角色 → 自助机入口

  const box = document.getElementById('dyn-tabbar');
  if (!box) return;

  box.innerHTML = tabs.map(t =>
    `<a class="tab ${t.key === currentPage ? 'active' : ''}" href="${t.href}">
      <span class="ico">${t.ico}</span>${t.label}
    </a>`
  ).join('');
}

// ===================== 权限守卫（静默跳转） =====================
export function guardPage(requiredRole) {
  const okMap = {
    'student':    ['student'],
    'admin':      ['admin', 'superadmin'],
    'superadmin': ['superadmin'],
    'device':     ['admin', 'superadmin', 'device'],
    'driver':     ['student', 'admin', 'superadmin', 'device', null],
    'public':     ['student', 'admin', 'superadmin', 'device', null],
  };

  const u = getCurrentUser();
  const allowed = okMap[requiredRole] || [];
  if (!allowed.includes(u && u.role)) {
    if (!u) {
      location.href = 'login.html';
      return false;
    }
    // 已登录但角色不对 → 静默跳回自己首页（不弹窗）
    let target = 'index.html';
    if (u.role === 'admin' || u.role === 'superadmin') target = 'admin.html';
    else if (u.role === 'device') target = 'self-checkin.html';
    location.replace(target);
    return false;
  }
  return true;
}
