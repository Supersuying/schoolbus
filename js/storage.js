/**
 * 本地存储层 v4 —— 班次制 + 用户登录/注册体系 + 三级角色
 *
 * 数据模型:
 *   USER      (用户)     { id, login, password, role, name, studentId?, phone?, grade?, createdAt? }
 *   SHIPMENT  (班次)     { id, name, destination, departTime, price, capacity, status }
 *   REGISTRY  (报名)     { id, userId, studentId, studentName, phone, grade, shipmentId, amount, status, ... }
 *
 * role:      student / admin / superadmin
 *            - student     学生（注册后默认）
 *            - admin       普通管理员（总管理员提升的工作人员）
 *            - superadmin  总管理员（系统唯一，可管理所有用户角色）
 *
 * status:    shipment: open / closed / departed
 *            registry: pending / paid / cancelled / used
 *
 * 会话存储:   sessionStorage (关闭浏览器自动退出)
 */

const STORE_KEY = 'school_bus_v3';
const SESSION_KEY = 'school_bus_session';

// ===================== 基础读写 =====================
function _read() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) {
      const init = { users: [], shipments: [], registries: [], refunds: [], reviews: [], messages: [], carpools: [], lostFound: [], feedback: [], settings: { payMode: 'test', campuses: ['主校区'] } };
      localStorage.setItem(STORE_KEY, JSON.stringify(init));
      return init;
    }
    const obj = JSON.parse(raw);
    if (!obj.users)      obj.users = [];
    if (!obj.shipments)  obj.shipments = [];
    if (!obj.registries) obj.registries = [];
    if (!obj.refunds)    obj.refunds = [];
    if (!obj.reviews)    obj.reviews = [];
    if (!obj.messages)   obj.messages = [];
    if (!obj.carpools)   obj.carpools = [];
    if (!obj.lostFound)  obj.lostFound = [];
    if (!obj.feedback)   obj.feedback = [];
    if (!obj.settings)   obj.settings = { payMode: 'test', campuses: ['主校区'] };
    if (!obj.settings.campuses) obj.settings.campuses = ['主校区'];
    return obj;
  } catch (e) {
    console.error('storage read error', e);
    return { users: [], shipments: [], registries: [], refunds: [], reviews: [], messages: [], carpools: [], lostFound: [], feedback: [], settings: { payMode: 'test', campuses: ['主校区'] } };
  }
}

function _write(data) {
  localStorage.setItem(STORE_KEY, JSON.stringify(data));
}

// ===================== 初始化默认数据 =====================
// 默认账号（账号统一 11 位数字，密码 8~16 位）
const SEED_VERSION = 2;
const OLD_DEFAULT_LOGINS = ['superadmin', 'admin', '2024001', '2024002', '2024003'];
const DEFAULT_USERS = [
  { id: 'U0001', login: '10000000001', password: 'SuperAdmin2026', role: 'superadmin', name: '总管理员',   studentId: '',            phone: '13800000001' },
  { id: 'U0002', login: '10000000002', password: 'BusAdmin2026',   role: 'admin',      name: '班车管理员', studentId: '',            phone: '13800000002' },
  { id: 'U0003', login: '20240001001', password: 'Student2026',    role: 'student',    name: '张小明',     studentId: '20240001001', phone: '13800001001' },
  { id: 'U0004', login: '20240001002', password: 'Student2026',    role: 'student',    name: '李小红',     studentId: '20240001002', phone: '13800001002' },
  { id: 'U0005', login: '20240001003', password: 'Student2026',    role: 'student',    name: '王小强',     studentId: '20240001003', phone: '13800001003' },
];

