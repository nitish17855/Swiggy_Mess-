import { CircleCheck } from 'lucide-react';

export function BatchProgress({batch, crossed=false}) {
  const {paidCount:n, minimum, capacity, spotsLeft, state} = batch;
  const met = n>=minimum;
  return <div className={'progress'+(met?' met':'')} aria-live="polite">
    <div className="between">
      <strong>{met && <CircleCheck size={19}/>}
        {n===capacity ? `Full · ${n} of ${capacity}` : met ?
          state==='OPEN' ? `Minimum met · ${spotsLeft} ${spotsLeft===1?'spot':'spots'} left` : `${n} portions confirmed`
          : <>{n} joined · <em>{minimum-n} more needed</em></>}</strong>
      <span>{met?n+' joined':'Minimum '+minimum}</span>
    </div>
    <div className="marks" role="img" aria-label={`${n} joined, minimum ${minimum}, capacity ${capacity}`}>
      {Array.from({length:minimum},(_,i)=>
        <svg key={i} className={i<n?'filled'+(crossed && i===minimum-1?' final':''):''} viewBox="0 0 24 20" aria-hidden="true">
          <path d="M2 7h20c0 6-4 10-10 10S2 13 2 7Z" strokeWidth="2" strokeLinejoin="round"/>
          <path d="M5 3.5h14M9 18h6" strokeWidth="2" strokeLinecap="round"/>
        </svg>)}
    </div>
  </div>;
}