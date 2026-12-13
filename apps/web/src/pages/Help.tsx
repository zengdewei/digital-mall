/** 帮助中心 */
const SECTIONS = [
  {
    title: '🛒 购买须知',
    items: [
      '下单前请确认购买的商品、规格与数量，数字商品虚拟属性特殊，一经交付非质量问题不支持退款。',
      '付款成功后系统将自动创建采购任务，无需人工等待。',
      '请在订单详情中及时查看并保存交付内容（卡密/账号等）。',
    ],
  },
  {
    title: '🚀 自动发货说明',
    items: [
      '卡密类商品：付款后系统立即从库存分配卡密发货，通常 1 分钟内到账。',
      '供应商供货商品：系统自动向供应商下单采购，供应商交付后自动转发给您，通常 1-10 分钟。',
      '若供应商缺货或采购失败，系统会自动切换备用供应商；仍失败时订单进入人工处理，客服将尽快处理或安排退款。',
    ],
  },
  {
    title: '💰 退款政策',
    items: [
      '交付失败：自动触发退款，无需申请。',
      '交付成功后：卡密/账号类商品因虚拟属性一经使用不支持退款；未使用的商品可在 24 小时内申请售后。',
      '退款将原路退回支付账户，1-3 个工作日内到账（模拟环境即时到账）。',
    ],
  },
  {
    title: '📞 联系客服',
    items: ['客服邮箱：support@digital-mall.example.com', '客服 QQ：800123456（示例）', '工单入口：用户中心 -> 售后工单，请附上订单号与问题描述。'],
  },
];

export default function Help(): JSX.Element {
  return (
    <div className="mx-auto max-w-3xl space-y-4 py-4">
      <h1 className="text-xl font-bold text-slate-800">帮助中心</h1>
      {SECTIONS.map((section) => (
        <div key={section.title} className="rounded-2xl bg-white p-6 shadow-card">
          <h2 className="mb-3 text-base font-semibold text-slate-800">{section.title}</h2>
          <ul className="space-y-2">
            {section.items.map((item, i) => (
              <li key={i} className="flex gap-2 text-sm leading-6 text-slate-600">
                <span className="text-brand-500">·</span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