export function seedDefaultData() {
  const data = _read();
  let changed = false;

  // 默认账号初始化 / 老数据升级到 11 位账号体系
  const seedVer = (data.meta && data.meta.seedVersion) || 0;
  if (data.users.length === 0) {
    data.users = DEFAULT_USERS.map(u => ({ ...u, grade: '', createdAt: Date.now() }));
    data.meta = { seedVersion: SEED_VERSION };
    changed = true;
  } else if (seedVer !== SEED_VERSION) {
    // 移除旧默认账号，保留用户自行注册的账号
    data.users = data.users.filter(u => !OLD_DEFAULT_LOGINS.includes(u.login));
    // 补齐新默认账号（已存在同号则跳过）
    DEFAULT_USERS.forEach(seed => {
      if (!data.users.find(u => u.login === seed.login)) {
        data.users.push({ ...seed, grade: '', createdAt: Date.now() });
      }
    });
    data.meta = { seedVersion: SEED_VERSION };
    changed = true;
  }

  // 默认班次
  if (data.shipments.length === 0) {
    const baseDate = _tomorrowStr();
    data.shipments = [
      { id: 'S001', name: '学校→乳山站',    destination: '乳山站',    departTime: `${baseDate} 07:30`, price: 5, busSeats: 45, maxBuses: 10, capacity: 45, status: 'open' },
      { id: 'S002', name: '学校→乳山南站',  destination: '乳山南站',  departTime: `${baseDate} 08:00`, price: 5, busSeats: 45, maxBuses: 10, capacity: 45, status: 'open' },
      { id: 'S003', name: '学校→乳山站',    destination: '乳山站',    departTime: `${baseDate} 13:30`, price: 5, busSeats: 45, maxBuses: 10, capacity: 45, status: 'open' },
      { id: 'S004', name: '学校→乳山南站',  destination: '乳山南站',  departTime: `${baseDate} 14:00`, price: 5, busSeats: 45, maxBuses: 10, capacity: 45, status: 'open' },
    ];
    changed = true;
  }

  // 历史票据补齐车号 / 座位号（多车派车用）
  data.shipments.forEach(s => {
    const seats = getShipmentBusSeats(s);
    const usedSeq = new Set(
      data.registries.filter(r => r.shipmentId === s.id && r.seatSeq).map(r => r.seatSeq)
    );
    const need = data.registries
      .filter(r => r.shipmentId === s.id && (r.status === 'paid' || r.status === 'used') && !r.seatSeq)
      .sort((a, b) => (a.paidAt || a.createdAt || 0) - (b.paidAt || b.createdAt || 0));
    need.forEach(r => {
      let seq = 1;
      while (usedSeq.has(seq)) seq++;
      usedSeq.add(seq);
      r.seatSeq = seq;
      r.busNo   = Math.ceil(seq / seats);
      r.seatNo  = ((seq - 1) % seats) + 1;
      changed = true;
    });
  });

  if (changed) _write(data);
}

function _tomorrowStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

// ===================== 认证 =====================
export function login(loginId, password) {
  seedDefaultData();
  const data = _read();
  const u = data.users.find(x => x.login === String(loginId).trim() && x.password === String(password));
  if (!u) return { ok: false, reason: '账号或密码错误' };
  // 登录成功 → 写 session
  const session = { id: u.id, login: u.login, role: u.role, name: u.name, studentId: u.studentId, ts: Date.now() };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return { ok: true, user: session };
}

export function logout() {
  sessionStorage.removeItem(SESSION_KEY);
}

export function getCurrentUser() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function requireRole(requiredRole) {
  const u = getCurrentUser();
  if (!u) return { ok: false, redirect: 'login.html' };
  // student 进学生端，admin / superadmin 进管理端，superadmin 额外能进用户管理
  const allowMap = {
    student:    ['student'],
    admin:      ['admin', 'superadmin'],
    superadmin: ['superadmin'],
  };
  const allowed = allowMap[requiredRole] || [];
  if (!allowed.includes(u.role)) {
    // 跳转到自己角色的首页
    const redirect = (u.role === 'admin' || u.role === 'superadmin') ? 'admin.html' : 'index.html';
    return { ok: false, redirect };
  }
  return { ok: true, user: u };
}

// ===================== 用户注册 =====================
/**
 * 注册新用户（默认角色为 student）
 * @param {Object} payload { login, password, name, phone }
 * @returns { ok: true, user } 或 { ok: false, reason }
 */
export function registerUser(payload) {
  seedDefaultData();
  const data = _read();

  const login = String(payload.login || '').trim();
  const pwd   = String(payload.password || '');
  const name  = String(payload.name || '').trim();
  const phone = String(payload.phone || '').trim();
  const sid   = login;  // 账号即学号

  // 校验
  if (!login || !pwd || !name) return { ok: false, reason: '账号、密码、姓名不能为空' };
  if (!/^\d{11}$/.test(login)) return { ok: false, reason: '账号必须为 11 位数字' };
  if (pwd.length < 8 || pwd.length > 16) return { ok: false, reason: '密码需为 8~16 位' };
  if (!/^\d{11}$/.test(phone)) return { ok: false, reason: '请填写 11 位手机号（用于找回密码）' };

  // 唯一性
  if (data.users.find(u => u.login === login))       return { ok: false, reason: '该账号已被注册' };
  if (data.users.find(u => u.studentId && u.studentId === sid)) return { ok: false, reason: '该学号已被注册' };

  const newId = 'U' + (data.users.length + 1).toString().padStart(4, '0');
  const newUser = {
    id: newId, login, password: pwd, role: 'student',
    name, studentId: sid, phone, grade: '', createdAt: Date.now(),
  };
  data.users.push(newUser);
  _write(data);
  return { ok: true, user: { id: newId, login, role: 'student', name, studentId: sid } };
}

// ===================== 找回密码 =====================
/**
 * 通过"账号 + 姓名 + 手机号"核验身份后重置密码
 * @param {Object} payload { login, name, phone, newPassword }
 */
