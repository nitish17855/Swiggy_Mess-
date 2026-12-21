import {useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {Sheet} from '../../components/Sheet.jsx';
import {Check,Search,ChevronRight,Activity,Pencil,Clock3,CircleAlert,MapPin,ArrowRight,ArrowLeft,Link2,ChevronDown} from 'lucide-react';
import {useDemo} from '../../app/DemoContext.jsx';
import {api} from '../../lib/api.js';
import {sourceName} from '../../lib/source.js';
import {formatISTTimeShort} from '../../lib/clock.js';
import {formatINR} from '../../lib/currency.js';
import {PlatePreview} from '../../components/PlatePreview.jsx';
import {Economics,Today} from './Economics.jsx';
import './operator.css';

function Batch({snapshot}) {
  const {batch,offer,events}=snapshot;
  return <><Today {...snapshot}/>
    <div className="ops-columns">
      <section className="stack">
        <h1>Batch ledger</h1>
        {batch ? <>
          <h2>{offer.dishName} · {formatINR(offer.campusPricePaise)} each</h2>
          <p>{offer.kitchenName} · {offer.portion} · {offer.pickupPoint}</p>
          <dl>{[
            ['Status',batch.state.replaceAll('_',' ')],
            ['Minimum / capacity',batch.minimum+' / '+batch.capacity],
            ['Kitchen tickets',snapshot.ticketCount],['Shared trips',snapshot.tripCount],
            ['At counter',batch.handoffCount],['Collected',batch.collectedCount],
            ['Refunds pending',batch.refundPendingCount],['Refunds complete',batch.refundedCount]
          ].map(([key,value])=><div className="between ledger" key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        </>:<Link className="back" to="/operator">Find a side →</Link>}
      </section>
      <section><h2>Activity</h2>
        {[...events].reverse().map((e,i)=><div className="event" key={i}><b>{formatISTTimeShort(e.timeIso)}</b><p>{e.message}</p></div>)}
      </section>
    </div></>;
}

function Trace({status,selected,candidate,reason,matched,published}) {
  const entries=(status?.inspectorLog || []).filter(e=>status.allowedTools.includes(e.tool));
  const local=status?.sourceMode==='mock';
  const fixture=local && !status.localTransportAvailable;
  const count=entries.filter(e=>e.invoked!==false).length;
  const connection=status?.discoveryFault?'Simulated outage':fixture?'Transport unavailable':
    local?'SDK connected':!status?.connected?'Disconnected':entries[0]?.ok===false?'Last attempt failed':
      status.lastSuccess?'Tool response received':'Signed in · awaiting search';
  return <details className="inspector">
    <summary><Activity size={18}/>How we found it<span>MCP · {count} {count===1?'call':'calls'}</span></summary>
    <div className="between"><strong>MCP activity</strong><small>{connection}</small></div>
    <p>{sourceName(status)} · {fixture?'Direct fixtures':local?'In-memory transport':'Streamable HTTP'}</p>
    {!entries.length && <p>Search for a restaurant to see the discovery steps here.</p>}
    {!!entries.length && entries.length>6 && <small>Latest six attempts</small>}
    {entries.slice(0,6).reverse().map(e=><div className="trace" key={e.id}>
      {e.ok?<Check className="good" size={17} aria-label="Complete"/>:<CircleAlert className="loss" size={17} aria-label="Failed"/>}
      <b>{e.tool}</b><span>{e.ok?e.resultCount+' result'+(e.resultCount===1?'':'s'):e.invoked===false?'Blocked':'Failed'}</span>
      <small>{e.durationMs} ms</small>
    </div>)}
    <div className="impact">
      <b>{selected?.name || candidate?.restaurantName || candidate?.kitchenName || 'Choose a kitchen'}{candidate?' → '+(candidate.name || candidate.dishName):''}</b>
      <p>{candidate ? reason : matched?'No eligible result selected. The student offer has not changed.':'Choose an open restaurant to check its menu.'}</p>
      {candidate && <small>{published && candidate.dishName && !candidate.draftId?'Published to Student': 'Proposed side only'} · {candidate.pairing?.eligible || candidate.dishName?'Verified menu item, kitchen, stock and vegetarian status.':''}</small>}
    </div>
  </details>;
}

function Categories({menu,load,busy}) {
  const {page,hasMore}=menu.pagination;
  return <div className="menu">
    {!menu.categories.length && <p>No categories returned.</p>}
    {menu.categories.map((cat,i)=><details key={cat.id+i}>
      <summary>{cat.name}</summary>
      {[cat,...cat.subcategories].map((group,j)=><div key={group.id+j}>
        {group!==cat && <b>{group.name}</b>}
        {group.items.map((item,index)=><p key={index}>{item.name} · {item.retailPriceDisplay} · {item.isVeg===true?'Veg':item.isVeg===false?'Non-veg':'Diet unverified'} · {item.inStock}</p>)}
        {group.hasMoreItems && <small>Partial list. Search this kitchen for more dishes.</small>}
      </div>)}
    </details>)}
    <div className="row">
      {page>1 && <button disabled={busy} onClick={()=>load(page-1)}>Previous categories</button>}
      {hasMore && <button disabled={busy} onClick={()=>load(page+1)}>Next categories</button>}
    </div>
  </div>;
}

const authHelp={
  CALLBACK_ORIGIN:'Open this site using the localhost address registered with Swiggy.',
  PROVIDER_DENIED:'Sign-in was cancelled. You can try again.',
  SESSION_MISMATCH:'Finish signing in using the same browser and localhost address.',
  OAUTH_DISCOVERY_FAILED:'Could not reach Swiggy or register this callback. Check the connection and Food access.',
  CALLBACK_REJECTED:'Swiggy did not accept this sign-in address. Check your Food access and approved callback.',
  REGISTRATION_FAILED:'Swiggy could not register this app. Check access or try again later.',
};
const titleCase=s=>s ? s[0].toUpperCase()+s.slice(1) : '';

function Pairing({auth,reason}) {
  const {snapshot,foodStatus:status,refreshAll,refreshFoodStatus,runDemoAction,switchScene,announce}=useDemo();
  const {batch,draft,generation,messItems,suggestions=[]}=snapshot;
  const [query,setQuery]=useState('North Indian');
  const [results,setResults]=useState(null);
  const [selected,setSelected]=useState(null);
  const [menu,setMenu]=useState(null);
  const [dishes,setDishes]=useState(null);
  const [chosen,setChosen]=useState(null);
  const [target,setTarget]=useState(suggestions[0]?.query || '');
  const [editor,setEditor]=useState(false);
  const [ingredients,setIngredients]=useState(messItems.join(', '));
  const [error,setError]=useState('');
  const [busy,setBusy]=useState('');
  const [published,setPublished]=useState(Boolean(!snapshot.discoveryFault && snapshot.offer?.pairingReason && snapshot.offer.sourceMode===status?.sourceMode));
  const [resume,setResume]=useState(!snapshot.discoveryFault);
  const local=status?.sourceMode==='mock';
  const signedIn=!!status && !local && status.connected;
  const available=dishes?.items.filter(d=>d.pairing?.eligible) || [];
  const match=available.find(d=>d.sourceSelectionId===chosen);
  const saved=(local || signedIn) && draft && draft.sourceMode===status?.sourceMode &&
    ((!results && resume) || draft.sourceSelectionId===match?.sourceSelectionId);
  const candidate=match || (saved && draft) || (published && snapshot.offer);
  const impact=candidate?.pairing?.reason || candidate?.pairingReason;
  const plan=suggestions.find(s=>s.query===target);
  const campus=status?.locationLabel || 'NIT Jamshedpur';
  const legacy=local && !status.canEnableSwiggy;
  const step=published || candidate ? 3 : results ? 2 : 1;
  const canSearch=local || signedIn;
  function clearSelection(){
    setSelected(null); setMenu(null); setDishes(null); setChosen(null);
    setPublished(false); setResume(false); setError('');
  }
  function startOver(){clearSelection();setResults(null);}
  async function run(label,task){
    if(busy) return;
    setError('');
    setBusy(label);
    try{await task();}
    catch(err){setError(err.message || 'Something went wrong. Please retry.');}
    finally{setBusy('');}
  }
  async function call(task,discovery=false){
    const res=await task;
    if(discovery) await refreshFoodStatus();
    if(!res.ok) throw new Error(res.error.message);
    return res.data;
  }
  function changeSource(action){
    run('Changing source…',async()=>{await call(action());await refreshAll();startOver();});
  }
  function connect(){
    // A browser tab may still be served by the previous demo process, with paid reservations.
    if(legacy){
      window.location.assign('http://localhost:4182/operator');
      return;
    }
    run('Opening Swiggy…',async()=>{
      const info=await call(api.enableSwiggy());
      if(!info.sourceMode || info.sourceMode==='mock') throw new Error('Could not switch to Swiggy.');
      const callback=status.redirectUri && new URL(status.redirectUri);
      const origin=callback?.hostname==='localhost' && callback.port===window.location.port ? callback.origin : window.location.origin;
      window.location.assign(origin+'/api/connect/swiggy/start');
    });
  }
  function saveMenu(e){
    e.preventDefault();
    const names=ingredients.split(/[,\n]/).map(s=>s.trim()).filter(Boolean);
    if(!names.length || names.length>10 || names.some(n=>n.length>45 || !/^(?:\d{1,2} )?[\p{L}][\p{L}\p{M} &()'-]*$/u.test(n))){
      setError('Enter 1–10 food names, separated by commas. Use up to 45 characters each.');
      return;
    }
    run('Saving dinner…',async()=>{
      await call(api.setMenu(generation,names));
      startOver();setEditor(false);await refreshAll();
    });
  }
  function findRestaurants(offset=0){
    run('Finding restaurants…',async()=>{
      startOver();
      const search=query.trim();
      const data=await call(api.searchRestaurants(search,offset),true);
      setResults({...data,query:search});
      announce(data.restaurants.length+' restaurants found.');
    });
  }
  async function fetchDishes(rest,side,offset=0){
    setDishes(null);setChosen(null);setResume(false);
    setBusy('Checking '+side+'…');
    const data=await call(api.searchDishes({restaurantId:rest.id,query:side,vegOnly:true,offset}),true);
    setDishes(data);
    const valid=data.items.filter(i=>i.pairing?.eligible);
    if(valid.length===1) setChosen(valid[0].sourceSelectionId);
    announce(valid.length+' eligible dishes.');
  }
  function choose(rest,page=1,browse=false){
    if(!rest.selectable || rest.availabilityStatus!=='OPEN') return;
    run('Opening the menu…',async()=>{
      clearSelection(); setSelected(rest);
      const data=await call(api.getRestaurantMenu({restaurantId:rest.id,page}),true);
      setMenu(data);
      if(!browse) await fetchDishes(rest,target);
    });
  }
  function changeSide(side){
    setTarget(side);
    if(selected && menu) run('Checking availability…',()=>fetchDishes(selected,side));
  }
  function saveOffer(open){
    run(open?'Publishing…':'Saving…',async()=>{
      const proposal=saved ? draft : (await call(api.createDraft({generation,sourceSelectionId:match.sourceSelectionId}))).draft;
      if(open){
        await call(api.openBatchFromDraft({generation,draftId:proposal.draftId}));
        startOver();setPublished(true);announce('Published to Student.');
      }
      await refreshAll();
    });
  }
  function editDinner(){setIngredients(messItems.join(', '));setError('');setEditor(true);}
  const chooseSide=plan && <label className="side-choice">
    <span>Suggested side</span>
    <select aria-label="Complementary side" disabled={!!busy} value={target} onChange={e=>changeSide(e.target.value)}>
      {suggestions.map(s=><option key={s.key} value={s.query}>{titleCase(s.query)}</option>)}
    </select><ChevronDown size={18}/>
  </label>;
  const authError=auth==='error' && !signedIn && !local;
  const details=selected && menu && <details className="browse">
    <summary>View restaurant menu</summary>
    <Categories menu={menu} busy={!!busy} load={page=>choose(selected,page,true)}/>
  </details>;
  const connectButton=local ?
    <button className="connect" disabled={!!busy} onClick={connect}><Link2 size={18}/>Connect Swiggy</button> :
    status?.remoteConfigured && <a className="primary connect" href="/api/connect/swiggy/start"><Link2 size={20}/>Connect Swiggy</a>;
  return <div className="planner">
    <div className="between planner-top">
      <span className="location"><MapPin size={17}/>{campus} · Hostel H</span>
      {local && connectButton}
      {signedIn && <button className="text" disabled={!!busy} onClick={()=>changeSource(api.disconnectSwiggy)}>Disconnect Swiggy</button>}
    </div>
    <section className="dinner">
      <div className="dinner-copy">
        {!published && <ol className="steps" aria-label="Dinner plan">
          {['Dinner','Restaurant','Preview'].map((label,i)=><li key={label} aria-current={step===i+1?'step':undefined} className={step>i+1?'done':''}>
            <span>{step>i+1?<Check size={14}/>:i+1}</span>{label}
          </li>)}
        </ol>}
        {step===1 && <>
          <h1>Tonight’s dinner</h1>
          <div className="meal-line"><p>{messItems.join(' · ')}</p>
            <button className="text" disabled={!!busy} onClick={editDinner}><Pencil size={14}/>{batch?'New dinner':'Edit menu'}</button>
          </div>
          {plan ? <div>{chooseSide}<p className="why">{plan.reason}</p></div> :
            <p>All three curries are already covered. Edit the menu to plan another dinner.</p>}
          {canSearch ? <>
            {plan && <button className="primary" disabled={!!busy} onClick={()=>findRestaurants()}><Search size={18}/>{local?'Find sample restaurants':'Find restaurants'}</button>}
            {local && <small className="under">{status.localTransportAvailable?'Local MCP simulator':'Offline fixtures'}</small>}
          </> : status && <>
            {!status.remoteConfigured && status.remoteIssues.map(issue=><p key={issue} role="alert">{issue}</p>)}
            {connectButton}
            <p className="under">{status.sourceMode==='staging'?'Use seeded Swiggy staging menus.':'Sign in to see restaurants near campus.'} No real orders.</p>
            <button className="text sample-link" onClick={()=>changeSource(api.useLocalExamples)} disabled={!!busy}>Try sample restaurants instead</button>
          </>}
        </>}
        {step===2 && !selected && <>
          <button className="text back-action" disabled={!!busy} onClick={startOver}><ArrowLeft size={16}/>Dinner</button>
          <h1>Pick a restaurant</h1>
          <p>We’ll check the menu for {target}.</p>
          <form className="search" onSubmit={e=>{e.preventDefault();findRestaurants();}}>
            <input required aria-label="Cuisine or restaurant" value={query} onChange={e=>setQuery(e.target.value)} maxLength={80}/>
            <button disabled={!!busy || !query.trim()}><Search size={17}/>Search</button>
          </form>
          <div>
            {!results.restaurants.length && <p>No matches. Try another cuisine or restaurant.</p>}
            {results.restaurants.map((r,i)=><button key={i} className="kitchen-option" disabled={!r.selectable || !!busy} onClick={()=>choose(r)}>
              <span><strong>{r.name}</strong><small>{[r.selectable?'Open':r.availabilityStatus==='CLOSED'?'Closed':'Unavailable',r.distanceKm!=null && r.distanceKm+' km',r.deliveryTimeRange || (r.deliveryTimeMinutes!=null && r.deliveryTimeMinutes+' min'),r.cuisines.slice(0,2).join(' · ')].filter(Boolean).join(' · ')}</small></span>
              {r.selectable && <ChevronRight size={20}/>}
            </button>)}
          </div>
          {results.nextOffset && results.query===query.trim() && <button disabled={!!busy} onClick={()=>findRestaurants(results.nextOffset)}>Next restaurants</button>}
        </>}
        {step===2 && selected && <>
          <button className="text back-action" disabled={!!busy} onClick={clearSelection}><ArrowLeft size={16}/>Change restaurant</button>
          <h1>{selected.name}</h1>
          {menu && chooseSide}
          {!busy && !menu && <button onClick={()=>choose(selected)}>Retry menu</button>}
          {menu && !dishes && !busy && <button className="primary" onClick={()=>changeSide(target)}>Find {target}</button>}
          {dishes && !available.length && <p role="status">No matching vegetarian {target} in stock. Try another side or restaurant.</p>}
          {available.length>1 && <div><h3>Choose a dish</h3>{available.map(item=>
            <button className="kitchen-option" key={item.sourceSelectionId} onClick={()=>setChosen(item.sourceSelectionId)}>
              <span>{item.name}<small>Veg · In stock · {item.retailPriceDisplay}</small></span><ChevronRight/>
            </button>)}</div>}
        </>}
        {candidate && <>
          {!published && <button className="text back-action" disabled={!!busy} onClick={results?clearSelection:startOver}><ArrowLeft size={16}/>{results?'Change restaurant':'Back to dinner'}</button>}
          {published && <b className="row good"><Check size={20}/>Published to students</b>}
          <h1>{candidate.name || candidate.dishName}</h1>
          <p className="from">{selected?.name || candidate.restaurantName || candidate.kitchenName} · {published?'Vegetarian':'Veg · In stock'}</p>
          <div className="offer-line"><b>₹59 <small>for 125 g</small></b><p>Simulated campus offer</p></div>
          {!published && <>
            <p>{impact}</p>
            {candidate.retailPriceVerified && <small>{candidate.retailPriceDisplay} on the restaurant menu · portion unspecified</small>}
            {saved && <b className="good">Draft saved</b>}
            {!batch && <button className="primary" disabled={!!busy} onClick={()=>saveOffer(true)}>Publish to students <ArrowRight size={18}/></button>}
            {batch && !saved && <button className="primary" disabled={!!busy} onClick={()=>saveOffer(false)}>Save draft</button>}
            {batch && <p>This dinner already has a batch. Start a new dinner to publish a different side.</p>}
          </>}
          {published && <>
            <p>{batch.paidCount} joined · Minimum {batch.minimum}</p>
            <Link className="primary" to="/student">View as student <ArrowRight size={18}/></Link>
            {snapshot.canSeed14 && <button disabled={!!busy} onClick={()=>run('Adding sample students…',async()=>{await call(runDemoAction('seed14'));await refreshAll();})}>Simulate 14 other residents joining</button>}
          </>}
        </>}
        {!published && selected && <>
          {dishes?.hasMore && <button disabled={!!busy} onClick={()=>run('Searching…',()=>fetchDishes(selected,target,dishes.nextOffset))}>More dishes</button>}
          <div className="choice-actions">
          {!batch && !saved && match && <button className="text" disabled={!!busy} onClick={()=>saveOffer(false)}>Save draft</button>}
          {available.length>1 && match && <button className="text" onClick={()=>setChosen(null)}>Choose another dish</button>}
          {match && <button className="text" onClick={()=>{setChosen(null);setDishes(null);}}>Change side</button>}
          </div>
          {details}
          {dishes?.items.some(d=>!d.pairing?.eligible) && <details>
            <summary>Why some dishes were excluded</summary>
            {dishes.items.filter(d=>!d.pairing?.eligible).map(d=><p key={d.sourceSelectionId}>{d.name} · {d.pairing?.reason}</p>)}
          </details>}
        </>}
        {authError && <p role="alert">{authHelp[reason] || 'Sign-in failed or expired. Connect again in this browser.'}</p>}
        {busy && <p className="row" role="status"><Clock3 size={18}/>{busy}</p>}
        {error && !editor && <p role="alert">{error}</p>}
        {snapshot.discoveryFault && <button disabled={!!busy} onClick={()=>changeSource(()=>runDemoAction('clearDiscoveryFault'))}>Restore discovery</button>}
      </div>
      <div className="dinner-photo">
        <PlatePreview showSide={!!candidate} sideKey={candidate?.pairing?.recipeKey || candidate?.sideKey} dishName={candidate?.name || candidate?.dishName}/>
        {candidate && <small>Illustrative serving · No restaurant agreement</small>}
      </div>
    </section>
    <div className="foot-tools">
      {batch && <div className="batch-note">
        {!published && <Link to="/student">{batch.paidCount} joined · View current dinner →</Link>}
        {(step!==1 || published) && <button className="text" disabled={!!busy} onClick={editDinner}>New dinner</button>}
      </div>}
      <Trace status={status} selected={selected} candidate={candidate} reason={impact} matched={!!dishes} published={published}/>
      <div className="planner-links">
        <span>{local?'Sample menus':sourceName(status)}</span>
        {signedIn && <button className="text" disabled={!!busy} onClick={()=>changeSource(api.useLocalExamples)}>Try sample menus</button>}
        <Link to="/operator?tab=batch">Batch</Link><Link to="/operator?tab=economics">Economics</Link>
      </div>
    </div>
    <Sheet open={editor} onClose={()=>{setEditor(false);setError('');}} title={batch?'Start a new dinner?':'What’s on the mess menu?'}>
      {batch ? <>
        <p>This clears the current simulated dinner, including its reservations and pickup codes.</p>
        <button className="primary" disabled={!!busy} onClick={()=>run('Starting…',async()=>{await call(switchScene('plan-dinner'));setEditor(false);})}>Start new dinner</button>
      </>:<form className="stack" onSubmit={saveMenu}>
        <label>Food names, separated by commas<textarea rows="4" value={ingredients} onChange={e=>setIngredients(e.target.value)}/></label>
        <p>We’ll suggest a curry that isn’t already on your plate. Saving clears the previous selection.</p>
        <button disabled={!!busy} className="primary">Save mess menu</button>
      </form>}
      {error && <p role="alert">{error}</p>}
    </Sheet>
  </div>;
}

export function OperatorPage(){
  const [params]=useSearchParams();
  const {snapshot,foodStatus}=useDemo();
  const tab=params.get('tab');
  if(tab==='economics') return <Economics snapshot={snapshot}/>;
  if(tab==='batch') return <Batch snapshot={snapshot}/>;
  return <Pairing key={[snapshot.generation,foodStatus?.sourceMode,foodStatus?.connected,snapshot.messItems.join('|')].join(':')} auth={params.get('auth')} reason={params.get('reason')}/>;
}