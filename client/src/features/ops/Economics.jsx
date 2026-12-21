import {useRef, useState, useLayoutEffect} from 'react';
import {SlidersHorizontal} from 'lucide-react';
import {formatINR as money} from '../../lib/currency.js';
import {computeEconomics} from '../../lib/economics.js';
import {Sheet} from '../../components/Sheet.jsx';
import './economics.css';

export function Today({batch, offer}) {
  if (!batch || !offer) return <div className="today">No batch open · No payments</div>;
  const {state,paidCount:n,minimum,lockedQuantity,refundPendingCount} = batch;
  const open = state==='OPEN';
  const cancelled = state==='CANCELLED';
  const short = n<minimum;
  const amount = money(batch.committedPaise ?? (lockedQuantity ?? n)*offer.campusPricePaise);
  return <div className="today" role="status">
    <div><span className="kicker">Tonight’s batch</span>
      <strong>{cancelled ? lockedQuantity+' joined · Cancelled' : open ?
        n+' paid · '+(short ? (minimum-n)+' short of minimum':'Minimum met') : lockedQuantity+' confirmed'}</strong></div>
    <b className={cancelled || short?'loss':'good'}>{open ?
      'At cutoff now → '+(short ? 'cancel and refund '+amount : 'issue one kitchen ticket') :
      cancelled ? (refundPendingCount ? amount+' refund pending' : amount+' refunded')+' · No sales or trip' :
        'One kitchen ticket · '+amount+' collected'}</b>
  </div>;
}

function Curve({model, select}) {
  const {minimum,capacity,quantity,perPortionPaise:unit,sharedTripAndHandoffPaise:shared,breakEvenPortions:be}=model;
  const ref=useRef(null);
  const [width,resize]=useState(650);
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(([e])=>resize(Math.max(280,Math.floor(e.contentRect.width))));
    observer.observe(ref.current);
    return ()=>observer.disconnect();
  },[]);
  const small=width<510;
  const value=n=>n*unit-shared;
  const min=Math.min(0,value(1),value(capacity));
  const max=Math.max(0,value(1),value(capacity));
  const rough=Math.max(1,(max-min)/4);
  const scale=10**Math.floor(Math.log10(rough));
  const step=[1,2,2.5,5,10].map(v=>Math.ceil(v*scale)).find(v=>v>=rough);
  const low=Math.floor(min/step)*step;
  const high=Math.max(low+step,Math.ceil(max/step)*step);
  const ticks=Array.from({length:1+(high-low)/step},(_,i)=>low+i*step);
  const left=Math.max(...ticks.map(v=>String(v/100).length))*9+14;
  const right=width-16;
  const bottom=small?155:180;
  const x=n=>left+(right-left)*(n-1)/(capacity-1);
  const y=v=>14+(high-v)*(bottom-14)/(high-low);
  function move(e) {
    const px=e.clientX-ref.current.getBoundingClientRect().left;
    select(Math.max(1,Math.min(capacity,Math.round(1+(px-left)*(capacity-1)/(right-left)))));
  }
  const beText=be===null?'Unreachable':be>capacity?be+' (outside plot)':be;
  return <div className="curve" ref={ref}>
    <div className="keys"><span>Contribution (₹)</span><span className="good">Break-even {beText}</span><em>Minimum {minimum}</em></div>
    <svg width="100%" height={bottom+38} viewBox={`0 0 ${width} ${bottom+38}`}
      role="img" aria-label={`Projected contribution at ${quantity} portions ${money(value(quantity))}. Break-even ${beText}. Minimum ${minimum}. Adjust the quantity slider to inspect values.`}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);move(e);}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e);}}>
      {ticks.map(t=><g key={t}>
        <line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke={t?'#e3e6e2':'#525953'} strokeWidth={t?1:1.6}/>
        <text x={left-10} y={y(t)+5} textAnchor="end">{t/100}</text>
      </g>)}
      {[1,5,10,15,20].map(n=><text key={n} x={x(n)} y={bottom+26} textAnchor="middle">{n}</text>)}
      <path d={`M${x(minimum)} 6V${bottom+4}`} stroke="#bf3900" strokeDasharray="4 4" strokeWidth="2"/>
      <path d={`M${left} ${y(value(1))}L${x(minimum)} ${y(value(minimum))}`} fill="none" stroke="#737c76" strokeWidth="3" strokeDasharray="7 6"/>
      <path d={`M${x(minimum)} ${y(value(minimum))}L${right} ${y(value(capacity))}`} stroke="#bf3900" strokeWidth="4" strokeLinecap="round"/>
      {be>=1 && be<=capacity && <circle cx={x(be)} cy={y(value(be))} r="6" stroke="#106243" strokeWidth="3" fill="white"/>}
      <circle cx={x(quantity)} cy={y(value(quantity))} r="9" stroke="white" strokeWidth="3" fill="#bf3900"/>
    </svg>
    <small>Dashed line · Only if fulfilled below the minimum</small>
  </div>;
}