export function resetPassword(payload) {
  seedDefaultData();
  const data = _read();

  const login = String(payload.login || '').trim();
  const name  = String(payload.name || '').trim();
  const phone = String(payload.phone || '').trim();
  const pwd   = String(payload.newPassword || '');

  if (!/^\d{11}$/.test(login)) return { ok: false, reason: '账号必须为 11 位数字' };
  if (!name)   return { ok: false, reason: '请填写姓名' };
  if (!/^\d{11}$/.test(phone)) return { ok: false, reason: '请填写 11 位手机号' };
  if (pwd.length < 8 || pwd.length > 16) return { ok: false, reason: '新密码需为 8~16 位' };

  const u = data.users.find(x => x.login === login);
  if (!u) return { ok: false, reason: '账号不存在' };
  if (u.name !== name || (u.phone || '') !== phone) {
    return { ok: false, reason: '姓名或手机号与注册信息不匹配' };
  }
  if (u.password === pwd) return { ok: false, reason: '新密码不能与旧密码相同' };

  u.password = pwd;
  _write(data);
  return { ok: true };
}

// ===================== 用户管理（仅总管理员） =====================
export function listUsers() {
  return _read().users.slice().sort((a,b) => {
    // 总管理员置顶，然后 admin，然后学生
    const rank = { superadmin: 0, admin: 1, student: 2 };
    return (rank[a.role] ?? 9) - (rank[b.role] ?? 9);
  });
}

export function getUser(userId) {
  return _read().users.find(u => u.id === userId);
}

/**
 * 校验代买的实际乘车人是否为本平台已注册用户
 * 需要 学号 + 姓名 + 手机号 与注册信息完全一致
 */
export function verifyPassenger(payload) {
  const sid   = String(payload.studentId || '').replace(/\s/g, '');
  const name  = String(payload.name || '').trim();
  const phone = String(payload.phone || '').replace(/\s/g, '');

  if (!sid || !name || !phone) {
    return { ok: false, reason: '请完整填写实际乘车人的学号、姓名和手机号' };
  }

  const users = _read().users;
  const u = users.find(x => x.studentId === sid || x.login === sid);
  if (!u) {
    return { ok: false, reason: '该学号尚未注册，请让对方先注册账号后再代买' };
  }
  if (u.role !== 'student') {
    return { ok: false, reason: '该学号不是学生账号，无法作为乘车人' };
  }
  if (String(u.name || '').trim() !== name) {
    return { ok: false, reason: '姓名与该学号的注册信息不一致' };
  }
  const regPhone = String(u.phone || '').replace(/\s/g, '');
  if (!regPhone) {
    return { ok: false, reason: '该乘车人未登记手机号，请联系管理员补充' };
  }
  if (regPhone !== phone) {
    return { ok: false, reason: '手机号与该学号的注册信息不一致' };
  }
  const current = getCurrentUser();
  if (current && u.id === current.id) {
    return { ok: false, reason: '不能给自己代买，请直接购票' };
  }
  return { ok: true, user: { id: u.id, login: u.login, name: u.name, studentId: u.studentId, phone: regPhone } };
}

/**
 * 修改用户角色（仅 superadmin 可调用）
 * @param {string} userId
 * @param {'student'|'admin'} newRole 不允许把别人改成 superadmin
 */
export function setUserRole(userId, newRole) {
  const current = getCurrentUser();
  if (!current || current.role !== 'superadmin') {
    return { ok: false, reason: '只有总管理员才能修改用户角色' };
  }
  if (!['student', 'admin'].includes(newRole)) {
    return { ok: false, reason: '只能设置 student 或 admin' };
  }
  const data = _read();
  const target = data.users.find(u => u.id === userId);
  if (!target) return { ok: false, reason: '用户不存在' };
  if (target.role === 'superadmin') return { ok: false, reason: '不能修改总管理员的角色' };
  if (target.id === current.id)     return { ok: false, reason: '不能修改自己的角色' };

  target.role = newRole;
  _write(data);
  return { ok: true, user: target };
}

/**
 * 删除用户（仅 superadmin）
 */
export function deleteUser(userId) {
  const current = getCurrentUser();
  if (!current || current.role !== 'superadmin') return { ok: false, reason: '只有总管理员才能删除用户' };
  const data = _read();
  const target = data.users.find(u => u.id === userId);
  if (!target) return { ok: false, reason: '用户不存在' };
  if (target.role === 'superadmin') return { ok: false, reason: '不能删除总管理员' };
  if (target.id === current.id)     return { ok: false, reason: '不能删除自己' };

  data.users = data.users.filter(u => u.id !== userId);
  // 该用户的报名记录标记为 cancelled（避免脏数据）
  data.registries.forEach(r => {
    if (r.userId === userId && (r.status === 'pending' || r.status === 'paid')) {
      r.status = 'cancelled';
    }
  });
  _write(data);
  return { ok: true };
}

