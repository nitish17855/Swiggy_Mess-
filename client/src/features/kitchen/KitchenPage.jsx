import {useState} from 'react';
import {Link} from 'react-router-dom';
import {CircleCheck, Clock3} from 'lucide-react';
import {api} from '../../lib/api.js';
import {useDemo} from '../../app/DemoContext.jsx';
import {formatINR} from '../../lib/currency.js';
import {BatchProgress} from '../../components/BatchProgress.jsx';

export function KitchenPage(){
  const {snapshot,refreshAll,announce}=useDemo();
  const {offer,batch,ticket,generation}=snapshot;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const start=batch?.state==='CONFIRMED';
  const pack=batch?.state==='PREPARING';
  async function advance(){
    setBusy(true);
    const res=await api.kitchenAction({generation,batchId:batch.batchId,action:start?'start':'pack'});
    setError(res.ok?'':res.error.message);
    if(res.ok) announce(start?'Preparation started':'Batch packed');
    await refreshAll();
    setBusy(false);
  }
  if(!ticket) return <section className="slip stack" role="status">
    {batch?.state==='OPEN'?<>
      <span className="kicker">Forecast · {offer.kitchenName}</span>
      <h1><span>{batch.paidCount}</span> × {offer.dishName}</h1>
      <BatchProgress batch={batch}/>
      <h2>Wait for final count</h2>
      <p className="info"><Clock3/>No prep until the {offer.cutoffDisplay} cutoff. A ticket needs at least {batch.minimum} payments.</p>
    </>:<><h1>No prep ticket</h1><p>{batch?.state==='CANCELLED'?'Batch cancelled. No food was prepared.':'No batch is open.'}</p></>}
  </section>;
  const n=ticket.quantity;
  return <section className="slip ticket stack" aria-live="polite">
    <div className="between"><b className="kicker">Kitchen ticket</b><strong>{offer.kitchenName}</strong></div>
    <h1>{n} × {ticket.dishName}</h1>
    <h2>{ticket.portion} each · {n} sealed packs</h2>
    <div className="ticket-lines">
      <div className="between">Ready by <b>{ticket.readyByDisplay}</b></div>
      <div className="between">Deliver to <b>{ticket.destination}</b></div>
      <div className="between"><span>{n} × {formatINR(ticket.payoutPerPortionPaise)}</span><b>{formatINR(ticket.payoutTotalPaise)}</b></div>
    </div>
    {error && <p role="alert">{error}</p>}
    {start || pack ? <button className="primary" disabled={busy} onClick={advance}>{start?'Start preparation':'Mark '+n+' packed'}</button> :
      <><strong className="good row"><CircleCheck/>{n} sealed portions packed</strong><Link className="back row" to="/pickup">Go to Pickup →</Link></>}
  </section>;
}