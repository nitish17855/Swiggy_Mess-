import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft,
  ArrowRight,
  Search,
  ChevronDown,
  UserRound,
  ShoppingBag,
  BadgePercent,
  LifeBuoy,
  Utensils,
  Star,
  MapPin,
  X,
  Store,
  Bike,
  Wallet,
  SlidersHorizontal,
  Ellipsis,
  ChevronRight,
} from 'lucide-react';
import QR from 'qrcode';
import { days, times, meals, family } from './meals';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import './style.css';
const categories = [
  'Mess+',
  'Biryani',
  'Dosa',
  'Pizzas',
  'Rolls',
  'Burgers',
  'Noodles',
  'Gulab Jamun',
  'Idli',
  'Samosa',
  'Cakes',
  'Chole',
];
const art = [0, 1, 2, 3, 4, 5, 6, 7, 12, 13, 14, 15];
const path = (k) => '/food/' + k + '.webp';
function imageFor(name) {
  const i = [
    /thali/i,
    /biryani/i,
    /dosa/i,
    /pizza/i,
    /roll/i,
    /burger/i,
    /noodle|chow/i,
    /gulab|ice cream/i,
    /rice|pulao/i,
    /dal|sambar/i,
    /roti|paratha|bread|chapati/i,
    /sabzi|veg|aloo|matar/i,
    /idli/i,
    /samosa/i,
    /cake/i,
    /chole/i,
  ].findIndex((r) => r.test(name));
  return i >= 0 ? 't' + i : family(name) === 'paneer' ? 'c0' : family(name) === 'rajma' ? 'c7' : 't0';
}
function Pic({ item, photo }) {
  const fallback = path(item?.photo || photo || imageFor(item?.name || ''));
  return (
    <img
      alt=""
      referrerPolicy="no-referrer"
      src={item?.imageUrl || fallback}
      onError={(e) => {
        if (e.target.getAttribute('src') !== fallback) e.target.src = fallback;
      }}
    />
  );
}
function RowTitle({ children, id }) {
  function slide(n) {
    const el = document.getElementById(id);
    el.scrollBy({ left: n * el.clientWidth * 0.73, behavior: 'smooth' });
  }
  return (
    <div className="line title">
      <h2>{children}</h2>
      <div className="arrows">
        <button aria-label={'Previous ' + id} onClick={() => slide(-1)}>
          <ArrowLeft />
        </button>
        <button aria-label={'Next ' + id} onClick={() => slide(1)}>
          <ArrowRight />
        </button>
      </div>
    </div>
  );
}
function Rating({ r }) {
  const time = r.deliveryTimeRange || (r.deliveryTimeMinutes ? r.deliveryTimeMinutes + ' mins' : '');
  return (
    <strong className="rating">
      {r.avgRating > 0 && (
        <>
          <i>
            <Star fill="white" />
          </i>
          {r.avgRating}
          {time ? ' • ' : ''}
        </>
      )}
      {time}
    </strong>
  );
}
function Sheet({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} onClick={(e) => e.target === ref.current && close()}>
      <div className="sheet">
        <div className="line">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
async function api(endpoint, body) {
  const res = await fetch(
    '/api/' + endpoint,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  );
  const data = res.headers.get('content-type')?.includes('application/json')
    ? await res.json().catch(() => null)
    : null;
  if (!data) throw Error('Mess+ is temporarily unavailable. Please reload the page.');
  if (!res.ok) throw Error(data.error || 'Please try again.');
  return data;
}
function SearchBox({ initial = '', label = 'Search for restaurants and food', onSearch, focus }) {
  const [q, set] = useState(initial);
  return (
    <form
      className="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) onSearch(q.trim());
      }}
    >
      <input
        autoFocus={focus}
        aria-label={label}
        placeholder={label}
        value={q}
        onChange={(e) => set(e.target.value)}
        maxLength="85"
      />
      <button aria-label="Search now">
        <Search />
      </button>
    </form>
  );
}
function Ticket({ s, act, busy, go }) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    if (s.token) QR.toDataURL(s.token, { width: 160, margin: 2 }).then(setQr);
  }, [s.token]);
  const o = s.order,
    k = s.stage,
    failed = k.startsWith('refund'),
    done = k === 'collected';
  const seq = ['confirmed', 'preparing', 'travelling', 'ready'];
  const n = seq.indexOf(k);
  return (
    <section className="narrow track">
      <div className="line">
        <b>Mess+ · {o.meal.label}</b>
        <small>
          Demo time ·{' '}
          {['6:30 PM', '6:42 PM', '7:05 PM', '7:20 PM'][n] ||
            (done ? '7:24 PM' : failed ? '6:30 PM' : '6:29 PM')}
        </small>
      </div>
      <h1>
        {failed
          ? s.joined + ' joined. We needed 15.'
          : done
            ? 'Collected · Enjoy your dinner'
            : k === 'paid'
              ? s.joined === 15
                ? 'You’re the 15th! Minimum met.'
                : '14 joined · 1 more needed'
              : ['Dinner confirmed', 'Preparing your dinner', 'On the way', 'Ready at counter'][n]}
      </h1>
      <p>
        {failed
          ? 'No food was prepared. No trip was made.'
          : done
            ? 'One sealed portion collected at Counter A.'
            : k === 'paid'
              ? 'Final count at 6:30 PM'
              : s.joined + ' sealed portions · 1 kitchen · 1 campus drop'}
      </p>
      {!failed && !done && k !== 'paid' && (
        <>
          <div className="route">
            <Store />
            <div>
              <Bike style={{ left: [0, 15, 62, 97][n] + '%' }} />
            </div>
            <MapPin />
          </div>
          <div className="line">
            <b>{o.restaurant}</b>
            <b>Counter A</b>
          </div>
          <div className="stages">
            {['Confirmed', 'Preparing', 'On the way', 'Ready at counter'].map((x, i) => (
              <div key={x} className={i <= n ? 'active' : ''}>
                {x}
              </div>
            ))}
          </div>
        </>
      )}
      {failed && (
        <div className="ticket">
          <h2>{k === 'refund' ? '₹59 refund initiated' : '₹59 refunded · simulated'}</h2>
          <button onClick={() => go('mess')}>View original meal →</button>
        </div>
      )}
      {k === 'ready' && (
        <div className="ticket line">
          <div>
            Pickup code<h1>{s.pin}</h1>
            <button disabled={busy} className="green" onClick={() => act('scan', { token: s.token })}>
              Simulate counter scan
            </button>
          </div>
          {qr && <img src={qr} alt="Collection QR" />}
        </div>
      )}
      <Summary o={o} />
      <p>{failed ? 'Original mess dinner' : 'Mess entrance, Counter A · 7:20–7:40 PM'}</p>
      <p>{o.meal.items.join(' · ')}</p>
    </section>
  );
}
function Summary({ o }) {
  return (
    <div className="summary">
      <Pic item={o} />
      <div>
        <strong>{o.restaurant}</strong>
        <p>{o.name}</p>
        <small>1 portion · 125 g · {o.sample ? 'Sample menu' : 'Swiggy menu'}</small>
      </div>
      <b>₹59</b>
    </div>
  );
}
function App() {
  const [original, putOriginal] = useState('');
  const [s, set] = useState(null),
    [page, route] = useState(
      ['mess', 'search', 'restaurant', 'cart', 'order'].includes(location.pathname.slice(1))
        ? location.pathname.slice(1)
        : 'home',
    ),
    [sheet, show] = useState(''),
    [feed, fill] = useState({ list: [] }),
    [r, pick] = useState(null),
    [menu, open] = useState(null),
    [result, found] = useState(null),
    [detail, inspect] = useState(null),
    [busy, wait] = useState(false),
    [error, warn] = useState(''),
    [filter, sort] = useState(''),
    [day, select] = useState(1),
    [term, search] = useState(''),
    [zoom, enlarge] = useState(false);
  const serial = useRef(0),
    pending = useRef(false);
  function go(where, back = false) {
    serial.current++;
    wait(false);
    show('');
    warn('');
    route(where);
    window.scrollTo(0, 0);
    if (!back && (location.search || location.pathname !== '/' + where))
      history.pushState({}, '', where === 'home' ? '/' : '/' + where);
  }
  async function act(action, params = {}, after) {
    if (pending.current) return;
    pending.current = true;
    wait(true);
    warn('');
    try {
      const data = await api('action', { generation: s.generation, stage: s.stage, action, ...params });
      set({ ...data, special: s.special || s.cart });
      show('');
      if (['meal', 'miss', 'success', 'sample', 'retry'].includes(action)) {
        pick(null);
        open(null);
        found(null);
        fill({ list: [] });
        search('');
        sort('');
        set(data);
        go(action === 'meal' ? 'mess' : 'home');
        if (action === 'meal') await daily();
        else await load(data, 'North Indian');
      }
      if (action === 'pay') go('order');
      if (after) after();
    } catch (e) {
      warn(e.message);
      set(await api('state'));
    } finally {
      pending.current = false;
      wait(false);
    }
  }
  async function load(state, query, rest = null, dish = false, num = 1) {
    const current = ++serial.current;
    wait(true);
    warn('');
    try {
      const a = await api('browse', { query, id: rest?.id, key: feed.key, page: num, dish });
      if (serial.current !== current) return;
      if (a.list) {
        fill(a);
        pick(null);
        open(null);
        found(null);
        if (a.notice && rest) {
          go('home');
          search('');
        }
      } else if (dish) found(a);
      else {
        open(a.menu);
      }
    } catch (e) {
      if (serial.current === current) {
        warn(e.message);
        if (!rest) fill({ list: [] });
      }
    } finally {
      if (current === serial.current) wait(false);
    }
  }
  async function daily() {
    warn('');
    const request = ++serial.current;
    wait(true);
    try {
      const data = await api('special');
      if (request === serial.current) set(data);
    } catch (e) {
      if (request === serial.current) warn(e.message);
    } finally {
      if (request === serial.current) wait(false);
    }
  }
  function browse(q, where = 'search') {
    go(where);
    search(q);
    sort('');
    if (where === 'mess') daily();
    else load(s, q || 'North Indian');
  }
  function restaurant(x) {
    go('restaurant');
    pick(x);
    open(null);
    found(null);
    load(s, 'menu', x);
  }
  const initialLoad = useRef(() => {
    api('state').then((data) => {
      set(data);
      if (['mess', 'restaurant'].includes(page)) daily();
      else if (['home', 'search'].includes(page)) load(data, 'North Indian');
    }).catch(() => warn('Unable to load Mess+. Please check your connection.'));
    if (page === 'restaurant') route('mess');
    window.onpopstate = () => {
      let target = location.pathname.slice(1) || 'home';
      go(target === 'restaurant' ? 'mess' : target, true);
      if (['mess', 'restaurant'].includes(target)) daily();
    };
    return () => {
      window.onpopstate = null;
    };
  });
  useEffect(() => initialLoad.current(), []);
  useEffect(() => {
    if (!s?.stage || s.paused || ['collected', 'ready', 'refunded'].includes(s.stage)) return;
    let active = true;
    const t = setInterval(
      () =>
        api('state')
          .then((v) => {
            if (active && v.generation === s.generation) set(v);
          })
          .catch(() => {}),
      350,
    );
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [s?.generation, s?.stage, s?.paused]);
  useEffect(() => {
    const handler = (e) => {
      if (!s || e.target.matches('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey) return;
      const action = { 1: 'success', 2: 'miss', p: 'pause', n: 'next', l: 'retry', s: 'sample' }[e.key];
      if (
        action &&
        !(action === 'sample' && s.mode === 'live') &&
        !(action === 'retry' && s.mode === 'sample')
      )
        act(action);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });
  if (!s) return <main>{error ? <div role="alert">{error} <button onClick={() => location.reload()}>Reload</button></div> : 'Loading dinner…'}</main>;
  const meal = s.meal,
    cart = s.cart,
    o = s.order,
    candidate = s.special || cart || o,
    offer = candidate?.portionGrams && candidate.price && candidate.minimum ? candidate : null,
    same =
      offer &&
      cart?.itemId === offer.itemId &&
      cart.restaurantId === offer.restaurantId &&
      cart.sample === offer.sample;
  const isSample = feed.sample ?? (s.forceSample || !s.signedIn);
  const source = feed.sample === undefined ? '' : isSample ? 'Sample menu' : 'Swiggy menu';
  const connect = !s.signedIn && s.mode !== 'sample' && (
    <a href="/api/connect/swiggy/start">Connect Swiggy</a>
  );
  const status = (
    <div className="source">
      {feed.notice ||
        (source
          ? source + ' · simulated batch'
          : busy
            ? 'Checking availability…'
            : 'Discovery unavailable')}{' '}
      {connect}
      {isSample && s.signedIn && <button onClick={() => act('retry')}>Retry live</button>}
    </div>
  );
  const display = [...feed.list].filter((x) =>
    filter === '4.5+' ? x.avgRating >= 4.5 : filter === 'Open now' ? x.selectable : true,
  );
  if (filter === 'Fast delivery')
    display.sort((a, b) => (a.deliveryTimeMinutes || 999) - (b.deliveryTimeMinutes || 999));
  if (filter === 'Top rated') display.sort((a, b) => (b.avgRating || 0) - (a.avgRating || 0));
  const cards = (list, rail = false) => (
    <div id={rail ? 'top' : undefined} className={rail ? 'rail top' : 'grid'}>
      {list.map((x, i) => (
        <button
          key={x.id || i}
          className="card"
          disabled={!x.selectable || busy}
          onClick={() => restaurant(x)}
        >
          <Pic item={x} photo={'c' + (i % 9)} />
          <div>
            <h3>{x.name}</h3>
            {x.selectable ? <Rating r={x} /> : <b>{x.availabilityStatus}</b>}
            <p>{x.cuisines.join(', ')}</p>
            <p>{x.areaName}</p>
          </div>
        </button>
      ))}
    </div>
  );
  const grid = (
    <>
      {busy && <p>Finding restaurants…</p>}
      {!busy && !display.length && <p>No restaurants found. Try another search.</p>}
      {cards(display)}
    </>
  );
  const showWeek = () => {
    select(Math.floor(meal.index / 4));
    show('Hostel mess timetable');
  };
  const cartPage = () => go(o ? 'order' : 'cart');
  const add = () => act('add', { handle: offer.handle });
  const actions = [
    ['Mess+', Utensils, () => browse('', 'mess')],
    ['Search', Search, () => browse('')],
    ['Offers', BadgePercent, () => show('Offers')],
    ['Help', LifeBuoy, () => show('Help')],
    ['Student', UserRound, () => show('Student')],
    [o ? 'Order' : 'Cart', ShoppingBag, cartPage],
  ];
  const mealPhotos = (
    <div className="rail included">
      {meal.items.map((x) => (
        <div key={x}>
          <Pic photo={imageFor(x)} />
          {x}
        </div>
      ))}
    </div>
  );
  return (
    <>
      <header>
        <nav>
          <button className="logo" aria-label="Home" onClick={() => browse('', 'home')}>
            <svg viewBox="0 0 48 48">
              <rect width="48" height="48" rx="13" fill="#ff5200" />
              <path
                fill="white"
                d="M24 6C12 6 10 18 16 28h9v6h-2v-4h-6l7 11 10-18H23v-9h2v6h10C35 12 31 6 24 6"
              />
            </svg>
          </button>
          {page === 'cart' ? (
            <b className="secure">SECURE CHECKOUT</b>
          ) : (
            <button className="campus" onClick={() => show('Delivery location')}>
              <b>Campus</b>
              <span>NIT Jamshedpur, Adityapur…</span>
              <ChevronDown />
            </button>
          )}
          {actions.map(([x, Icon, fn], i) =>
            page === 'cart' && ![3, 4].includes(i) ? null : (
              <button key={x} className={'nav' + i} onClick={fn}>
                <Icon />
                {x}
                {i === 0 && <sup>NEW</sup>}
                {i === 5 && cart ? ' (1)' : ''}
              </button>
            ),
          )}
        </nav>
      </header>
      <button className="disclosure" aria-label="Rehearsal controls" onClick={() => show('Rehearsal')}>
        Student prototype · Simulated checkout <Ellipsis />
      </button>
      <main className={page}>
        {error && (
          <div role="alert">
            <span>{error}</span>
            {page === 'mess' && <button onClick={daily}>Try again</button>}
          </div>
        )}
        {location.search.includes('auth=blocked') && (
          <p>Swiggy sign-in unavailable. Check access and callback approval. {connect}</p>
        )}
        {page === 'home' && (
          <>
            <button className="mobileSearch" onClick={() => browse('')}>
              <Search />
              Search for restaurants and food
            </button>
            <RowTitle id="foods">What’s on your mind?</RowTitle>
            <div className="rail foods" id="foods">
              {categories.map((x, i) => (
                <button key={x} onClick={() => (i ? browse(x) : browse('', 'mess'))}>
                  <Pic photo={'t' + art[i]} />
                  {x}
                  {!i && <sup>NEW</sup>}
                </button>
              ))}
            </div>
            <button className="campaign" onClick={() => browse('', 'mess')}>
              <span>MESS+ &nbsp; • &nbsp; NIT JAMSHEDPUR</span>
              <strong>Keep the rice. Change the curry.</strong>
              <b>
                See tonight’s menu <ArrowRight />
              </b>
              <Pic photo="t0" />
              <Pic photo="paneer" />
            </button>
            <RowTitle id="top">Top restaurants near NIT Jamshedpur</RowTitle>
            {cards(feed.list, true)}
            {status}
            <hr />
            <h2>Restaurants with online food delivery near campus</h2>
            <div className="chips">
              {['Top rated', 'Fast delivery', '4.5+', 'Open now'].map((x, i) => (
                <button key={x} aria-pressed={x === filter} onClick={() => sort(filter === x ? '' : x)}>
                  {!i && <SlidersHorizontal />}
                  {x}
                </button>
              ))}
            </div>
            {grid}
          </>
        )}
        {page === 'search' && (
          <section className="narrow">
            <SearchBox key={term} initial={term} focus onSearch={(q) => browse(q)} />
            <h2>{term ? 'Results for “' + term + '”' : 'Popular near campus'}</h2>
            {status}
            {grid}
          </section>
        )}
        {page === 'mess' && (
          <>
            <div className="homeTrail">
              <button onClick={() => browse('', 'home')}><ArrowLeft size={17}/> Home</button>
              <small>NIT Jamshedpur &nbsp;/&nbsp; Mess+</small>
            </div>
            <div className="line">
              <h1>{meal.index % 4 === 3 ? 'Tonight’s Mess Menu' : 'Today’s Mess Menu'}</h1>
              <button className="orange" onClick={showWeek}>
                Weekly menu
              </button>
            </div>
            <div className="line">
              <b>{meal.label}</b>
              <span>{meal.items[0] === 'No snacks' ? 'No snacks' : 'Already included · ₹0 extra'}</span>
            </div>
            {meal.items[0] !== 'No snacks' && mealPhotos}
            <button className="orange" onClick={() => browse('', 'home')}>
              Stick with mess →
            </button>
            <section className="daily">
              <h2>Today’s Mess+ Special</h2>
              {offer ? (
                <div className="special">
                  <Pic item={offer} />
                  <div>
                    <small className="veg">▣ Vegetarian</small>
                    <h2>{offer.name}</h2>
                    <strong>From {offer.restaurant}</strong>
                    <div className="portion"><b>₹{offer.price} inclusive</b> · {offer.portionGrams} grams per serving</div>
                    <p>
                      {meal.index === 7
                        ? 'A rich gravy for your jeera rice and roti, alongside chana dal and dry sabzi.'
                        : 'A curry to go with your ' +
                          meal.items
                            .filter((x) => /rice|roti|pulao|paratha|biryani/i.test(x))
                            .join(' and ')
                            .toLowerCase() +
                          '.'}
                    </p>
                    <div className="participation">
                      {s.joined} of {offer.minimum} students joined
                      <progress max={offer.minimum} value={s.joined} />
                    </div>
                    <b>Order before 6:30 PM</b>
                    <p>Pickup · Mess entrance, Counter A · 7:20–7:40 PM</p>
                    <div className="line">
                      <small>
                        {offer.sample ? 'Sample menu' : 'Swiggy menu'} · Simulated campus offer
                      </small>
                      {o ? (
                        <button className="orange" onClick={cartPage}>
                          View order
                        </button>
                      ) : same ? (
                        <button className="join" onClick={() => act('remove', { handle: cart.handle })}>
                          − &nbsp; 1
                        </button>
                      ) : (
                        <button className="join" disabled={busy} onClick={add}>
                          ADD
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <p>
                  {busy
                    ? 'Checking today’s special…'
                    : s.open === false
                      ? 'Ordering is open from 2 PM to 6:30 PM.'
                      : error ? null : 'No suitable side available for this meal.'}
                </p>
              )}
              {connect && <div className="source">{connect}</div>}
            </section>
          </>
        )}
        {page === 'restaurant' && r && (
          <section className="narrow">
            <button className="back" onClick={() => browse('', 'mess')}>
              <ArrowLeft /> Mess+ / {meal.label}
            </button>
            <h1>{r.name}</h1>
            <div className="info">
              <Rating r={r} />
              <div className="orange">{r.cuisines.join(', ')}</div>
              <div>Outlet &nbsp; {r.areaName || r.name}</div>
              {status}
            </div>
            <SearchBox
              label="Search for dishes"
              onSearch={(q) => {
                found(null);
                load(s, q, r, true);
              }}
            />
            {busy && <p>Checking the menu…</p>}
            {menu && (
              <>
                <button className="orange" onClick={() => browse('', 'mess')}>
                  View today’s Mess+ special →
                </button>
                {result && <p>{result.items?.map((x) => x.name).join(' · ') || 'No matching dishes'}</p>}
                {menu.categories.map((cat, i) => (
                  <div key={i}>
                    <h2>{cat.name}</h2>
                    {[cat, ...cat.subcategories].map((g, j) => (
                      <div key={j}>
                        {j > 0 && <b>{g.name}</b>}
                        {g.items.map((x, k) => (
                          <button
                            key={k}
                            className="ordinary"
                            onClick={() => {
                              inspect(x);
                              show(x.name);
                            }}
                          >
                            <div>
                              <h3>{x.name}</h3>
                              <p>
                                {x.isVeg === true ? 'Veg · ' : x.isVeg === false ? 'Non-veg · ' : ''}
                                {x.inStock}
                                {x.retailPriceVerified ? ' · Retail ' + x.retailPriceDisplay : ''}
                              </p>
                            </div>
                            <Pic item={x} />
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                ))}
                {menu.pagination.hasMore && (
                  <button
                    onClick={() => {
                      found(null);
                      load(s, 'menu', r, false, menu.pagination.page + 1);
                    }}
                  >
                    Next categories →
                  </button>
                )}
                <small>Photos may be illustrative. Campus portion and price are simulated.</small>
              </>
            )}
          </section>
        )}
        {(page === 'cart' || page === 'order') &&
          (o ? (
            <Ticket s={s} act={act} busy={busy} go={(where) => browse('', where)} />
          ) : cart ? (
            <section className="checkout">
              <div>
                <article>
                  <h2>
                    <MapPin /> Campus pickup
                  </h2>
                  <h3>NIT Jamshedpur · Mess entrance, Counter A</h3>
                  <p>7:20–7:40 PM · One sealed portion</p>
                </article>
                <article>
                  <h2>
                    <Wallet /> Payment
                  </h2>
                  <b>Demo payment</b>
                  <p>If fewer than 15 join by 6:30 PM, you get ₹59 back.</p>
                  <button
                    className="green"
                    disabled={busy}
                    onClick={() => act('pay', { handle: cart.handle })}
                  >
                    {busy ? 'Processing…' : 'Simulate payment · ₹59'}
                  </button>
                </article>
              </div>
              <article>
                <Summary o={cart} />
                <button className="orange" onClick={() => act('remove', { handle: cart.handle })}>
                  Remove
                </button>
                <hr />
                <h3>Bill details</h3>
                <p className="line">
                  Item total <span>₹59</span>
                </p>
                <p className="line">
                  Additional charges <span>₹0</span>
                </p>
                <hr />
                <strong>Payable ₹59, all charges included</strong>
              </article>
            </section>
          ) : (
            <section className="narrow">
              <h1>Your cart is empty</h1>
              <button className="orange" onClick={() => browse('', 'mess')}>
                Explore Mess+ →
              </button>
            </section>
          ))}
      </main>
      {cart && !['cart', 'order'].includes(page) && (
        <button className="green bar line" onClick={cartPage}>
          1 item | ₹59 <span>VIEW CART →</span>
        </button>
      )}
      {sheet && (
        <Sheet title={sheet} close={() => show('')}>
          {sheet === 'Hostel mess timetable' ? (
            <>
              <div className="chips">
                {days.map((d, i) => (
                  <button key={d} aria-pressed={i === day} onClick={() => select(i)}>
                    {d.slice(0, 3)}
                  </button>
                ))}
              </div>
              {times.map((t, i) => {
                const index = 4 * day + i,
                  m = meals[index];
                return (
                  <div className="cell" key={t}>
                    <b>{t}</b>
                    <p>{m.base}</p>
                    {['base', 'meat', 'alt']
                      .filter((x) => x === 'base' || m[x])
                      .map((x) => (
                        <button key={x} disabled={!!o} onClick={() => act('meal', { index, choice: x })}>
                          {x === 'base'
                            ? m.veg
                              ? 'Veg · ' + m.veg
                              : 'Select ' + t.toLowerCase()
                            : x === 'meat'
                              ? 'Non-veg · ' + m.meat
                              : 'Alternative · ' + m.alt}{' '}
                          <ChevronRight />
                        </button>
                      ))}
                  </div>
                );
              })}
              <small>
                {o ? 'Order locked to ' + o.meal.label : 'Selecting a meal clears your pending cart.'} A
                question mark indicates unclear text.
              </small>
              {s.photo || original ? (
                <>
                  <button onClick={() => enlarge(!zoom)}>View original menu</button>
                  {zoom && (
                    <div style={{ overflow: 'auto' }}>
                      <img width="1300" src={original || '/api/photo'} alt="Original timetable" />
                    </div>
                  )}
                </>
              ) : (
                <details>
                  <summary>View original menu</summary>
                  <p>
                    The original image isn’t bundled. Open a photo locally to zoom in. It stays in this
                    tab.
                  </p>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      if (e.target.files[0]) {
                        putOriginal(URL.createObjectURL(e.target.files[0]));
                        enlarge(true);
                      }
                    }}
                  />
                </details>
              )}
            </>
          ) : sheet === 'Rehearsal' ? (
            <>
              {[
                'Reset success',
                'Reset missed minimum',
                s.paused ? 'Resume' : 'Pause',
                'Next tracking state',
                'Retry live',
                'Switch to sample data',
                'Fail next payment',
              ].map((label, i) => (
                <button
                  key={i}
                  disabled={(i === 4 && s.mode === 'sample') || (i === 5 && s.mode === 'live')}
                  onClick={() => act(['success', 'miss', 'pause', 'next', 'retry', 'sample', 'fail'][i])}
                >
                  {label}
                </button>
              ))}
              {connect}
              <details>
                <summary>Discovery activity</summary>
                {!s.trace.length && <p>No official calls yet.</p>}
                {s.trace.map((x, i) => (
                  <p key={i}>
                    {new Date(x.at).toLocaleTimeString()} · {x.tool} ·{' '}
                    {x.ok ? x.count + ' results' : x.reason} · {x.ms} ms
                  </p>
                ))}
              </details>
            </>
          ) : sheet === 'Help' ? (
            <p>
              Join by 6:30 PM. If fewer than 15 join, everyone gets ₹59 back. Otherwise collect your
              portion at Counter A between 7:20 and 7:40 PM. All payments and deliveries are simulated.
            </p>
          ) : sheet === 'Student' ? (
            <>
              <h3>Order history</h3>
              {o ? (
                <button onClick={cartPage}>
                  <Summary o={o} />
                  {s.stage}
                </button>
              ) : (
                <p>No orders yet.</p>
              )}
              {connect}
            </>
          ) : sheet === 'Offers' ? (
            <button className="orange" onClick={() => browse('', 'mess')}>
              Mess+ · Explore the ₹59 campus trial →
            </button>
          ) : sheet === 'Delivery location' ? (
            <p>
              NIT Jamshedpur, Adityapur · Approximate campus search area. Simulated pickup at the mess
              entrance, Counter A.
            </p>
          ) : (
            detail && (
              <>
                <Pic item={detail} />
                <p>{detail.inStock} · Menu preview only</p>
              </>
            )
          )}
        </Sheet>
      )}
    </>
  );
}
createRoot(document.querySelector('#root')).render(<App />);