// ===================== 班次 CRUD =====================
// —— 多车派送模型 ——
// 一个班次 = 一个发车时刻，可派 1~N 辆车（默认每车 45 座）
//   每车座位数  busSeats
//   最多派车数  maxBuses   ← 售票上限 = busSeats × maxBuses
//   实际需派车  ceil(已缴费人数 / busSeats)，人数涨上去自动加车，无需管理员操作

export const DEFAULT_BUS_SEATS = 45;
export const DEFAULT_MAX_BUSES = 10;

/** 每车座位数（兼容旧数据：旧字段 capacity 即单车座位数） */
export function getShipmentBusSeats(s) {
  if (!s) return DEFAULT_BUS_SEATS;
  return Number(s.busSeats) || Number(s.capacity) || DEFAULT_BUS_SEATS;
}

/** 最多可派几辆车 */
export function getShipmentMaxBuses(s) {
  if (!s) return DEFAULT_MAX_BUSES;
  return Number(s.maxBuses) || DEFAULT_MAX_BUSES;
}

/** 售票上限（= 每车座位 × 最多派车数） */
export function getShipmentCapacity(s) {
  return getShipmentBusSeats(s) * getShipmentMaxBuses(s);
}

/** 当前需要派几辆车（至少 1 辆） */
export function getShipmentBuses(s, paidCount) {
  const seats = getShipmentBusSeats(s);
  const n = paidCount === undefined ? getShipmentSold(s.id) : paidCount;
  return Math.max(1, Math.ceil(n / seats));
}

export function listShipments(filter = {}) {
  const data = _read();
  let list = data.shipments.slice();
  if (filter.status)        list = list.filter(s => s.status === filter.status);
  if (filter.destination)   list = list.filter(s => s.destination.includes(filter.destination));
  if (filter.available) {
    list = list.filter(s => s.status === 'open' && getShipmentSold(s.id) < getShipmentCapacity(s));
  }
  list.sort((a, b) => a.departTime.localeCompare(b.departTime));
  return list;
}

export function getShipment(id) {
  return _read().shipments.find(s => s.id === id);
}

export function getShipmentSold(shipmentId) {
  return _read().registries.filter(
    r => r.shipmentId === shipmentId && (r.status === 'paid' || r.status === 'used')
  ).length;
}

export function addShipment(payload) {
  const data = _read();
  const id = 'S' + (data.shipments.length + 1).toString().padStart(3, '0');
  const busSeats = Number(payload.busSeats) || Number(payload.capacity) || DEFAULT_BUS_SEATS;
  const maxBuses = Number(payload.maxBuses) || DEFAULT_MAX_BUSES;
  const s = {
    id,
    name: payload.name || `学校→${payload.destination}`,
    destination: payload.destination,
    departTime: payload.departTime,
    price: Number(payload.price) || 5,
    busSeats,
    maxBuses,
    capacity: busSeats,
    campus: payload.campus || data.settings.campuses[0] || '主校区',
    status: 'open',
  };
  data.shipments.push(s);
  _write(data);
  return s;
}

export function updateShipment(id, patch) {
  const data = _read();
  const s = data.shipments.find(x => x.id === id);
  if (!s) return null;
  Object.assign(s, patch);
  _write(data);
  return s;
}

export function deleteShipment(id) {
  const data = _read();
  data.shipments = data.shipments.filter(s => s.id !== id);
  data.registries.forEach(r => {
    if (r.shipmentId === id && r.status !== 'used') r.status = 'cancelled';
  });
  _write(data);
}

export function setShipmentStatus(id, status) {
  return updateShipment(id, { status });
}

// ===================== 报名 CRUD =====================
export function createRegistry(payload) {
  const data = _read();
  const shipment = data.shipments.find(s => s.id === payload.shipmentId);
  if (!shipment) throw new Error('班次不存在');
  if (shipment.status !== 'open') throw new Error('班次未开放');

  const sold = getShipmentSold(shipment.id);
  const maxSeats = getShipmentCapacity(shipment);
  if (sold >= maxSeats) {
    throw new Error(`该班次已达派车上限（${getShipmentMaxBuses(shipment)} 辆车 × ${getShipmentBusSeats(shipment)} 座），请联系管理员增加车辆`);
  }

  const id = 'T' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();

  // 如果用户已登录，自动关联 userId + 学号
  const currentUser = getCurrentUser();
  const userId   = payload.userId   || (currentUser && currentUser.id) || '';
  const studentId = payload.studentId || (currentUser && currentUser.studentId) || '';
  const studentName = payload.studentName || (currentUser && currentUser.name) || '';

  const reg = {
    id,
    userId,
    studentId: studentId.trim(),
    studentName: studentName.trim(),
    phone:       (payload.phone || '').trim(),
    grade:       (payload.grade || '').trim(),
    shipmentId:  shipment.id,
    amount:      shipment.price,
    status:      'pending',
    isProxy:     !!payload.isProxy,                 // 是否家长代买
    proxyName:   (payload.proxyName || '').trim(),  // 实际乘车人姓名
    proxySid:    (payload.proxySid || '').trim(),   // 实际乘车人学号
    proxyPhone:  (payload.proxyPhone || '').trim(), // 实际乘车人手机
    createdAt:   Date.now(),
    paidAt:      null,
    usedAt:      null,
    refundedAt:  null,
  };
  data.registries.push(reg);
  _write(data);

  // 给学生本人发购票成功消息
  if (userId) {
    pushMessage(userId, {
      type: 'order',
      title: '购票成功',
      body: `您已购买 ${shipment.departTime} 学校→${shipment.destination} 的车票，票号 ${id}。请尽快完成支付。`,
      link: 'my-tickets.html',
    });
  }
  return reg;
}

