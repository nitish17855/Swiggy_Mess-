import {test,expect} from '@playwright/test';
import {once} from 'node:events';
import {createApp} from '../../server/src/app.js';
import {loadConfig} from '../../server/src/config/env.js';

test('production setup stays disconnected until consent, switching to examples is explicit',async({page})=>{
  const config=loadConfig({FOOD_PROVIDER:'live',SWIGGY_LATITUDE:'12.34567',SWIGGY_LONGITUDE:'76.54321'});
  const {app,shutdown}=createApp({config});
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  try{
    const local='http://127.0.0.1:'+server.address().port;
    const external=[];
    page.on('request',r=>{if(/^https?:/.test(r.url()) && new URL(r.url()).origin!==local)external.push(r.url());});
    await page.goto(local+'/operator');
    await expect(page.getByText('Production · disconnected',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Find restaurants'})).toHaveCount(0);
    await expect(page.getByRole('link',{name:'Connect Swiggy'})).toHaveAttribute('href','/api/connect/swiggy/start');
    await expect(page.locator('body')).not.toContainText(/12\.34567|76\.54321|access_token|bearer/i);
    await page.getByText('How we found it').click();
    await page.screenshot({path:'.qa/mcp/disconnected.png',fullPage:true});
    // The origin differs from the configured callback so this stops locally before registration.
    await page.getByRole('link',{name:'Connect Swiggy'}).click();
    await expect(page.getByRole('alert')).toContainText('localhost address');
    await page.getByText('Try sample restaurants instead').click();
    await expect(page.getByText('Local MCP simulator',{exact:true})).toBeVisible();
    await page.getByText('Find sample restaurants').click();
    await expect(page.getByRole('button',{name:/Campus Curry/})).toBeVisible();
    await page.getByRole('button',{name:'Connect Swiggy'}).click();
    await expect(page.getByText('Production · disconnected',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:/Campus Curry/})).toHaveCount(0);
    expect(external).toEqual([]);
  }finally{
    await shutdown();
    server.close();
    server.closeAllConnections();
  }
});