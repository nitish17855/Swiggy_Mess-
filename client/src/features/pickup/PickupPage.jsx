import {useState} from 'react';
import {Bike, Store, MapPin, ScanLine} from 'lucide-react';
import {useDemo} from '../../app/DemoContext.jsx';
import {api} from '../../lib/api.js';

export function PickupPage(){
  const {snapshot,refreshAll,runDemoAction,announce}=useDemo();
  const {batch,offer,generation}=snapshot;
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const transit=batch?.state==='IN_TRANSIT';
  const packed=batch?.state==='PACKED';
  const counter=['AT_COUNTER','COMPLETED'].includes(batch?.state);
  async function act(action){
    if(busy) return;
    setBusy(true);
    setError('');
    const args={batchId:batch.batchId,generation};
    const result=await (action==='redeem'?api.redeemPickup({...args,code}):
      counter?runDemoAction(action):api.pickupAction({...args,action}));
    if(result.ok) {
      setCode('');
      announce(counter?'Portion collected.':transit?'Handoff confirmed.':'Batch collected.');
    } else setError(result.error.message);
    await refreshAll();
    setBusy(false);
  }
  if(!batch || batch.state==='CANCELLED') return <div className="slip stack"><h1>No delivery</h1>
    <p>{batch?'The minimum was missed. No trip created.':'No batch is open.'}</p></div>;
  return <section className="slip stack">
    {counter?<>
      <span className="kicker">Handoff complete · Counter A open</span>
      <div aria-live="polite">
        <h1 className="remaining">{batch.remainingCount}</h1>
        <b>{batch.collectedCount} collected · {batch.remainingCount} remaining</b>
      </div>
      {batch.remainingCount>0 && <form className="stack" onSubmit={e=>{e.preventDefault();act('redeem');}}>
        <label>6-digit pickup code
          <input className="code" inputMode="numeric" required autoComplete="off" value={code}
            onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} pattern="[0-9]{6}" placeholder="••••••"/>
        </label>
        <button className="primary" disabled={busy || code.length!==6}>Verify and hand over</button>
      </form>}
      <div className="row">
        {snapshot.hasFeaturedReservation && <button disabled={busy} onClick={()=>act('simulateScanFeatured')}><ScanLine/>Demo scan</button>}
        {snapshot.hasLastRedeemedForReplay && <button disabled={busy} onClick={()=>act('replayLastScan')}>Replay last scan</button>}
      </div>
    </>:<>
      <span className="kicker">Shared delivery · {offer.residenceShort}</span>
      <h1>{transit?'On the way':packed?'Ready to collect':'Waiting for the kitchen'}</h1>
      <div className={'route'+(transit?' moving':'')} aria-hidden="true">
        <Store size={36}/><div><Bike size={38}/></div><MapPin size={36}/>
      </div>
      <div className="between"><b>{offer.kitchenName}</b><b>Counter A</b></div>
      <p>{batch.lockedQuantity?batch.lockedQuantity+' sealed packs · '+offer.pickupPoint:'Wait for the final count and packing before collection.'}</p>
      {(packed || transit) && <button className="primary" disabled={busy} onClick={()=>act(packed?'collectBatch':'confirmHandoff')}>{packed?'Collect batch':'Confirm handoff'}</button>}
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}