export function getRegistry(id) {
  return _read().registries.find(r => r.id === id);
}

export function getAllRegistries() {
  return _read().registries.slice();
}

export function getMyRegistries(userId) {
  return getAllRegistries().filter(r => r.userId === userId).sort((a,b) => b.createdAt - a.createdAt);
}

export function getRegistriesByShipment(shipmentId) {
  return getAllRegistries().filter(r => r.shipmentId === shipmentId);
}

export function setRegistryStatus(id, status) {
  const data = _read();
  const r = data.registries.find(x => x.id === id);
  if (!r) return null;
  r.status = status;
  if (status === 'paid')     r.paidAt = Date.now();
  if (status === 'used')     r.usedAt = Date.now();
  if (status === 'refunded') r.refundedAt = Date.now();

  // 缴费成功 → 分配车号与座位（人数超过一车自动排到下一辆车）
  if (status === 'paid' && !r.seatSeq) {
    const ship = data.shipments.find(s => s.id === r.shipmentId);
    if (ship) {
      const seats = getShipmentBusSeats(ship);
      const usedSeq = new Set(
        data.registries
          .filter(x => x.id !== r.id && x.shipmentId === r.shipmentId
            && (x.status === 'paid' || x.status === 'used') && x.seatSeq)
          .map(x => x.seatSeq)
      );
      let seq = 1;
      while (usedSeq.has(seq)) seq++;
      r.seatSeq = seq;
      r.busNo   = Math.ceil(seq / seats);
      r.seatNo  = ((seq - 1) % seats) + 1;
    }
  }

  _write(data);

  // 状态变化时给学生发消息
  if (r.userId) {
    const shipment = data.shipments.find(s => s.id === r.shipmentId);
    const title = shipment ? `${shipment.departTime} → ${shipment.destination}` : r.id;
    if (status === 'paid') {
      pushMessage(r.userId, { type: 'pay', title: '支付成功', body: `${title} 车票已支付，凭电子票上车。`, link: 'my-tickets.html' });
    } else if (status === 'used') {
      pushMessage(r.userId, { type: 'ride', title: '已核销上车', body: `${title} 已完成核验，欢迎对本次乘车进行评价。`, link: 'my-tickets.html' });
    } else if (status === 'refunded') {
      pushMessage(r.userId, { type: 'refund', title: '退票成功', body: `${title} 已退票，票款将原路返回。`, link: 'my-tickets.html' });
    } else if (status === 'cancelled') {
      pushMessage(r.userId, { type: 'order', title: '订单已取消', body: `${title} 已取消。`, link: 'my-tickets.html' });
    }
  }
  return r;
}

// ===================== 扫码核验 =====================
export function verifyTicket(ticketId) {
  const reg = getRegistry(ticketId);
  if (!reg) return { ok: false, reason: '票据不存在，请确认二维码清晰度' };

  const shipment = getShipment(reg.shipmentId);
  if (!shipment) return { ok: false, reason: '对应班次已被删除' };

  if (reg.status === 'used')      return { ok: false, reason: '该票据已乘车使用过' };
  if (reg.status === 'cancelled') return { ok: false, reason: '该票据已被取消' };
  if (reg.status === 'pending')   return { ok: false, reason: '该票据尚未缴费，拒绝上车' };
  return { ok: true, registry: reg, shipment };
}

// ===================== 统计 =====================
export function getStats() {
  const all   = getAllRegistries();
  const ships = listShipments();
  const totalReg    = all.length;
  const paidCount    = all.filter(r => r.status === 'paid').length;
  const pendingCount = all.filter(r => r.status === 'pending').length;
  const usedCount    = all.filter(r => r.status === 'used').length;
  const cancelledCount = all.filter(r => r.status === 'cancelled').length;
  const revenue      = all.filter(r => r.status === 'paid' || r.status === 'used').reduce((s, r) => s + r.amount, 0);

  const perShipment = ships.map(s => {
    const sold  = getShipmentSold(s.id);
    const used  = all.filter(r => r.shipmentId === s.id && r.status === 'used').length;
    const seats = getShipmentBusSeats(s);
    const buses = Math.max(1, Math.ceil(sold / seats));
    return {
      shipment: s, sold, used,
      seats, buses,
      capacity: getShipmentCapacity(s),
      remaining: Math.max(0, getShipmentCapacity(s) - sold),
    };
  });

  return {
    totalReg, paidCount, pendingCount, usedCount, cancelledCount, revenue,
    shipmentCount: ships.length,
    perShipment,
  };
}

