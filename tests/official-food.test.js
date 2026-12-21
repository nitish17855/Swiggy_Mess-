import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {loadConfig, OFFICIAL_ENDPOINTS} from '../server/src/config/env.js';
import {createOAuthManager} from '../server/src/providers/food/oauthManager.js';
import {createRemoteMcpClient} from '../server/src/providers/food/remoteMcpClient.js';
import {createFoodDiscoveryService} from '../server/src/providers/food/foodDiscovery.js';
import {createDemoStore} from '../server/src/store/demoStore.js';
import {createApp} from '../server/src/app.js';

// Actual OAuth manager, Streamable HTTP SDK and application routes. Only upstream fetch is stubbed.
for (const mode of ['staging','live']) test(mode+' contract with controlled HTTP responses from sign-in through publication',async t=>{
  const server=http.createServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const local='http://127.0.0.1:'+server.address().port;
  const redirect=local+'/api/connect/swiggy/callback';
  const config=loadConfig({FOOD_PROVIDER:mode,SWIGGY_OAUTH_REDIRECT_URI:redirect,SWIGGY_LATITUDE:'12.34567',SWIGGY_LONGITUDE:'76.54321'});
  const origin=new URL(OFFICIAL_ENDPOINTS[mode]).origin;
  const calls=[],grants=[],headers=[];
  let registration,rateLimit=false,expired=true;
  const kitchen={id:'101',name:'Contract test kitchen',availabilityStatus:'OPEN'};
  const dish={menu_item_id:'42',restaurant_id:'101',restaurant_name:kitchen.name,name:'House Rajma Masala',isVeg:true,inStock:1,price:12345};
  const data={
    search_restaurants:{nextOffset:'10',restaurants:[kitchen,{...kitchen,id:'102',availabilityStatus:'CLOSED'}]},
    get_restaurant_menu:{restaurant:{id:kitchen.id,name:kitchen.name,isOpen:true},categories:[
      {categoryId:'a',title:'Curries',items:[{id:'42',name:dish.name,isVeg:true,inStock:1},{id:'43',name:'Different dish'}]}],page:1,hasMore:false},
    search_menu:{items:[dish,{...dish,restaurant_id:'103'},{...dish,menu_item_id:null},{...dish,inStock:0},
      {...dish,isVeg:false},{...dish,isVeg:null},{...dish,menu_item_id:'43'},{...dish,menu_item_id:'44',name:'Paneer Butter Masala'},{...dish,menu_item_id:'45'}]}
  };
  const fetchImpl=async(url,init={})=>{
    const target=new URL(url);
    assert.equal(target.origin,origin);
    if(target.pathname==='/.well-known/oauth-protected-resource')return Response.json({authorization_servers:[origin+'/auth']});
    if(target.pathname==='/.well-known/oauth-authorization-server')return Response.json({
      issuer:origin+'/auth',authorization_endpoint:origin+'/auth/authorize',registration_endpoint:origin+'/auth/register',token_endpoint:origin+'/auth/token'});
    if(target.pathname==='/auth/register'){
      registration=JSON.parse(init.body);
      return Response.json({client_id:'contract-client'});
    }
    if(target.pathname==='/auth/token'){
      assert.equal(new Headers(init.headers).get('content-type'),'application/json');
      grants.push(JSON.parse(init.body));
      return Response.json({access_token:'fake-private-'+grants.length,refresh_token:'fake-refresh',expires_in:3600});
    }
    assert.equal(String(url),OFFICIAL_ENDPOINTS[mode]);
    if(init.method!=='POST')return new Response(null,{status:405});
    headers.push(new Headers(init.headers).get('authorization'));
    if(expired){expired=false;return new Response(null,{status:401});}
    const {method,id,params}=JSON.parse(init.body);
    if(id==null)return new Response(null,{status:202});
    const reply=result=>Response.json({jsonrpc:'2.0',id,result});
    if(method==='initialize')return reply({protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'test',version:'1'}});
    if(method==='tools/list')return reply({tools:[...Object.keys(data),'update_cart'].map(name=>({name,inputSchema:{
      type:'object',properties:name==='search_menu'?{query:{},restaurantIdOfAddedItem:{},vegFilter:{type:'number'},offset:{}}:{}
    }}))});
    assert.equal(method,'tools/call');
    calls.push(params);
    if(rateLimit)return new Response('private-upstream-error',{status:429,headers:{'Retry-After':'20'}});
    const payload={success:true,data:data[params.name]};
    if(params.name==='get_restaurant_menu')return reply({content:[{type:'text',text:JSON.stringify(payload)}]});
    return reply({content:[],structuredContent:payload});
  };
  const oauthManager=createOAuthManager({config,fetchImpl});
  const remoteClient=createRemoteMcpClient({config,oauthManager,fetchImpl});
  const store=createDemoStore({initialScene:'plan-dinner'});
  const foodDiscovery=createFoodDiscoveryService({config,store,oauthManager,remoteClient});
  const {app,shutdown}=createApp({config,store,foodDiscovery});
  server.on('request',app);
  t.after(async()=>{await shutdown();server.close();server.closeAllConnections();});
  const start=await fetch(local+'/api/connect/swiggy/start',{redirect:'manual'});
  assert.equal(start.status,302);
  const auth=new URL(start.headers.get('location'));
  const cookie=start.headers.get('set-cookie').split(';')[0];
  assert.deepEqual(registration.redirect_uris,[redirect]);
  assert.equal(auth.origin,origin);
  assert.equal(auth.searchParams.get('code_challenge_method'),'S256');
  assert.equal(auth.searchParams.get('client_id'),'contract-client');
  assert.equal(auth.searchParams.get('scope'),'mcp:tools');
  const api=async(path,body,session=cookie)=>{
    const res=await fetch(local+'/api/'+path,{headers:{cookie:session,'content-type':'application/json'},method:body?'POST':'GET',body:JSON.stringify(body)});
    const text=await res.text();
    assert.doesNotMatch(text,/fake-private|fake-refresh|private-upstream-error|12\.34567|76\.54321|access_token|messplus_session/);
    return JSON.parse(text);
  };
  const query={query:'North Indian'};
  assert.equal((await api('food/restaurants',query)).error.code,'NOT_CONNECTED');
  const callback=await fetch(redirect+'?code=controlled&state='+auth.searchParams.get('state'),{redirect:'manual',headers:{cookie}});
  assert.equal(callback.headers.get('location'),'/operator?auth=connected');
  assert.equal(createHash('sha256').update(grants[0].code_verifier).digest('base64url'),auth.searchParams.get('code_challenge'));
  const {generation}=store.getRawState();
  assert.ok((await api('operator/menu',{generation,messItems:['Rice','Chole']})).ok);
  const found=await api('food/restaurants',query);
  assert.equal(found.ok,true,JSON.stringify(found.error));
  assert.equal(found.data.restaurants[1].selectable,false);
  assert.equal((await api('food/menu',{restaurantId:'102'})).ok,false);
  const selected={restaurantId:kitchen.id};
  const menu=await api('food/menu',selected);
  assert.equal(menu.data.categories[0].name,'Curries');
  const result=await api('food/dishes',{...selected,query:'rajma masala',vegOnly:false});
  assert.deepEqual(result.data.items.map(i=>i.pairing.eligible),[true,false,false,false,false,false,false,false,false]);
  const [valid,wrong]=result.data.items;
  const draftFor=item=>({generation,sourceSelectionId:item.sourceSelectionId});
  assert.equal((await api('operator/draft',draftFor(valid),'')).ok,false);
  assert.equal((await api('operator/draft',draftFor(wrong))).ok,false);
  const draft=(await api('operator/draft',draftFor(valid))).data.draft;
  const publish={generation,draftId:draft.draftId};
  assert.equal((await api('operator/open',publish,'')).ok,false);
  assert.ok((await api('operator/open',publish)).ok);
  const {offer}= (await api('state')).data;
  assert.equal(offer.dishName,dish.name);
  assert.equal(offer.kitchenName,kitchen.name);
  assert.equal(offer.sourceMode,mode);
  assert.equal(offer.sourceItemId,'42');
  assert.equal(offer.retailPriceVerified,false);
  assert.equal(offer.campusPricePaise,5900);
  assert.deepEqual(grants.map(g=>g.grant_type),['authorization_code','refresh_token']);
  assert.equal(headers[0],'Bearer fake-private-1');
  assert.equal(headers.at(-1),'Bearer fake-private-2');
  assert.deepEqual(calls.map(c=>c.name),Object.keys(data));
  assert.deepEqual(calls[2].arguments,{query:'rajma masala',restaurantIdOfAddedItem:'101',vegFilter:1,...config.location});
  for(const call of calls)assert.equal(call.arguments.longitude,config.location.longitude);
  const status=(await api('food/status')).data;
  assert.equal(status.lastSuccess,true);
  assert.deepEqual(status.inspectorLog.map(e=>e.resultCount),[9,2,2]);
  assert.equal((await api('food/status',undefined,'')).data.inspectorLog.length,0);
  assert.equal(found.data.nextOffset,10);
  assert.equal((await api('food/restaurants',{query:'changed',offset:10})).error.code,'SELECTION_EXPIRED');
  const next=await api('food/restaurants',{...query,offset:10});
  assert.equal(calls[3].arguments.offset,10);
  assert.equal(next.data.nextOffset,null);
  assert.equal((await api('operator/draft',draftFor(valid))).ok,false);
  rateLimit=true;
  for(let i=0;i<2;i++)assert.equal((await api('food/restaurants',query)).error.code,'RATE_LIMITED');
  assert.equal(calls.length,5);
  const failed=(await api('food/status')).data;
  assert.equal(failed.lastSuccess,false);
  assert.equal(failed.inspectorLog[0].invoked,false);
  assert.equal(failed.inspectorLog[1].invoked,true);
  assert.equal(failed.sourceMode,mode);
  await api('connect/swiggy/disconnect',{});
  assert.equal((await api('food/status')).data.connected,false);
  assert.equal((await api('state')).data.offer.dishName,dish.name);
});