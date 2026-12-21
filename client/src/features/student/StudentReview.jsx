import {sideArt} from '../../components/PlatePreview.jsx';
import {useRef,useState} from 'react';
import {ArrowLeft, ShieldCheck} from 'lucide-react';
import {Link, Navigate, useNavigate} from 'react-router-dom';
import {useDemo} from '../../app/DemoContext.jsx';
import {api,createAttemptKey} from '../../lib/api.js';
import {formatINR} from '../../lib/currency.js';
import {PickupInfo} from './StudentHome.jsx';

export function StudentReview() {
  const {snapshot,refreshAll,announce}=useDemo();
  const {offer,batch,generation}=snapshot;
  const navigate=useNavigate();
  const inFlight=useRef(false);
  const [key,setKey]=useState(createAttemptKey);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  if(snapshot.hasFeaturedReservation && !pending) return <Navigate to="/student/order" replace/>;
  const back=<Link className="row back" to="/student"><ArrowLeft size={18}/>Back to dinner</Link>;
  if(!offer || batch?.state!=='OPEN' || !batch.spotsLeft) return <section className="slip stack">
    {back}<h1>Ordering unavailable</h1><p>Your mess dinner stays available at ₹0 extra.</p></section>;
  const price=formatINR(offer.campusPricePaise);
  async function pay(){
    if(inFlight.current) return;
    inFlight.current=true;
    setPending(true);
    setError('');
    const res=await api.createReservation({batchId:batch.batchId,generation,idempotencyKey:key});
    if(!res.ok){
      setError(res.error.message);
      if(res.status===402) setKey(createAttemptKey());
      await refreshAll();
      inFlight.current=false;
      setPending(false);
      return;
    }
    await refreshAll();
    announce('Payment simulated. '+res.data.paidCount+' joined.');
    navigate('/student/order',{replace:true,state:{join:res.data.reservationId,crossed:res.data.paidCount===res.data.minimum}});
  }
  return <section className="slip stack">
    {back}<h1>Review add-on</h1>
    <div className="row product">
      <img src={sideArt(offer.sideKey)} alt=""/>
      <div><h2>1 × {offer.dishName}</h2><p>{offer.portion} · {offer.spiceLabel}</p><p>{offer.kitchenName}</p></div>
    </div>
    <PickupInfo offer={offer}/>
    <p className="info"><ShieldCheck/>If fewer than {batch.minimum} join by {offer.cutoffDisplay}, your {price} is refunded.</p>
    <div className="between total"><b>Total for one portion</b><strong className="price">{price}</strong></div>
    {error && <p role="alert">{error}</p>}
    <p>Demo payment · No money will move.</p>
    <button className="primary" disabled={pending} onClick={pay} aria-live="polite">
      {pending?'Simulating payment…':error?'Retry simulated '+price+' payment':'Simulate '+price+' payment'}
    </button>
  </section>;
}