/**
 * 派车汇总（给公交公司 / 学校看的派车单）
 * 每个班次：已缴费人数 → 需要派几辆车、末车坐几人、余座多少
 */
export function getDispatchSummary() {
  const all = getAllRegistries();
  return listShipments().map(s => {
    const seats = getShipmentBusSeats(s);
    const maxBuses = getShipmentMaxBuses(s);
    const paid = all.filter(r => r.shipmentId === s.id && (r.status === 'paid' || r.status === 'used')).length;
    const used = all.filter(r => r.shipmentId === s.id && r.status === 'used').length;
    const pending = all.filter(r => r.shipmentId === s.id && r.status === 'pending').length;
    const buses = Math.max(1, Math.ceil(paid / seats));
    return {
      shipment: s,
      seats, maxBuses, paid, used, pending, buses,
      capacity: seats * maxBuses,
      lastBusLoad: paid === 0 ? 0 : paid - (buses - 1) * seats,
      emptySeats: buses * seats - paid,
      full: paid >= seats * maxBuses,
    };
  });
}

// ===================== 运维 =====================
export function resetAll() {
  localStorage.removeItem(STORE_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  seedDefaultData();
}

export function exportJson() {
  return JSON.stringify(_read(), null, 2);
}

export function importJson(jsonStr) {
  try {
    const obj = JSON.parse(jsonStr);
    if (!obj.users || !obj.shipments || !obj.registries) {
      return { ok: false, reason: '数据格式不正确' };
    }
    _write(obj);
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: 'JSON 解析失败：' + e.message };
  }
}

// ===================== 设置（支付模式 / 校区） =====================
export function getSettings() {
  return _read().settings;
}

export function setPayMode(mode) {
  const data = _read();
  data.settings.payMode = mode; // 'test' | 'production'
  _write(data);
  return data.settings.payMode;
}

export function addCampus(name) {
  const data = _read();
  if (!data.settings.campuses.includes(name)) {
    data.settings.campuses.push(name);
    _write(data);
  }
  return data.settings.campuses;
}

export function removeCampus(name) {
  const data = _read();
  data.settings.campuses = data.settings.campuses.filter(c => c !== name);
  _write(data);
  return data.settings.campuses;
}

// ===================== 消息中心 =====================
/**
 * 给某用户发一条消息
 * @param {string} userId
 * @param {Object} msg { type, title, body, link? }
 */
export function pushMessage(userId, msg) {
  if (!userId) return;
  const data = _read();
  data.messages.push({
    id: 'M' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase(),
    userId,
    type: msg.type || 'system',  // system/order/pay/ride/refund/reminder/admin
    title: msg.title || '',
    body: msg.body || '',
    link: msg.link || '',
    read: false,
    createdAt: Date.now(),
  });
  _write(data);
}

/**
 * 给所有某角色用户广播消息（管理员发布通知用）
 */
export function broadcastMessage(roleFilter, msg) {
  const data = _read();
  const targets = data.users.filter(u => u.role === roleFilter);
  targets.forEach(u => {
    data.messages.push({
      id: 'M' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase(),
      userId: u.id,
      type: msg.type || 'admin',
      title: msg.title || '',
      body: msg.body || '',
      link: msg.link || '',
      read: false,
      createdAt: Date.now(),
    });
  });
  _write(data);
  return targets.length;
}

export function listMessages(userId) {
  return _read().messages
    .filter(m => m.userId === userId)
    .sort((a,b) => b.createdAt - a.createdAt);
}

export function getUnreadCount(userId) {
  return _read().messages.filter(m => m.userId === userId && !m.read).length;
}

export function markMessageRead(messageId) {
  const data = _read();
  const m = data.messages.find(x => x.id === messageId);
  if (m) { m.read = true; _write(data); }
}

export function markAllRead(userId) {
  const data = _read();
  data.messages.forEach(m => { if (m.userId === userId) m.read = true; });
  _write(data);
}

// ===================== 退票申请 =====================
/**
 * 学生发起退票申请
 */
export function requestRefund(registryId, reason) {
  const data = _read();
  const r = data.registries.find(x => x.id === registryId);
  if (!r) return { ok: false, reason: '票据不存在' };
  if (r.status !== 'paid') return { ok: false, reason: '仅已缴费未乘车的票据可退票' };

  // 已存在待审批的退票？
  const exists = data.refunds.find(f => f.registryId === registryId && f.status === 'pending');
  if (exists) return { ok: false, reason: '该票已有待审批的退票申请' };

  const id = 'R' + Date.now().toString(36).toUpperCase();
  data.refunds.push({
    id, registryId, userId: r.userId,
    studentName: r.studentName,
    amount: r.amount,
    reason: reason || '',
    status: 'pending',   // pending / approved / rejected
    createdAt: Date.now(),
    resolvedAt: null,
    adminNote: '',
  });
  _write(data);
  return { ok: true, id };
}

