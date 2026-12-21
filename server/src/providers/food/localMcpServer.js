import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { z } from 'zod';
import {
  FIXTURE_MENUS,
  FIXTURE_RESTAURANTS,
  SIMULATOR_PRICE_UNIT,
  flattenFixtureMenuItems,
} from '../../domain/fixtures.js';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Creates a genuine local MCP server registering EXACTLY the three read-only Food tools:
 *   1. search_restaurants
 *   2. get_restaurant_menu
 *   3. search_menu
 * Connected via the official SDK's InMemoryTransport linked pair (zero external daemon/network).
 * Note: labelled honestly as "Local MCP simulator · sample menu", never as an official Swiggy connection.
 */
export async function createLocalMcpSimulator({ simulatedDelayMs = 25 } = {}) {
  const server = new McpServer(
    {
      name: 'mess-plus-local-food-simulator',
      version: '0.1.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // 1. search_restaurants
  server.tool(
    'search_restaurants',
    'Search fictional local fixture restaurants by cuisine or name (local MCP simulator).',
    {
      query: z.string().min(1).max(80),
      latitude: z.number(),
      longitude: z.number(),
    },
    async ({ query }) => {
      if (simulatedDelayMs > 0) await delay(simulatedDelayMs);
      const q = query.trim().toLowerCase();
      const matched = FIXTURE_RESTAURANTS.filter((r) => {
        if (q === 'all') return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.cuisines.some((c) => c.toLowerCase().includes(q)) ||
          (r.areaName && r.areaName.toLowerCase().includes(q))
        );
      });

      const structured = {
        success: true,
        source: 'local-mcp-simulator',
        priceUnit: SIMULATOR_PRICE_UNIT,
        data: {
          restaurants: matched,
        },
      };

      return {
        content: [
          {
            type: 'text',
            text: `Local simulator found ${matched.length} sample restaurant(s) for "${query}".`,
          },
        ],
        structuredContent: structured,
      };
    }
  );

  // 2. get_restaurant_menu
  server.tool(
    'get_restaurant_menu',
    'Browse paginated categories and nested subcategories for one fixture restaurant.',
    {
      restaurantId: z.string().min(1).max(80),
      latitude: z.number(),
      longitude: z.number(),
      page: z.number().int().min(1).default(1),
      pageSize: z.number().int().min(1).max(8).default(5),
    },
    async ({ restaurantId, page, pageSize }) => {
      if (simulatedDelayMs > 0) await delay(simulatedDelayMs);
      const rest = FIXTURE_RESTAURANTS.find((r) => r.id === restaurantId);
      if (!rest) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Restaurant "${restaurantId}" not found in local fixtures.` }],
          structuredContent: {
            success: false,
            error: { code: 'RESTAURANT_NOT_FOUND', message: 'Restaurant not found in local simulator.' },
          },
        };
      }
      if (rest.availabilityStatus !== 'OPEN') {
        return {
          isError: false,
          content: [{ type: 'text', text: `${rest.name} is currently ${rest.availabilityStatus}.` }],
          structuredContent: {
            success: true,
            source: 'local-mcp-simulator',
            priceUnit: SIMULATOR_PRICE_UNIT,
            data: {
              restaurant: {
                id: rest.id,
                name: rest.name,
                availabilityStatus: rest.availabilityStatus,
                distanceKm: rest.distanceKm,
                deliveryTimeMinutes: rest.deliveryTimeMinutes,
              },
              categories: [],
              page,
              pageSize,
              hasMore: false,
              totalCategories: 0,
            },
          },
        };
      }

      const menu = FIXTURE_MENUS[restaurantId];
      const allCats = menu ? menu.categories : [];
      const safePageSize = Math.min(8, Math.max(1, pageSize || 5));
      const start = (page - 1) * safePageSize;
      const pagedCats = allCats.slice(start, start + safePageSize);
      const hasMore = start + safePageSize < allCats.length;

      return {
        content: [
          {
            type: 'text',
            text: `Loaded ${pagedCats.length} category page(s) for ${rest.name} (local simulator).`,
          },
        ],
        structuredContent: {
          success: true,
          source: 'local-mcp-simulator',
          priceUnit: SIMULATOR_PRICE_UNIT,
          data: {
            restaurant: menu.restaurant,
            categories: pagedCats,
            page,
            pageSize: safePageSize,
            hasMore,
            totalCategories: allCats.length,
          },
        },
      };
    }
  );

  // 3. search_menu
  server.tool(
    'search_menu',
    'Search menu items scoped to one selected restaurant (uses restaurantIdOfAddedItem and vegFilter).',
    {
      query: z.string().min(1).max(80),
      restaurantIdOfAddedItem: z.string().min(1).max(80),
      vegFilter: z.number().int().min(0).max(1).optional(),
      latitude: z.number(),
      longitude: z.number(),
      nextOffset: z.number().int().min(0).optional(),
    },
    async ({ query, restaurantIdOfAddedItem, vegFilter, nextOffset = 0 }) => {
      if (simulatedDelayMs > 0) await delay(simulatedDelayMs);
      const q = query.trim().toLowerCase();
      const items = flattenFixtureMenuItems(restaurantIdOfAddedItem);
      const filtered = items.filter((item) => {
        if (vegFilter === 1 && item.isVeg !== true) return false;
        const nameMatch = item.name.toLowerCase().includes(q);
        // Handle partial words like "chana masala" matching "chana"
        const tokens = q.split(/\s+/).filter(Boolean);
        const tokenMatch = tokens.every((t) => item.name.toLowerCase().includes(t));
        return nameMatch || tokenMatch;
      });

      const pageLimit = 10;
      const sliced = filtered.slice(nextOffset, nextOffset + pageLimit);
      const hasMore = nextOffset + pageLimit < filtered.length;

      return {
        content: [
          {
            type: 'text',
            text: `Local simulator found ${sliced.length} dish(es) for "${query}".`,
          },
        ],
        structuredContent: {
          success: true,
          source: 'local-mcp-simulator',
          priceUnit: SIMULATOR_PRICE_UNIT,
          data: {
            items: sliced,
            nextOffset: hasMore ? nextOffset + pageLimit : null,
          },
        },
      };
    }
  );

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client(
    { name: 'mess-plus-app-client', version: '0.1.0' },
    { capabilities: {} }
  );

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    client,
    server,
    async listTools() {
      return client.listTools();
    },
    async callTool({ name, arguments: args }) {
      return client.callTool({ name, arguments: args });
    },
    async close() {
      await Promise.allSettled([client.close(), server.close()]);
    },
  };
}
