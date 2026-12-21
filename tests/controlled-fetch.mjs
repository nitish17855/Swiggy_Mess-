// Isolated test process only. No internet requests.
let starts = 0,
  menus = 0;
globalThis.fetch = async (input, init = {}) => {
  const { origin, pathname } = new URL(input);
  if (origin !== 'https://mcp.swiggy.com') throw Error('Unexpected host');
  if (pathname.includes('well-known'))
    return Response.json({
      authorization_endpoint: origin + '/auth/authorize',
      token_endpoint: origin + '/auth/token',
      registration_endpoint: origin + '/auth/register',
    });
  if (pathname === '/auth/register') return Response.json({ client_id: 'test' });
  if (pathname === '/auth/token')
    return Response.json({ access_token: 'only-an-isolated-test', expires_in: 3600 });
  if (init.method !== 'POST') return new Response(null, { status: 405 });
  const { method, id, params } = JSON.parse(init.body);
  const send = (result) => Response.json({ id, jsonrpc: '2.0', result });
  if (id == null) return new Response(null, { status: 202 });
  if (method === 'initialize') {
    if (++starts !== 1) throw Error('Expected session reuse');
    return send({
      protocolVersion: params.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'test', version: '1' },
    });
  }
  if (method === 'tools/list')
    return send({
      tools: ['search_restaurants', 'get_restaurant_menu', 'search_menu'].map((name) => ({
        name,
        inputSchema: { type: 'object' },
      })),
    });
  const a = params.arguments;
  const restaurant = { id: 'k77', name: 'Controlled kitchen', availabilityStatus: 'OPEN' };
  const item = { menu_item_id: 'dish-1', name: 'House Kadai Paneer', inStock: 1, isVeg: true };
  let data;
  if (params.name === 'search_restaurants') data = { restaurants: [restaurant] };
  else if (params.name === 'get_restaurant_menu' && a.restaurantId === 'k77') {
    if (++menus === 2) await new Promise((resolve) => setTimeout(resolve, 7500));
    data = { restaurant, categories: [{ title: 'Specials', items: [item] }] };
  } else if (params.name === 'search_menu' && a.restaurantIdOfAddedItem === 'k77' && a.vegFilter === 1) {
    data = {
      restaurantIdOfAddedItem: 'k77',
      items: [
        { ...item, menu_item_id: 'bad', restaurant_id: 'elsewhere' },
        { ...item, inStock: 0 },
        item,
      ],
    };
  } else throw Error('Unexpected call');
  return send({ content: [], structuredContent: { success: true, data } });
};