export function listRefunds(filter = {}) {
  let list = _read().refunds.slice();
  if (filter.status)  list = list.filter(r => r.status === filter.status);
  if (filter.userId)  list = list.filter(r => r.userId === filter.userId);
  return list.sort((a,b) => b.createdAt - a.createdAt);
}

/**
 * 管理员审批退票
 */
export function resolveRefund(refundId, approve, adminNote) {
  const data = _read();
  const f = data.refunds.find(x => x.id === refundId);
  if (!f) return { ok: false, reason: '退票申请不存在' };
  if (f.status !== 'pending') return { ok: false, reason: '该申请已处理' };

  f.status = approve ? 'approved' : 'rejected';
  f.resolvedAt = Date.now();
  f.adminNote = adminNote || '';

  if (approve) {
    const r = data.registries.find(x => x.id === f.registryId);
    if (r) {
      r.status = 'refunded';
      r.refundedAt = Date.now();
    }
    // 给学生发消息
    pushMessage(f.userId, {
      type: 'refund', title: '退票已通过',
      body: `您的退票申请已通过，¥${f.amount.toFixed(2)} 将原路返回。`,
      link: 'my-tickets.html',
    });
  } else {
    pushMessage(f.userId, {
      type: 'refund', title: '退票被拒绝',
      body: `您的退票申请未通过。${adminNote ? '原因：' + adminNote : ''}`,
      link: 'my-tickets.html',
    });
  }
  _write(data);
  return { ok: true };
}

// ===================== 乘车评价 =====================
/**
 * 学生对已乘车的票据评分
 * @param {string} registryId
 * @param {Object} payload { rating 1-5, tags[], comment }
 */
export function submitReview(registryId, payload) {
  const data = _read();
  const r = data.registries.find(x => x.id === registryId);
  if (!r) return { ok: false, reason: '票据不存在' };
  if (r.status !== 'used') return { ok: false, reason: '仅已乘车的票据可评价' };
  if (data.reviews.find(v => v.registryId === registryId)) {
    return { ok: false, reason: '该票据已评价过' };
  }
  const id = 'V' + Date.now().toString(36).toUpperCase();
  data.reviews.push({
    id, registryId,
    userId: r.userId,
    studentName: r.studentName,
    shipmentId: r.shipmentId,
    rating: Number(payload.rating) || 5,
    tags: payload.tags || [],
    comment: (payload.comment || '').trim(),
    createdAt: Date.now(),
  });
  _write(data);
  return { ok: true };
}

export function listReviews(filter = {}) {
  let list = _read().reviews.slice();
  if (filter.shipmentId) list = list.filter(v => v.shipmentId === filter.shipmentId);
  if (filter.userId)     list = list.filter(v => v.userId === filter.userId);
  return list.sort((a,b) => b.createdAt - a.createdAt);
}

export function getReviewStats() {
  const all = _read().reviews;
  if (all.length === 0) return { count: 0, avg: 0, dist: {5:0,4:0,3:0,2:0,1:0} };
  const sum = all.reduce((s,v) => s + v.rating, 0);
  const dist = {5:0,4:0,3:0,2:0,1:0};
  all.forEach(v => { dist[v.rating] = (dist[v.rating] || 0) + 1; });
  return { count: all.length, avg: sum / all.length, dist };
}

export function hasReviewed(registryId) {
  return !!_read().reviews.find(v => v.registryId === registryId);
}

// ===================== 拼车/包车 =====================
/**
 * 学生发起拼车需求
 */
export function createCarpool(payload) {
  const data = _read();
  const u = getCurrentUser();
  if (!u) return { ok: false, reason: '请先登录' };
  const id = 'C' + Date.now().toString(36).toUpperCase();
  data.carpools.push({
    id,
    userId: u.id,
    studentName: u.name,
    studentId: u.studentId,
    phone: payload.phone || '',
    from: payload.from,
    to: payload.to,
    departTime: payload.departTime,
    seats: Number(payload.seats) || 1,
    note: (payload.note || '').trim(),
    status: 'pending',   // pending / approved / rejected / closed
    createdAt: Date.now(),
    adminNote: '',
  });
  _write(data);
  return { ok: true, id };
}

export function listCarpools(filter = {}) {
  let list = _read().carpools.slice();
  if (filter.status) list = list.filter(c => c.status === filter.status);
  if (filter.userId) list = list.filter(c => c.userId === filter.userId);
  return list.sort((a,b) => b.createdAt - a.createdAt);
}

