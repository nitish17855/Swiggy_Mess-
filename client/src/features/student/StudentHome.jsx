import {attribution} from '../../lib/source.js';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Clock3, MapPin, ShieldCheck, ChevronDown } from 'lucide-react';
import { useDemo } from '../../app/DemoContext.jsx';
import { PlatePreview } from '../../components/PlatePreview.jsx';
import { BatchProgress } from '../../components/BatchProgress.jsx';
import { Sheet } from '../../components/Sheet.jsx';
import { api } from '../../lib/api.js';
import { formatINR } from '../../lib/currency.js';

export function PickupInfo({offer}) {
  return <p className="info"><MapPin/> <span>Pickup <b>{offer.pickupWindowDisplay.replace(' IST','')}</b> · {offer.pickupPoint.replace(' · ', ', ')}</span></p>;
}

export function StudentHome() {
  const {snapshot, refreshAll, announce} = useDemo();
  const {offer, batch, messOnlyPreference:kept, hasFeaturedReservation:reserved} = snapshot;
  const [preview, setPreview] = useState(null);
  const [sheet, setSheet] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const available = offer && batch?.state==='OPEN' && batch.spotsLeft>0 && !reserved;
  const side = reserved ? batch?.state!=='CANCELLED' : available && (preview ?? !kept);
  const price = formatINR(offer?.campusPricePaise);
  async function save(messOnly) {
    setBusy(true);
    setError('');
    const result = await api.setPreference(messOnly);
    if (result.ok) {
      await refreshAll({force:true});
      setPreview(null);
      announce(messOnly?'Mess dinner kept at ₹0 extra.':'Add-on preview restored.');
    } else setError(result.error.message);
    setBusy(false);
  }
  return <section className="home">
    <div className="headline">
      <div className="location"><MapPin size={17}/>{offer?.residenceShort || 'Hostel H'} · Dinner tonight</div>
      <h1>{available ? <>Keep the rice. <em>Change the curry.</em></> : reserved ? 'Your dinner' : 'Tonight’s mess dinner'}</h1>
    </div>
    <PlatePreview sideKey={offer?.sideKey} dishName={offer?.dishName} showSide={side} items={snapshot.messItems}/>
    <div className={offer?.pairingReason ? "order proposed":"order"}>
      {offer && batch ? <>
        <div className="between dish">
          <div><h2><span className="veg" role="img" aria-label="Vegetarian"/>{offer.dishName}</h2>
            <p>{offer.portion} · {offer.spiceLabel}</p>
            <p>{offer.kitchenName} · {attribution(offer)}</p>
          </div><strong className="price">{price}</strong>
        </div>
        {available && <div className="choices" role="group" aria-label="Preview dinner">
          {[false,true].map(on=><button key={String(on)} aria-pressed={side===on} onClick={()=>setPreview(on)}>
            {side===on && <Check size={17}/>} {on?'With '+(offer.sideKey || 'chana')+' · '+price:'Mess only · ₹0 extra'}</button>)}
        </div>}
        {offer.pairingReason && <details className="rationale"><summary>Why this side? · Simulated offer</summary>
          <p>{offer.pairingReason} {offer.kitchenName} appeared in {attribution(offer)}. The photo, {offer.portion} portion and {price} price illustrate the pilot. There is no restaurant agreement.</p>
        </details>}
        {batch.state==='OPEN' && <BatchProgress batch={batch}/>}
        {available ? <div className="facts">
          <p className="info"><Clock3/>Join by {offer.cutoffDisplay}</p>
          <PickupInfo offer={offer}/>
          <p className="info"><ShieldCheck/>Under {batch.minimum} by cutoff? Your {price} is refunded.</p>
        </div> : !reserved && <p>Ordering {batch.state==='OPEN'?'is full':'has closed'}. Your dinner is still available at ₹0 extra.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="buy">
          {reserved ? <Link className="primary" to="/student/order">View my reservation <ArrowRight/></Link> :
            available && side ? <Link className="primary" to="/student/review">Review add-on · {price}<ArrowRight size={20}/></Link> :
              kept ? <div className="between good"><b>Dinner kept · ₹0 extra</b><button disabled={busy} onClick={()=>save(false)}>Undo</button></div> :
                <button className="primary" disabled={busy} onClick={()=>save(true)}>Keep my dinner · ₹0 extra</button>}
        </div>
        <div className="links">{['Ingredients','Terms & refunds'].map(name=>
          <button className="text" key={name} onClick={()=>setSheet(name)}>{name}<ChevronDown size={16}/></button>)}</div>
        <Sheet open={!!sheet} title={sheet} onClose={()=>setSheet('')}>
          {sheet==='Ingredients'?<><p>{offer.ingredients}</p><p>{offer.allergenNotice}</p></>:<>
            <p>Previewing the bowl is free. Each person pays for one sealed {offer.portion} portion. All payments and orders are simulated.</p>
            <p>The kitchen gets one ticket at {offer.cutoffDisplay} if {batch.minimum}–{batch.capacity} people join. Below {batch.minimum}, everyone gets a full refund.</p>
            <PickupInfo offer={offer}/><p>Show your single-use QR or six-digit code when the batch arrives. The counter and kitchen terms are illustrative.</p>
          </>}
        </Sheet>
      </> : <><h2>{snapshot.suggestions?.length===0?'No extra side needed tonight':'No add-on open yet'}</h2>
        <p>Your mess dinner is available for ₹0 extra.</p></>}
    </div>
  </section>;
}