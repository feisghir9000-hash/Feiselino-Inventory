import React, { useEffect, useMemo, useState } from "react";
import { Download, Plus, ShoppingCart, Store, Warehouse } from "lucide-react";

// ==== Types ====
type Size = string;
type TxType = "sale" | "purchase";

type Variant = {
  size: Size;
  barcode: string;
  stock: number;
  defaultCost?: number;
  defaultPrice?: number;
};

type Product = {
  id: string;
  name: string;
  variants: Variant[];
  createdAt: string;
};

type Transaction = {
  id: string;
  type: TxType;
  productId: string;
  productName: string;
  size: Size;
  qty: number;
  unitPrice: number;
  total: number;
  barcode?: string;
  at: string;
};

type AppData = {
  products: Product[];
  transactions: Transaction[];
};

// ==== Utilities ====
const DEFAULT_SIZES: Size[] = ["S","M","L","XL","XXL","3XL","4XL"];
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const fmt = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(n);

function loadData(): AppData {
  try {
    const raw = localStorage.getItem("feiselino-inventory-v2");
    if (!raw) return { products: [], transactions: [] };
    return JSON.parse(raw);
  } catch {
    return { products: [], transactions: [] };
  }
}
function saveData(d: AppData) {
  localStorage.setItem("feiselino-inventory-v2", JSON.stringify(d));
}