export function resolveCarpool(carpoolId, approve, adminNote) {
  const data = _read();
  const c = data.carpools.find(x => x.id === carpoolId);
  if (!c) return { ok: false, reason: '拼车申请不存在' };
  c.status = approve ? 'approved' : 'rejected';
  c.adminNote = adminNote || '';
  _write(data);
  pushMessage(c.userId, {
    type: 'admin',
    title: approve ? '拼车申请已通过' : '拼车申请被拒绝',
    body: `${c.from} → ${c.to}（${c.departTime}）。${adminNote ? '备注：' + adminNote : ''}`,
    link: 'carpool.html',
  });
  return { ok: true };
}

export function closeCarpool(carpoolId) {
  const data = _read();
  const c = data.carpools.find(x => x.id === carpoolId);
  if (!c) return { ok: false };
  c.status = 'closed';
  _write(data);
  return { ok: true };
}

// ===================== 失物招领 =====================
export function createLostFound(payload) {
  const data = _read();
  const u = getCurrentUser();
  if (!u) return { ok: false, reason: '请先登录' };
  const id = 'L' + Date.now().toString(36).toUpperCase();
  data.lostFound.push({
    id,
    userId: u.id,
    studentName: u.name,
    kind: payload.kind,   // lost / found
    title: (payload.title || '').trim(),
    description: (payload.description || '').trim(),
    location: (payload.location || '').trim(),
    contactPhone: (payload.contactPhone || '').trim(),
    happenedAt: payload.happenedAt || '',
    status: 'open',   // open / resolved
    createdAt: Date.now(),
  });
  _write(data);
  return { ok: true, id };
}

export function listLostFound(filter = {}) {
  let list = _read().lostFound.slice();
  if (filter.kind)   list = list.filter(l => l.kind === filter.kind);
  if (filter.status) list = list.filter(l => l.status === filter.status);
  if (filter.userId) list = list.filter(l => l.userId === filter.userId);
  return list.sort((a,b) => b.createdAt - a.createdAt);
}

export function resolveLostFound(id) {
  const data = _read();
  const l = data.lostFound.find(x => x.id === id);
  if (!l) return { ok: false };
  l.status = 'resolved';
  _write(data);
  return { ok: true };
}

export function deleteLostFound(id) {
  const data = _read();
  data.lostFound = data.lostFound.filter(x => x.id !== id);
  _write(data);
  return { ok: true };
}

// ===================== 意见反馈 =====================
export function createFeedback(payload) {
  const data = _read();
  const u = getCurrentUser();
  if (!u) return { ok: false, reason: '请先登录' };
  const id = 'F' + Date.now().toString(36).toUpperCase();
  data.feedback.push({
    id,
    userId: u.id,
    studentName: u.name,
    category: payload.category || 'other',  // service/vehicle/schedule/app/other
    content: (payload.content || '').trim(),
    contact: (payload.contact || '').trim(),
    reply: '',
    status: 'pending',   // pending / replied
    createdAt: Date.now(),
    repliedAt: null,
  });
  _write(data);
  return { ok: true, id };
}

export function listFeedback(filter = {}) {
  let list = _read().feedback.slice();
  if (filter.status) list = list.filter(f => f.status === filter.status);
  if (filter.userId) list = list.filter(f => f.userId === filter.userId);
  return list.sort((a,b) => b.createdAt - a.createdAt);
}

export function replyFeedback(id, reply) {
  const data = _read();
  const f = data.feedback.find(x => x.id === id);
  if (!f) return { ok: false };
  f.reply = reply;
  f.status = 'replied';
  f.repliedAt = Date.now();
  _write(data);
  pushMessage(f.userId, {
    type: 'admin', title: '您的反馈已回复',
    body: reply.slice(0, 100),
    link: 'feedback.html',
  });
  return { ok: true };
}

// ===================== 班次提醒（定时检查） =====================
/**
 * 检查即将发车的班次并给已购票学生发提醒
 * 由学生端首页/消息页加载时触发
 */
export function checkUpcomingReminders() {
  const u = getCurrentUser();
  if (!u) return;
  const data = _read();
  const now = Date.now();
  const soon = now + 60 * 60 * 1000; // 1 小时内

  // 找出"我买的、已缴费、即将发车、还没提醒过"的票据
  const myTickets = data.registries.filter(r => r.userId === u.id && r.status === 'paid');
  myTickets.forEach(r => {
    const s = data.shipments.find(x => x.id === r.shipmentId);
    if (!s) return;
    const t = new Date(s.departTime.replace(/-/g,'/')).getTime();
    if (t > now && t < soon) {
      // 是否已发过提醒？
      const sent = data.messages.find(m => m.userId === u.id && m.type === 'reminder' && m.body.includes(r.id));
      if (!sent) {
        pushMessage(u.id, {
          type: 'reminder',
          title: '即将发车提醒',
          body: `您购买的车票 ${r.id}（${s.departTime} → ${s.destination}）将在 1 小时内发车，请提前到上车点。`,
          link: 'my-tickets.html',
        });
      }
    }
  });
}