function decision(m) {
  const {quantity:n,minimum,capacity,breakEvenPortions:be,batchContributionPaise:net,perPortionPaise:unit}=m;
  if (unit<0 || m.cannotBreakEven) return 'No positive batch size covers the costs.';
  if (be>capacity) return `Break-even needs ${be} portions. This batch holds ${capacity}.`;
  if (n<minimum) return `Below ${minimum}, cancel and refund at cutoff.`;
  if (net<0) return `Break-even needs ${be} portions. This scenario is ${be-n} short.`;
  if (net===0) return 'Collections exactly cover the modelled costs.';
  if (net%n===0) return `At ${n} portions, another ${money(net/n)} per serving removes the entire margin.`;
  return `At ${n} portions, another ${money(net)} in total costs removes the entire margin.`;
}

function BookedTerms({batch,offer}) {
  if (!batch || !offer) return null;
  const n=batch.lockedQuantity ?? batch.paidCount;
  if (batch.state==='CANCELLED' || n<batch.minimum) return <p>
    {batch.state==='CANCELLED'?'Cancelled':'At cutoff now, the batch would be cancelled'} · {money(batch.committedPaise ?? n*offer.campusPricePaise)} in refunds, no fulfilled sales and no trip.
  </p>;
  const booked=computeEconomics({...offer,quantity:n,customerPricePaise:offer.campusPricePaise});
  return <p>At the booked terms for {n} portions, {money(booked.customerPaymentsPaise)} in payments less {money(booked.kitchenPayoutTotalPaise)} for the kitchen, {money(booked.otherVariableTotalPaise)} in other costs and {money(booked.sharedTripAndHandoffPaise)} shared leaves {money(booked.batchContributionPaise)} if fulfilled.</p>;
}

function Breakdown({model:m}) {
  const net=m.batchContributionPaise;
  const cost=m.customerPaymentsPaise-net;
  const parts=[['Kitchen',m.kitchenPayoutTotalPaise],['Other costs',m.otherVariableTotalPaise],['Shared trip',m.sharedTripAndHandoffPaise]];
  if(net>=0) parts.push(['Contribution',net]);
  return <div className="breakdown">
    <b>{money(m.customerPaymentsPaise)} collected</b>
    {net<0 && <><div className="bar"><i style={{width:(100*m.customerPaymentsPaise/cost)+'%',background:'#525953'}}/></div>
      <b>{money(cost)} total costs</b></>}
    <div className="bar" aria-hidden="true">{parts.map(([label,v])=>
      <i key={label} style={{width:(100*v/Math.max(cost,m.customerPaymentsPaise))+'%'}}/>)}</div>
    <dl>{parts.map(([label,v])=><div key={label}><dt>{label}</dt><dd>{money(v)}</dd></div>)}
      {net<0 && <div className="loss"><dt>Shortfall</dt><dd>{money(-net)}</dd></div>}
    </dl>
    <p className="decision">{decision(m)}</p>
  </div>;
}

