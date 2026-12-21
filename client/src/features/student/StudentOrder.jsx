import {sideArt} from '../../components/PlatePreview.jsx';
import {useEffect,useState} from 'react';
import {Link,Navigate,useLocation,useNavigate} from 'react-router-dom';
import {CircleCheck, Bike, CookingPot, MapPin} from 'lucide-react';
import {useDemo} from '../../app/DemoContext.jsx';
import {QrCodeBox} from '../../components/QrCodeBox.jsx';
import {BatchProgress} from '../../components/BatchProgress.jsx';
import {PlatePreview} from '../../components/PlatePreview.jsx';
import {formatINR} from '../../lib/currency.js';
import {formatISTTimeShort} from '../../lib/clock.js';
import {PickupInfo} from './StudentHome.jsx';

function Journey({batch}) {
  const stage=batch.inTransitAt?1:0;
  const steps=[
    [CookingPot,'Kitchen',[[batch.confirmedAt,'Ticket issued'],[batch.preparingAt,'Preparation started'],[batch.packedAt,'Packed']]],
    [Bike,'On the way',[[batch.inTransitAt,'Batch collected']]],
    [MapPin,'Pickup',[[batch.atCounterAt,'Counter open']]],
  ];
  return <ol className="journey">{steps.map(([Icon,title,events],i)=>
    <li key={title} aria-current={i===stage?'step':undefined}><Icon/><b>{title}</b>
      {events.map(([time,text])=>time && <small key={text}>{formatISTTimeShort(time)} · {text}</small>)}</li>)}</ol>;
}

export function StudentOrder() {
  const {snapshot,studentView}=useDemo();
  const location=useLocation();
  const navigate=useNavigate();
  const [state]=useState(location.state);
  // Keep the rolling minimum on the receipt, but consume the animation on this visit.
  useEffect(()=>{
    if(location.state?.join) navigate('/student/order',{replace:true,state:null});
  },[location.state,navigate]);
  const {batch,offer}=snapshot;
  const r=studentView?.reservation;
  if(!snapshot.hasFeaturedReservation || !batch || !offer) return <Navigate to="/student" replace/>;
  if(!r || r.batchId!==batch.batchId) return <p role="status">Loading your receipt…</p>;
  const price=formatINR(r.amountPaise);
  const failed=batch.state==='CANCELLED';
  const collected=r.fulfilmentState==='COLLECTED' || snapshot.featuredReservationState?.fulfilmentState==='COLLECTED';
  const code=r.pickupCredential;
  if(failed || collected) return <section className="result" role="status">
    <PlatePreview sideKey={offer.sideKey} dishName={offer.dishName} showSide={collected}/>
    <div className="stack">
      {failed ? <>
        <span className="kicker">Batch cancelled</span>
        <h1>{batch.lockedQuantity} joined. We needed {batch.minimum}.</h1>
        <h2>No food was prepared</h2>
        <strong className="good row"><CircleCheck/>{price} {r.paymentState==='REFUNDED'?'refunded':'refund pending'}</strong>
        <p>Your mess dinner is still available for ₹0 extra.</p>
        <Link className="row back" to="/student">Back to dinner →</Link>
      </>:<>
        <CircleCheck size={46} className="good"/><h1>Collected · Enjoy dinner</h1>
        <p>1 × {offer.dishName} · {price} simulated payment</p>
        <b>{offer.pickupPoint} · {formatISTTimeShort(r.collectedAt)}</b>
      </>}
    </div>
  </section>;
  if(batch.state==='AT_COUNTER' && code) return <section className="collection" role="status">
    <span className="kicker">Ready to collect</span>
    <h1>{offer.pickupPoint}</h1>
    <p>Pickup {offer.pickupWindowDisplay}</p>
    <QrCodeBox token={code.token} codeLabel={code.code}/>
    <strong className="pickup-code-display">{code.code}</strong>
    <p>Show the QR or six-digit code once for your {offer.dishName.toLowerCase()}.</p>
  </section>;
  const open=batch.state==='OPEN';
  const justPaid=state?.join===r.reservationId;
  const crossed=r.crossedMinimum ?? (justPaid && state.crossed);
  return <section className={'stack '+(open?'slip':'tracking')} role="status">
    <span className="good row"><CircleCheck/>{price} simulated payment confirmed</span>
    <h1>{open ? crossed?'You made it '+batch.minimum:'You’re in' : 'Dinner confirmed'}</h1>
    {open ? <><BatchProgress batch={batch} crossed={crossed && justPaid}/>
      <b>Final count at {offer.cutoffDisplay}</b>
      {batch.neededForMinimum>0 && <p>Under {batch.minimum} by cutoff? Your {price} is refunded.</p>}</> :
      <Journey batch={batch}/>}
    <div className="row product"><img src={sideArt(offer.sideKey)} alt=""/>
      <div><h2>1 × {offer.dishName}</h2><p>{offer.portion} · {offer.kitchenName}</p></div></div>
    <PickupInfo offer={offer}/>
    <small>Your single-use code appears when the batch reaches the counter.</small>
  </section>;
}