// ==== Main App ====
export default function InventoryApp() {
  const [data, setData] = useState<AppData>(() => loadData());
  const [query, setQuery] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [threshold, setThreshold] = useState(3);
  const [theme, setTheme] = useState<'light'|'dark'>(() => (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark':'light'));
  const [quickBarcode, setQuickBarcode] = useState("");
  const [quickTx, setQuickTx] = useState<{productId?:string,size?:Size,unitPrice?:number,qty:number,barcode?:string}>({qty:1});

  useEffect(() => { saveData(data); }, [data]);
  useEffect(() => { document.documentElement.classList.toggle('dark', theme==='dark'); }, [theme]);

  const totals = useMemo(() => {
    let revenue = 0, expenses = 0;
    data.transactions.forEach(t => { if (t.type === 'sale') revenue += t.total; else expenses += t.total; });
    return { revenue, expenses, profit: revenue - expenses };
  }, [data.transactions]);

  const rows = useMemo(() => {
    const r: Array<{ id:string; productId:string; name:string; size:Size; barcode:string; stock:number; defaultCost?:number; defaultPrice?:number }> = [];
    data.products.forEach(p => p.variants.forEach(v => r.push({ id: p.id+"-"+v.size, productId: p.id, name: p.name, ...v })));
    return r.filter(row => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return row.name.toLowerCase().includes(q) || row.size.toLowerCase().includes(q) || row.barcode.toLowerCase().includes(q);
    }).filter(row => !lowOnly || row.stock <= threshold).sort((a,b)=> a.name.localeCompare(b.name) || a.size.localeCompare(b.size));
  }, [data.products, query, lowOnly, threshold]);

  function addProduct(name: string) {
    const id = uid();
    const now = new Date().toISOString();
    const variants: Variant[] = DEFAULT_SIZES.map(s => ({ size: s, barcode: '', stock: 0 }));
    setData(d => ({ ...d, products: [...d.products, { id, name, variants, createdAt: now }] }));
  }

  function updateVariant(productId: string, size: Size, patch: Partial<Variant>) {
    setData(d => ({
      ...d,
      products: d.products.map(p => p.id!==productId ? p : ({
        ...p,
        variants: p.variants.map(v => v.size!==size ? v : ({ ...v, ...patch }))
      }))
    }));
  }

  function removeProduct(productId: string) {
    setData(d => ({
      ...d,
      products: d.products.filter(p=>p.id!==productId),
      transactions: d.transactions.filter(t=>t.productId!==productId)
    }));
  }

  function recordTx(type: TxType, productId: string, size: Size, qty: number, unitPrice: number, barcode?: string) {
    const product = data.products.find(p => p.id===productId);
    if (!product) return;
    const v = product.variants.find(v=>v.size===size);
    if (!v) return;

    const total = qty * unitPrice;
    const tx: Transaction = { id: uid(), type, productId, productName: product.name, size, qty, unitPrice, total, barcode: barcode || v.barcode, at: new Date().toISOString() };

    setData(d => ({
      ...d,
      products: d.products.map(p => p.id!==productId ? p : ({
        ...p,
        variants: p.variants.map(va => {
          if (va.size!==size) return va;
          const stock = Math.max(0, va.stock + (type==='purchase'? qty : -qty));
          let defaultCost = va.defaultCost;
          let defaultPrice = va.defaultPrice;
          if (type==='purchase') {
            const currentValue = (va.defaultCost ?? unitPrice) * va.stock;
            const newValue = unitPrice * qty;
            const newStock = va.stock + qty;
            defaultCost = newStock>0 ? (currentValue + newValue)/newStock : unitPrice;
          } else {
            defaultPrice = unitPrice;
          }
          return { ...va, stock, defaultCost, defaultPrice };
        })
      })),
      transactions: [tx, ...d.transactions]
    }));
  }

  useEffect(()=>{
    if(!quickBarcode) return;
    let found = false;
    for(const p of data.products){
      for(const v of p.variants){
        if(v.barcode.toLowerCase()===quickBarcode.trim().toLowerCase()){
          setQuickTx({productId: p.id, size: v.size, unitPrice: v.defaultPrice || 0, qty: 1, barcode: v.barcode});
          found = true;
          break;
        }
      }
      if(found) break;
    }
  },[quickBarcode]);

  function confirmQuickTx(type: TxType){
    if(quickTx.productId && quickTx.size && quickTx.unitPrice!=null){
      recordTx(type, quickTx.productId, quickTx.size, quickTx.qty, quickTx.unitPrice, quickTx.barcode);
      setQuickTx({qty:1});
      setQuickBarcode("");
    }
  }

  function cancelQuickTx(){
    setQuickTx({qty:1});
    setQuickBarcode("");
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 p-4 md:p-6">
      <header className="flex flex-col md:flex-row md:items-center gap-4 justify-between mb-4 md:mb-6">
        <h1 className="text-2xl md:text-3xl font-bold">Feiselino Inventory — Admin: Feiselino</h1>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={()=>setTheme(t=> t==='light'?'dark':'light')} className="px-3 py-2 rounded-2xl shadow bg-white dark:bg-gray-900 text-sm md:text-base">{theme==='light'? 'Dark':'Light'} mode</button>
          <button onClick={()=>{const backup=JSON.stringify(data,null,2); const blob=new Blob([backup],{type:"application/json"}); const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download="backup.json"; a.click(); URL.revokeObjectURL(url);}} className="px-3 py-2 rounded-2xl shadow bg-white dark:bg-gray-900 flex items-center gap-2 text-sm md:text-base flex-wrap"><Download className="w-4 h-4"/>Backup</button>
        </div>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-4 md:mb-6">
        <StatCard title="Revenue" value={fmt(totals.revenue)} icon={<Store className="w-5 h-5"/>}/>
        <StatCard title="Expenses" value={fmt(totals.expenses)} icon={<Warehouse className="w-5 h-5"/>}/>
        <StatCard title="Profit" value={fmt(totals.profit)} icon={<ShoppingCart className="w-5 h-5"/>}/>
        <StatCard title="On-hand items" value={data.products.reduce((acc,p)=>acc+p.variants.reduce((s,v)=>s+v.stock,0),0).toString()} icon={<Plus className="w-5 h-5"/>}/>
      </section>

      <section className="bg-white dark:bg-gray-900 rounded-2xl shadow p-3 md:p-6 mb-4 md:mb-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
          <QuickTx quickTx={quickTx} setQuickBarcode={setQuickBarcode} confirmQuickTx={confirmQuickTx} cancelQuickTx={cancelQuickTx} />
          <div className="flex flex-col gap-2">
            <label className="font-medium">Search / Filter</label>
            <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by name, size, or barcode" className="w-full px-3 py-2 rounded-xl border dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-sm md:text-base"/>
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 md:gap-3 flex-wrap">
              <label className="flex items-center gap-2 text-sm md:text-base"><input type="checkbox" checked={lowOnly} onChange={e=>setLowOnly(e.target.checked)}/> Low stock only</label>
              <label className="flex items-center gap-2 text-sm md:text-base">Threshold <input type="number" min={0} className="w-16 px-2 py-1 rounded border dark:border-gray-700 bg-transparent text-sm md:text-base" value={threshold} onChange={e=>setThreshold(Number(e.target.value)||0)}/></label>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-gray-900 rounded-2xl shadow p-3 md:p-6 mb-6">
        <h2 className="text-xl font-semibold mb-3">Inventory</h2>
        <div className="grid gap-3 md:overflow-auto">
          {rows.map(r=> (
            <div key={r.id} className="p-3 border dark:border-gray-800 rounded-lg flex flex-col sm:flex-row sm:items-center gap-2 bg-gray-50 dark:bg-gray-900">
              <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2 flex-wrap">
                <span className="font-medium w-24 sm:w-auto text-sm md:text-base">{r.name}</span>
                <input className="px-1 py-0.5 border rounded text-sm md:text-base w-12" value={r.size} onChange={e=>updateVariant(r.productId,r.size,{size:e.target.value})}/>
                <input className="px-1 py-0.5 border rounded text-sm md:text-base w-24" value={r.barcode} onChange={e=>updateVariant(r.productId,r.size,{barcode:e.target.value})}/>
                <span className="w-16 text-sm md:text-base">Stock: {r.stock}</span>
                <input className="px-1 py-0.5 border rounded text-sm md:text-base w-16" type="number" value={r.defaultCost||0} onChange={e=>updateVariant(r.productId,r.size,{defaultCost:Number(e.target.value)||0})} placeholder="Cost"/>
                <input className="px-1 py-0.5 border rounded text-sm md:text-base w-16" type="number" value={r.defaultPrice||0} onChange={e=>updateVariant(r.productId,r.size,{defaultPrice:Number(e.target.value)||0})} placeholder="Price"/>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function StatCard({ title, value, icon }: { title:string; value:string; icon: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white dark:bg-gray-900 shadow p-3 md:p-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm md:text-base opacity-70">{title}</div>
          <div className="text-lg md:text-xl font-semibold">{value}</div>
        </div>
        <div className="p-2 rounded-xl bg-gray-100 dark:bg-gray-800">{icon}</div>
      </div>
    </div>
  );
}

function QuickTx({ quickTx, setQuickBarcode, confirmQuickTx, cancelQuickTx }: { quickTx:any; setQuickBarcode:(s:string)=>void; confirmQuickTx:(type: TxType)=>void; cancelQuickTx:()=>void }) {
  return (
    <div className="flex flex-col gap-2">
      <label className="font-medium">Quick Sale / Purchase</label>
      <input type="text" value={quickTx.barcode || ""} onChange={e=>setQuickBarcode(e.target.value)} placeholder="Enter barcode" className="px-3 py-2 rounded-xl border dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-sm md:text-base"/>
      <div className="flex gap-2">
        <button onClick={()=>confirmQuickTx('sale')} className="flex-1 bg-green-500 text-white px-3 py-2 rounded-xl">Confirm Sale</button>
        <button onClick={()=>confirmQuickTx('purchase')} className="flex-1 bg-blue-500 text-white px-3 py-2 rounded-xl">Confirm Purchase</button>
        <button onClick={cancelQuickTx} className="flex-1 bg-gray-500 text-white px-3 py-2 rounded-xl">Cancel</button>
      </div>
    </div>
  );
}
