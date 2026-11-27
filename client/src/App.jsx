import { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Banknote, CalendarDays, Donut, Download, LayoutDashboard, LogOut, Moon, Pencil, Plus, Sun, Target, Trash2, TrendingUp, Wallet } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, AuthPage, Brand, ErrorBox, Modal, money, Progress, save, useAuth } from './shared.jsx';

const categoryList = {
  INCOME:['Salary','Freelance','Interest','Gifts','Other income'],
  EXPENSE:['Housing','Groceries','Dining','Transport','Shopping','Health','Utilities','Entertainment','Travel','Other expense']
};
const palette = ['#2b7261','#e4a05f','#6c65af','#5891ad','#bd5c79','#8e9e63','#ba795b','#738092','#c3a550','#3299a2'];
const empty = { income:0, expenses:0, balance:0, months:[], categories:[] };
const filterStart = {from:'',to:'',type:'',category:''};
const yyyyMmDd = () => {
  const date = new Date();
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
};
const day = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const monthText = new Intl.DateTimeFormat('en-IN',{month:'short',year:'2-digit',timeZone:'UTC'});
const displayDate = (iso) => day.format(new Date(iso+'T00:00:00Z'));
const displayMonth = (iso) => monthText.format(new Date(iso+'-01T00:00:00Z'));

function EntryForm({item, close, complete}) {
  const [type,setType]=useState(item?.type||'EXPENSE');
  const [category,setCategory]=useState(item?.category||'Groceries');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(event) {
    event.preventDefault();
    const body=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try {
      await api('/transactions'+(item?'/'+item.id:''),{method:item?'PUT':'POST',body});
      complete(item?'Transaction updated.':'Transaction added.');
    } catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  return <Modal title={item?'Edit transaction':'Add transaction'} close={close}>
    <form className="stack modal-body" onSubmit={submit}>
      <div className="form-row">
        <label>Type<select name="type" value={type} onChange={e=>{setType(e.target.value);setCategory(categoryList[e.target.value][0]);}}><option value="EXPENSE">Expense</option><option value="INCOME">Income</option></select></label>
        <label>Category<select name="category" value={category} onChange={e=>setCategory(e.target.value)}>{categoryList[type].map(name=><option key={name}>{name}</option>)}</select></label>
      </div>
      <div className="form-row"><label>Amount (₹)<input required name="amount" type="number" step="0.01" min="0.01" max="999999999.99" defaultValue={item?item.minor/100:''}/></label>
        <label>Date<input required name="date" type="date" defaultValue={item?.date||yyyyMmDd()}/></label></div>
      <label>Notes<textarea name="note" rows={3} maxLength={240} defaultValue={item?.note||''} placeholder="What was this for?" /></label>
      <ErrorBox>{error}</ErrorBox><div className="actions"><button type="button" className="button secondary" onClick={close}>Cancel</button>
        <button className="button primary" disabled={busy}>{busy?'Saving…':item?'Save transaction':'Add transaction'}</button></div>
    </form>
  </Modal>;
}

function BudgetForm({period, budget, close, done}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  return <Modal title="Set monthly budget" close={close}><form className="stack modal-body" onSubmit={async e=>{
    e.preventDefault(); const amount = new FormData(e.currentTarget).get('amount');
    setBusy(true);setError('');
    try {done(await api('/budgets/'+period,{method:'PUT',body:{amount}}));}
    catch(err){setError(err.message);}
    finally{setBusy(false);}
  }}>
    <p className="muted">Spending limit for {displayMonth(period)}. Enter zero to clear the limit.</p>
    <label>Monthly limit (₹)<input type="number" name="amount" min="0" step="0.01" max="999999999.99" defaultValue={budget?.limitMinor/100||''} required/></label>
    <ErrorBox>{error}</ErrorBox><button className="button primary" disabled={busy}>{busy?'Saving…':'Save budget'}</button>
  </form></Modal>;
}

function Charts({summary}) {
  const months=summary.months.slice(-6).map(x=>({...x,label:displayMonth(x.month)}));
  return <div className="charts">
    <section className="panel trend"><header className="panel-head"><div><h2>Cash flow</h2><p>Income and expenses across the latest six matching months</p></div><TrendingUp size={20}/></header>
      {!months.length?<div className="chart-empty">Monthly activity will appear here.</div>:
        <div className="graph" role="img" aria-label={months.map(x=>x.label+': income '+money(x.income)+', expenses '+money(x.expenses)).join('. ')}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}><BarChart data={months} margin={{top:10,right:4,left:-10,bottom:0}}>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4"/>
          <XAxis dataKey="label" fontSize={11} stroke="var(--muted)" axisLine={false} tickLine={false}/>
          <YAxis fontSize={11} stroke="var(--muted)" width={48} axisLine={false} tickLine={false} tickFormatter={n=>n>=100000?Math.round(n/100000)+'k':String(n/100)}/>
          <Tooltip formatter={value=>money(value)} cursor={{fill:'var(--soft)'}}/>
          <Bar dataKey="income" name="Income" fill="#397e6e" radius={[4,4,0,0]}/><Bar dataKey="expenses" name="Expenses" fill="#ea9e63" radius={[4,4,0,0]}/>
        </BarChart></ResponsiveContainer></div>}
      <div className="legend"><span><i style={{background:'#397e6e'}}/>Income</span><span><i style={{background:'#ea9e63'}}/>Expenses</span></div>
    </section>
    <section className="panel breakdown"><header className="panel-head"><div><h2>Where it went</h2><p>Expense breakdown by category</p></div><Donut size={20}/></header>
      {!summary.categories.length?<div className="chart-empty">Add an expense to see its breakdown.</div>:<>
        <div className="pie" role="img" aria-label={summary.categories.map(x=>x.category+': '+money(x.total)).join('. ')}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}><PieChart><Pie data={summary.categories} dataKey="total" nameKey="category"
          cx="50%" cy="50%" innerRadius="55%" outerRadius="88%" paddingAngle={2} isAnimationActive={false}>
          {summary.categories.map((x,i)=><Cell key={x.category} fill={palette[i%palette.length]} stroke="none"/>)}
        </Pie><Tooltip formatter={value=>money(value)}/></PieChart></ResponsiveContainer><div className="pie-total"><small>Total spent</small><strong>{money(summary.expenses)}</strong></div></div>
        <ul className="breakdown-list">{summary.categories.map((x,i)=><li key={x.category}><span><i style={{background:palette[i%palette.length]}}/>{x.category}</span><strong>{money(x.total)}</strong></li>)}</ul>
      </>}
    </section>
  </div>;
}