export function Economics({snapshot}) {
  const {offer,batch}=snapshot;
  const [quantity,select]=useState(15);
  const [payout,setPayout]=useState('43');
  const [trip,setTrip]=useState('120');
  const [details,setDetails]=useState(false);
  const valid=[payout,trip].every(v=>/^\d{1,4}(\.\d{1,2})?$/.test(v));
  const model=computeEconomics({quantity,customerPricePaise:offer?.campusPricePaise??5900,
    kitchenPayoutPaise:Math.round(Number(payout)*100),otherVariableCostPaise:offer?.otherVariableCostPaise??600,
    sharedTripAndHandoffPaise:Math.round(Number(trip)*100),minimum:batch?.minimum??15,capacity:batch?.capacity??20});
  const net=model.batchContributionPaise;
  function preset(n=15,cost='43') {select(n);setPayout(cost);setTrip('120');}
  return <>
    <Today {...snapshot}/>
    <section className="economics">
      <div className="question">
        <span className="kicker">Illustrative model</span>
        <h1>When does a batch pay for itself?</h1>
        {valid && <p>{money(model.kitchenPayoutPaise)} kitchen payout · {money(model.sharedTripAndHandoffPaise)} shared cost</p>}
      </div>
      {valid && <>
        <div className="projection" aria-live="polite">
          <strong className={(net<0?'loss':'good')+(money(net).length>8?' large-sum':'')}>{net>0?'+':''}{money(net)}</strong>
          <b>Projected contribution at {quantity} {quantity===1?'portion':'portions'}</b>
          {quantity<model.minimum && <em>Only if fulfilled · below policy minimum</em>}
        </div>
        <Curve model={model} select={select}/>
        <Breakdown model={model}/>
      </>}
      <div className="model-controls">
        <label className="slider">Portions <span>{quantity}</span>
          <input aria-label="Portions" type="range" min="1" max={model.capacity} value={quantity} onChange={e=>select(+e.target.value)}/></label>
        <div className="presets">
          {[[15,'43','15 portions'],[20,'43','20 portions'],[15,'48','Higher kitchen cost']].map(([n,cost,name])=>
            <button key={name} aria-pressed={quantity===n && payout===cost && trip==='120'} onClick={()=>preset(n,cost)}>{name}</button>)}
        </div>
        <details><summary><SlidersHorizontal size={16}/> Edit assumptions</summary>
          <div className="assume">
            <label>Kitchen payout (₹)<input inputMode="decimal" value={payout} onChange={e=>setPayout(e.target.value)}/></label>
            <label>Shared cost (₹)<input inputMode="decimal" value={trip} onChange={e=>setTrip(e.target.value)}/></label>
            <button onClick={()=>preset()}>Reset</button>
          </div>
          <small>Scenario only. Paid terms stay fixed.</small>
        </details>
        {!valid && <p role="alert">Enter ₹0–₹9,999.99 with up to two decimal places.</p>}
      </div>
      {valid && <button className="text calculation" onClick={()=>setDetails(true)}>See calculation ↗</button>}
    </section>
    <Sheet open={details} onClose={()=>setDetails(false)} title="Calculation">
      <p>Per serving, {money(model.customerPricePaise)} less {money(model.kitchenPayoutPaise)} for the kitchen including packaging and {money(model.otherVariableCostPaise)} in other costs leaves {money(model.perPortionPaise)}.</p>
      <b>{quantity} × {money(model.perPortionPaise)} − {money(model.sharedTripAndHandoffPaise)} = {money(net)}</b>
      <p>{model.maxPayoutAtMinimumPaise<0?'No non-negative kitchen payout covers costs at the minimum.':`Maximum kitchen payout at ${model.minimum} portions is ${money(model.maxPayoutAtMinimumPaise)} each.`}</p>
      <BookedTerms batch={batch} offer={offer}/>
      <p>Collections are student payments. The model excludes setup, failed payment and refund costs, and displaced full orders. Cancellation costs are unknown.</p>
      <p>For the pilot, compare total incremental contribution per eligible resident against comparable control dinners.</p>
    </Sheet>
  </>;
}
