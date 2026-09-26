'use strict';

// Sample data for `npm run demo` / screenshots. Runs in a throwaway userData dir.

const core = require('../core');

const SAMPLES = [
  { app: 'Figma', text: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M12 4v16m-8-8h16" stroke="#6366F1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="12" cy="12" r="10" stroke="#6366F1" stroke-width="1.5" style="opacity: 0.4"/>
</svg>` },
  { app: 'Figma', text: '#6366F1' },
  { app: 'Google Chrome', text: 'https://api.acme.dev/v2/orders?status=open&limit=25&sort=-created_at' },
  { app: 'Slack', text: [
    { alg: 'HS256', typ: 'JWT' },
    { sub: 'usr_291', role: 'editor', iat: 1790000000, exp: 1821536000 },
  ].map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.') + '.demo-signature-not-real' },
  { app: 'Numbers', text: 'sku,name,price,in_stock\nA-100,Desk Lamp,39.5,true\nA-101,"Monitor Arm, Dual",129,false\nA-102,Cable Tray,18,true' },
  { app: 'Google Chrome', text: `.pricing-card {
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 32px;
  border-radius: 16px;
  background-color: #ffffff;
  border: 1px solid #e5e7eb;
  box-shadow: 0 1px 2px rgba(0,0,0,0.05);
}` },
  { app: 'Visual Studio Code', text: 'order_line_item_total' },
  { app: 'Postman', text: JSON.stringify({
    id: 'ord_8f2k', status: 'open', total: 129.5, currency: 'USD',
    customer: { id: 'cus_31', email: 'ada@example.com', vip: true },
    items: [
      { sku: 'A-100', qty: 2, price: 39.5 },
      { sku: 'A-102', qty: 1, price: 18, note: 'gift wrap' },
    ],
    shippedAt: null,
  }, null, 2) },
];

function seed(store) {
  const vault = store.createVault('Acme Dashboard');
  const add = (name, content) => store.addSnippet(vault.id, { name, content });
  add('<Button> primary', '<Button variant="primary" size="md" onClick={}>\n  \n</Button>');
  add('Stat card', '<StatCard label="" value={} delta={} />');
  add('useQuery', "const { data, isLoading } = useQuery({\n  queryKey: ['orders'],\n  queryFn: fetchOrders,\n});");
  add('Brand indigo', 'bg-indigo-500 hover:bg-indigo-600 text-white');
  add('Table row', '<tr className="border-b border-gray-100 hover:bg-gray-50">\n  <td className="px-4 py-3"></td>\n</tr>');
  add('Empty state', '<EmptyState icon={InboxIcon} title="No orders yet" />');
  store.setActiveVault(vault.id);

  store.data.rules[0].enabled = true; // SVG from Figma → JSX

  const base = Date.now() - SAMPLES.length * 7 * 60000;
  SAMPLES.forEach((s, i) => {
    const d = core.detect(s.text);
    const entry = store.addHistory({ kind: 'text', text: s.text, type: d.type, sourceApp: s.app });
    entry.createdAt = new Date(base + i * 7 * 60000).toISOString();
    const rule = store.matchRule(d.type, s.app);
    if (rule) {
      entry.autoApplied = rule.transformId;
      entry.output = core.runTransform(rule.transformId, s.text, store.data.settings);
    }
  });
  store.flush();
}

module.exports = { seed, SAMPLES };