function Dashboard({user}) {
  const {logout}=useAuth();
  const [theme,setTheme]=useState(()=>localStorage.getItem('ledger-theme')||'light');
  const [filter,setFilter]=useState(filterStart);
  const [report,setReport]=useState(empty);
  const [entries,setEntries]=useState({items:[],page:0,total:0,more:false});
  const [period,setPeriod]=useState(yyyyMmDd().slice(0,7));
  const [budget,setBudget]=useState(null);
  const [modal,setModal]=useState(null);
  const [revision,setRevision]=useState(0);
  const [page,setPage]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const timer=useRef(null);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  function notify(message){
    setStatus(message);clearTimeout(timer.current);timer.current=setTimeout(()=>setStatus(''),3500);
  }
  const params = new URLSearchParams(Object.entries(filter).filter(([,v])=>v)).toString();
  useEffect(()=>{
    let live=true;
    setLoading(true);setError('');
    Promise.all([api('/transactions?'+params+'&page='+page),api('/summary?'+params)]).then(([rows,summary])=>{
      if(live){setEntries(rows);setReport(summary);}
    }).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});
    return ()=>{live=false;};
  },[params,page,revision]);
  useEffect(()=>{
    let live=true;setBudget(null);
    api('/budgets/'+period).then(value=>{if(live)setBudget(value);}).catch(e=>{if(live)setError(e.message);});
    return ()=>{live=false;};
  },[period,revision]);
  function changed(message){setModal(null);setPage(0);setRevision(x=>x+1);notify(message);}
  function update(key,value){setPage(0);setFilter(old=>({...old,[key]:value,...(key==='type'?{category:''}:{})}));}
  function themeToggle(){let next=theme==='light'?'dark':'light';localStorage.setItem('ledger-theme',next);setTheme(next);}
  const ratio=budget?.limitMinor?Math.round(100*budget.usedMinor/budget.limitMinor):0;
  const groups=filter.type?categoryList[filter.type]:[...categoryList.EXPENSE,...categoryList.INCOME];

  return <div className={'ledger-shell '+theme}>
    <aside className="rail"><Brand/><nav><a href="#overview"><LayoutDashboard size={18}/>Overview</a><a href="#budget"><Target size={18}/>Budget</a>
      <a href="#transactions"><Wallet size={18}/>Transactions</a></nav><div className="rail-bottom"><span>{user.name}</span>
      <button className="icon" aria-label="Sign out" onClick={()=>logout().catch(()=>{})}><LogOut size={18}/></button></div></aside>
    <main className="ledger-main" id="overview">
      <header className="workspace-bar"><span>Personal workspace</span><button className="icon" aria-label="Toggle theme" onClick={themeToggle}>{theme==='light'?<Moon size={18}/>:<Sun size={18}/>}</button></header>
      <div className="ledger-body">
        <div className="page-title"><div><h1>Hello, {user.name.split(/\s+/)[0]}</h1><p>Keep track of what comes in and where it goes.</p></div>
          <button className="button primary" onClick={()=>setModal({kind:'new'})}><Plus size={18}/> Add transaction</button></div>
        <form className="filter-row" aria-label="Filter transactions" onSubmit={e=>e.preventDefault()}>
          <label><CalendarDays size={15}/>From<input type="date" aria-label="From date" value={filter.from} onChange={e=>update('from',e.target.value)}/></label>
          <label>To<input type="date" aria-label="To date" value={filter.to} onChange={e=>update('to',e.target.value)}/></label>
          <select aria-label="Filter by type" value={filter.type} onChange={e=>update('type',e.target.value)}><option value="">All types</option><option value="INCOME">Income</option><option value="EXPENSE">Expenses</option></select>
          <select aria-label="Filter by category" value={filter.category} onChange={e=>update('category',e.target.value)}><option value="">All categories</option>{groups.map(x=><option key={x}>{x}</option>)}</select>
          {params && <button className="text-button" type="button" onClick={()=>{setFilter(filterStart);setPage(0);}}>Reset</button>}
        </form>
        <ErrorBox>{error}</ErrorBox>
        {loading&&<Progress>Updating overview…</Progress>}
        <div className="stats-row">
          {[[Wallet,'Balance',report.balance,'balance'],[ArrowDownLeft,'Income',report.income,'income'],[ArrowUpRight,'Expenses',report.expenses,'expense']].map(([Icon,label,value,tone])=>
            <div className={'panel stat '+tone} key={label}><span className="stat-icon"><Icon size={18}/></span><span>{label}</span><strong>{money(value)}</strong></div>)}
        </div>
        <Charts summary={report}/>
        <section className="panel budget" id="budget"><header className="panel-head"><div><h2>Monthly budget</h2><p>Track actual spending against a monthly limit.</p></div><label className="month"><span className="sr-only">Budget month</span><input aria-label="Budget month" type="month" value={period} onChange={e=>e.target.value&&setPeriod(e.target.value)}/></label></header>
          {budget ? <><div className="budget-row"><div><strong>{money(budget.usedMinor)}</strong> spent {budget.limitMinor>0&&<>of {money(budget.limitMinor)}</>}</div>
            <button className="button secondary" onClick={()=>setModal({kind:'budget'})}><Target size={16}/>{budget.limitMinor?'Edit budget':'Set budget'}</button></div>
            {budget.limitMinor>0&&<><progress max="100" value={Math.min(100,ratio)} aria-label="Budget used"/><small>{ratio}% of the monthly limit</small></>}</>:<Progress>Loading budget…</Progress>}
        </section>
        <section className="panel transactions" id="transactions"><header className="panel-head"><div><h2>Transactions</h2><p>{entries.total} {entries.total===1?'record':'records'}</p></div>
          <button className="button secondary" onClick={async()=>{
            try{save(await api('/transactions/export?'+params,{binary:true}),'ledger-transactions.csv');notify('CSV exported.');}
            catch(e){setError(e.message);}
          }}><Download size={16}/> Export CSV</button></header>
          {!entries.items.length&&!loading?<p className="table-empty">No transactions match these filters.</p>:<div className="table-scroll"><table>
            <thead><tr><th>Category</th><th>Notes</th><th>Date</th><th>Amount</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{entries.items.map(item=><tr key={item.id}><td><span className={'flow-icon '+item.type.toLowerCase()}><Banknote size={16}/></span>{item.category}</td>
              <td>{item.note||'—'}</td><td>{displayDate(item.date)}</td><td className={item.type.toLowerCase()}><strong>{item.type==='INCOME'?'+':'−'}{money(item.minor)}</strong></td>
              <td className="table-actions"><button className="icon" aria-label={'Edit '+(item.note||item.category)} onClick={()=>setModal({kind:'edit',item})}><Pencil size={15}/></button>
                <button className="icon" aria-label={'Delete '+(item.note||item.category)} onClick={()=>setModal({kind:'delete',item})}><Trash2 size={15}/></button></td></tr>)}</tbody>
          </table></div>}
          {(page>0||entries.more)&&<div className="pagination"><button className="button secondary" disabled={page===0||loading} onClick={()=>setPage(x=>x-1)}>Previous</button><span>Page {page+1}</span>
            <button className="button secondary" disabled={!entries.more||loading} onClick={()=>setPage(x=>x+1)}>Next</button></div>}
        </section>
      </div>
    </main>
    <span className={status?'toast':'sr-only'} role="status">{status}</span>
    {(modal?.kind==='new'||modal?.kind==='edit')&&<EntryForm item={modal.item} close={()=>setModal(null)} complete={changed}/>}
    {modal?.kind==='budget'&&<BudgetForm period={period} budget={budget} close={()=>setModal(null)} done={value=>{setBudget(value);setModal(null);notify('Budget updated.');}}/>}
    {modal?.kind==='delete'&&<Modal title="Delete this transaction?" close={()=>setModal(null)}><div className="stack modal-body">
      <p>{modal.item.category} · {money(modal.item.minor)}</p><div className="actions"><button className="button secondary" onClick={()=>setModal(null)}>Cancel</button>
        <button className="button danger" disabled={busy} onClick={async()=>{setBusy(true);try{await api('/transactions/'+modal.item.id,{method:'DELETE'});changed('Transaction deleted.');}
          catch(e){setError(e.message);setModal(null);}finally{setBusy(false);}}}>Delete transaction</button></div></div></Modal>}
  </div>;
}

export default function App(){
  const {user,loading}=useAuth();
  if(loading)return <Progress>Opening Ledger…</Progress>;
  return user?<Dashboard key={user.id} user={user}/>:<AuthPage/>;
}
