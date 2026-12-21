/**
 * 支付模块 —— 测试/生产双模式
 *
 * 测试模式（默认，演示用）:
 *   - 弹"模拟微信支付"对话框，点确认即支付成功
 *   - 不产生真实资金流水
 *   - 老师演示/内部测试时使用
 *
 * 生产模式（商用）:
 *   - 调用 wx.requestPayment() 真实微信支付（需要后端签名）
 *   - 需要学校主体小程序 + 微信支付商户号
 *   - 当前函数体内只留接口骨架，正式上线前需补全后端对接
 *
 * 切换方式：
 *   - 管理员后台 → 系统设置 → 支付模式（test / production）
 *   - 或在 storage 里直接改 settings.payMode
 */

import { getSettings } from './storage.js';

/**
 * 统一支付入口（业务层调用）
 * @param {number} amount   金额（元）
 * @param {string} payeeName 收款方名称
 * @param {object} options  { orderId, description }
 * @returns {Promise<{ok:boolean, reason?:string}>}
 */
export async function pay(amount, payeeName, options = {}) {
  const settings = getSettings();
  const mode = settings.payMode || 'test';

  if (mode === 'production') {
    return productionPay(amount, payeeName, options);
  }
  return mockPay(amount, payeeName);
}

// ===================== 测试模式：模拟支付 =====================
export function mockPay(amount, payeeName) {
  return new Promise((resolve) => {
    const mask = document.createElement('div');
    mask.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;z-index:9999;';
    mask.innerHTML = `
      <div style="background:#fff;border-radius:16px;padding:28px 32px;min-width:320px;max-width:90vw;box-shadow:0 20px 60px rgba(0,0,0,.2);">
        <div style="display:inline-block;padding:3px 8px;background:#fef3c7;color:#92400e;border-radius:6px;font-size:11px;margin-bottom:10px;">🧪 测试模式</div>
        <div style="text-align:center;font-size:18px;font-weight:600;margin-bottom:8px;">模拟微信支付</div>
        <div style="text-align:center;color:#888;font-size:13px;margin-bottom:24px;">收款方: ${payeeName}</div>
        <div style="text-align:center;font-size:40px;font-weight:700;color:#07C160;margin-bottom:4px;">¥${amount.toFixed(2)}</div>
        <div style="text-align:center;color:#bbb;font-size:12px;margin-bottom:28px;">测试模式不产生真实扣款</div>
        <div style="display:flex;gap:12px;">
          <button id="pay-cancel" style="flex:1;padding:12px;border-radius:8px;border:1px solid #ddd;background:#fafafa;cursor:pointer;font-size:15px;">取消</button>
          <button id="pay-ok" style="flex:1;padding:12px;border-radius:8px;border:none;background:#07C160;color:#fff;cursor:pointer;font-size:15px;font-weight:500;">确认支付</button>
        </div>
      </div>
    `;
    document.body.appendChild(mask);

    document.getElementById('pay-cancel').onclick = () => {
      document.body.removeChild(mask);
      resolve({ ok: false, reason: 'cancelled' });
    };
    document.getElementById('pay-ok').onclick = () => {
      mask.querySelector('button').disabled = true;
      setTimeout(() => {
        document.body.removeChild(mask);
        resolve({ ok: true });
      }, 800);
    };
  });
}

// ===================== 生产模式：真实微信支付 =====================
/**
 * 真实微信支付对接骨架
 *
 * 上线前需要补全：
 *   1. 后端创建订单 → 返回 prepay_id 等支付参数
 *   2. 调用 wx.requestPayment() / WeixinJSBridge.invoke()
 *   3. 支付成功后由后端异步通知 + 前端轮询订单状态
 *
 * 当前直接返回错误，避免误用。
 */
async function productionPay(amount, payeeName, options) {
  // TODO: 真实环境对接微信支付
  // 示例（微信小程序）:
  //   const res = await wx.requestPayment({
  //     timeStamp: params.timeStamp,
  //     nonceStr:  params.nonceStr,
  //     package:   params.package,
  //     signType:  'RSA',
  //     paySign:   params.paySign,
  //   });
  alert('⚠️ 当前为生产模式但尚未对接微信支付后端。\n\n请联系开发者完成：\n1. 学校主体小程序注册\n2. 微信支付商户号开通\n3. 后端订单/签名服务搭建');
  return { ok: false, reason: 'production_not_ready' };
}
